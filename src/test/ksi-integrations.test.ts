import { describe, expect, it } from "vitest";
import { buildDeploymentSecretEntries, buildProviderSecretEntries, getNextRenderServiceCursor, normalizeRenderServicePage, planSupabaseSecretSync } from "../../supabase/functions/command-center/integration-config";
import { extractIntegrationCredentials, extractSupabaseCredentials } from "../lib/ksi-integrations";
import { buildProviderHealthRequest } from "../../supabase/functions/command-center/provider-health";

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

describe("STINGER model API key intake", () => {
  it("recognizes a standalone OpenAI key and removes it from the chat text", () => {
    const key = "sk-proj-ABCDEFGHIJKLMNOPQRSTUVWXYZ1234567890";
    const parsed = extractIntegrationCredentials(key);
    expect(parsed?.provider).toBe("openai");
    expect(parsed?.credentials).toEqual({ apiKey: key });
    expect(parsed?.sanitizedMessage).not.toContain(key);
    expect(parsed?.sanitizedMessage).toContain("[CHAVE DE API OCULTADA]");
  });

  it("recognizes a labeled Gemini key and redacts it before persistence", () => {
    const key = "AIza1234567890ABCDEFGHIJKLMNOPQRSTUVWXYZ";
    const parsed = extractIntegrationCredentials("GEMINI_API_KEY=" + key);
    expect(parsed?.provider).toBe("gemini");
    expect(parsed?.credentials).toEqual({ apiKey: key });
    expect(parsed?.sanitizedMessage).not.toContain(key);
  });

  it("recognizes a standalone Anthropic key before generic OpenAI key patterns", () => {
    const key = "sk-ant-" + "A".repeat(32);
    const parsed = extractIntegrationCredentials(key);
    expect(parsed?.provider).toBe("anthropic");
    expect(parsed?.credentials).toEqual({ apiKey: key });
    expect(parsed?.sanitizedMessage).not.toContain(key);
  });

  it("redacts an unlabeled ambiguous sk- key without guessing OpenAI or DeepSeek", () => {
    const key = "sk-" + "D".repeat(32);
    const parsed = extractIntegrationCredentials(key);
    expect(parsed?.provider).toBe("ambiguous");
    expect(parsed?.sanitizedMessage).not.toContain(key);
    expect(parsed?.missingFields[0]).toContain("OPENAI_API_KEY");
    expect(parsed?.missingFields[0]).toContain("DEEPSEEK_API_KEY");
  });

  it("recognizes and redacts labeled Claude, DeepSeek and xAI keys without confusing DeepSeek with OpenAI", () => {
    const claudeKey = "sk-ant-" + "A".repeat(32);
    const claude = extractIntegrationCredentials("ANTHROPIC_API_KEY=" + claudeKey);
    expect(claude?.provider).toBe("anthropic");
    expect(claude?.sanitizedMessage).not.toContain(claudeKey);

    const deepseekKey = "sk-" + "D".repeat(32);
    const deepseek = extractIntegrationCredentials("DEEPSEEK_API_KEY=" + deepseekKey);
    expect(deepseek?.provider).toBe("deepseek");
    expect(deepseek?.sanitizedMessage).not.toContain(deepseekKey);

    const xaiKey = "xai-" + "X".repeat(32);
    const xai = extractIntegrationCredentials("XAI_API_KEY=" + xaiKey);
    expect(xai?.provider).toBe("xai");
    expect(xai?.sanitizedMessage).not.toContain(xaiKey);
  });

  it("does not mistake ordinary text for a provider key", () => {
    expect(extractIntegrationCredentials("Quero conectar o GitHub ao STINGER.")).toBeNull();
  });
});

  it("recognizes a standalone GitHub personal access token", () => {
    const key = "ghp_ABCDEFGHIJKLMNOPQRSTUVWXYZ1234567890";
    const parsed = extractIntegrationCredentials(key);
    expect(parsed?.provider).toBe("github");
    expect(parsed?.credentials).toEqual({ apiKey: key });
    expect(parsed?.sanitizedMessage).not.toContain(key);
  });

  it("recognizes and redacts Browserless API keys", () => {
    const key = "browserless-token-ABCDEFGHIJKLMNOPQRSTUVWXYZ123456";
    const parsed = extractIntegrationCredentials("BROWSERLESS_API_KEY=" + key);
    expect(parsed?.provider).toBe("browserless");
    expect(parsed?.sanitizedMessage).not.toContain(key);
  });

  it("recognizes a standalone Tavily search key", () => {
    const key = "tvly-ABCDEFGHIJKLMNOPQRSTUVWXYZ1234567890";
    const parsed = extractIntegrationCredentials(key);
    expect(parsed?.provider).toBe("tavily");
    expect(parsed?.credentials).toEqual({ apiKey: key });
    expect(parsed?.sanitizedMessage).not.toContain(key);
  });

  it("recognizes labeled Vercel and standalone Render keys", () => {
    const vercelKey = "vercel_token_ABCDEFGHIJKLMNOPQRSTUVWXYZ123456";
    const vercel = extractIntegrationCredentials("VERCEL_TOKEN=" + vercelKey);
    expect(vercel?.provider).toBe("vercel");
    expect(vercel?.sanitizedMessage).not.toContain(vercelKey);

    const renderKey = "rnd_ABCDEFGHIJKLMNOPQRSTUVWXYZ123456";
    const render = extractIntegrationCredentials(renderKey);
    expect(render?.provider).toBe("render");
    expect(render?.sanitizedMessage).not.toContain(renderKey);
  });

