import { supabase } from "@/integrations/supabase/client";

export type SupabaseCredentialBundle = {
  url: string;
  publishableKey: string;
  secretKey?: string;
  managementToken?: string;
};

export type ParsedIntegrationMessage = {
  provider: "supabase";
  credentials: SupabaseCredentialBundle;
  sanitizedMessage: string;
};

function capture(message: string, patterns: RegExp[]): { value: string; match: string } | null {
  for (const pattern of patterns) {
    const match = message.match(pattern);
    if (match?.[1]) return { value: match[1].trim(), match: match[0] };
  }
  return null;
}

/** Detects labeled Supabase credentials before the chat transcript is sent to any model. */
export function extractSupabaseCredentials(message: string): ParsedIntegrationMessage | null {
  const url = capture(message, [
    /(?:SUPABASE_URL|PROJECT_URL|URL_DO_PROJETO|PROJECT\s*URL)\s*[:=]\s*(https:\/\/[a-z0-9-]+\.supabase\.(?:co|in))/i,
  ]);
  const publishable = capture(message, [
    /(?:SUPABASE_PUBLISHABLE_KEY|PUBLISHABLE_KEY|ANON_KEY|PUBLIC_KEY|CHAVE\s+P[UÚ]BLICA|CHAVE\s+PUBLICA)\s*[:=]\s*(sb_publishable_[A-Za-z0-9_-]+|eyJ[A-Za-z0-9._-]+)/i,
  ]);
  const secret = capture(message, [
    /(?:SUPABASE_SECRET_KEY|SECRET_KEY|SERVICE_ROLE_KEY|SERVICE_ROLE|CHAVE\s+SECRETA)\s*[:=]\s*(sb_secret_[A-Za-z0-9_-]+|eyJ[A-Za-z0-9._-]+)/i,
  ]);
  const management = capture(message, [
    /(?:SUPABASE_ACCESS_TOKEN|MANAGEMENT_TOKEN|PERSONAL_ACCESS_TOKEN|TOKEN\s+DE\s+GERENCIAMENTO)\s*[:=]\s*(sbp_[A-Za-z0-9_-]+)/i,
  ]);

  if (!url || !publishable) return null;
  let parsedUrl: URL;
  try { parsedUrl = new URL(url.value); } catch { return null; }
  if (parsedUrl.protocol !== "https:" || !parsedUrl.hostname.endsWith(".supabase.co") && !parsedUrl.hostname.endsWith(".supabase.in")) return null;

  const credentials: SupabaseCredentialBundle = {
    url: parsedUrl.origin,
    publishableKey: publishable.value,
    ...(secret ? { secretKey: secret.value } : {}),
    ...(management ? { managementToken: management.value } : {}),
  };
  let sanitizedMessage = message;
  for (const item of [url, publishable, secret, management]) {
    if (item) sanitizedMessage = sanitizedMessage.replace(item.match, item.match.replace(item.value, "[CREDENCIAL RECEBIDA E PROTEGIDA]"));
  }
  return { provider: "supabase", credentials, sanitizedMessage };
}

export async function saveProjectSupabaseIntegration(project: string, credentials: SupabaseCredentialBundle) {
  const { data, error } = await supabase.functions.invoke("command-center", {
    body: { action: "integration-save", project, provider: "supabase", credentials },
  });
  if (error) throw new Error("Não foi possível salvar a integração Supabase. Verifique a configuração segura do servidor.");
  if (!data || data.error) throw new Error(String(data?.error || "Falha ao salvar a integração."));
  return data as { success: boolean; provider: string; project: string; stored: string[]; note: string };
}

export async function listProjectIntegrations(project: string) {
  const { data, error } = await supabase.functions.invoke("command-center", {
    body: { action: "integration-list", project },
  });
  if (error) throw new Error("Não foi possível consultar as integrações deste projeto.");
  if (!data || data.error) throw new Error(String(data?.error || "Falha ao consultar integrações."));
  return data as { integrations: Array<{ provider: string; project: string; configured: boolean; updatedAt: string; fields: string[] }> };
}
