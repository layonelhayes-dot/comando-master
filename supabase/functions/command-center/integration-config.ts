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

export type ExistingProviderSecret = { name: string; value?: string };
export function planSupabaseSecretSync(
  existing: ExistingProviderSecret[],
  desired: ProviderSecretEntry[],
): {
  unchanged: string[];
  toCreate: ProviderSecretEntry[];
  toReplace: Array<ProviderSecretEntry & { previousValue: string }>;
} {
  const current = new Map(existing.map((entry) => [entry.name, entry]));
  const unchanged: string[] = [];
  const toCreate: ProviderSecretEntry[] = [];
  const toReplace: Array<ProviderSecretEntry & { previousValue: string }> = [];
  for (const entry of desired) {
    const saved = current.get(entry.name);
    if (!saved) {
      toCreate.push(entry);
      continue;
    }
    if (typeof saved.value !== "string") {
      throw new Error("O Supabase não disponibilizou um valor comparável para o secret " + entry.name + "; a atualização foi interrompida por segurança.");
    }
    if (saved.value === entry.value) {
      unchanged.push(entry.name);
    } else {
      toReplace.push({ ...entry, previousValue: saved.value });
    }
  }
  return { unchanged, toCreate, toReplace };
}
