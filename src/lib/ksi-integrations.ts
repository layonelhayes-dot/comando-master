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
  missingFields: string[];
};

function capture(message: string, patterns: RegExp[]): { value: string; match: string } | null {
  for (const pattern of patterns) {
    const match = message.match(pattern);
    if (match?.[1]) return { value: match[1].trim(), match: match[0] };
  }
  return null;
}

const credentialLine = /^\s*(?:(?:VITE_|NEXT_PUBLIC_)?SUPABASE[_\s-]*(?:URL|PUBLISHABLE[_\s-]*KEY|SECRET[_\s-]*KEY|ACCESS[_\s-]*TOKEN)|PROJECT[_\s-]*URL|URL[_\s-]*DO[_\s-]*PROJETO|PUBLISHABLE[_\s-]*KEY|ANON[_\s-]*KEY|PUBLIC[_\s-]*KEY|SECRET[_\s-]*KEY|SERVICE[_\s-]*ROLE(?:[_\s-]*KEY)?|CHAVE\s+P[UÚ]BLICA|CHAVE\s+PUBLICA|CHAVE\s+SECRETA|TOKEN\s+DE\s+GERENCIAMENTO|MANAGEMENT[_\s-]*TOKEN|PERSONAL[_\s-]*ACCESS[_\s-]*TOKEN)\s*[:=].*$/i;

/** Detects and redacts labeled Supabase credentials before constructing any model context. */
export function extractSupabaseCredentials(message: string): ParsedIntegrationMessage | null {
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
  } catch { /* The line remains redacted; validation is reported below. */ }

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

/** Checks a stored project connection without returning its credentials to the client. */
export async function testProjectSupabaseIntegration(project: string) {
  const { data, error } = await supabase.functions.invoke("command-center", {
    body: { action: "integration-test", project },
  });
  if (error) throw new Error("Não foi possível testar a integração Supabase.");
  if (!data || data.error) throw new Error(String(data?.error || "Falha ao testar a integração."));
  return data as { success: boolean; project: string; provider: string; status: number; message: string };
}
