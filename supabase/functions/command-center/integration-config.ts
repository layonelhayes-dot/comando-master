export type ApiProvider = "openai" | "gemini" | "github" | "tavily" | "vercel" | "render";

export const INTEGRATION_PROVIDER_ENV: Record<ApiProvider, string> = {
  openai: "OPENAI_API_KEY",
  gemini: "GEMINI_API_KEY",
  github: "COMMAND_CENTER_GITHUB_TOKEN",
  tavily: "TAVILY_API_KEY",
  vercel: "VERCEL_TOKEN",
  render: "RENDER_API_KEY",
};

export type ProviderSecretEntry = { name: string; value: string };

/** Maps encrypted KSI provider credentials to Supabase Edge Function secrets. */
export function buildProviderSecretEntries(
  credentials: Partial<Record<ApiProvider, string>>,
): ProviderSecretEntry[] {
  return (Object.entries(INTEGRATION_PROVIDER_ENV) as Array<[ApiProvider, string]>)
    .flatMap(([provider, name]) => {
      const value = credentials[provider];
      if (value === undefined || value === "") return [];
      if (typeof value !== "string" || value.length > 8192 || value.includes("\0")) {
        throw new Error("Credencial inválida para configuração: " + provider + ".");
      }
      return [{ name, value }];
    });
}

/** Runtime deployment targets must never receive platform-administration tokens. */
export function buildDeploymentSecretEntries(
  credentials: Partial<Record<ApiProvider, string>>,
): ProviderSecretEntry[] {
  const runtimeCredentials = { ...credentials };
  delete runtimeCredentials.vercel;
  delete runtimeCredentials.render;
  return buildProviderSecretEntries(runtimeCredentials);
}
