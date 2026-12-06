export class RequestValidationError extends Error {
  constructor(message: string, readonly status: 400 | 413 | 415) {
    super(message);
    this.name = "RequestValidationError";
  }
}

/**
 * Reads a bounded JSON request without trusting Content-Length.
 * Prevents oversized bodies from being fully buffered by req.json().
 */
export async function parseJsonRequest(
  request: Request,
  maxBytes = 64 * 1024,
): Promise<Record<string, unknown>> {
  const contentType = request.headers.get("content-type") ?? "";
  if (!/^application\/json(?:\s*;|$)/i.test(contentType)) {
    throw new RequestValidationError("Envie uma solicitação JSON válida.", 415);
  }

  const declaredLength = request.headers.get("content-length");
  if (declaredLength !== null) {
    const length = Number(declaredLength);
    if (!Number.isFinite(length) || length < 0) {
      throw new RequestValidationError("Tamanho da solicitação inválido.", 400);
    }
    if (length > maxBytes) {
      throw new RequestValidationError("Solicitação excede o limite permitido.", 413);
    }
  }

  if (!request.body) throw new RequestValidationError("Corpo da solicitação ausente.", 400);

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => undefined);
        throw new RequestValidationError("Solicitação excede o limite de 64 KB.", 413);
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    throw new RequestValidationError("O corpo da solicitação contém JSON inválido.", 400);
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new RequestValidationError("O corpo JSON deve ser um objeto.", 400);
  }
  return parsed as Record<string, unknown>;
}

/** Redacts common provider tokens and bearer credentials before logs enter model context. */
export function redactLogSecrets(value: string): string {
  return value
    .replace(/github_pat_[A-Za-z0-9_]{20,}/g, "[REDACTED_GITHUB_TOKEN]")
    .replace(/gh[pousr]_[A-Za-z0-9]{20,}/g, "[REDACTED_GITHUB_TOKEN]")
    .replace(/sb_secret_[A-Za-z0-9_-]{16,}/g, "[REDACTED_SUPABASE_SECRET]")
    .replace(/sb_publishable_[A-Za-z0-9_-]{16,}/g, "[REDACTED_SUPABASE_PUBLIC_KEY]")
    .replace(/sbp_[A-Za-z0-9_-]{16,}/g, "[REDACTED_SUPABASE_TOKEN]")
    .replace(/sk-[A-Za-z0-9_-]{20,}/g, "[REDACTED_OPENAI_KEY]")
    .replace(/AIza[0-9A-Za-z_-]{30,}/g, "[REDACTED_GOOGLE_API_KEY]")
    .replace(/re_[A-Za-z0-9_-]{20,}/g, "[REDACTED_RESEND_KEY]")
    .replace(/tvly-[A-Za-z0-9_-]{20,}/g, "[REDACTED_TAVILY_KEY]")
    .replace(/vercel_[A-Za-z0-9_-]{20,}/g, "[REDACTED_VERCEL_TOKEN]")
    .replace(/rnd_[A-Za-z0-9_-]{20,}/g, "[REDACTED_RENDER_TOKEN]")\n    .replace(/BROWSERLESS_API_KEY\\s*[:=]\\s*[^\\s]{20,}/gi, "BROWSERLESS_API_KEY=[REDACTED]")\n    .replace(/BROWSERLESS_API_KEY\\s*[:=]\\s*[^\\s]{20,}/gi, "BROWSERLESS_API_KEY=[REDACTED]")
    .replace(/(["']?(?:OPENAI_API_KEY|GEMINI_API_KEY|GOOGLE_AI_API_KEY|GITHUB_TOKEN|GITHUB_PAT|COMMAND_CENTER_GITHUB_TOKEN|TAVILY_API_KEY|VERCEL_TOKEN|RENDER_API_KEY|RESEND_API_KEY|SUPABASE_SECRET_KEY|SUPABASE_SERVICE_ROLE_KEY|SUPABASE_ACCESS_TOKEN|SERVICE_ROLE_KEY|KSI_INTEGRATION_ENCRYPTION_KEY)["']?\s*[:=]\s*["']?)[A-Za-z0-9._~+/-]{20,}["']?/gi, "$1[REDACTED_PROVIDER_SECRET]")
    .replace(/Bearer\s+[A-Za-z0-9._~+/-]{20,}/gi, "Bearer [REDACTED]")
    .replace(/eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g, "[REDACTED_JWT]");
}
