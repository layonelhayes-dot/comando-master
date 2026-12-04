import { describe, expect, it } from "vitest";
import { extractSupabaseCredentials } from "../lib/ksi-integrations";

describe("KSI chat credential intake", () => {
  it("extracts labeled Supabase credentials and redacts them before chat history", () => {
    const message = [
      "Integre o Supabase deste cliente:",
      "SUPABASE_URL=https://cliente-123.supabase.co",
      "SUPABASE_PUBLISHABLE_KEY=sb_publishable_public123",
      "SUPABASE_SECRET_KEY=sb_secret_private456",
    ].join("\n");
    const parsed = extractSupabaseCredentials(message);
    expect(parsed?.provider).toBe("supabase");
    expect(parsed?.credentials.url).toBe("https://cliente-123.supabase.co");
    expect(parsed?.credentials.publishableKey).toBe("sb_publishable_public123");
    expect(parsed?.credentials.secretKey).toBe("sb_secret_private456");
    expect(parsed?.sanitizedMessage).not.toContain("sb_publishable_public123");
    expect(parsed?.sanitizedMessage).not.toContain("sb_secret_private456");
    expect(parsed?.sanitizedMessage).toContain("[CREDENCIAL SUPABASE RECEBIDA E OCULTADA]");
  });

  it("redacts incomplete credential messages instead of passing secrets to an AI agent", () => {
    const parsed = extractSupabaseCredentials("SUPABASE_SECRET_KEY=sb_secret_do_not_leak");
    expect(parsed).not.toBeNull();
    expect(parsed?.missingFields).toContain("URL HTTPS válida do projeto Supabase");
    expect(parsed?.sanitizedMessage).not.toContain("sb_secret_do_not_leak");
  });

  it("does not accept a URL outside Supabase and still redacts supplied credentials", () => {
    const parsed = extractSupabaseCredentials(
      "SUPABASE_URL=https://attacker.example\nSUPABASE_PUBLISHABLE_KEY=sb_publishable_test",
    );
    expect(parsed).not.toBeNull();
    expect(parsed?.credentials.url).toBe("");
    expect(parsed?.missingFields).toContain("URL HTTPS válida do projeto Supabase");
    expect(parsed?.sanitizedMessage).not.toContain("attacker.example");
    expect(parsed?.sanitizedMessage).not.toContain("sb_publishable_test");
  });

  it("redacts credentials embedded inside ordinary sentences", () => {
    const parsed = extractSupabaseCredentials(
      "Por favor, conecte usando SUPABASE_SECRET_KEY=sb_secret_inline123 e mantenha essa chave privada.",
    );
    expect(parsed).not.toBeNull();
    expect(parsed?.credentials.secretKey).toBe("sb_secret_inline123");
    expect(parsed?.sanitizedMessage).not.toContain("sb_secret_inline123");
    expect(parsed?.sanitizedMessage).toContain("[CREDENCIAL SUPABASE RECEBIDA E OCULTADA]");
  });

  it("does not intercept ordinary chat messages", () => {
    expect(extractSupabaseCredentials("Crie um app com login e painel administrativo.")).toBeNull();
  });
});
