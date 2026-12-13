import { supabase } from "@/integrations/supabase/client";

export type SupabaseCredentialBundle = {
  url: string;
  publishableKey: string;
  secretKey?: string;
  managementToken?: string;
};

export type ApiCredentialBundle = { apiKey: string };
export type IntegrationProvider = "supabase" | "openai" | "gemini" | "claude" | "deepseek" | "nvidia-nemotron" | "groq" | "openrouter" | "github" | "tavily" | "vercel" | "render" | "browserless";
export type ParsedIntegrationMessage =
  | { provider: "supabase"; credentials: SupabaseCredentialBundle; sanitizedMessage: string; missingFields: string[] }
  | { provider: Exclude<IntegrationProvider, "supabase">; credentials: ApiCredentialBundle; sanitizedMessage: string; missingFields: string[] };

function capture(message: string, patterns: RegExp[]): { value: string; match: string } | null {
  for (const pattern of patterns) {
    const match = message.match(pattern);
    if (match?.[1]) return { value: match[1].trim(), match: match[0] };
  }
  return null;
}

const credentialLine = /(?:(?:VITE_|NEXT_PUBLIC_)?SUPABASE[_\s-]*(?:URL|PUBLISHABLE[_\s-]*KEY|SECRET[_\s-]*KEY|ACCESS[_\s-]*TOKEN)|PROJECT[_\s-]*URL|URL[_\s-]*DO[_\s-]*PROJETO|PUBLISHABLE[_\s-]*KEY|ANON[_\s-]*KEY|PUBLIC[_\s-]*KEY|SECRET[_\s-]*KEY|SERVICE[_\s-]*ROLE(?:[_\s-]*KEY)?|CHAVE\s+P[UÚ]BLICA|CHAVE\s+PUBLICA|CHAVE\s+SECRETA|TOKEN\s+DE\s+GERENCIAMENTO|MANAGEMENT[_\s-]*TOKEN|PERSONAL[_\s-]*ACCESS[_\s-]*TOKEN)\s*[:=].*$/i;

export function extractSupabaseCredentials(message: string): Extract<ParsedIntegrationMessage, { provider: "supabase" }> | null {
  const url = capture(message, [
    /(?:(?:VITE_|NEXT_PUBLIC_)?SUPABASE[_\s-]*URL|PROJECT[_\s-]*URL|URL[_\s-]*DO[_\s-]*PROJETO|PROJECT\s*URL|URL)\s*[:=]\s*(https?:\/\/[^\s]+)/i,
  ]);
  const publishable = capture(message, [
    /(?:(?:VITE_|NEXT_PUBLIC_)?SUPABASE[_\s-]*(?:PUBLISHABLE[_\s-]*KEY|ANON[_\s-]*KEY)|PUBLISHABLE[_\s-]*KEY|ANON[_\s-]*KEY|PUBLIC[_\s-]*KEY|CHAVE\s+P[UÚ]BLICA|CHAVE\s+PUBLICA)\s*[:=]\s*(sb_publishable_[A-Za-z0-9_-]+|eyJ[A-Za-z0-9._-]+)/i,
  ]);
  const secret = capture(message, [
    /(?:SUPABASE[_\s-]*SECRET[_\s-]*KEY|SECRET[_\s-]*KEY|SERVICE[_\s-]*ROLE[_\s-]*KEY|SERVICE[_\s-]*ROLE|CHAVE\s+SECRETA)\s*[:=]\s*(sb_secret_[A-Za-z0-9_-]+|eyJ[A-Za-z0-9._-]+)/i,
  ]);
  const management = capture(message, [
    /(?:SUPABASE[_\s-]*ACCESS[_\s-]*TOKEN|MANAGEMENT[_\s-]*TOKEN|PERSONAL[_\s-]*ACCESS[_\s-]*TOKEN|TOKEN\s+DE\s+GERENCIAMENTO)\s*[:=]\s*(sbp_[A-Za-z0-9_-]+)/i,
  ]);

  const hasCredentialLine = message.split("\n").some(line => credentialLine.test(line));
  if (!hasCredentialLine) return null;

  const rawUrl = url?.value ?? "";
  let validUrl = "";
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === "https:" && (parsed.hostname.endsWith(".supabase.co") || parsed.hostname.endsWith(".supabase.in"))) {
      validUrl = parsed.origin;
    }
  } catch { /* Validation is reported below. */ }

  const missingFields: string[] = [];
  if (!validUrl) missingFields.push("URL HTTPS válida do projeto Supabase");
  if (!publishable) missingFields.push("chave pública (publishable/anon)");
  if (!secret && !management) missingFields.push("chave secreta ou token de gerenciamento");

  const credentials: SupabaseCredentialBundle = {
    url: validUrl,
    publishableKey: publishable?.value ?? "",
    ...(secret ? { secretKey: secret.value } : {}),
    ...(management ? { managementToken: management.value } : {}),
  };
  const sanitizedMessage = message.split("\n").map(line =>
    credentialLine.test(line) ? "[CREDENCIAL SUPABASE RECEBIDA E OCULTADA]" : line
  ).join("\n");
  return { provider: "supabase", credentials, sanitizedMessage, missingFields };
}

