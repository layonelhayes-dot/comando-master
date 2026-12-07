import { describe, expect, it } from "vitest";
import { auditSecurityFiles, hasBlockingSecurityFindings } from "../../supabase/functions/command-center/security-guard";

describe("KSI Security Guard", () => {
  it("blocks exposed provider credentials and private keys", () => {
    const findings = auditSecurityFiles([
      { path: "src/config.ts", content: 'const key = "sk-ant-' + "a".repeat(32) + '";' },
      { path: "src/server.key", content: "-----BEGIN PRIVATE KEY-----" },
      { path: ".gitignore", content: ".env*\n!.env.example" },
    ]);
    expect(findings.some(item => item.ruleId === "SEC002" && item.severity === "critical")).toBe(true);
    expect(findings.some(item => item.ruleId === "SEC006")).toBe(true);
    expect(hasBlockingSecurityFindings(findings)).toBe(true);
    expect(JSON.stringify(findings)).not.toContain("a".repeat(32));
  });

  it("detects missing environment-file ignore rules", () => {
    const findings = auditSecurityFiles([{ path: ".gitignore", content: "node_modules\ndist" }]);
    expect(findings.some(item => item.ruleId === "SEC011")).toBe(true);
  });

  it("detects tracked environment files even when they contain only public configuration", () => {
    const findings = auditSecurityFiles([
      { path: ".gitignore", content: ".env*\\n!.env.example" },
      { path: ".env", content: "SUPABASE_URL=https://example.supabase.co" },
    ]);
    expect(findings.some(item => item.ruleId === "SEC010" && item.severity === "critical")).toBe(true);
    expect(hasBlockingSecurityFindings(findings)).toBe(true);
  });

  it("requires an explicit exception for the safe environment example", () => {
    const findings = auditSecurityFiles([
      { path: ".gitignore", content: ".env*" },
      { path: ".env.example", content: "OPENAI_API_KEY=replace-me" },
    ]);
    expect(findings.some(item => item.ruleId === "SEC012" && item.severity === "medium")).toBe(true);
  });

  it("accepts a gitignore rule for env files and a safe example file", () => {
    const findings = auditSecurityFiles([
      { path: ".gitignore", content: ".env*\n!.env.example" },
      { path: ".env.example", content: "OPENAI_API_KEY=replace-me" },
    ]);
    expect(findings.some(item => item.ruleId === "SEC010")).toBe(false);
    expect(findings.some(item => item.ruleId === "SEC011")).toBe(false);
  });

  it("flags Supabase migrations without detectable RLS enablement", () => {
    const findings = auditSecurityFiles([
      { path: ".gitignore", content: ".env*\n!.env.example" },
      { path: "supabase/migrations/001_create_customers.sql", content: "create table public.customers (id uuid primary key);" },
    ]);
    expect(findings.some(item => item.ruleId === "SEC030" && item.severity === "high")).toBe(true);
  });

  it("does not block non-secret frontend references that are server environment reads", () => {
    const findings = auditSecurityFiles([
      { path: ".gitignore", content: ".env*\n!.env.example" },
      { path: "src/client.ts", content: "const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');" },
    ]);
    expect(findings.some(item => item.ruleId === "SEC020")).toBe(false);
  });
});
