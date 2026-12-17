import { redactLogSecrets } from "./http-guards.ts";

export const STINGER_TASK_STATES = [
  "queued", "planning", "awaiting_confirmation", "running", "checkpointed",
  "retry_wait", "completed", "failed", "cancelled",
] as const;
export type StingerTaskState = typeof STINGER_TASK_STATES[number];
export type StingerTask = {
  id: string; user_id: string; project: string; title: string; request: string;
  state: StingerTaskState; step: string; checkpoint: Record<string, unknown>;
  evidence: Record<string, unknown>; attempts: number; max_attempts: number;
  idempotency_key: string; lease_until: string | null; created_at: string; updated_at: string;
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
  return transitions[from]?.includes(to) ?? false;
}

export function validateStingerTaskInput(input: {
  project: unknown; request: unknown; idempotencyKey: unknown;
}): { project: string; request: string; idempotencyKey: string } {
  const project = typeof input?.project === "string" ? input.project.trim() : "";
  const request = typeof input?.request === "string" ? input.request.trim() : "";
  const idempotencyKey = typeof input?.idempotencyKey === "string" ? input.idempotencyKey.trim() : "";
  const parts = project.split("/");
  if (!/^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/.test(project)
    || parts.some((part) => part === "." || part === ".." || part.toLowerCase().endsWith(".git"))) {
    throw new Error("Informe um repositório válido no formato proprietário/nome.");
  }
  if (request.length < 3 || request.length > 8_000) throw new Error("A tarefa deve conter entre 3 e 8.000 caracteres.");
  if (!/^[A-Za-z0-9:_-]{16,128}$/.test(idempotencyKey)) {
    throw new Error("A chave de idempotência deve conter de 16 a 128 caracteres seguros.");
  }
  return { project, request, idempotencyKey };
}