/** Recognizes supported model API keys, including a key pasted alone, before chat persistence. */
export function extractIntegrationCredentials(message: string): ParsedIntegrationMessage | null {
  const supabaseCredentials = extractSupabaseCredentials(message);
  if (supabaseCredentials) return supabaseCredentials;

  const providers: Array<{provider: Exclude<IntegrationProvider, "supabase">; label: RegExp; token: RegExp}> = [
    { provider: "openai", label: /(?:OPENAI[_\s-]*API[_\s-]*KEY|OPENAI[_\s-]*KEY|CHAVE[_\s-]*OPENAI)\s*[:=]\s*(sk-(?!or-v1-)(?:proj-|svcacct-)?[A-Za-z0-9_-]{20,})/i, token: /\bsk-(?!or-v1-)(?:proj-|svcacct-)?[A-Za-z0-9_-]{20,}\b/ },
    { provider: "nvidia-nemotron", label: /(?:NVIDIA[_\s-]*NEMOTRON[_\s-]*(?:API[_\s-]*)?KEY|NEMOTRON[_\s-]*(?:API[_\s-]*)?KEY|CHAVE[_\s-]*NEMOTRON)\s*[:=]\s*(nvapi-[A-Za-z0-9_-]{20,512})/i, token: /\bnvapi-[A-Za-z0-9_-]{20,512}\b/i },
    { provider: "claude", label: /(?:ANTHROPIC[_\s-]*(?:API[_\s-]*)?KEY|CLAUDE[_\s-]*(?:API[_\s-]*)?KEY|CHAVE[_\s-]*CLAUDE)\s*[:=]\s*(sk-ant-[A-Za-z0-9_-]{20,512})/i, token: /\bsk-ant-[A-Za-z0-9_-]{20,512}\b/ },
    { provider: "deepseek", label: /(?:DEEPSEEK[_\s-]*(?:API[_\s-]*)?KEY|CHAVE[_\s-]*DEEPSEEK)\s*[:=]\s*(sk-[A-Za-z0-9_-]{20,512})/i, token: /(?!)/ },
    { provider: "gemini", label: /(?:GEMINI[_\s-]*(?:API[_\s-]*)?KEY|GOOGLE[_\s-]*AI[_\s-]*KEY|CHAVE[_\s-]*GEMINI)\s*[:=]\s*(AIza[0-9A-Za-z_-]{30,})/i, token: /\bAIza[0-9A-Za-z_-]{30,}\b/ },
    { provider: "groq", label: /(?:GROQ[_\s-]*(?:API[_\s-]*)?KEY|CHAVE[_\s-]*GROQ)\s*[:=]\s*(gsk_[A-Za-z0-9_-]{20,512})/i, token: /\bgsk_[A-Za-z0-9_-]{20,512}\b/ },
    { provider: "openrouter", label: /(?:OPENROUTER[_\s-]*(?:API[_\s-]*)?KEY|CHAVE[_\s-]*OPENROUTER)\s*[:=]\s*(sk-or-v1-[a-f0-9]{64})/i, token: /\bsk-or-v1-[a-f0-9]{64}\b/i },
    { provider: "github", label: /(?:GITHUB[_\s-]*(?:PERSONAL[_\s-]*)?ACCESS[_\s-]*TOKEN|GITHUB[_\s-]*TOKEN|GH[_\s-]*TOKEN|CHAVE[_\s-]*GITHUB)\s*[:=]\s*((?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}))/i, token: /\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})\b/ },
    { provider: "tavily", label: /(?:TAVILY[_\s-]*(?:API[_\s-]*)?KEY|CHAVE[_\s-]*TAVILY)\s*[:=]\s*(tvly-[A-Za-z0-9_-]{20,})/i, token: /\btvly-[A-Za-z0-9_-]{20,}\b/ },
    { provider: "vercel", label: /(?:VERCEL[_\s-]*(?:API[_\s-]*)?TOKEN|CHAVE[_\s-]*VERCEL)\s*[:=]\s*([A-Za-z0-9._-]{20,512})/i, token: /\bvercel_[A-Za-z0-9_-]{20,}\b/ },
    { provider: "render", label: /(?:RENDER[_\s-]*(?:API[_\s-]*)?(?:KEY|TOKEN)|CHAVE[_\s-]*RENDER)\s*[:=]\s*([A-Za-z0-9._-]{20,512})/i, token: /\brnd_[A-Za-z0-9_-]{20,}\b/ },
    { provider: "browserless", label: /(?:BROWSERLESS[_\s-]*(?:API[_\s-]*)?KEY|CHAVE[_\s-]*BROWSERLESS)\s*[:=]\s*([A-Za-z0-9_-]{20,512})/i, token: /\bBROWSERLESS_TOKEN_[A-Za-z0-9_-]{20,}\b/ },
  ];

  // Explicit provider labels take precedence over generic token shapes.
  // This prevents sk-ant-* (Claude) and sk-* (DeepSeek) keys from being
  // misclassified as OpenAI merely because their prefixes overlap.
  const labeledCandidate = providers
    .map(candidate => ({ candidate, labeled: capture(message, [candidate.label]) }))
    .find(item => item.labeled !== null);

  if (labeledCandidate?.labeled) {
    const value = labeledCandidate.labeled.value;
    return {
      provider: labeledCandidate.candidate.provider,
      credentials: { apiKey: value },
      sanitizedMessage: message.replaceAll(value, "[CHAVE DE API OCULTADA]"),
      missingFields: [],
    };
  }

  // Unlabeled key pastes are accepted only where a provider-specific token
  // format is unambiguous. DeepSeek remains label-required because its sk-*
  // prefix overlaps with OpenAI's key family.
  for (const candidate of providers) {
    const detected = message.match(candidate.token);
    const value = detected?.[0] ?? "";
    if (!value) continue;
    return {
      provider: candidate.provider,
      credentials: { apiKey: value },
      sanitizedMessage: message.replaceAll(value, "[CHAVE DE API OCULTADA]"),
      missingFields: [],
    };
  }

  return null;
}

