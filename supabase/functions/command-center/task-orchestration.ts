import { redactLogSecrets } from "./http-guards.ts";

export const STINGER_TASK_STATES = [
  "queued", "planning", "awaiting_confirmation", "running", "checkpointed",
  "retry_wait", "completed", "failed", "cancelled",
] as const;

export type StingerTaskState = typeof STINGER_TASK_STATES[number];

export const STINGER_TASK_PROVIDERS = ["auto", "openai", "gemini", "anthropic", "deepseek", "xai"] as const;
export type StingerTaskProvider = typeof STINGER_TASK_PROVIDERS[number];

export function normalizeStingerTaskProvider(value: unknown): StingerTaskProvider {
  if (value == null || value === "") return "auto";
  if (typeof value === "string" && (STINGER_TASK_PROVIDERS as readonly string[]).includes(value)) {
    return value as StingerTaskProvider;
  }
  throw new Error("Provedor de IA não permitido para a tarefa STINGER.");
}

export type StingerTask = {
  id: string;
  user_id: string;
  project: string;
  title: string;
  request: string;
  state: StingerTaskState;
  step: string;
  checkpoint: Record<string, unknown>;
  evidence: Record<string, unknown>;
  attempts: number;
  max_attempts: number;
  idempotency_key: string;
  lease_until: string | null;
  created_at: string;
  updated_at: string;
};

const transitions: Record<StingerTaskState, readonly StingerTaskState[]> = {
  queued: ["planning", "cancelled"],
  planning: ["awaiting_confirmation", "running", "retry_wait", "failed", "cancelled"],
  awaiting_confirmation: ["running", "cancelled", "failed"],
  running: ["checkpointed", "retry_wait", "completed", "failed", "cancelled"],
  checkpointed: ["running", "retry_wait", "failed", "cancelled"],
  retry_wait: ["queued", "planning", "running", "failed", "cancelled"],
  completed: [],
  failed: ["queued"],
  cancelled: [],
};

export function isStingerTaskState(value: unknown): value is StingerTaskState {
  return typeof value === "string" && (STINGER_TASK_STATES as readonly string[]).includes(value);
}

export function canTransitionStingerTask(from: StingerTaskState, to: StingerTaskState): boolean {
  return transitions[from].includes(to);
}

/** Only queued work, a checkpoint, or a due retry may be started in the foreground. */
export function hasStingerTaskAttemptsRemaining(attempts: unknown, maxAttempts: unknown): boolean {
  return typeof attempts === "number" && Number.isInteger(attempts) && attempts >= 0 &&
    typeof maxAttempts === "number" && Number.isInteger(maxAttempts) && maxAttempts > 0 &&
    attempts < maxAttempts;
}

export function isStingerTaskRunnable(
  state: StingerTaskState,
  availableAt: unknown,
  nowMs = Date.now(),
  leaseUntil?: unknown,
): boolean {
  if (state === "queued" || state === "checkpointed") return true;
  if (state === "retry_wait") {
    if (typeof availableAt !== "string") return false;
    const scheduledAt = Date.parse(availableAt);
    return Number.isFinite(scheduledAt) && scheduledAt <= nowMs;
  }
  if (state === "running") {
    if (leaseUntil == null) return true;
    if (typeof leaseUntil !== "string") return false;
    const expiresAt = Date.parse(leaseUntil);
    return Number.isFinite(expiresAt) && expiresAt <= nowMs;
  }
  return false;
}


export type StingerEngineeringProvider = Exclude<StingerTaskProvider, "auto">;

export function resolveStingerTaskProvider(
  requested: unknown,
  configuredProviders: readonly StingerEngineeringProvider[],
): StingerEngineeringProvider {
  const provider = normalizeStingerTaskProvider(requested);
  if (provider !== "auto") return provider;
  const priority: StingerEngineeringProvider[] = ["openai", "gemini", "anthropic", "deepseek", "xai"];
  return priority.find(candidate => configuredProviders.includes(candidate)) ?? "openai";
}

