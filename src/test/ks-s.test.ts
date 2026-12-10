import { describe, expect, it } from "vitest";
import { buildSecurityReport, inspectSecurityEvidence, normalizeSecurityFindings, redactSecurityText } from "../lib/specialists/ks-s";

describe("KS-S", () => {
  it("redacts multiple common credential formats without storing literal credential samples", () => {
    const secrets = [
      ["ghp_", "12345678901234567890"].join(""),
      ["glpat-", "12345678901234567890"].join(""),
      ["nvapi-", "12345678901234567890"].join(""),
      ["sk-test_", "12345678901234567890"].join(""),
      ["xoxb-", "1234567890", "-", "1234567890"].join(""),
      ["AKIA", "1234567890ABCDEF"].join(""),
    ];
    const output = redactSecurityText(secrets.join(" "));
    for (const secret of secrets) expect(output).not.toContain(secret);
  });

  it("normalizes findings without exposing matched secret values", () => {
    const secret = ["ghp_", "12345678901234567890"].join("");
    const result = normalizeSecurityFindings([{
      id: "s1", source: "secret-scan", severity: "critical",
      message: `Token ${secret} found`,
      evidence: secret,
    }]);
    expect(JSON.stringify(result)).not.toContain(secret);
    expect(result[0].severity).toBe("critical");
  });

  it("distinguishes inspected evidence from scanner execution", () => {
    const report = buildSecurityReport(inspectSecurityEvidence([
      { id: "cfg", source: "manual", status: "inspected", summary: "CSP present" },
    ]));
    expect(report.scannersExecuted).toBe(0);
    expect(report.evidenceCount).toBe(1);
    expect(report.status).toBe("partial");
  });

  it("deduplicates equivalent findings and rejects invalid severity", () => {
    const findings = normalizeSecurityFindings([
      { id: "1", source: "x", severity: "high", message: "Issue" },
      { id: "2", source: "x", severity: "high", message: "Issue" },
      { id: "3", source: "x", severity: "unknown" as never, message: "Invalid" },
    ]);
    expect(findings).toHaveLength(1);
  });

  it("bounds evidence collections and rejects invalid collection inputs", () => {
    expect(() => normalizeSecurityFindings(Array.from({ length: 501 }, (_, i) => ({
      id: String(i), source: "test", severity: "low" as const, message: "finding",
    })))).toThrow(/500/);
    expect(() => inspectSecurityEvidence(null as never)).toThrow(/array/i);
  });
});
