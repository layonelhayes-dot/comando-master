import { createClient } from "npm:@supabase/supabase-js@2";
import { PhantomPersistence } from "../_shared/ks-p-persistence.ts";
import {
  createPhantomEvidenceObjectPath,
  phantomEvidenceSha256,
  validatePhantomEvidenceObjectPath,
  validatePhantomEvidenceStoredSize,
  validatePhantomEvidenceUploadDescriptor,
  verifyPhantomEvidenceBytes,
} from "../../../src/lib/specialists/ks-p-evidence-storage.ts";

const BUCKET = Deno.env.get("KS_P_EVIDENCE_BUCKET") || "ks-p-evidence";
const MAX_BODY_BYTES = 16 * 1024;
const corsOrigins = new Set((Deno.env.get("KS_P_ALLOWED_ORIGINS") || "").split(",").map((v) => v.trim()).filter(Boolean));

function headersFor(origin: string | null): HeadersInit {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "Vary": "Origin",
  };
  if (origin && corsOrigins.has(origin)) {
    headers["Access-Control-Allow-Origin"] = origin;
    headers["Access-Control-Allow-Headers"] = "authorization, apikey, x-client-info, content-type";
    headers["Access-Control-Allow-Methods"] = "POST, OPTIONS";
  }
  return headers;
}

function json(data: unknown, status = 200, origin: string | null = null): Response {
  return new Response(JSON.stringify(data), { status, headers: headersFor(origin) });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

async function readBody(req: Request): Promise<Record<string, unknown>> {
  if (!(req.headers.get("Content-Type") || "").toLowerCase().startsWith("application/json") || !req.body) {
    throw new Error("invalid_request");
  }
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BODY_BYTES) { await reader.cancel(); throw new Error("request_too_large"); }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  const parsed: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  if (!isRecord(parsed)) throw new Error("invalid_request");
  return parsed;
}

