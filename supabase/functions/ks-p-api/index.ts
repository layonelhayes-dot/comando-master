import { createClient } from "npm:@supabase/supabase-js@2";
import { PhantomPersistence, type PhantomEvidenceAppend } from "../_shared/ks-p-persistence.ts";
import { validatePhantomAuthorization, type PhantomAuthorization } from "../../../src/lib/specialists/ks-p.ts";
import { verifySignedPhantomAuthorization } from "../../../src/lib/specialists/ks-p-authorization.ts";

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

function defaultKeyFromJsonEnv(name: string): string {
  const raw = Deno.env.get(name) ?? "";
  if (!raw) return "";
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return "";
    const value = (parsed as Record<string, unknown>).default;
    return typeof value === "string" ? value : "";
  } catch {
    return "";
  }
}

function getPublishableKey(): string {
  return defaultKeyFromJsonEnv("SUPABASE_PUBLISHABLE_KEYS")
    || Deno.env.get("SUPABASE_ANON_KEY")
    || Deno.env.get("SUPABASE_PUBLISHABLE_KEY")
    || "";
}

function getServerSecret(): { key: string; legacy: boolean } {
  const secret = defaultKeyFromJsonEnv("SUPABASE_SECRET_KEYS");
  if (secret) return { key: secret, legacy: false };
  const legacy = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  return { key: legacy, legacy: !!legacy };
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
  const publishableKey = getPublishableKey();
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
        if (!isRecord(body.envelope) || !isRecord(body.signature)) {
          return json({ error: "Envelope e assinatura digital são obrigatórios." }, 400);
        }

        const signature = body.signature;
        const signerKeyFingerprint = String(body.signerKeyFingerprint ?? signature.keyId ?? "");
        if (signature.algorithm !== "ECDSA-P256-SHA256"
          || typeof signature.keyId !== "string" || signature.keyId !== signerKeyFingerprint
          || typeof signature.value !== "string") {
          return json({ error: "Metadados da assinatura não correspondem à chave informada." }, 400);
        }

        const serverSecret = getServerSecret();
        if (!serverSecret.key) {
          return json({ error: "Verificador Phantom não configurado no servidor; autorização não registrada." }, 503);
        }

        const tenantId = String(body.tenantId ?? "").toLowerCase();
        const caseId = String(body.caseId ?? "").toLowerCase();
        const trustedKey = await persistence.getTrustedSignerKey({ tenantId, keyFingerprint: signerKeyFingerprint });
        const signedPackage = {
          version: 1,
          authorization: body.envelope as unknown as PhantomAuthorization,
          signature: {
            algorithm: "ECDSA-P256-SHA256" as const,
            keyId: signerKeyFingerprint,
            value: signature.value,
          },
        };
        const verification = await verifySignedPhantomAuthorization(signedPackage, trustedKey.publicJwk);
        if (!verification.valid || !verification.authorization) {
          return json({ error: "Assinatura da autorização não foi validada.", details: verification.errors }, 400);
        }

        const stored = await persistence.registerAuthorization({
          tenantId,
          caseId,
          envelope: verification.authorization,
          signerKeyFingerprint,
          signature: signature.value,
          idempotencyKey: String(body.idempotencyKey ?? ""),
        });
        if (stored.verificationStatus === "verified") {
          return json({ ...stored, verificationStatus: "verified", idempotentReplay: true });
        }

        const verificationReceipt = {
          verifierVersion: "ks-p-edge-v1",
          algorithm: "ECDSA-P256-SHA256",
          keyFingerprint: signerKeyFingerprint,
          authorizationId: verification.authorization.id,
          tenantId,
          caseId,
          // Bind the verifier receipt to the exact envelope and signature digests
          // returned by the database after the user-scoped insert.
          authorizationSha256: stored.envelopeSha256,
          signatureSha256: stored.signatureSha256,
          verified: true,
        };

        // This privileged client is server-only and is used only to finalize a
        // signature that this Edge Function has just verified against the
        // separately stored trusted public key. Never expose this key to clients.
        const rpcArgs = {
          p_tenant_id: tenantId,
          p_authorization_row_id: stored.id,
          p_signer_key_fingerprint: signerKeyFingerprint,
          p_verification_receipt: verificationReceipt,
        };
        let verificationResult: unknown = null;
        let verificationError: string | null = null;

        if (serverSecret.legacy) {
          const verifierClient = createClient(supabaseUrl, serverSecret.key, {
            auth: { persistSession: false, autoRefreshToken: false },
          });
          const result = await verifierClient.schema("ksi_api").rpc("ks_p_mark_authorization_verified", rpcArgs);
          verificationResult = result.data;
          verificationError = result.error?.message ?? null;
        } else {
          // New Supabase secret keys are API keys, not JWTs. Send them only
          // through apikey; do not place them in Authorization: Bearer.
          const response = await fetch(
            `${supabaseUrl.endsWith("/") ? supabaseUrl.slice(0, -1) : supabaseUrl}/rest/v1/rpc/ks_p_mark_authorization_verified`,
            {
              method: "POST",
              headers: {
                apikey: serverSecret.key,
                "Content-Type": "application/json",
                "Content-Profile": "ksi_api",
                "Accept-Profile": "ksi_api",
              },
              body: JSON.stringify(rpcArgs),
            },
          );
          const responseText = await response.text();
          if (response.ok) {
            try { verificationResult = responseText ? JSON.parse(responseText) : null; }
            catch { verificationError = "invalid_verifier_response"; }
          } else {
            verificationError = `verifier_http_${response.status}`;
          }
        }

        if (verificationError || !verificationResult) {
          console.error("[ks-p-api] verified authorization could not be finalized", action);
          return json({
            error: "Assinatura válida, mas o registro permanece pendente de confirmação no banco.",
            verificationStatus: "pending",
          }, 503);
        }

        return json({ ...stored, verificationStatus: "verified", verificationReceipt: verificationResult });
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

      case "enqueue-lab-run": {
        if (!isRecord(body.job) || !isRecord(body.job.resourceLimits) || !isRecord(body.job.networkPolicy)) {
          return json({ error: "Definição do laboratório inválida." }, 400);
        }
        return json(await persistence.enqueueLabRun({
          tenantId: String(body.tenantId ?? ""),
          caseId: String(body.caseId ?? ""),
          authorizationRowId: String(body.authorizationRowId ?? ""),
          job: body.job as unknown as Parameters<typeof persistence.enqueueLabRun>[0]["job"],
          idempotencyKey: String(body.idempotencyKey ?? ""),
        }));
      }

      case "cancel-lab-run":
        return json(await persistence.cancelLabRun({
          tenantId: String(body.tenantId ?? ""),
          runId: String(body.runId ?? ""),
        }));

      case "append-detection-event": {
        if (!isRecord(body.event)) return json({ error: "Evento de detecção inválido." }, 400);
        return json(await persistence.appendDetectionEvent({
          tenantId: String(body.tenantId ?? ""),
          caseId: String(body.caseId ?? ""),
          authorizationRowId: String(body.authorizationRowId ?? ""),
          event: body.event as unknown as Parameters<typeof persistence.appendDetectionEvent>[0]["event"],
          idempotencyKey: String(body.idempotencyKey ?? ""),
        }));
      }

      case "request-response-approval": {
        if (!isRecord(body.scopeSnapshot)) return json({ error: "Escopo da aprovação inválido." }, 400);
        return json(await persistence.requestResponseApproval({
          tenantId: String(body.tenantId ?? ""),
          caseId: String(body.caseId ?? ""),
          scopeSnapshot: body.scopeSnapshot,
          expiresAt: String(body.expiresAt ?? ""),
          idempotencyKey: String(body.idempotencyKey ?? ""),
        }));
      }

      case "decide-response-approval":
        if (body.decision !== "approved" && body.decision !== "rejected") {
          return json({ error: "Decisão de aprovação inválida." }, 400);
        }
        return json(await persistence.decideResponseApproval({
          tenantId: String(body.tenantId ?? ""),
          approvalId: String(body.approvalId ?? ""),
          decision: body.decision,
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
