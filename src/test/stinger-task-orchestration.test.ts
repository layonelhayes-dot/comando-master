import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  buildStingerTaskTransition, canTransitionStingerTask, sanitizeStingerProjectMemory,
  validateStingerCheckpoint, validateStingerTaskInput,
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
});

describe("STINGER task history side-effect boundary", () => {
  it("keeps task-history strictly read-only", () => {
    const source = readFileSync(resolve(process.cwd(), "supabase/functions/command-center/index.ts"), "utf8");
    const start = source.indexOf('if (action === "task-history") {');
    const end = source.indexOf('if (action === "credential-revoke") {', start);
    expect(start).toBeGreaterThanOrEqual(0);
    expect(end).toBeGreaterThan(start);
    const handler = source.slice(start, end);
    expect(handler).toContain('.select("id,project,title,state,step,attempts,max_attempts,created_at,updated_at,checkpoint,evidence")');
    expect(handler).not.toMatch(/\.(?:insert|update|upsert|delete|rpc)\s*\(/);
  });
});
