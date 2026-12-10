import { describe, expect, it } from "vitest";
import { buildSecurityReport, inspectSecurityEvidence, normalizeSecurityFindings } from "../lib/specialists/ks-s";

describe("KS-S", () => {
  it("normalizes findings without exposing matched secret values", () => {
    const result = normalizeSecurityFindings([{id:"s1",source:"secret-scan",severity:"critical",message:"Token ghp_12345678901234567890 found",evidence:"ghp_12345678901234567890"}]);
    expect(JSON.stringify(result)).not.toContain("ghp_12345678901234567890");
    expect(result[0].severity).toBe("critical");
  });
  it("distinguishes inspected evidence from scanner execution", () => {
    const report = buildSecurityReport(inspectSecurityEvidence([{id:"cfg",source:"manual",status:"inspected",summary:"CSP present"}]));
    expect(report.scannersExecuted).toBe(0);
    expect(report.evidenceCount).toBe(1);
    expect(report.status).toBe("partial");
  });
  it("deduplicates equivalent findings", () => {
    const findings = normalizeSecurityFindings([{id:"1",source:"x",severity:"high",message:"Issue"},{id:"2",source:"x",severity:"high",message:"Issue"}]);
    expect(findings).toHaveLength(1);
  });
});