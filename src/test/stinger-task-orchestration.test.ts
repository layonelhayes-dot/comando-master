import { describe, expect, it } from "vitest";
import {
  buildStingerTaskTransition,
  constantTimeSecretEqual,
  canTransitionStingerTask,
  sanitizeStingerProjectMemory,
  validateStingerCheckpoint,
  validateStingerTaskInput,
} from "../../supabase/functions/command-center/task-orchestration";

describe("STINGER durable task contracts", () => {\n  it("compares worker secrets without early byte mismatch exit", () => {\n    expect(constantTimeSecretEqual("worker-secret", "worker-secret")).toBe(true);\n    expect(constantTimeSecretEqual("worker-secret", "worker-secreu")).toBe(false);\n    expect(constantTimeSecretEqual("worker-secret", "worker-secret-extra")).toBe(false);\n    expect(constantTimeSecretEqual("", "")).toBe(true);\n  });\n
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

  it("enforces explicit state transitions and terminal states", () => {
    expect(canTransitionStingerTask("queued", "planning")).toBe(true);
    expect(canTransitionStingerTask("completed", "running")).toBe(false);
    expect(buildStingerTaskTransition("running", "checkpointed")).toBe("checkpointed");
    expect(() => buildStingerTaskTransition("completed", "running")).toThrow("Transição");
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
