import { describe, expect, it } from "vitest";
import { buildSecurityReport, containsSensitiveSecurityPattern, inspectSecurityEvidence, normalizeSecurityFindings, redactSecurityText, scanSecuritySources } from "../lib/specialists/ks-s";

describe("KS-S", () => {
  it("checks complete bounded file contents for secret patterns without returning secret values", () => {
    const secret = "github_pat_" + "A".repeat(30);
    expect(containsSensitiveSecurityPattern("prefix " + secret + " suffix")).toBe(true);
    expect(containsSensitiveSecurityPattern("ordinary source code without credentials")).toBe(false);
    expect(containsSensitiveSecurityPattern("x".repeat(50_001))).toBe(true);
  });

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

  it("redacts additional provider tokens, JWTs and private-key markers", () => {
    const secrets = [
      "github_pat_" + "A".repeat(30),
      "npm_" + "B".repeat(36),
      "pypi-" + "C".repeat(50),
      "sk_live_" + "D".repeat(24),
      "rk_test_" + "E".repeat(24),
      "SG." + "F".repeat(20) + "." + "G".repeat(30),
      "eyJ" + "H".repeat(20) + "." + "I".repeat(20) + "." + "J".repeat(20),
      "-----BEGIN PRIVATE KEY-----",
    ];
    const output = redactSecurityText(secrets.join("\\n"));
    for (const secret of secrets) expect(output).not.toContain(secret);
  });

  it("detects additional token families without returning their literal values", () => {
    const values = [
      "github_pat_" + "A".repeat(30),
      "npm_" + "B".repeat(36),
      "pypi-" + "C".repeat(50),
      "sk_live_" + "D".repeat(24),
      "SG." + "F".repeat(20) + "." + "G".repeat(30),
      "eyJ" + "H".repeat(20) + "." + "I".repeat(20) + "." + "J".repeat(20),
    ];
    const report = scanSecuritySources([{
      path: "src/secrets.ts",
      content: values.map((value, index) => `const credential_${index} = "${value}";`).join("\\n")
        + "\\n-----BEGIN PRIVATE KEY-----",
    }]);
    const ids = report.findings.map(item => item.id);
    expect(ids).toEqual(expect.arrayContaining([
      expect.stringContaining("github-fine-grained-token"),
      expect.stringContaining("npm-token"),
      expect.stringContaining("pypi-token"),
      expect.stringContaining("stripe-secret-key"),
      expect.stringContaining("sendgrid-api-key"),
      expect.stringContaining("jwt-literal"),
      expect.stringContaining("private-key-header"),
    ]));
    for (const value of values) expect(JSON.stringify(report)).not.toContain(value);
  });

  it("redacts complete PEM private-key blocks, not only their headers", () => {
    const pem = [
      "-----BEGIN PRIVATE KEY-----",
      "synthetic-private-key-material-that-must-not-leak",
      "-----END PRIVATE KEY-----",
    ].join("\\n");
    const redacted = redactSecurityText(pem);
    expect(redacted).toContain("[REDACTED PRIVATE KEY BLOCK]");
    expect(redacted).not.toContain("synthetic-private-key-material-that-must-not-leak");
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
  it("runs bounded local static checks and redacts detected credentials", () => {
    const token = ["ghp_", "12345678901234567890123456789012"].join("");
    const report = scanSecuritySources([{
      path: "src/example.ts",
      content: [
        `const api_key = "${token}";`,
        "const result = eval(userInput);",
        "element.dangerouslySetInnerHTML = value;",
        "server.rejectUnauthorized = false;",
      ].join("\n"),
    }]);
    expect(report.status).toBe("executed");
    expect(report.scanner).toBe("ksi-static-heuristics");
    expect(report.filesScanned).toBe(1);
    expect(report.findings.map((finding) => finding.id)).toEqual(expect.arrayContaining([
      expect.stringContaining("hardcoded-credential"),
      expect.stringContaining("dynamic-eval"),
      expect.stringContaining("dangerous-html"),
      expect.stringContaining("tls-verification-disabled"),
    ]));
    expect(JSON.stringify(report)).not.toContain(token);
    expect(report.notice).toMatch(/não executa código/i);
  });

  it("rejects unsafe paths, duplicate paths and oversized scan inputs", () => {
    expect(() => scanSecuritySources([{ path: "../secret.ts", content: "x" }])).toThrow(/unsafe path/i);
    expect(() => scanSecuritySources([{ path: "C:/private/secret.ts", content: "x" }])).toThrow(/unsafe path/i);
    expect(inspectSecurityEvidence([
      { id: "bad", source: "manual", status: "inspected", summary: null as never },
      { id: "good", source: "manual", status: "inspected", summary: "safe" },
    ]).items).toHaveLength(1);
    expect(() => scanSecuritySources([
      { path: "src/A.ts", content: "x" }, { path: "src/a.ts", content: "y" },
    ])).toThrow(/case-colliding/i);
    expect(() => scanSecuritySources([{ path: "large.ts", content: "x".repeat(200_001) }])).toThrow(/200,000/);
    expect(() => scanSecuritySources(Array.from({ length: 201 }, (_, i) => ({ path: `f${i}.ts`, content: "" })))).toThrow(/200 files/i);
  });

});
