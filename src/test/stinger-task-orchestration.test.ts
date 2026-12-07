import { describe, expect, it } from "vitest";
import {
  buildStingerTaskTransition,
  constantTimeSecretEqual,
  getStingerRetryPolicy,
  canTransitionStingerTask,
  sanitizeStingerProjectMemory,
  validateStingerCheckpoint,
  validateStingerTaskInput,
  normalizeStingerTaskProvider,
  parseStingerCommitCheckpoint,
  resolveStingerTaskProvider,
  isStingerTaskRunnable,
  hasStingerTaskAttemptsRemaining,
} from "../../supabase/functions/command-center/task-orchestration";

describe("STINGER durable task contracts", () => {
  it("retries only transient failures with bounded exponential backoff", () => {
    expect(getStingerRetryPolicy("HTTP 429 rate limit", 1, 3)).toEqual({
      retryable: true, shouldRetry: true, retryDelaySeconds: 15,
    });
    expect(getStingerRetryPolicy("temporary network timeout", 2, 3)).toEqual({
      retryable: true, shouldRetry: true, retryDelaySeconds: 30,
    });
    expect(getStingerRetryPolicy("HTTP 503 upstream unavailable", 3, 3)).toEqual({
      retryable: true, shouldRetry: false, retryDelaySeconds: 0,
    });
    expect(getStingerRetryPolicy("GitHub HTTP 422 validation failed", 1, 3)).toEqual({
      retryable: false, shouldRetry: false, retryDelaySeconds: 0,
    });
  });

  it("normalizes and validates providers for durable engineering tasks", () => {
    expect(normalizeStingerTaskProvider(undefined)).toBe("auto");
    for (const provider of ["auto", "openai", "gemini", "anthropic", "deepseek", "xai"]) {
      expect(normalizeStingerTaskProvider(provider)).toBe(provider);
    }
    expect(() => normalizeStingerTaskProvider("unknown-provider")).toThrow("Provedor de IA");
    expect(resolveStingerTaskProvider("auto", ["gemini", "deepseek"])).toBe("gemini");
    expect(resolveStingerTaskProvider("auto", ["xai"])).toBe("xai");
    expect(resolveStingerTaskProvider("auto", [])).toBe("openai");
    expect(resolveStingerTaskProvider("anthropic", ["openai"])).toBe("anthropic");
  });

  it("compares worker secrets without early byte mismatch exit", () => {
    expect(constantTimeSecretEqual("worker-secret", "worker-secret")).toBe(true);
    expect(constantTimeSecretEqual("worker-secret", "worker-secreu")).toBe(false);
    expect(constantTimeSecretEqual("worker-secret", "worker-secret-extra")).toBe(false);
    expect(constantTimeSecretEqual("", "")).toBe(true);
  });

  it("validates repository, request and idempotency key", () => {
    expect(validateStingerTaskInput({
      project: "owner/repository",
      request: "Implementar o fluxo",
      idempotencyKey: "request:0123456789",
    })).toEqual({
      project: "owner/repository",
      request: "Implementar o fluxo",
      idempotencyKey: "request:0123456789",
    });
    expect(() => validateStingerTaskInput({
      project: "../private",
      request: "Implementar o fluxo",
      idempotencyKey: "request:0123456789",
    })).toThrow("repositório");
    expect(() => validateStingerTaskInput({
      project: "owner/repository",
      request: "x",
      idempotencyKey: "request:0123456789",
    })).toThrow("3 e 8.000");
  });

  it("enforces the configured maximum number of task attempts", () => {
    expect(hasStingerTaskAttemptsRemaining(0, 3)).toBe(true);
    expect(hasStingerTaskAttemptsRemaining(2, 3)).toBe(true);
    expect(hasStingerTaskAttemptsRemaining(3, 3)).toBe(false);
    expect(hasStingerTaskAttemptsRemaining(-1, 3)).toBe(false);
    expect(hasStingerTaskAttemptsRemaining("2", 3)).toBe(false);
    expect(hasStingerTaskAttemptsRemaining(1, 0)).toBe(false);
  });

  it("allows foreground execution only for queued, checkpointed, due retries, or expired leases", () => {
    const now = Date.parse("2026-12-06T12:00:00.000Z");
    expect(isStingerTaskRunnable("queued", null, now)).toBe(true);
    expect(isStingerTaskRunnable("checkpointed", null, now)).toBe(true);
    expect(isStingerTaskRunnable("retry_wait", "2026-12-06T11:59:00.000Z", now)).toBe(true);
    expect(isStingerTaskRunnable("retry_wait", "2026-12-06T12:01:00.000Z", now)).toBe(false);
    expect(isStingerTaskRunnable("retry_wait", "invalid", now)).toBe(false);
    expect(isStingerTaskRunnable("running", null, now, "2026-12-06T12:01:00.000Z")).toBe(false);
    expect(isStingerTaskRunnable("running", null, now, "2026-12-06T11:59:00.000Z")).toBe(true);
    expect(isStingerTaskRunnable("running", null, now, null)).toBe(true);
    expect(isStingerTaskRunnable("completed", null, now)).toBe(false);
  });

  it("enforces explicit state transitions and terminal states", () => {
    expect(canTransitionStingerTask("queued", "planning")).toBe(true);
    expect(canTransitionStingerTask("completed", "running")).toBe(false);
    expect(buildStingerTaskTransition("running", "checkpointed")).toBe("checkpointed");
    expect(() => buildStingerTaskTransition("completed", "running")).toThrow("Transição");
  });

  it("recognizes valid commit-created and PR-publication checkpoints for safe resume", () => {
    const sha = "A".repeat(40);
    expect(parseStingerCommitCheckpoint({
      stage: "commit_created",
      commitSha: sha,
      changedFiles: ["src/index.ts", "src/index.test.ts"],
    })).toEqual({
      commitSha: "a".repeat(40),
      changedFiles: ["src/index.ts", "src/index.test.ts"],
    });

    expect(parseStingerCommitCheckpoint({ stage: "files_validated", commitSha: sha, changedFiles: [] })).toBeNull();
    expect(parseStingerCommitCheckpoint({
      stage: "opening_pull_request",
      commitSha: sha,
      changedFiles: ["src/index.ts"],
    })).toEqual({
      commitSha: "a".repeat(40),
      changedFiles: ["src/index.ts"],
    });
    expect(parseStingerCommitCheckpoint({ stage: "commit_created", commitSha: "main", changedFiles: [] })).toBeNull();
    expect(parseStingerCommitCheckpoint({ stage: "commit_created", commitSha: sha, changedFiles: ["x".repeat(241)] })).toBeNull();
    expect(parseStingerCommitCheckpoint(null)).toBeNull();
  });

  it("rejects secret-shaped checkpoint keys and oversized checkpoints", () => {
    expect(validateStingerCheckpoint({ phase: "inspect", cursor: 2 })).toEqual({ phase: "inspect", cursor: 2 });
    expect(() => validateStingerCheckpoint({ api_key: "must-not-persist" })).toThrow("segredos");
    expect(() => validateStingerCheckpoint({ payload: "x".repeat(33_000) })).toThrow("32 KB");
  });

  it("redacts credential assignments from project memory", () => {
    const memory = sanitizeStingerProjectMemory("Provider api_key=sk-test-secret architecture uses isolated branches");
    expect(memory).toContain("api_key=[REDACTED]");
    expect(memory).not.toContain("sk-test-secret");
    const rawToken = sanitizeStingerProjectMemory("Technical note ghp_12345678901234567890123456789012 must never persist");
    expect(rawToken).not.toContain("ghp_12345678901234567890123456789012");
  });
});
