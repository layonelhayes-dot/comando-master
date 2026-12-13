export type ApiProvider = "openai" | "gemini" | "claude" | "deepseek" | "nvidia-nemotron" | "groq" | "openrouter" | "github" | "tavily" | "vercel" | "render" | "browserless";

export const INTEGRATION_PROVIDER_ENV: Record<ApiProvider, string> = {
  openai: "OPENAI_API_KEY",
  gemini: "GEMINI_API_KEY",
  claude: "ANTHROPIC_API_KEY",
  deepseek: "DEEPSEEK_API_KEY",
  "nvidia-nemotron": "KSI_NEMOTRON_API_KEY",
  groq: "GROQ_API_KEY",
  openrouter: "OPENROUTER_API_KEY",
  github: "COMMAND_CENTER_GITHUB_TOKEN",
  tavily: "TAVILY_API_KEY",
  vercel: "VERCEL_TOKEN",
  render: "RENDER_API_KEY",
  browserless: "BROWSERLESS_API_KEY",
};

export type ProviderSecretEntry = { name: string; value: string };

export type IntegrationCatalogEntry = {
  provider: ApiProvider | "supabase";
  label: string;
  category: "ai" | "development" | "research" | "deployment" | "database" | "automation";
  credentialType: "api-key" | "personal-access-token" | "project-credentials";
  healthCheck: "read-only" | "not-available";
  activation: "credential-and-adapter" | "credential-only" | "project-specific";
  scopes: Array<"ksi" | "project">;
};

/** Registry status is explicit: storing a key never claims its adapter is active. */
export const INTEGRATION_CATALOG: IntegrationCatalogEntry[] = [
  { provider: "openai", label: "OpenAI", category: "ai", credentialType: "api-key", healthCheck: "read-only", activation: "credential-and-adapter", scopes: ["ksi", "project"] },
  { provider: "gemini", label: "Google Gemini", category: "ai", credentialType: "api-key", healthCheck: "read-only", activation: "credential-and-adapter", scopes: ["ksi", "project"] },
  { provider: "deepseek", label: "DeepSeek", category: "ai", credentialType: "api-key", healthCheck: "read-only", activation: "credential-and-adapter", scopes: ["ksi", "project"] },
  { provider: "nvidia-nemotron", label: "NVIDIA Nemotron", category: "ai", credentialType: "api-key", healthCheck: "read-only", activation: "credential-and-adapter", scopes: ["ksi", "project"] },
  { provider: "groq", label: "Groq", category: "ai", credentialType: "api-key", healthCheck: "read-only", activation: "credential-only", scopes: ["ksi", "project"] },
  { provider: "openrouter", label: "OpenRouter", category: "ai", credentialType: "api-key", healthCheck: "read-only", activation: "credential-only", scopes: ["ksi", "project"] },
  { provider: "claude", label: "Anthropic Claude", category: "ai", credentialType: "api-key", healthCheck: "read-only", activation: "credential-and-adapter", scopes: ["ksi", "project"] },
  { provider: "github", label: "GitHub", category: "development", credentialType: "personal-access-token", healthCheck: "read-only", activation: "credential-and-adapter", scopes: ["ksi", "project"] },
  { provider: "tavily", label: "Tavily", category: "research", credentialType: "api-key", healthCheck: "not-available", activation: "credential-only", scopes: ["ksi", "project"] },
  { provider: "vercel", label: "Vercel", category: "deployment", credentialType: "api-key", healthCheck: "read-only", activation: "credential-and-adapter", scopes: ["ksi", "project"] },
  { provider: "render", label: "Render", category: "deployment", credentialType: "api-key", healthCheck: "read-only", activation: "credential-and-adapter", scopes: ["ksi", "project"] },
  { provider: "browserless", label: "Browserless", category: "automation", credentialType: "api-key", healthCheck: "not-available", activation: "credential-only", scopes: ["ksi", "project"] },
  { provider: "supabase", label: "Supabase", category: "database", credentialType: "project-credentials", healthCheck: "read-only", activation: "project-specific", scopes: ["project"] },
];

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
  // These credentials belong to KSI's control plane, never to an app runtime.
  // Nemotron is a KSI control-plane model, not an application runtime dependency.
  delete runtimeCredentials["nvidia-nemotron"];
  delete runtimeCredentials.groq;
  delete runtimeCredentials.openrouter;
  delete runtimeCredentials.claude;
  delete runtimeCredentials.deepseek;
  delete runtimeCredentials.github;
  delete runtimeCredentials.vercel;
  delete runtimeCredentials.render;
  delete runtimeCredentials.browserless;
  return buildProviderSecretEntries(runtimeCredentials);
}