export function validateStingerCheckpoint(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Checkpoint deve ser um objeto JSON.");
  let serialized: string;
  try {
    serialized = JSON.stringify(value);
  } catch {
    throw new Error("Checkpoint deve conter somente dados JSON serializáveis.");
  }
  if (typeof serialized !== "string") throw new Error("Checkpoint deve conter somente dados JSON serializáveis.");
  if (new TextEncoder().encode(serialized).byteLength > 32_000) throw new Error("Checkpoint excede o limite de 32 KB.");

  const forbiddenKey = /(?:api[_-]?key|secret|password|token|authorization|private[_-]?key|credential)/i;
  const credentialValue = /(?:api[_-]?key|secret|password|token|authorization|credential)\s*[:=]\s*["']?[^\s,;]+/i;
  const privateKey = /-----BEGIN [A-Z ]*PRIVATE KEY-----/i;
  const stack: Array<{ value: unknown; depth: number }> = [{ value, depth: 0 }];
  let visited = 0;
  while (stack.length) {
    const current = stack.pop()!;
    visited++;
    if (visited > 5_000 || current.depth > 20) throw new Error("Checkpoint excede os limites de estrutura.");
    if (typeof current.value === "string") {
      if (redactLogSecrets(current.value) !== current.value || credentialValue.test(current.value) || privateKey.test(current.value)) {
        throw new Error("Checkpoint não pode armazenar valores com aparência de credenciais.");
      }
      continue;
    }
    if (current.value === null || typeof current.value === "boolean") continue;
    if (typeof current.value === "number") {
      if (!Number.isFinite(current.value)) throw new Error("Checkpoint contém número não finito.");
      continue;
    }
    if (Array.isArray(current.value)) {
      for (const child of current.value) stack.push({ value: child, depth: current.depth + 1 });
      continue;
    }
    if (current.value && typeof current.value === "object") {
      const prototype = Object.getPrototypeOf(current.value);
      if (prototype !== Object.prototype && prototype !== null) {
        throw new Error("Checkpoint deve conter somente objetos JSON simples.");
      }
      for (const [key, child] of Object.entries(current.value as Record<string, unknown>)) {
        if (forbiddenKey.test(key)) throw new Error("Checkpoint não pode armazenar credenciais ou segredos.");
        stack.push({ value: child, depth: current.depth + 1 });
      }
      continue;
    }
    throw new Error("Checkpoint contém valor não suportado para JSON.");
  }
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

export function buildStingerTaskTransition(current: StingerTaskState, next: StingerTaskState): StingerTaskState {
  if (!canTransitionStingerTask(current, next)) throw new Error(`Transição de tarefa inválida: ${current} -> ${next}.`);
  return next;
}



export const STINGER_PROGRESS_STAGES = [
  "repository-loaded",
  "ci-context-loaded",
  "supplemental-analysis-complete",
  "files-selected",
  "files-read",
  "native-agents-complete",
  "patch-generated",
  "patch-validated",
  "git-blobs-created",
  "commit-created",
  "branch-created",
  "pull-request-created",
] as const;
export type StingerProgressStage = typeof STINGER_PROGRESS_STAGES[number];

/** Builds a bounded, credential-free progress checkpoint while preserving approval scope. */
export function buildStingerProgressCheckpoint(
  base: unknown,
  stage: StingerProgressStage,
  progress: number,
  updatedAt = new Date().toISOString(),
  metadata?: Record<string, unknown>,
): Record<string, unknown> {
  if (!base || typeof base !== "object" || Array.isArray(base)) {
    throw new Error("STINGER progress checkpoint requires the original approval envelope.");
  }
  const current = base as Record<string, unknown>;
  if (typeof current.approvalId !== "string" || !/^[0-9a-f-]{36}$/i.test(current.approvalId)
    || typeof current.requestDigest !== "string" || !/^[0-9a-f]{64}$/i.test(current.requestDigest)
    || typeof current.branch !== "string" || !current.branch.trim() || current.branch.length > 255
    || typeof current.headSha !== "string" || !/^[0-9a-f]{40}$/i.test(current.headSha)) {
    throw new Error("STINGER progress checkpoint is missing its immutable approval scope.");
  }
  if (!(STINGER_PROGRESS_STAGES as readonly string[]).includes(stage)
    || !Number.isInteger(progress) || progress < 0 || progress > 100
    || typeof updatedAt !== "string" || !Number.isFinite(Date.parse(updatedAt))) {
    throw new Error("STINGER progress stage, percentage or timestamp is invalid.");
  }
  return validateStingerCheckpoint({
    ...current,
    stage,
    progress,
    progressUpdatedAt: updatedAt,
    resumeSafe: false,
    ...(metadata ? { metadata: validateStingerCheckpoint(metadata) } : {}),
  });
}

/** Pure lease inspection for history/read paths; it never changes task state. */
export function isStingerTaskLeaseExpired(leaseUntil: unknown, now: string | number | Date = Date.now()): boolean {
  if (typeof leaseUntil !== "string" || !leaseUntil.trim()) return false;
  const leaseTimestamp = Date.parse(leaseUntil);
  const nowTimestamp = now instanceof Date ? now.getTime() : typeof now === "number" ? now : Date.parse(now);
  if (!Number.isFinite(leaseTimestamp) || !Number.isFinite(nowTimestamp)) return false;
  return leaseTimestamp <= nowTimestamp;
}


/** Builds safe failure evidence without implying external side effects before execution begins. */
export function buildStingerTaskFailureEvidence(input: {
  failureCode: unknown;
  failedAt: unknown;
  executionStarted: boolean;
}): Record<string, unknown> {
  if (typeof input.failureCode !== "string" || !/^[a-z0-9_:-]{3,80}$/.test(input.failureCode)) {
    throw new Error("STINGER failure code is invalid.");
  }
  if (typeof input.failedAt !== "string" || !Number.isFinite(Date.parse(input.failedAt))) {
    throw new Error("STINGER failure timestamp is invalid.");
  }
  return {
    failureCode: input.failureCode,
    outcome: input.executionStarted ? "uncertain" : "not_started",
    reviewRequired: input.executionStarted,
    failedAt: input.failedAt,
  };
}


/** Produces a stable, task-scoped Git branch name for safe reconciliation after lost responses. */
export function buildStingerTaskBranchName(taskId: unknown): string {
  if (typeof taskId !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(taskId)) {
    throw new Error("STINGER task identifier is invalid for branch naming.");
  }
  return "ksi/stinger-" + taskId.replaceAll("-", "").toLowerCase();
}

/** Confirms that a previously stored task still matches the same approved operation. */
export function isStingerIdempotentReplay(input: {
  task: unknown;
  approvalId: string;
  requestDigest: string;
  branch: string;
  headSha: string;
}): boolean {
  if (!input.task || typeof input.task !== "object" || Array.isArray(input.task)) return false;
  const checkpoint = (input.task as Record<string, unknown>).checkpoint;
  if (!checkpoint || typeof checkpoint !== "object" || Array.isArray(checkpoint)) return false;
  const value = checkpoint as Record<string, unknown>;
  return value.approvalId === input.approvalId &&
    value.requestDigest === input.requestDigest &&
    value.branch === input.branch &&
    value.headSha === input.headSha;
}


/** Only unclaimed queue states can be cancelled without risking external side effects. */
export function canSafelyCancelStingerTask(state: unknown, leaseToken: unknown): boolean {
  return (state === "queued" || state === "retry_wait" || state === "checkpointed") && leaseToken == null;
}


/** Restores the same successful response shape when a completed approval is replayed. */
export function buildStingerCompletedReplay(evidence: unknown): {
  success: true;
  state: "completed";
  commitSha: string | null;
  pullRequestUrl: string | null;
  pullRequestNumber: number | null;
  changedFiles: string[];
  summary: string;
  analysis: string;
  note: string;
} {
  const value = evidence && typeof evidence === "object" && !Array.isArray(evidence)
    ? evidence as Record<string, unknown>
    : {};
  return {
    success: true,
    state: "completed",
    commitSha: typeof value.commitSha === "string" ? value.commitSha : null,
    pullRequestUrl: typeof value.pullRequestUrl === "string" ? value.pullRequestUrl : null,
    pullRequestNumber: typeof value.pullRequestNumber === "number" && Number.isInteger(value.pullRequestNumber) ? value.pullRequestNumber : null,
    changedFiles: Array.isArray(value.changedFiles) ? value.changedFiles.filter((path): path is string => typeof path === "string").slice(0, 8) : [],
    summary: typeof value.summary === "string" ? value.summary : "A tarefa já foi concluída.",
    analysis: typeof value.analysis === "string" ? value.analysis : "",
    note: typeof value.note === "string" ? value.note : "Resultado recuperado do histórico persistente do STINGER.",
  };
}
