import { describe, expect, it } from "vitest";
import { buildAuditFailureResult, classifyAuditCoverage, getConfiguredAuditProviders } from "../../scripts/daily-audit-status.mjs";

describe("daily audit coverage classification", () => {
  it("does not call an empty scan a successful audit", () => {
    expect(classifyAuditCoverage({ scannedFiles: 0, totalBatches: 0, completedBatches: 0 })).toMatchObject({
      status: "incomplete",
      reason: "no_files_scanned",
    });
  });

  it("marks a partially completed batch sequence as incomplete", () => {
    expect(classifyAuditCoverage({ scannedFiles: 12, totalBatches: 3, completedBatches: 2 })).toMatchObject({
      status: "incomplete",
      reason: "batches_incomplete",
    });
  });

  it("marks an audit complete only when files and all batches were examined", () => {
    expect(classifyAuditCoverage({ scannedFiles: 12, totalBatches: 3, completedBatches: 3 })).toMatchObject({
      status: "completed",
      reason: null,
    });
  });

  it("uses OpenAI, Gemini, then Nemotron as the deterministic audit fallback order", () => {
    expect(getConfiguredAuditProviders({ openai: "key", gemini: "key", nemotron: "key" }))
      .toEqual(["openai", "gemini", "nemotron"]);
    expect(getConfiguredAuditProviders({ openai: "", gemini: "key", nemotron: "key" }))
      .toEqual(["gemini", "nemotron"]);
    expect(getConfiguredAuditProviders({ openai: "", gemini: "", nemotron: "" }))
      .toEqual([]);
  });

  it("represents provider/API failures as audit failures, not code findings", () => {
    const result = buildAuditFailureResult("layonelhayes-dot/comando-master", new Error("OpenAI 429 quota exhausted"));
    expect(result.status).toBe("failed");
    expect(result.scannedFiles).toBe(0);
    expect(result.findings).toEqual([]);
    expect(result.error).toContain("quota exhausted");
  });
});
