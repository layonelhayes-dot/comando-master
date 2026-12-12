import { validateStingerCheckpoint } from "../../supabase/functions/command-center/task-orchestration";

export function validateStingerLeaseSeconds(value: unknown): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 15 || value > 900) {
    throw new Error("Lease STINGER deve ser um inteiro entre 15 e 900 segundos.");
  }
  return value;
}

export function validateStingerLeaseToken(value: unknown): string {
  if (typeof value !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)) {
    throw new Error("Token de lease STINGER inválido.");
  }
  return value.toLowerCase();
}

export function validateStingerTaskStep(value: unknown): string {
  if (typeof value !== "string" || !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,159}$/.test(value)) {
    throw new Error("Etapa STINGER inválida.");
  }
  return value;
}

export function buildStingerCheckpointPayload(input: {
  step: unknown;
  checkpoint: unknown;
  leaseSeconds: unknown;
}): { step: string; checkpoint: Record<string, unknown>; leaseSeconds: number } {
  return {
    step: validateStingerTaskStep(input.step),
    checkpoint: validateStingerCheckpoint(input.checkpoint),
    leaseSeconds: validateStingerLeaseSeconds(input.leaseSeconds),
  };
}

export function buildStingerFinalizationPayload(input: {
  state: unknown;
  step: unknown;
  evidence: unknown;
  retryDelaySeconds?: unknown;
}): { state: "completed" | "failed" | "retry_wait" | "checkpointed" | "cancelled"; step: string; evidence: Record<string, unknown>; retryDelaySeconds: number } {
  const allowed = ["completed", "failed", "retry_wait", "checkpointed", "cancelled"] as const;
  if (typeof input.state !== "string" || !allowed.includes(input.state as typeof allowed[number])) {
    throw new Error("Estado final STINGER inválido.");
  }
  const retryDelaySeconds = input.retryDelaySeconds ?? 0;
  if (typeof retryDelaySeconds !== "number" || !Number.isInteger(retryDelaySeconds) || retryDelaySeconds < 0 || retryDelaySeconds > 3600) {
    throw new Error("A espera de nova tentativa deve ser um inteiro entre 0 e 3600 segundos.");
  }
  return {
    state: input.state as typeof allowed[number],
    step: validateStingerTaskStep(input.step),
    evidence: validateStingerCheckpoint(input.evidence),
    retryDelaySeconds,
  };
}
