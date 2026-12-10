import { describe, expect, it } from "vitest";
import {
  buildStingerTaskTransition,
  canTransitionStingerTask,
  sanitizeStingerProjectMemory,
  validateStingerCheckpoint,
  validateStingerTaskInput,
} from "../../supabase/functions/command-center/task-orchestration";

describe("STINGER durable task contracts", () => {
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
      project: "../private", request: "Implementar o fluxo", idempotencyKey: "request:0123456789",
    })).toThrow("repositório");
    expect(() => validateStingerTaskInput({
      project: "owner/repository", request: "x", idempotencyKey: "request:0123456789",
    })).toThrow("3 e 8.000");
    expect(() => validateStingerTaskInput({
      project: "owner/repository", request: "Implementar", idempotencyKey: "short",
    })).toThrow("idempotência");
  });
  it("enforces explicit state transitions and terminal states", () => {
    expect(canTransitionStingerTask("queued", "planning")).toBe(true);
    expect(canTransitionStingerTask("completed", "running")).toBe(false);
    expect(buildStingerTaskTransition("running", "checkpointed")).toBe("checkpointed");
    expect(() => buildStingerTaskTransition("completed", "running")).toThrow("Transição");
  });
  it("rejects secret-shaped checkpoint keys, non-JSON and oversized checkpoints", () => {
    expect(validateStingerCheckpoint({ phase: "inspect", cursor: 2 })).toEqual({ phase: "inspect", cursor: 2 });
    expect(() => validateStingerCheckpoint({ api_key: "must-not-persist" })).toThrow("segredos");
    expect(() => validateStingerCheckpoint({ payload: "x".repeat(33_000) })).toThrow("32 KB");
    const cyclic: Record<string, unknown> = {}; cyclic.self = cyclic;
    expect(() => validateStingerCheckpoint(cyclic)).toThrow(/serializáveis/i);
  });
  it("redacts credentials and private keys from project memory", () => {
    const memory = sanitizeStingerProjectMemory("Provider api_key=sk-test-secret architecture uses isolated branches");
    expect(memory).toContain("api_key=[REDACTED]");
    expect(memory).not.toContain("sk-test-secret");
    const rawToken = sanitizeStingerProjectMemory("Technical note ghp_12345678901234567890123456789012 must never persist");
    expect(rawToken).not.toContain("ghp_12345678901234567890123456789012");
    expect(sanitizeStingerProjectMemory("Private key -----BEGIN RSA PRIVATE KEY-----secret-----END RSA PRIVATE KEY----- note")).not.toContain("-----BEGIN RSA");
  });
});
