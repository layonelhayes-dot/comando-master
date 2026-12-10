export type StingerOperationStage =
  | "accepted"
  | "planning"
  | "executing"
  | "validating"
  | "completed"
  | "failed"
  | "cancelled";

export type StingerOperationStatus = "running" | "succeeded" | "failed" | "cancelled";

export type StingerOperation = {
  id: string;
  kind: string;
  stage: StingerOperationStage;
  status: StingerOperationStatus;
  startedAt: string;
  updatedAt: string;
  error: string | null;
};

const TERMINAL_STAGES = new Set<StingerOperationStage>(["completed", "failed", "cancelled"]);

export function isTerminalStingerOperation(operation: Pick<StingerOperation, "stage" | "status">): boolean {
  return TERMINAL_STAGES.has(operation.stage) || operation.status !== "running";
}

export function createStingerOperation(input: {
  id: string;
  kind: string;
  now: string;
}): StingerOperation {
  if (!input.id.trim()) throw new Error("Operation id is required.");
  if (!input.kind.trim()) throw new Error("Operation kind is required.");
  if (!Number.isFinite(Date.parse(input.now))) throw new Error("Operation timestamp is invalid.");
  return {
    id: input.id,
    kind: input.kind,
    stage: "accepted",
    status: "running",
    startedAt: input.now,
    updatedAt: input.now,
    error: null,
  };
}

export function transitionStingerOperation(
  current: StingerOperation,
  nextStage: StingerOperationStage,
  now: string,
  error: string | null = null,
): StingerOperation {
  if (isTerminalStingerOperation(current)) {
    throw new Error("Cannot transition a terminal STINGER operation.");
  }
  if (!Number.isFinite(Date.parse(now))) throw new Error("Operation timestamp is invalid.");
  if (nextStage === "failed" && !error?.trim()) {
    throw new Error("A failed operation must include a diagnostic error.");
  }

  const status: StingerOperationStatus =
    nextStage === "completed" ? "succeeded" :
    nextStage === "failed" ? "failed" :
    nextStage === "cancelled" ? "cancelled" : "running";

  return {
    ...current,
    stage: nextStage,
    status,
    updatedAt: now,
    error: nextStage === "failed" ? error : null,
  };
}
