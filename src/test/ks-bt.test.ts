import { describe, expect, it } from "vitest";
import { createTestPlan, evaluateTestPlan, groupRegressionFailures, summarizeTestResults, validateTestCase } from "../lib/specialists/ks-bt";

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
  it("evaluates required cases against recorded results without executing tests", () => {
    const plan = {
      name: "release",
      cases: [
        { id: "unit-a", title: "unit A", kind: "unit" as const, required: true },
        { id: "api-b", title: "API B", kind: "integration" as const, required: true },
        { id: "visual-c", title: "visual C", kind: "e2e" as const, required: false },
      ],
    };
    const results = [
      { testId: "unit-a", status: "passed" as const, durationMs: 5, recordedAt: "2026-12-10T00:00:00Z" },
      { testId: "api-b", status: "skipped" as const, durationMs: 0, recordedAt: "2026-12-10T00:00:01Z" },
    ];
    expect(evaluateTestPlan(plan, results)).toMatchObject({
      status: "incomplete",
      planned: 3,
      required: 2,
      recorded: 2,
      missingRequired: ["api-b"],
      missingOptional: ["visual-c"],
    });
  });

  it("rejects unknown and duplicate result identities in plan evaluation", () => {
    const plan = { name: "small", cases: [
      { id: "known", title: "known", kind: "unit" as const, required: true },
    ] };
    const results = [
      { testId: "known", status: "passed" as const, durationMs: 1, recordedAt: "2026-12-10T00:00:00Z" },
      { testId: "known", status: "passed" as const, durationMs: 1, recordedAt: "2026-12-10T00:00:01Z" },
      { testId: "unknown", status: "passed" as const, durationMs: 1, recordedAt: "2026-12-10T00:00:02Z" },
    ];
    expect(evaluateTestPlan(plan, results)).toMatchObject({
      status: "incomplete",
      recorded: 1,
      duplicateResultIds: ["known"],
      unknownResultIds: ["unknown"],
    });
  });

  it("preserves test evidence and redacts secret-shaped command/reference text", () => {
    const plan = { name: "evidence", cases: [
      { id: "unit-a", title: "unit A", kind: "unit" as const, required: true },
    ] };
    const result = evaluateTestPlan(plan, [{
      testId: "unit-a",
      status: "passed",
      durationMs: 4,
      recordedAt: "2026-12-10T00:00:00Z",
      command: "npm test -- api_key=do-not-persist",
      evidence: ["artifact://runs/123", "report token=private-value"],
    }]);
    expect(result.status).toBe("passed");
    expect(result.results).toEqual([{
      testId: "unit-a",
      status: "passed",
      durationMs: 4,
      recordedAt: "2026-12-10T00:00:00Z",
      command: "npm test -- api_key=[REDACTED]",
      evidence: ["artifact://runs/123", "report token=[REDACTED]"],
    }]);
  });

  it("rejects oversized commands and empty evidence references", () => {
    const plan = { name: "bounded", cases: [
      { id: "unit-a", title: "unit A", kind: "unit" as const, required: true },
    ] };
    const result = evaluateTestPlan(plan, [{
      testId: "unit-a", status: "passed", durationMs: 1, recordedAt: "2026-12-10T00:00:00Z",
      command: "x".repeat(1001), evidence: [" "],
    } as never]);
    expect(result.recorded).toBe(0);
    expect(result.errors.some(error => /command/i.test(error))).toBe(true);
    expect(result.errors.some(error => /evidence/i.test(error))).toBe(true);
  });

  it("marks a plan failed when an accepted test result failed", () => {
    const plan = { name: "small", cases: [
      { id: "known", title: "known", kind: "unit" as const, required: true },
    ] };
    const results = [
      { testId: "known", status: "failed" as const, durationMs: 1, recordedAt: "2026-12-10T00:00:00Z" },
    ];
    expect(evaluateTestPlan(plan, results).status).toBe("failed");
  });

  it("bounds durations and validates strict ISO timestamps without overflow", () => {
    const maximum = Number.MAX_SAFE_INTEGER;
    const result = summarizeTestResults([
      { testId: "max-1", status: "passed" as const, durationMs: maximum, recordedAt: "2026-12-10T00:00:00Z" },
      { testId: "max-2", status: "passed" as const, durationMs: maximum, recordedAt: "2026-12-10T00:00:01Z" },
    ]);
    expect(result.averageDurationMs).toBe(maximum);
    expect(summarizeTestResults([
      { testId: "too-long", status: "passed" as const, durationMs: Number.MAX_VALUE, recordedAt: "2026-12-10T00:00:00Z" },
    ]).total).toBe(0);
    expect(summarizeTestResults([
      { testId: "bad-date", status: "passed" as const, durationMs: 1, recordedAt: "2026-02-31T00:00:00Z" },
    ]).total).toBe(0);
  });

  it("deduplicates repeated test result identities before calculating metrics", () => {
    const first = { testId: "same", status: "passed" as const, durationMs: 5, recordedAt: "2026-12-10T00:00:00Z" };
    const duplicate = { ...first, status: "failed" as const, durationMs: 50, recordedAt: "2026-12-10T00:00:01Z" };
    const summary = summarizeTestResults([first, duplicate]);
    expect(summary).toMatchObject({ total: 1, passed: 1, failed: 0, averageDurationMs: 5 });
    expect(summary.errors).toContain("Duplicate test result identity: same");
    expect(groupRegressionFailures([first, duplicate])).toEqual([]);
  });

});
