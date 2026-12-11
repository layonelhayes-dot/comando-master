import { describe, expect, it } from "vitest";
import { redactSensitiveValues } from "../lib/secret-redaction";

describe("KSI outbound secret redaction", () => {
  it("redacts labeled API keys, passwords, tokens and database URLs", () => {
    const message = [
      "OPENAI_API_KEY=sk_live_12345678901234567890", // gitleaks:allow -- synthetic redaction fixture
      "GITHUB_TOKEN=ghp_abcdefghijklmnopqrstuvwxyz123456",
      "LEGACY_GITHUB_TOKEN=generic-token-value",
      "SUPABASE_SERVICE_ROLE_KEY=legacy-service-role-secret",
      "DB_PASSWORD: super-secret-password",
      "DATABASE_URL=postgres://admin:secret@db.example.com:5432/app",
    ].join("\n");
    const redacted = redactSensitiveValues(message);
    expect(redacted).not.toContain("sk_live_12345678901234567890");
    expect(redacted).not.toContain("ghp_abcdefghijklmnopqrstuvwxyz123456");
    expect(redacted).not.toContain("generic-token-value");
    expect(redacted).not.toContain("legacy-service-role-secret");
    expect(redacted).not.toContain("super-secret-password");
    expect(redacted).not.toContain("admin:secret");
    expect(redacted).toContain("[SEGREDO OCULTADO]");
  });

  it("redacts standalone GitHub, Supabase, Google, Slack and Stripe tokens", () => {
    const message = [
      "ghp_abcdefghijklmnopqrstuvwxyz123456",
      "github_pat_abcdefghijklmnopqrstuvwxyz123456",
      "sbp_abcdefghijklmnop123456",
      "sb_secret_abcdefghijklmnop123456",
      "AIza123456789012345678901234567890123456",
      "xoxb-1234567890-abcdef",
      "sk_live_12345678901234567890", // gitleaks:allow -- synthetic redaction fixture
      "whsec_12345678901234567890", // gitleaks:allow -- synthetic redaction fixture
      "AKIA1234567890ABCDEF", // gitleaks:allow -- synthetic redaction fixture
    ].join(" ");
    const redacted = redactSensitiveValues(message);
    expect(redacted).not.toMatch(/ghp_|github_pat_|sbp_|sb_secret_|AIza|xoxb-|sk_live_|whsec_|AKIA/);
    expect(redacted.match(/\[SEGREDO OCULTADO\]/g)).toHaveLength(9);
  });

  it("redacts PEM private key blocks", () => {
    const message = "Configuração:\n-----BEGIN PRIVATE KEY-----\nprivate-material\n-----END PRIVATE KEY-----";
    const redacted = redactSensitiveValues(message);
    expect(redacted).not.toContain("private-material");
    expect(redacted).toContain("[CHAVE PRIVADA OCULTADA]");
  });

  it("preserves ordinary instructions and non-secret values", () => {
    const message = "Crie uma tela de cadastro.\nAPP_NAME=Catálogo KSI\nPORT=3000";
    expect(redactSensitiveValues(message)).toBe(message);
  });

  it("does not expose URL basic-auth credentials", () => {
    const redacted = redactSensitiveValues("Use https://admin:secret@example.com/api");
    expect(redacted).toBe("Use https://[USUARIO:SENHA]@example.com/api");
    expect(redacted).not.toContain("admin:secret");
  });
  it("redacts every newly supported provider token before a mixed message can be persisted", () => {
    const secrets = [
      "sk-proj-ABCDEFGHIJKLMNOPQRSTUVWXYZ1234567890",
      "AIza1234567890ABCDEFGHIJKLMNOPQRSTUVWXYZ",
      "tvly-ABCDEFGHIJKLMNOPQRSTUVWXYZ1234567890",
      "vercel_ABCDEFGHIJKLMNOPQRSTUVWXYZ1234567890",
      "rnd_ABCDEFGHIJKLMNOPQRSTUVWXYZ1234567890",
      "nvapi-" + "n".repeat(40),
    ];
    const redacted = redactSensitiveValues("Keys: " + secrets.join(" "));
    for (const secret of secrets) expect(redacted).not.toContain(secret);
  });

});