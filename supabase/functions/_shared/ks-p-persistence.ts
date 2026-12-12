/**
 * Server-only KS-P persistence adapter.
 *
 * Import this module only from trusted Edge Functions or backend workers.
 * Never construct the client with a service-role key in a browser or mobile app.
 */
import type { PhantomEvidenceInput, PhantomEvidenceChain } from "../../../src/lib/specialists/ks-p-evidence.ts";
import type { PhantomAuthorization } from "../../../src/lib/specialists/ks-p.ts";

export type PhantomCaseStatus = "open" | "investigating" | "contained" | "recovering" | "closed" | "archived";
export type PhantomCase = Readonly<{
  id: string;
  tenantId: string;
  createdBy: string;
  title: string;
  status: PhantomCaseStatus;
  createdAt: string;
  updatedAt: string;
}>;
export type PhantomPersistedAuthorization = Readonly<{
  id: string;
  caseId: string;
  tenantId: string;
  envelope: PhantomAuthorization;
  signerKeyFingerprint: string;
  issuedAt: string;
  expiresAt: string;
  revokedAt: string | null;
}>;
export type PhantomEvidenceAppend = Readonly<{
  caseId: string;
  event: PhantomEvidenceInput;
  idempotencyKey: string;
}>;
export type PhantomEvidenceAppendResult = Readonly<{
  sequence: number;
  eventHash: string;
  duplicate: boolean;
}>;

type PhantomRpcClient = Readonly<{
  schema: (name: string) => Readonly<{
    rpc: (name: string, args: Record<string, unknown>) => Promise<{ data: unknown; error: { message?: string } | null }>;
  }>;
}>;

const SAFE_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{2,127}$/;
const IDEMPOTENCY = /^[A-Za-z0-9:_-]{16,128}$/;
const SHA256 = /^[a-f0-9]{64}$/;

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Resposta de persistência inválida.");
  return value as Record<string, unknown>;
}
function safeId(value: unknown, label: string): string {
  if (typeof value !== "string" || !SAFE_ID.test(value)) throw new Error(`${label} inválido.`);
  return value;
}
function unwrap<T>(data: unknown, error: { message?: string } | null, label: string): T {
  if (error) throw new Error(`${label}: ${error.message ?? "falha desconhecida"}`);
  if (data === null || data === undefined) throw new Error(`${label}: nenhuma resposta do banco.`);
  return data as T;
}

/** Requires a service-role client created inside a trusted server runtime only. */
export class PhantomPersistence {
  constructor(private readonly client: PhantomRpcClient) {}

  async createCase(input: { actorId: string; title: string; idempotencyKey: string }): Promise<PhantomCase> {
    const actorId = safeId(input.actorId, "Ator");
    if (typeof input.title !== "string" || input.title.trim().length < 3 || input.title.length > 180) {
      throw new Error("Título do caso deve conter entre 3 e 180 caracteres.");
    }
    if (!IDEMPOTENCY.test(input.idempotencyKey)) throw new Error("Chave de idempotência inválida.");
    const { data, error } = await this.client.schema("ksi_private").rpc("ks_p_create_case", {
      p_actor_id: actorId, p_title: input.title.trim(), p_idempotency_key: input.idempotencyKey,
    });
    const value = record(unwrap<unknown>(data, error, "Não foi possível criar o caso"));
    return value as unknown as PhantomCase;
  }

  async registerAuthorization(input: {
    actorId: string; caseId: string; envelope: PhantomAuthorization;
    signerKeyFingerprint: string; signature: string; idempotencyKey: string;
  }): Promise<PhantomPersistedAuthorization> {
    const actorId = safeId(input.actorId, "Ator");
    const caseId = safeId(input.caseId, "Caso");
    if (!SHA256.test(input.signerKeyFingerprint)) throw new Error("Fingerprint da chave do signatário inválido.");
    if (typeof input.signature !== "string" || input.signature.length < 32 || input.signature.length > 2048) {
      throw new Error("Assinatura da autorização inválida.");
    }
    if (!IDEMPOTENCY.test(input.idempotencyKey)) throw new Error("Chave de idempotência inválida.");
    const { data, error } = await this.client.schema("ksi_private").rpc("ks_p_register_authorization", {
      p_actor_id: actorId, p_case_id: caseId, p_envelope: input.envelope,
      p_signer_key_fingerprint: input.signerKeyFingerprint, p_signature: input.signature,
      p_idempotency_key: input.idempotencyKey,
    });
    return record(unwrap<unknown>(data, error, "Não foi possível registrar a autorização")) as unknown as PhantomPersistedAuthorization;
  }

  async appendEvidence(input: PhantomEvidenceAppend): Promise<PhantomEvidenceAppendResult> {
    safeId(input.caseId, "Caso");
    safeId(input.event.eventId, "Evento");
    safeId(input.event.actorId, "Ator");
    if (!SHA256.test(input.event.evidenceSha256)) throw new Error("Hash de evidência inválido.");
    if (!IDEMPOTENCY.test(input.idempotencyKey)) throw new Error("Chave de idempotência inválida.");
    const { data, error } = await this.client.schema("ksi_private").rpc("ks_p_append_evidence_event", {
      p_case_id: input.caseId, p_event: input.event, p_idempotency_key: input.idempotencyKey,
    });
    const value = record(unwrap<unknown>(data, error, "Não foi possível anexar evidência"));
    if (!Number.isSafeInteger(value.sequence) || typeof value.event_hash !== "string" || !SHA256.test(value.event_hash)) {
      throw new Error("O banco retornou um recibo de evidência inválido.");
    }
    return { sequence: value.sequence as number, eventHash: value.event_hash, duplicate: value.duplicate === true };
  }

  async getCaseBundle(input: { actorId: string; caseId: string }): Promise<unknown> {
    const actorId = safeId(input.actorId, "Ator");
    const caseId = safeId(input.caseId, "Caso");
    const { data, error } = await this.client.schema("ksi_private").rpc("ks_p_get_case_bundle", {
      p_actor_id: actorId, p_case_id: caseId,
    });
    return unwrap<unknown>(data, error, "Não foi possível carregar o caso");
  }
}