export async function saveProjectIntegration(project: string, provider: IntegrationProvider, credentials: SupabaseCredentialBundle | ApiCredentialBundle, scope: "ksi" | "project" = "project") {
  const { data, error } = await supabase.functions.invoke("command-center", {
    body: { action: "integration-save", project, provider, credentials, scope, confirmedCritical: true },
  });
  if (error) throw new Error("Não foi possível salvar a integração. Verifique a configuração segura do servidor.");
  if (!data || data.error) throw new Error(String(data?.error || "Falha ao salvar integração."));
  return data as { success: boolean; provider: string; project: string; stored: string[]; note: string };
}

export async function saveProjectSupabaseIntegration(project: string, credentials: SupabaseCredentialBundle) {
  return saveProjectIntegration(project, "supabase", credentials);
}

export async function configureProjectIntegrations(project: string) {
  const { data, error } = await supabase.functions.invoke("command-center", {
    body: { action: "integration-configure", project, confirmedCritical: true },
  });
  if (error) throw new Error("Não foi possível configurar as chaves no Supabase.");
  if (!data || data.error) throw new Error(String(data?.error || "Falha ao configurar secrets."));
  return data as { success: boolean; provider: string; project: string; configured: string[]; unchanged?: string[]; count: number; message: string };
}

export async function configureProjectPlatform(project: string, platform: "vercel" | "render", targetId: string) {
  const { data, error } = await supabase.functions.invoke("command-center", {
    body: { action: "integration-configure-platform", project, platform, targetId, confirmedCritical: true },
  });
  if (error) throw new Error("Não foi possível configurar as chaves na plataforma selecionada.");
  if (!data || data.error) throw new Error(String(data?.error || "Falha ao configurar a plataforma."));
  return data as { success: boolean; provider: string; target: string; configured: string[]; count: number; message: string };
}

