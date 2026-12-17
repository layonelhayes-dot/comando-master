import { describe, expect, it } from "vitest";
import {
  buildStingerTaskTransition, canTransitionStingerTask, sanitizeStingerProjectMemory,
  validateStingerCheckpoint, validateStingerTaskInput, isStingerTaskLeaseExpired,
  buildStingerProgressCheckpoint, buildStingerTaskFailureEvidence,
  buildStingerTaskBranchName, isStingerIdempotentReplay, canSafelyCancelStingerTask, buildStingerCompletedReplay,
} from "../../supabase/functions/command-center/task-orchestration";

describe("STINGER durable task contracts", () => {
  it("validates repository, request and idempotency key", () => {
    expect(validateStingerTaskInput({
      project: "owner/repository", request: "Implementar o fluxo", idempotencyKey: "request:0123456789",
    })).toEqual({ project: "owner/repository", request: "Implementar o fluxo", idempotencyKey: "request:0123456789" });
    expect(() => validateStingerTaskInput({
      project: "../private", request: "Implementar o fluxo", idempotencyKey: "request:0123456789",
    })).toThrow(/repositório/i);
    expect(() => validateStingerTaskInput({
      project: "owner/repository", request: "x", idempotencyKey: "request:0123456789",
    })).toThrow(/3 e 8.000/);
    expect(() => validateStingerTaskInput({
      project: "owner/repository", request: "Implementar", idempotencyKey: "short",
    })).toThrow(/idempotência/i);
    expect(() => validateStingerTaskInput({
      project: "owner/repository.git", request: "Implementar", idempotencyKey: "request:0123456789",
    })).toThrow(/repositório/i);
  });
  it("enforces explicit state transitions and terminal states", () => {
    expect(canTransitionStingerTask("queued", "planning")).toBe(true);
    expect(canTransitionStingerTask("completed", "running")).toBe(false);
    expect(buildStingerTaskTransition("running", "checkpointed")).toBe("checkpointed");
    expect(() => buildStingerTaskTransition("completed", "running")).toThrow(/Transição/);
  });
  it("rejects secret-shaped checkpoint keys and secret-like values", () => {
    expect(validateStingerCheckpoint({ phase: "inspect", cursor: 2 })).toEqual({ phase: "inspect", cursor: 2 });
    expect(() => validateStingerCheckpoint({ api_key: "must-not-persist" })).toThrow(/segredos/i);
    expect(() => validateStingerCheckpoint({ note: "api_key=secret-value" })).toThrow(/credenciais/i);
  });
  it("rejects non-JSON, oversized and deeply nested checkpoints", () => {
    expect(() => validateStingerCheckpoint({ payload: "x".repeat(33_000) })).toThrow(/32 KB/);
    const cyclic: Record<string, unknown> = {}; cyclic.self = cyclic;
    expect(() => validateStingerCheckpoint(cyclic)).toThrow(/serializáveis/i);
    let nested: Record<string, unknown> = {};
    const root = nested;
    for (let i = 0; i < 22; i++) { nested.next = {}; nested = nested.next as Record<string, unknown>; }
    expect(() => validateStingerCheckpoint(root)).toThrow(/estrutura/i);
    expect(() => validateStingerCheckpoint({ value: Number.NaN })).toThrow(/JSON serializáveis|não finito/i);
  });
  it("redacts credentials and private keys from project memory", () => {
    const memory = sanitizeStingerProjectMemory("Provider api_key=sk-test-secret architecture uses isolated branches");
    expect(memory).toContain("api_key=[REDACTED]");
    expect(memory).not.toContain("sk-test-secret");
    const rawToken = sanitizeStingerProjectMemory("Technical note ghp_12345678901234567890123456789012 must never persist");
    expect(rawToken).not.toContain("ghp_12345678901234567890123456789012");
    expect(sanitizeStingerProjectMemory("Private key -----BEGIN RSA PRIVATE KEY-----secret-----END RSA PRIVATE KEY----- note"))
      .not.toContain("-----BEGIN RSA");
  });
  it("builds bounded progress checkpoints while preserving immutable approval scope", () => {
    const base = {
      approvalId: "11111111-1111-4111-8111-111111111111",
      requestDigest: "a".repeat(64),
      branch: "main",
      headSha: "b".repeat(40),
    };
    expect(buildStingerProgressCheckpoint(base, "files-read", 50, "2026-12-12T00:00:00.000Z"))
      .toMatchObject({ ...base, stage: "files-read", progress: 50, resumeSafe: false });
    expect(buildStingerProgressCheckpoint(base, "native-agents-complete", 55, "2026-12-12T00:00:00.000Z"))
      .toMatchObject({ ...base, stage: "native-agents-complete", progress: 55, resumeSafe: false });
    expect(buildStingerProgressCheckpoint(base, "native-agents-complete", 55, "2026-12-12T00:00:00.000Z", { nativeAgents: { enabled: true, testCaseCount: 4 } }))
      .toMatchObject({ ...base, stage: "native-agents-complete", metadata: { nativeAgents: { enabled: true, testCaseCount: 4 } } });
    expect(() => buildStingerProgressCheckpoint(base, "native-agents-complete", 55, "2026-12-12T00:00:00.000Z", { nativeAgents: { api_key: "secret" } }))
      .toThrow(/segredos/i);
    const ksBtHandoff = buildStingerProgressCheckpoint(
      base,
      "native-agents-complete",
      55,
      "2026-12-12T00:00:00.000Z",
      { nativeAgents: { ksBtDispatch: {
        jobId: "11111111-1111-4111-8111-111111111111",
        planDigest: "c".repeat(64),
        dispatchState: "prepared_not_enqueued",
        blocker: "KS_BT_DURABLE_QUEUE_NOT_PROVISIONED",
        execution: "not_started",
      } } },
    );
    expect(ksBtHandoff.resumeSafe).toBe(false);
    expect(ksBtHandoff.metadata).toMatchObject({
      nativeAgents: { ksBtDispatch: {
        planDigest: "c".repeat(64),
        dispatchState: "prepared_not_enqueued",
        execution: "not_started",
      } },
    });
    expect(() => buildStingerProgressCheckpoint({ ...base, headSha: "main" }, "files-read", 50)).toThrow(/immutable approval scope/i);
    expect(() => buildStingerProgressCheckpoint(base, "files-read", 101)).toThrow(/percentage/i);
    expect(() => buildStingerProgressCheckpoint(base, "unknown" as never, 50)).toThrow(/stage/i);
    expect(() => buildStingerProgressCheckpoint({ ...base, api_key: "secret" }, "files-read", 50)).toThrow(/segredos/i);
  });

  it("inspects expired leases without mutating task state", () => {
    const now = "2026-12-11T20:00:00.000Z";
    expect(isStingerTaskLeaseExpired("2026-12-11T19:59:59.000Z", now)).toBe(true);
    expect(isStingerTaskLeaseExpired(now, now)).toBe(true);
    expect(isStingerTaskLeaseExpired("2026-12-11T20:00:01.000Z", now)).toBe(false);
    expect(isStingerTaskLeaseExpired(null, now)).toBe(false);
    expect(isStingerTaskLeaseExpired("not-a-date", now)).toBe(false);
    const task = { state: "running", lease_until: "2026-12-11T19:59:59.000Z" };
    isStingerTaskLeaseExpired(task.lease_until, now);
    expect(task.state).toBe("running");
  });


  it("distinguishes preflight failures from failures after external execution starts", () => {
    const failedAt = "2026-12-15T18:00:00.000Z";
    expect(buildStingerTaskFailureEvidence({
      failureCode: "credential_vault_unavailable",
      failedAt,
      executionStarted: false,
    })).toEqual({
      failureCode: "credential_vault_unavailable",
      outcome: "not_started",
      reviewRequired: false,
      failedAt,
    });
    expect(buildStingerTaskFailureEvidence({
      failureCode: "stinger_execution_failed",
      failedAt,
      executionStarted: true,
    })).toEqual({
      failureCode: "stinger_execution_failed",
      outcome: "uncertain",
      reviewRequired: true,
      failedAt,
    });
    expect(() => buildStingerTaskFailureEvidence({
      failureCode: "bad code",
      failedAt,
      executionStarted: false,
    })).toThrow(/failure code/i);
  });


  it("uses a deterministic, validated branch name for each task", () => {
    const taskId = "11111111-1111-4111-8111-111111111111";
    expect(buildStingerTaskBranchName(taskId)).toBe("ksi/stinger-11111111111141118111111111111111");
    expect(() => buildStingerTaskBranchName("not-a-uuid")).toThrow(/identifier/i);
  });

  it("accepts an idempotent replay only when every approved scope field matches", () => {
    const task = {
      checkpoint: {
        approvalId: "11111111-1111-4111-8111-111111111111",
        requestDigest: "a".repeat(64),
        branch: "main",
        headSha: "b".repeat(40),
      },
    };
    const scope = {
      task,
      approvalId: "11111111-1111-4111-8111-111111111111",
      requestDigest: "a".repeat(64),
      branch: "main",
      headSha: "b".repeat(40),
    };
    expect(isStingerIdempotentReplay(scope)).toBe(true);
    expect(isStingerIdempotentReplay({ ...scope, headSha: "c".repeat(40) })).toBe(false);
    expect(isStingerIdempotentReplay({ ...scope, requestDigest: "d".repeat(64) })).toBe(false);
    expect(isStingerIdempotentReplay({ ...scope, approvalId: "22222222-2222-4222-8222-222222222222" })).toBe(false);
    expect(isStingerIdempotentReplay({ ...scope, task: null })).toBe(false);
  });


  it("allows cancellation only before a worker owns the task lease", () => {
    expect(canSafelyCancelStingerTask("queued", null)).toBe(true);
    expect(canSafelyCancelStingerTask("retry_wait", null)).toBe(true);
    expect(canSafelyCancelStingerTask("checkpointed", null)).toBe(true);
    expect(canSafelyCancelStingerTask("running", null)).toBe(false);
    expect(canSafelyCancelStingerTask("queued", "11111111-1111-4111-8111-111111111111")).toBe(false);
    expect(canSafelyCancelStingerTask("completed", null)).toBe(false);
  });


  it("restores the original success response from persisted evidence", () => {
    expect(buildStingerCompletedReplay({
      commitSha: "a".repeat(40),
      pullRequestUrl: "https://github.com/example/repo/pull/12",
      pullRequestNumber: 12,
      changedFiles: ["src/a.ts", "src/b.ts", 3],
      summary: "Concluído",
      analysis: "Análise",
      note: "PR criada",
    })).toEqual({
      success: true,
      state: "completed",
      commitSha: "a".repeat(40),
      pullRequestUrl: "https://github.com/example/repo/pull/12",
      pullRequestNumber: 12,
      changedFiles: ["src/a.ts", "src/b.ts"],
      summary: "Concluído",
      analysis: "Análise",
      note: "PR criada",
    });
    expect(buildStingerCompletedReplay(null).changedFiles).toEqual([]);
  });

});