export type ExistingProviderSecret = { name: string; value?: string };

function assertUniqueSecretNames(entries: Array<{ name?: unknown }>, source: string): void {
  const seen = new Set<string>();
  for (const entry of entries) {
    if (!entry || typeof entry.name !== "string" || !entry.name.trim()) {
      throw new Error("A lista de secrets " + source + " contém um nome inválido; nenhuma alteração foi planejada.");
    }
    if (seen.has(entry.name)) {
      throw new Error("A lista de secrets " + source + " contém o nome duplicado " + entry.name + "; nenhuma alteração foi planejada.");
    }
    seen.add(entry.name);
  }
}

export function planSupabaseSecretSync(
  existing: ExistingProviderSecret[],
  desired: ProviderSecretEntry[],
): {
  unchanged: string[];
  toCreate: ProviderSecretEntry[];
  toReplace: Array<ProviderSecretEntry & { previousValue: string }>;
} {
  if (!Array.isArray(existing) || !Array.isArray(desired)) {
    throw new Error("A lista de secrets recebida é inválida; nenhuma alteração foi planejada.");
  }
  assertUniqueSecretNames(existing, "existentes");
  assertUniqueSecretNames(desired, "desejados");
  const current = new Map(existing.map((entry) => [entry.name, entry]));
  const unchanged: string[] = [];
  const toCreate: ProviderSecretEntry[] = [];
  const toReplace: Array<ProviderSecretEntry & { previousValue: string }> = [];
  for (const entry of desired) {
    if (typeof entry.value !== "string" || entry.value.length > 8192 || entry.value.includes("\0")) {
      throw new Error("O valor do secret " + entry.name + " é inválido; nenhuma alteração foi planejada.");
    }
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

export type RenderServiceListEntry = {
  cursor?: string;
  id?: string;
  name?: string;
  type?: string;
  service?: { id?: string; name?: string; type?: string };
};

export type RenderServiceSummary = { id: string; name: string; type: string };

/** Normalizes Render's cursor-wrapped service records without losing IDs. */
export function normalizeRenderServicePage(entries: RenderServiceListEntry[]): RenderServiceSummary[] {
  return entries.flatMap((entry) => {
    const service = entry.service ?? entry;
    return service.id
      ? [{ id: service.id, name: service.name ?? "Serviço", type: service.type ?? "Não informado" }]
      : [];
  });
}

/** Returns the next cursor or null when the current page is the final page. */
export function getNextRenderServiceCursor(
  entries: RenderServiceListEntry[],
  currentCursor?: string,
  pageSize = 100,
): string | null {
  if (!Array.isArray(entries) || !Number.isInteger(pageSize) || pageSize < 1) {
    throw new Error("Página de serviços Render inválida.");
  }
  if (entries.length < pageSize) return null;
  const nextCursor = entries[entries.length - 1]?.cursor;
  if (typeof nextCursor !== "string" || !nextCursor) {
    throw new Error("A API Render não forneceu o cursor da próxima página.");
  }
  if (nextCursor === currentCursor) {
    throw new Error("A paginação de serviços do Render não avançou.");
  }
  return nextCursor;
}