function uuid(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("Origin");
  if (origin && !corsOrigins.has(origin)) return json({ error: "Origem não permitida." }, 403, null);
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: headersFor(origin) });
  if (req.method !== "POST") return json({ error: "Método não permitido." }, 405, origin);

  const tokenHeader = req.headers.get("Authorization") || "";
  const token = tokenHeader.startsWith("Bearer ") ? tokenHeader.slice(7) : "";
  if (!token) return json({ error: "Sessão obrigatória." }, 401, origin);

  const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
  const publishableKey = Deno.env.get("SUPABASE_PUBLISHABLE_KEY") || Deno.env.get("SUPABASE_ANON_KEY") || "";
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  if (!supabaseUrl || !publishableKey || !serviceRoleKey) {
    return json({ error: "Armazenamento de evidências não configurado no servidor." }, 503, origin);
  }

  const authClient = createClient(supabaseUrl, publishableKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: { user }, error: authError } = await authClient.auth.getUser(token);
  if (authError || !user?.id) return json({ error: "Sessão inválida ou expirada." }, 401, origin);

  const userClient = createClient(supabaseUrl, publishableKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const persistence = new PhantomPersistence(userClient);
  const storageAdmin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  let body: Record<string, unknown>;
  try { body = await readBody(req); }
  catch { return json({ error: "Corpo JSON inválido ou excede 16 KiB." }, 400, origin); }

  try {
    const tenantId = String(body.tenantId || "").toLowerCase();
    const caseId = String(body.caseId || "").toLowerCase();
    if (!uuid(tenantId) || !uuid(caseId)) return json({ error: "Tenant ou caso inválido." }, 400, origin);

    // This user-scoped read enforces active tenant membership before privileged Storage access.
    const bundle = await persistence.getCaseBundle({ tenantId, caseId });
    const action = body.action;

    if (action === "create-upload") {
      const descriptor = validatePhantomEvidenceUploadDescriptor(body.file);
      const path = createPhantomEvidenceObjectPath(tenantId, caseId, descriptor);
      const { data, error } = await storageAdmin.storage.from(BUCKET).createSignedUploadUrl(path, { upsert: false });
      if (error || !data?.token || !data?.signedUrl) throw new Error("signed_upload_unavailable");
      return json({
        path,
        token: data.token,
        signedUrl: data.signedUrl,
        expiresInSeconds: 7200,
        maxBytes: 50 * 1024 * 1024,
        upsert: false,
      }, 200, origin);
    }

    if (action === "finalize-upload") {
      const path = body.path;
      if (!validatePhantomEvidenceObjectPath(path, tenantId, caseId)) return json({ error: "Caminho de objeto inválido." }, 400, origin);
      const contentType = body.contentType;
      // Check trusted Storage metadata before allocating the object in memory.
      // The private bucket also enforces the same 50 MiB limit at upload time.
      const { data: objectInfo, error: infoError } = await storageAdmin.storage.from(BUCKET).info(path);
      if (infoError || !objectInfo) return json({ error: "Objeto enviado não encontrado." }, 404, origin);
      let storedSize: number;
      try {
        storedSize = validatePhantomEvidenceStoredSize(objectInfo.size);
      } catch {
        return json({ error: "O arquivo armazenado excede o limite permitido ou possui metadados inválidos." }, 413, origin);
      }
      const descriptor = validatePhantomEvidenceUploadDescriptor({
        fileName: path.split("/").pop(),
        contentType,
        sizeBytes: storedSize,
      });
      const { data: object, error: downloadError } = await storageAdmin.storage.from(BUCKET).download(path);
      if (downloadError || !object) return json({ error: "Objeto enviado não encontrado." }, 404, origin);
      const bytes = new Uint8Array(await object.arrayBuffer());
      if (bytes.byteLength !== storedSize) {
        return json({ error: "O tamanho do objeto mudou durante a verificação." }, 409, origin);
      }
      verifyPhantomEvidenceBytes(bytes, descriptor.contentType);
      const digest = await phantomEvidenceSha256(bytes);
      const evidenceRef = `vault://${BUCKET}/${path}`;
      const recordedAt = new Date().toISOString();
      const result = await persistence.appendEvidence({
        tenantId,
        caseId,
        event: {
          eventId: crypto.randomUUID(),
          action: "hashed",
          evidenceRef,
          evidenceSha256: digest,
          recordedAt,
        },
        idempotencyKey: String(body.idempotencyKey || ""),
      });
      return json({ ...result, evidenceRef, sha256: digest, sizeBytes: bytes.byteLength, contentType: descriptor.contentType }, 200, origin);
    }

    if (action === "create-download") {
      const path = body.path;
      if (!validatePhantomEvidenceObjectPath(path, tenantId, caseId)) return json({ error: "Caminho de objeto inválido." }, 400, origin);
      const value = bundle as Record<string, unknown>;
      const events = Array.isArray(value.evidenceEvents) ? value.evidenceEvents : [];
      const evidenceRef = `vault://${BUCKET}/${path}`;
      const registered = events.some((event) => isRecord(event) && event.evidenceRef === evidenceRef);
      if (!registered) return json({ error: "Evidência não está registrada neste caso." }, 404, origin);
      const { data, error } = await storageAdmin.storage.from(BUCKET).createSignedUrl(path, 60, { download: true });
      if (error || !data?.signedUrl) throw new Error("signed_download_unavailable");
      return json({ signedUrl: data.signedUrl, expiresInSeconds: 60 }, 200, origin);
    }

    return json({ error: "Ação de armazenamento desconhecida." }, 400, origin);
  } catch (error) {
    console.error("[ks-p-evidence-storage] operation failed", body.action);
    const message = error instanceof Error && error.message === "invalid_request"
      ? "Requisição inválida."
      : "A operação de armazenamento de evidências não pôde ser concluída.";
    return json({ error: message }, 503, origin);
  }
});