describe("multi-provider health checks", () => {
  it("builds read-only probes for Claude, DeepSeek and xAI", () => {
    expect(buildProviderHealthRequest("anthropic", "test").url).toContain("api.anthropic.com/v1/models");
    expect(buildProviderHealthRequest("deepseek", "test").url).toBe("https://api.deepseek.com/models");
    expect(buildProviderHealthRequest("xai", "test").url).toBe("https://api.x.ai/v1/models");
  });
});

describe("provider secret provisioning", () => {
  it("maps each supported API credential to its server-side environment name", () => {
    const entries = buildProviderSecretEntries({
      openai: "openai-secret",
      gemini: "gemini-secret",
      github: "github-secret",
      tavily: "tavily-secret",
      vercel: "vercel-secret",
      render: "render-secret",
      browserless: "browserless-secret",
    });
    expect(entries.map(({ name }) => name)).toEqual([
      "OPENAI_API_KEY",
      "GEMINI_API_KEY",
      "COMMAND_CENTER_GITHUB_TOKEN",
      "TAVILY_API_KEY",
      "VERCEL_TOKEN",
      "RENDER_API_KEY",
      "BROWSERLESS_API_KEY",
    ]);
    expect(entries[0].value).toBe("openai-secret");
  });

  it("omits providers that have not been connected", () => {
    expect(buildProviderSecretEntries({ openai: "openai-secret" })).toEqual([
      { name: "OPENAI_API_KEY", value: "openai-secret" },
    ]);
  });

  it("plans create, replace and no-op paths without exposing old values", () => {
    const plan = planSupabaseSecretSync(
      [
        { name: "OPENAI_API_KEY", value: "old-openai" },
        { name: "GEMINI_API_KEY", value: "same-gemini" },
      ],
      [
        { name: "OPENAI_API_KEY", value: "new-openai" },
        { name: "GEMINI_API_KEY", value: "same-gemini" },
        { name: "TAVILY_API_KEY", value: "new-tavily" },
      ],
    );
    expect(plan.unchanged).toEqual(["GEMINI_API_KEY"]);
    expect(plan.toCreate).toEqual([{ name: "TAVILY_API_KEY", value: "new-tavily" }]);
    expect(plan.toReplace).toEqual([{ name: "OPENAI_API_KEY", value: "new-openai", previousValue: "old-openai" }]);
  });

  it("stops safely when an existing secret value cannot be compared", () => {
    expect(() => planSupabaseSecretSync(
      [{ name: "OPENAI_API_KEY" }],
      [{ name: "OPENAI_API_KEY", value: "new-openai" }],
    )).toThrow();
  });

  it("fails closed when the Supabase API returns duplicate existing secret names", () => {
    expect(() => planSupabaseSecretSync(
      [
        { name: "OPENAI_API_KEY", value: "old-one" },
        { name: "OPENAI_API_KEY", value: "old-two" },
      ],
      [{ name: "OPENAI_API_KEY", value: "new-openai" }],
    )).toThrow(/duplicado/);
  });

  it("rejects duplicate desired names before any provider write is attempted", () => {
    expect(() => planSupabaseSecretSync([], [
      { name: "OPENAI_API_KEY", value: "first" },
      { name: "OPENAI_API_KEY", value: "second" },
    ])).toThrow(/duplicado/);
  });

  it("rejects malformed desired secret values before planning writes", () => {
    expect(() => planSupabaseSecretSync([], [
      { name: "OPENAI_API_KEY", value: "bad\0value" },
    ])).toThrow(/inválido/);
  });

  it("never forwards KSI control-plane GitHub, Vercel, Render or Browserless tokens into app runtimes", () => {
    expect(buildDeploymentSecretEntries({
      openai: "openai-secret",
      gemini: "gemini-secret",
      github: "github-control-plane-token",
      vercel: "vercel-admin-token",
      render: "render-admin-token",
      browserless: "browserless-control-token",
      anthropic: "anthropic-secret",
      deepseek: "deepseek-secret",
      xai: "xai-secret",
    })).toEqual([
      { name: "OPENAI_API_KEY", value: "openai-secret" },
      { name: "GEMINI_API_KEY", value: "gemini-secret" },
      { name: "ANTHROPIC_API_KEY", value: "anthropic-secret" },
      { name: "DEEPSEEK_API_KEY", value: "deepseek-secret" },
      { name: "XAI_API_KEY", value: "xai-secret" },
    ]);
  });

  it("rejects oversized or malformed credentials", () => {
    expect(() => buildProviderSecretEntries({ openai: "x".repeat(8193) })).toThrow();
    expect(() => buildProviderSecretEntries({ openai: "bad\0value" })).toThrow();
  });
});

