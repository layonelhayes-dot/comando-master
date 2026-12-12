import { createClient } from "npm:@supabase/supabase-js@2";
import { PhantomPersistence, type PhantomEvidenceAppend } from "../_shared/ks-p-persistence.ts";
import { validatePhantomAuthorization, type PhantomAuthorization } from "../../../src/lib/specialists/ks-p.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, x-client-info, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
    },
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

async function readBody(req: Request): Promise<Record<string, unknown>> {
  const contentType = req.headers.get("Content-Type") ?? "";
  if (!contentType.toLowerCase().startsWith("application/json")) throw new Error("invalid_content_type");
  if (!req.body) throw new Error("invalid_request_body");

  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    totalBytes += value.byteLength;
    if (totalBytes > 64 * 1024) {
      await reader.cancel();
      throw new Error("request_too_large");
    }
    chunks.push(value);
  }

  const bytes = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    throw new Error("invalid_json");
  }
  if (!isRecord(parsed)) throw new Error("invalid_request_body");
  return parsed;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Método não permitido." }, 405);

  const authorization = req.headers.get("Authorization") ?? "";
  const token = authorization.startsWith("Bearer ") ? authorization.slice(7) : "";
  if (!token) return json({ error: "Sessão obrigatória." }, 401);

  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const publishableKey = Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY") ?? "";
  if (!supabaseUrl || !publishableKey) return json({ error: "A API Phantom não está configurada no servidor." }, 503);

  const authClient = createClient(supabaseUrl, publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: { user }, error: authError } = await authClient.auth.getUser(token);
  if (authError || !user?.id) return json({ error: "Sessão inválida ou expirada." }, 401);

  // All RPC calls use the caller's verified JWT. No service-role key is used here.
  const scopedClient = createClient(supabaseUrl, publishableKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const persistence = new PhantomPersistence(scopedClient);

  let body: Record<string, unknown>;
  try {
    body = await readBody(req);
  } catch (error) {
    const reason = error instanceof Error ? error.message : "";
    return json({ error: reason === "request_too_large" ? "Requisição excede o limite." : "Corpo JSON inválido." }, 400);
  }

  const action = body.action;
  try {
    switch (action) {
      case "create-tenant":
        return json(await persistence.createTenant({
          name: String(body.name ?? ""),
          idempotencyKey: String(body.idempotencyKey ?? ""),
        }));

      case "register-trusted-signer-key":
        if (!isRecord(body.publicJwk)) return json({ error: "Chave pública JWK inválida." }, 400);
        return json(await persistence.registerTrustedSignerKey({
          tenantId: String(body.tenantId ?? ""),
          publicJwk: body.publicJwk,
        }));

      case "create-case":
        return json(await persistence.createCase({
          tenantId: String(body.tenantId ?? ""),
          title: String(body.title ?? ""),
          idempotencyKey: String(body.idempotencyKey ?? ""),
        }));

      case "register-authorization": {
        const validation = validatePhantomAuthorization(body.envelope);
        if (!validation.valid) return json({ error: "Autorização estruturalmente inválida.", details: validation.errors }, 400);
        if (!isRecord(body.envelope)) return json({ error: "Envelope de autorização inválido." }, 400);
        return json(await persistence.registerAuthorization({
          tenantId: String(body.tenantId ?? ""),
          caseId: String(body.caseId ?? ""),
          envelope: body.envelope as unknown as PhantomAuthorization,
          signerKeyFingerprint: String(body.signerKeyFingerprint ?? ""),
          signature: String(body.signature ?? ""),
          idempotencyKey: String(body.idempotencyKey ?? ""),
        }));
      }

      case "append-evidence": {
        if (!isRecord(body.event)) return json({ error: "Evento de evidência inválido." }, 400);
        const input: PhantomEvidenceAppend = {
          tenantId: String(body.tenantId ?? ""),
          caseId: String(body.caseId ?? ""),
          event: body.event as unknown as PhantomEvidenceAppend["event"],
          idempotencyKey: String(body.idempotencyKey ?? ""),
        };
        return json(await persistence.appendEvidence(input));
      }

      case "get-case-bundle":
        return json(await persistence.getCaseBundle({
          tenantId: String(body.tenantId ?? ""),
          caseId: String(body.caseId ?? ""),
        }));

      default:
        return json({ error: "Ação Phantom desconhecida." }, 400);
    }
  } catch (error) {
    // Avoid returning SQL details, authorization internals or request payloads.
    console.error("[ks-p-api] persistence operation failed", action);
    return json({ error: "A operação Phantom não pôde ser concluída. Verifique a configuração e as permissões." }, 503);
  }
});
