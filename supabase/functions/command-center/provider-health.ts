export type TestableApiProvider = "openai" | "gemini" | "claude" | "deepseek" | "nvidia-nemotron" | "groq" | "openrouter" | "github" | "vercel" | "render";

export type ProviderHealthRequest = {
  url: string;
  method: "GET";
  headers: Record<string, string>;
};

/**
 * Builds a read-only credential check. The key is used only in the Authorization
 * header (or provider-specific API-key header), never in a URL or response. All
 * configured probes are GET-only and are not provisioning or deployment actions.
 */
export function buildProviderHealthRequest(
  provider: TestableApiProvider,
  apiKey: string,
): ProviderHealthRequest {
  if (typeof apiKey !== "string" || !apiKey.trim() || apiKey.length > 8192) {
    throw new Error("Credencial inválida para teste de conexão.");
  }
  const requests: Record<TestableApiProvider, ProviderHealthRequest> = {
    openai: {
      url: "https://api.openai.com/v1/models",
      method: "GET",
      headers: { Authorization: "Bearer " + apiKey, Accept: "application/json" },
    },
    gemini: {
      url: "https://generativelanguage.googleapis.com/v1beta/models?pageSize=1",
      method: "GET",
      headers: { "x-goog-api-key": apiKey, Accept: "application/json" },
    },
    claude: {
      url: "https://api.anthropic.com/v1/models?limit=1",
      method: "GET",
      headers: { "x-api-key": apiKey, "anthropic-version": "2023-06-01", Accept: "application/json" },
    },
    deepseek: {
      url: "https://api.deepseek.com/models",
      method: "GET",
      headers: { Authorization: "Bearer " + apiKey, Accept: "application/json" },
    },
    "nvidia-nemotron": {
      url: "https://integrate.api.nvidia.com/v1/models",
      method: "GET",
      headers: { Authorization: "Bearer " + apiKey, Accept: "application/json" },
    },
    groq: {
      url: "https://api.groq.com/openai/v1/models",
      method: "GET",
      headers: { Authorization: "Bearer " + apiKey, Accept: "application/json" },
    },
    openrouter: {
      url: "https://openrouter.ai/api/v1/models",
      method: "GET",
      headers: { Authorization: "Bearer " + apiKey, Accept: "application/json" },
    },
    github: {
      url: "https://api.github.com/user",
      method: "GET",
      headers: { Authorization: "Bearer " + apiKey, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" },
    },
    vercel: {
      url: "https://api.vercel.com/v2/user",
      method: "GET",
      headers: { Authorization: "Bearer " + apiKey, Accept: "application/json" },
    },
    render: {
      url: "https://api.render.com/v1/services?limit=1",
      method: "GET",
      headers: { Authorization: "Bearer " + apiKey, Accept: "application/json" },
    },
  };
  return requests[provider];
}
