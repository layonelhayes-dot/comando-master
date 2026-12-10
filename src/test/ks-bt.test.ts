import { describe, expect, it } from "vitest";
import { createTestPlan, groupRegressionFailures, summarizeTestResults, validateTestCase } from "../lib/specialists/ks-bt";

describe("KS-BT", () => {
  it("validates and creates unique test plans", () => {
    const cases = [
      { id: "unit-1", title: "validates input", kind: "unit" as const, required: true },
      { id: "api-1", title: "checks API", kind: "integration" as const, required: false },
    ];
    expect(createTestPlan("core", cases).cases).toHaveLength(2);
    expect(createTestPlan("core", [cases[0]!, cases[0]!]).errors).toContain("Duplicate test case id: unit-1");
    expect(validateTestCase({ ...cases[0]!, title: " " }).length).toBeGreaterThan(0);
  });

  it("summarizes outcomes and groups regression failures", () => {
    const results = [
      { testId: "a", status: "passed" as const, durationMs: 12, recordedAt: "2026-12-10T00:00:00.000Z" },
      { testId: "b", status: "failed" as const, durationMs: 7, recordedAt: "2026-12-10T00:00:01.000Z", failureKey: "assertion" },
      { testId: "c", status: "failed" as const, durationMs: 9, recordedAt: "2026-12-10T00:00:02.000Z", failureKey: "assertion" },
    ];
    expect(summarizeTestResults(results)).toMatchObject({ total: 3, passed: 1, failed: 2, successRate: 1 / 3 });
    expect(groupRegressionFailures(results)).toEqual([{ failureKey: "assertion", testIds: ["b", "c"], count: 2 }]);
  });

  it("rejects malformed runtime values and excludes them from metrics", () => {
    const result = summarizeTestResults([
      { testId: "x", status: "passed", durationMs: -1, recordedAt: "bad" } as never,
      { testId: "y", status: "unknown", durationMs: 5, recordedAt: "2026-12-10T00:00:00Z" } as never,
    ]);
    expect(result.total).toBe(0);
    expect(result.errors.length).toBeGreaterThan(0);
  });

  it("bounds test plans and result batches", () => {
    expect(createTestPlan("core", Array.from({ length: 1001 }, (_, i) => ({
      id: String(i), title: "case", kind: "unit" as const, required: true,
    }))).errors).toContain("Test plan exceeds 1000 cases.");
    const oversized = Array.from({ length: 5001 }, (_, i) => ({
      testId: String(i), status: "passed" as const, durationMs: 1, recordedAt: "2026-12-10T00:00:00Z",
    }));
    expect(summarizeTestResults(oversized)).toMatchObject({ total: 5000 });
    expect(summarizeTestResults(oversized).errors).toContain("Test result batch exceeds 5000 entries.");
  });

  it("rejects malformed plans and evidence payloads", () => {
    expect(createTestPlan("core", [null as never]).cases).toHaveLength(0);
    expect(createTestPlan("core", null as never).errors).toContain("Test cases must be an array.");
    expect(summarizeTestResults([{
      testId: "x", status: "passed", durationMs: 1, recordedAt: "2026-12-10T00:00:00Z",
      evidence: Array.from({ length: 21 }, () => "ref"),
    } as never]).total).toBe(0);
  });
});
