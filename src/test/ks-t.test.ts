import { describe, expect, it } from "vitest";
import { buildTechnologyReport, evaluateTechnology, rankTechnologyCandidates } from "../lib/specialists/ks-t";

const candidate = (overrides: Record<string, unknown> = {}) => ({
  id: "lib-a", name: "Library A", compatibility: 5, licenseClarity: 5, maintenance: 4,
  security: 4, platformFit: 5, costMonthlyCents: 0, evidence: ["official-docs", "release-history"],
  ...overrides,
});

describe("KS-T", () => {
  it("scores documented evidence deterministically and transparently", () => {
    expect(evaluateTechnology(candidate() as never))
      .toMatchObject({ id: "lib-a", score: 92, monthlyCostCents: 0, confidence: "medium", screeningDecision: "needs-review", valid: true });
  });

  it("reduces confidence when evidence is missing and rejects invalid cost", () => {
    expect(evaluateTechnology(candidate({
      id: "x", name: "X", compatibility: 3, licenseClarity: 0, maintenance: 3,
      security: 0, platformFit: 3, evidence: [],
    }) as never)).toMatchObject({ confidence: "low" });
    expect(evaluateTechnology(candidate({ costMonthlyCents: -1 }) as never).errors.length).toBeGreaterThan(0);
  });

  it("ranks candidates and builds a report without authorizing integration", () => {
    const items = ["a", "b"].map((id) => candidate({ id, name: id, compatibility: 4, licenseClarity: 4, maintenance: 4, security: 4, platformFit: 4, evidence: ["source"] }));
    expect(rankTechnologyCandidates(items as never)[0]!.id).toBe("a");
    expect(buildTechnologyReport(items as never)).toMatchObject({ requiresOwnerApproval: true, evidenceTrust: "unverified-references-only", candidateCount: 2, validCandidateCount: 2 });
  });

  it("fails closed on malformed runtime candidates and scores invalid entries as zero", () => {
    expect(evaluateTechnology(null as never)).toMatchObject({ valid: false, score: 0, confidence: "low" });
    expect(evaluateTechnology(candidate({ security: Number.NaN }) as never)).toMatchObject({ valid: false, score: 0 });
    expect(evaluateTechnology(candidate({ evidence: "not-an-array" }) as never).valid).toBe(false);
  });

  it("bounds candidate batches and evidence collections", () => {
    expect(() => rankTechnologyCandidates(Array.from({ length: 501 }, () => candidate()) as never)).toThrow(/500/);
    expect(evaluateTechnology(candidate({ evidence: Array.from({ length: 51 }, () => "ref") }) as never).valid).toBe(false);
  });

  it("returns explainable screening decisions without authorizing integration", () => {
    expect(evaluateTechnology(candidate() as never)).toMatchObject({
      screeningDecision: "needs-review",
      decisionReasons: [expect.stringContaining("independently verified")],
    });
    expect(evaluateTechnology(candidate({ security: 1 }) as never)).toMatchObject({
      screeningDecision: "reject",
      decisionReasons: [expect.stringContaining("Security")],
    });
    expect(evaluateTechnology(candidate({ licenseClarity: 1 }) as never).screeningDecision).toBe("reject");
    expect(evaluateTechnology(candidate({ evidence: [] }) as never).screeningDecision).toBe("needs-review");
    expect(evaluateTechnology(null as never).screeningDecision).toBe("insufficient-data");
  });
});