export async function revokeProjectIntegration(project: string, provider: IntegrationProvider, scope: "ksi" | "project" = "project") {
  const { data, error } = await supabase.functions.invoke("command-center", {
    body: { action: "credential-revoke", project, provider, scope, confirmedCritical: true },
  });
  if (error) throw new Error("Não foi possível revogar a credencial. Verifique a configuração segura do servidor.");
  if (!data || data.error) throw new Error(String(data?.error || "Falha ao revogar credencial."));
  return data as { success: boolean; provider: string; project: string; scope: string; revoked: boolean };
}

export async function listIntegrationCatalog() {
  const { data, error } = await supabase.functions.invoke("command-center", {
    body: { action: "integration-catalog" },
  });
  if (error) throw new Error("Não foi possível carregar o catálogo de integrações.");
  if (!data || data.error) throw new Error(String(data?.error || "Falha ao carregar o catálogo."));
  return data as { integrations: Array<{ provider: IntegrationProvider; label: string; category: string; credentialType: string; healthCheck: string; activation: string; scopes: Array<"ksi" | "project"> }> };
}

export async function listProjectIntegrations(project: string, scope: "ksi" | "project" = "project") {
  const { data, error } = await supabase.functions.invoke("command-center", {
    body: { action: "integration-list", project, scope },
  });
  if (error) throw new Error("Não foi possível consultar as integrações deste projeto.");
  if (!data || data.error) throw new Error(String(data?.error || "Falha ao consultar integrações."));
  return data as { integrations: Array<{ provider: string; project: string; configured: boolean; updatedAt: string; fields: string[]; activation?: string; healthCheck?: string }>; availableProviders?: string[] };
}

export async function testProjectProviderIntegration(
  project: string,
  provider: Exclude<IntegrationProvider, "supabase" | "tavily" | "browserless">,
  scope: "ksi" | "project" = "project",
) {
  const { data, error } = await supabase.functions.invoke("command-center", {
    body: { action: "integration-test-provider", project, provider, scope },
  });
  if (error) throw new Error("Não foi possível testar a conexão " + provider.toUpperCase() + ".");
  if (!data || data.error) throw new Error(String(data?.error || "Falha ao testar a conexão."));
  return data as { success: boolean; provider: string; status: number; message: string };
}

export async function testProjectSupabaseIntegration(project: string) {
  const { data, error } = await supabase.functions.invoke("command-center", {
    body: { action: "integration-test", project },
  });
  if (error) throw new Error("Não foi possível testar a integração Supabase.");
  if (!data || data.error) throw new Error(String(data?.error || "Falha ao testar integração."));
  return data as { success: boolean; project: string; provider: string; status: number; message: string };
}