describe("Render service discovery", () => {
  it("normalizes cursor-wrapped service records and preserves their IDs", () => {
    expect(normalizeRenderServicePage([
      { cursor: "cursor-a", service: { id: "srv-a", name: "API", type: "web_service" } },
      { cursor: "cursor-b", service: { id: "srv-b", name: "Worker" } },
      { cursor: "cursor-c", id: "srv-c", name: "Legacy shape" },
      { cursor: "cursor-d", service: { name: "Missing ID" } },
    ])).toEqual([
      { id: "srv-a", name: "API", type: "web_service" },
      { id: "srv-b", name: "Worker", type: "Não informado" },
      { id: "srv-c", name: "Legacy shape", type: "Não informado" },
    ]);
  });

  it("stops pagination on a short final page", () => {
    expect(getNextRenderServiceCursor([{ cursor: "cursor-a" }], undefined, 2)).toBeNull();
  });

  it("uses the last record cursor when a page is full", () => {
    expect(getNextRenderServiceCursor([
      { cursor: "cursor-a" },
      { cursor: "cursor-b" },
    ], undefined, 2)).toBe("cursor-b");
  });

  it("fails closed when a full page has no cursor or repeats the current cursor", () => {
    expect(() => getNextRenderServiceCursor([{}, {}], undefined, 2)).toThrow();
    expect(() => getNextRenderServiceCursor([
      { cursor: "cursor-a" },
      { cursor: "cursor-b" },
    ], "cursor-b", 2)).toThrow();
  });
});

describe("STINGER read-only provider health checks", () => {
  it.each([
    ["openai", "https://api.openai.com/v1/models", "Authorization"],
    ["gemini", "https://generativelanguage.googleapis.com/v1beta/models?pageSize=1", "x-goog-api-key"],
    ["github", "https://api.github.com/user", "Authorization"],
    ["vercel", "https://api.vercel.com/v2/user", "Authorization"],
    ["render", "https://api.render.com/v1/services?limit=1", "Authorization"],
  ] as const)("builds a GET-only health check for %s without putting the key in the URL", (provider, url, authHeader) => {
    const request = buildProviderHealthRequest(provider, "test-provider-key");
    expect(request.method).toBe("GET");
    expect(request.url).toBe(url);
    expect(request.url).not.toContain("test-provider-key");
    expect(request.headers[authHeader]).toContain("test-provider-key");
  });

  it("rejects empty and oversized credentials before making a request", () => {
    expect(() => buildProviderHealthRequest("openai", "")).toThrow();
    expect(() => buildProviderHealthRequest("openai", "x".repeat(8193))).toThrow();
  });
});