export function validateStingerTaskInput(input: {
  project: unknown;
  request: unknown;
  idempotencyKey: unknown;
}): { project: string; request: string; idempotencyKey: string } {
  const project = typeof input.project === "string" ? input.project.trim() : "";
  const request = typeof input.request === "string" ? input.request.trim() : "";
  const idempotencyKey = typeof input.idempotencyKey === "string" ? input.idempotencyKey.trim() : "";
  if (!/^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/.test(project) || project.split("/").some(segment => segment === "." || segment === "..")) {
    throw new Error("Informe um repositório no formato proprietário/nome.");
  }
  if (request.length < 3 || request.length > 8_000) {
    throw new Error("A tarefa deve conter entre 3 e 8.000 caracteres.");
  }
  if (!/^[A-Za-z0-9:_-]{16,128}$/.test(idempotencyKey)) {
    throw new Error("A chave de idempotência deve conter de 16 a 128 caracteres seguros.");
  }
  return { project, request, idempotencyKey };
}

export type StingerCommitCheckpoint = {
  commitSha: string;
  changedFiles: string[];
};

/**
 * Extracts a validated commit checkpoint that can safely resume branch/PR publication.
 * Earlier stages are intentionally not treated as resumable until their
 * intermediate artifacts are persisted independently.
 */
export function parseStingerCommitCheckpoint(value: unknown): StingerCommitCheckpoint | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const checkpoint = value as Record<string, unknown>;
  if ((checkpoint.stage !== "commit_created" && checkpoint.stage !== "opening_pull_request") || typeof checkpoint.commitSha !== "string" ||
      !/^[a-f0-9]{40}$/i.test(checkpoint.commitSha)) return null;
  if (!Array.isArray(checkpoint.changedFiles) || checkpoint.changedFiles.length > 35 ||
      !checkpoint.changedFiles.every(path => typeof path === "string" && path.length > 0 && path.length <= 240)) {
    return null;
  }
  return {
    commitSha: checkpoint.commitSha.toLowerCase(),
    changedFiles: checkpoint.changedFiles as string[],
  };
}

export function validateStingerCheckpoint(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Checkpoint deve ser um objeto JSON.");
  }
  const serialized = JSON.stringify(value);
  if (new TextEncoder().encode(serialized).byteLength > 32_000) {
    throw new Error("Checkpoint excede o limite de 32 KB.");
  }
  const forbidden = /(?:api[_-]?key|secret|password|token|authorization|private[_-]?key|credential)/i;
  const visit = (item: unknown): void => {
    if (!item || typeof item !== "object") return;
    for (const [key, child] of Object.entries(item as Record<string, unknown>)) {
      if (forbidden.test(key)) throw new Error("Checkpoint não pode armazenar credenciais ou segredos.");
      visit(child);
    }
  };
  visit(value);
  return value as Record<string, unknown>;
}

export function sanitizeStingerProjectMemory(value: unknown): string {
  if (typeof value !== "string") throw new Error("Memória deve ser texto.");
  const text = value.trim();
  if (text.length < 3 || text.length > 8_000) throw new Error("Memória deve conter entre 3 e 8.000 caracteres.");
  const scrubbed = redactLogSecrets(text)
    .replace(/((?:api[_-]?key|secret|password|token|authorization|credential)\s*[:=]\s*)[^\s,;]+/gi, "$1[REDACTED]")
    .replace(/-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g, "[REDACTED_PRIVATE_KEY]");
  return scrubbed.slice(0, 8_000);
}

export function buildStingerTaskTransition(
  current: StingerTaskState,
  next: StingerTaskState,
): StingerTaskState {
  if (!canTransitionStingerTask(current, next)) {
    throw new Error(`Transição de tarefa inválida: ${current} -> ${next}.`);
  }
  return next;
}

/** Compare shared secrets without exiting on the first mismatched byte. */
export function constantTimeSecretEqual(expected: string, supplied: string): boolean {
  const left = new TextEncoder().encode(expected);
  const right = new TextEncoder().encode(supplied);
  let difference = left.length ^ right.length;
  const length = Math.max(left.length, right.length);
  for (let index = 0; index < length; index++) {
    difference |= (left[index] ?? 0) ^ (right[index] ?? 0);
  }
  return difference === 0;
}

export function getStingerRetryPolicy(message: string, attempt: number, maxAttempts: number): {
  retryable: boolean;
  shouldRetry: boolean;
  retryDelaySeconds: number;
} {
  const retryable = /(?:\b429\b|\b5\d\d\b|timeout|temporar|rate.?limit|network|fetch failed|connection reset|econn)/i.test(message);
  const shouldRetry = retryable && Number.isInteger(attempt) && Number.isInteger(maxAttempts) && attempt > 0 && attempt < maxAttempts;
  return {
    retryable,
    shouldRetry,
    retryDelaySeconds: shouldRetry ? Math.min(300, 15 * (2 ** Math.max(0, attempt - 1))) : 0,
  };
}
