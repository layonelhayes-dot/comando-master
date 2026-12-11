import { describe, expect, it } from "vitest";
import {
  buildStingerCheckpointPayload,
  buildStingerFinalizationPayload,
  validateStingerLeaseSeconds,
  validateStingerTaskStep,
} from "../lib/stinger-task-contracts";

describe("STINGER durable worker contracts", () => {
  it("bounds lease duration and task step names", () => {
    expect(validateStingerLeaseSeconds(120)).toBe(120);
    expect(() => validateStingerLeaseSeconds(14)).toThrow("15 e 900");
    expect(() => validateStingerLeaseSeconds(901)).toThrow("15 e 900");
    expect(validateStingerTaskStep("build.android")).toBe("build.android");
    expect(() => validateStingerTaskStep("../unsafe")).toThrow("Etapa");
  });

  it("accepts bounded credential-free checkpoints and rejects secrets", () => {
    expect(buildStingerCheckpointPayload({
      step: "compile.android",
      checkpoint: { stage: "compiled", resumeSafe: true, completedFiles: 3 },
      leaseSeconds: 120,
    })).toMatchObject({ step: "compile.android", leaseSeconds: 120 });
    expect(() => buildStingerCheckpointPayload({
      step: "compile.android",
      checkpoint: { api_key: "private" },
      leaseSeconds: 120,
    })).toThrow("credenciais");
  });

  it("validates finalization states and bounded evidence", () => {
    expect(buildStingerFinalizationPayload({
      state: "retry_wait",
      step: "retry.wait",
      evidence: { failureCode: "transient_provider_failure" },
      retryDelaySeconds: 30,
    })).toMatchObject({ state: "retry_wait", retryDelaySeconds: 30 });
    expect(() => buildStingerFinalizationPayload({
      state: "running",
      step: "running",
      evidence: {},
    })).toThrow("Estado final");
    expect(() => buildStingerFinalizationPayload({
      state: "completed",
      step: "completed",
      evidence: { authorization: "Bearer secret" },
    })).toThrow("credenciais");
  });
});
