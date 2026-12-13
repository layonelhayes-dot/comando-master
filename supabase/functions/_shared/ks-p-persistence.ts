/**
 * KS-P persistence contract for trusted, authenticated server runtimes.
 *
 * Use a Supabase client carrying the verified user's access JWT (publishable/anon
 * key plus Authorization bearer token). Do not use a browser/mobile client and
 * never pass a service-role key here. ksi_api exposes narrow RPCs only; tables
 * remain in the non-exposed ksi_private schema.
 */
import type { PhantomEvidenceInput } from "../../../src/lib/specialists/ks-p-evidence.ts";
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
  envelopeSha256: string;
  signatureSha256: string;
  issuedAt: string;
  expiresAt: string;
  revokedAt: string | null;
  verificationStatus: "pending" | "verified" | "rejected";
}>;
export type PhantomEvidenceAppend = Readonly<{
  tenantId: string;
  caseId: string;
  event: Omit<PhantomEvidenceInput, "actorId">;
  idempotencyKey: string;
}>;
export type PhantomEvidenceAppendResult = Readonly<{
  sequence: number;
  eventHash: string;
  duplicate: boolean;
}>;

type PhantomRpcClient = Readonly<{
  schema: (name: string) => Readonly<{
    rpc: (name: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message?: string } | null }>;
  }>;
}>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SAFE_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{2,127}$/;
const IDEMPOTENCY = /^[A-Za-z0-9:_-]{16,128}$/;
const SHA256 = /^[a-f0-9]{64}$/;

function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Resposta de persistência inválida.");
  return value as Record<string, unknown>;
}
function uuid(value: unknown, label: string): string {
  if (typeof value !== "string" || !UUID.test(value)) throw new Error(`${label} inválido.`);
  return value.toLowerCase();
}
function unwrap<T>(data: unknown, error: { message?: string } | null, label: string): T {
  if (error) throw new Error(`${label}: ${error.message ?? "falha desconhecida"}`);
  if (data === null || data === undefined) throw new Error(`${label}: nenhuma resposta do banco.`);
  return data as T;
}
function idempotency(value: unknown): string {
  if (typeof value !== "string" || !IDEMPOTENCY.test(value)) throw new Error("Chave de idempotência inválida.");
  return value;
}

function publicP256Jwk(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Chave pública JWK inválida.");
  }
  const jwk = value as Record<string, unknown>;
  const allowedFields = new Set(["kty", "crv", "x", "y", "alg", "use", "ext", "key_ops"]);
  if (Object.keys(jwk).some((field) => !allowedFields.has(field))
    || jwk.kty !== "EC" || jwk.crv !== "P-256"
    || typeof jwk.x !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(jwk.x)
    || typeof jwk.y !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(jwk.y)
    || (jwk.alg !== undefined && jwk.alg !== "ES256")
    || (jwk.use !== undefined && jwk.use !== "sig")
    || (jwk.ext !== undefined && jwk.ext !== true)
    || (jwk.key_ops !== undefined && (!Array.isArray(jwk.key_ops)
      || jwk.key_ops.length !== 1 || jwk.key_ops[0] !== "verify"))) {
    throw new Error("Informe uma chave pública ECDSA P-256 JWK válida, sem material privado.");
  }
  return jwk;
}

/** Client must carry a verified user JWT; the database derives actor identity from auth.uid(). */
export class PhantomPersistence {
  constructor(private readonly client: PhantomRpcClient) {}

  async createTenant(input: { name: string; idempotencyKey: string }): Promise<unknown> {
    if (typeof input.name !== "string" || input.name.trim().length < 2 || input.name.length > 120) {
      throw new Error("Nome do tenant deve conter entre 2 e 120 caracteres.");
    }
    const key = idempotency(input.idempotencyKey);
    const { data, error } = await this.client.schema("ksi_api").rpc("ks_p_create_tenant", {
      p_name: input.name.trim(), p_idempotency_key: key,
    });
    return record(unwrap<unknown>(data, error, "Não foi possível criar o tenant"));
  }

  async registerTrustedSignerKey(input: { tenantId: string; publicJwk: Record<string, unknown> }): Promise<unknown> {
    const tenantId = uuid(input.tenantId, "Tenant");
    const jwk = publicP256Jwk(input.publicJwk);
    const { data, error } = await this.client.schema("ksi_api").rpc("ks_p_register_trusted_signer_key", {
      p_tenant_id: tenantId, p_public_jwk: input.publicJwk,
    });
    return record(unwrap<unknown>(data, error, "Não foi possível registrar a chave confiável"));
  }

  async getTrustedSignerKey(input: { tenantId: string; keyFingerprint: string }): Promise<{ publicJwk: JsonWebKey; keyFingerprint: string }> {
    const tenantId = uuid(input.tenantId, "Tenant");
    if (!SHA256.test(input.keyFingerprint)) throw new Error("Fingerprint da chave do signatário inválido.");
    const { data, error } = await this.client.schema("ksi_api").rpc("ks_p_get_trusted_signer_key", {
      p_tenant_id: tenantId, p_key_fingerprint: input.keyFingerprint,
    });
    const value = record(unwrap<unknown>(data, error, "Não foi possível consultar a chave confiável"));
    if (value.keyFingerprint !== input.keyFingerprint || value.status !== "active") {
      throw new Error("A chave confiável não está ativa.");
    }
    return { publicJwk: publicP256Jwk(value.publicJwk) as JsonWebKey, keyFingerprint: input.keyFingerprint };
  }

  async createCase(input: { tenantId: string; title: string; idempotencyKey: string }): Promise<PhantomCase> {
    const tenantId = uuid(input.tenantId, "Tenant");
    if (typeof input.title !== "string" || input.title.trim().length < 3 || input.title.length > 180) {
      throw new Error("Título do caso deve conter entre 3 e 180 caracteres.");
    }
    const key = idempotency(input.idempotencyKey);
    const { data, error } = await this.client.schema("ksi_api").rpc("ks_p_create_case", {
      p_tenant_id: tenantId, p_title: input.title.trim(), p_idempotency_key: key,
    });
    return record(unwrap<unknown>(data, error, "Não foi possível criar o caso")) as unknown as PhantomCase;
  }

  async registerAuthorization(input: {
    tenantId: string; caseId: string; envelope: PhantomAuthorization;
    signerKeyFingerprint: string; signature: string; idempotencyKey: string;
  }): Promise<PhantomPersistedAuthorization> {
    const tenantId = uuid(input.tenantId, "Tenant");
    const caseId = uuid(input.caseId, "Caso");
    if (!SHA256.test(input.signerKeyFingerprint)) throw new Error("Fingerprint da chave do signatário inválido.");
    if (typeof input.signature !== "string" || !/^[A-Za-z0-9+/]{86}==$/.test(input.signature)) {
      throw new Error("Assinatura ECDSA P-256 deve ser Base64 de exatamente 64 bytes.");
    }
    const key = idempotency(input.idempotencyKey);
    const { data, error } = await this.client.schema("ksi_api").rpc("ks_p_register_authorization", {
      p_tenant_id: tenantId, p_case_id: caseId, p_envelope: input.envelope,
      p_signer_key_fingerprint: input.signerKeyFingerprint, p_signature: input.signature,
      p_idempotency_key: key,
    });
    const value = record(unwrap<unknown>(data, error, "Não foi possível registrar a autorização"));
    uuid(value.id, "Identificador da autorização");
    if (value.tenantId !== tenantId || value.caseId !== caseId
      || value.signerKeyFingerprint !== input.signerKeyFingerprint
      || typeof value.envelopeSha256 !== "string" || !SHA256.test(value.envelopeSha256)
      || typeof value.signatureSha256 !== "string" || !SHA256.test(value.signatureSha256)
      || !["pending", "verified"].includes(String(value.verificationStatus))) {
      throw new Error("O banco retornou um registro de autorização inconsistente.");
    }
    if (value.signatureSha256 !== await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input.signature)).then(
      digest => Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join(""),
    )) {
      throw new Error("O hash da assinatura retornado pelo banco não corresponde ao conteúdo enviado.");
    }
    return value as unknown as PhantomPersistedAuthorization;
  }

  async appendEvidence(input: PhantomEvidenceAppend): Promise<PhantomEvidenceAppendResult> {
    const tenantId = uuid(input.tenantId, "Tenant");
    const caseId = uuid(input.caseId, "Caso");
    if (!SAFE_ID.test(input.event.eventId)) throw new Error("Evento inválido.");
    if (!["collected", "hashed", "transferred", "analyzed", "exported", "sealed", "accessed"].includes(input.event.action)) {
      throw new Error("Ação de evidência inválida.");
    }
    if (typeof input.event.evidenceRef !== "string" || input.event.evidenceRef.length < 10 || input.event.evidenceRef.length > 240) {
      throw new Error("Referência de evidência inválida.");
    }
    if (!SHA256.test(input.event.evidenceSha256)) throw new Error("Hash de evidência inválido.");
    if (!Number.isFinite(Date.parse(input.event.recordedAt))) throw new Error("Data do evento inválida.");
    const key = idempotency(input.idempotencyKey);
    const { data, error } = await this.client.schema("ksi_api").rpc("ks_p_append_evidence_event", {
      p_tenant_id: tenantId, p_case_id: caseId, p_event: input.event, p_idempotency_key: key,
    });
    const value = record(unwrap<unknown>(data, error, "Não foi possível anexar evidência"));
    if (!Number.isSafeInteger(value.sequence) || typeof value.event_hash !== "string" || !SHA256.test(value.event_hash)) {
      throw new Error("O banco retornou um recibo de evidência inválido.");
    }
    return { sequence: value.sequence as number, eventHash: value.event_hash, duplicate: value.duplicate === true };
  }

  async getCaseBundle(input: { tenantId: string; caseId: string }): Promise<unknown> {
    const tenantId = uuid(input.tenantId, "Tenant");
    const caseId = uuid(input.caseId, "Caso");
    const { data, error } = await this.client.schema("ksi_api").rpc("ks_p_get_case_bundle", {
      p_tenant_id: tenantId, p_case_id: caseId,
    });
    return unwrap<unknown>(data, error, "Não foi possível carregar o caso");
  }
  async appendDetectionEvent(input: {
    tenantId: string;
    caseId: string;
    authorizationRowId: string;
    event: {
      ruleId: string;
      ruleVersion: string;
      assetId: string;
      severity: "critical" | "high" | "medium" | "low" | "informational";
      confidence: number;
      detectedAt: string;
    };
    idempotencyKey: string;
  }): Promise<unknown> {
    const tenantId = uuid(input.tenantId, "Tenant");
    const caseId = uuid(input.caseId, "Caso");
    const authorizationRowId = uuid(input.authorizationRowId, "Autorização");
    const event = input.event;
    if (!event || !SAFE_ID.test(event.ruleId)
      || typeof event.ruleVersion !== "string" || !/^[A-Za-z0-9][A-Za-z0-9._+-]{0,63}$/.test(event.ruleVersion)
      || !SAFE_ID.test(event.assetId)
      || !["critical", "high", "medium", "low", "informational"].includes(event.severity)
      || !Number.isFinite(event.confidence) || event.confidence < 0 || event.confidence > 1
      || typeof event.detectedAt !== "string" || !Number.isFinite(Date.parse(event.detectedAt))) {
      throw new Error("Evento de detecção inválido.");
    }
    const key = idempotency(input.idempotencyKey);
    const { data, error } = await this.client.schema("ksi_api").rpc("ks_p_append_detection_event", {
      p_tenant_id: tenantId,
      p_case_id: caseId,
      p_authorization_row_id: authorizationRowId,
      p_event: event,
      p_idempotency_key: key,
    });
    const value = record(unwrap<unknown>(data, error, "Não foi possível registrar a detecção"));
    uuid(value.id, "Identificador da detecção");
    if (value.tenantId !== tenantId || value.caseId !== caseId
      || value.authorizationRowId !== authorizationRowId
      || typeof value.signalDigest !== "string" || !SHA256.test(value.signalDigest)
      || typeof value.duplicate !== "boolean") {
      throw new Error("O banco retornou um evento de detecção inconsistente.");
    }
    return value;
  }

  async requestResponseApproval(input: {
    tenantId: string;
    caseId: string;
    scopeSnapshot: Record<string, unknown>;
    expiresAt: string;
    idempotencyKey: string;
  }): Promise<unknown> {
    const tenantId = uuid(input.tenantId, "Tenant");
    const caseId = uuid(input.caseId, "Caso");
    if (!input.scopeSnapshot || typeof input.scopeSnapshot !== "object" || Array.isArray(input.scopeSnapshot)) {
      throw new Error("O escopo da aprovação deve ser um objeto.");
    }
    const snapshot = JSON.stringify(input.scopeSnapshot);
    if (new TextEncoder().encode(snapshot).byteLength > 8192
      || typeof input.scopeSnapshot.operation !== "string" || !SAFE_ID.test(input.scopeSnapshot.operation)
      || typeof input.scopeSnapshot.assetId !== "string" || !SAFE_ID.test(input.scopeSnapshot.assetId)
      || typeof input.scopeSnapshot.authorizationId !== "string" || !SAFE_ID.test(input.scopeSnapshot.authorizationId)) {
      throw new Error("O escopo da aprovação é inválido ou excede 8 KiB.");
    }
    const expiresAt = Date.parse(input.expiresAt);
    if (!Number.isFinite(expiresAt) || expiresAt <= Date.now() || expiresAt > Date.now() + 60 * 60 * 1000) {
      throw new Error("A aprovação deve expirar dentro da próxima hora.");
    }
    const key = idempotency(input.idempotencyKey);
    const { data, error } = await this.client.schema("ksi_api").rpc("ks_p_request_response_approval", {
      p_tenant_id: tenantId,
      p_case_id: caseId,
      p_scope_snapshot: input.scopeSnapshot,
      p_expires_at: input.expiresAt,
      p_idempotency_key: key,
    });
    const value = record(unwrap<unknown>(data, error, "Não foi possível solicitar aprovação"));
    uuid(value.id, "Identificador da aprovação");
    if (value.tenantId !== tenantId || value.caseId !== caseId
      || value.decision !== "pending" || typeof value.actionDigest !== "string"
      || !SHA256.test(value.actionDigest)) {
      throw new Error("O banco retornou uma solicitação de aprovação inconsistente.");
    }
    return value;
  }

  async decideResponseApproval(input: {
    tenantId: string;
    approvalId: string;
    decision: "approved" | "rejected";
  }): Promise<unknown> {
    const tenantId = uuid(input.tenantId, "Tenant");
    const approvalId = uuid(input.approvalId, "Aprovação");
    if (input.decision !== "approved" && input.decision !== "rejected") {
      throw new Error("A decisão deve ser approved ou rejected.");
    }
    const { data, error } = await this.client.schema("ksi_api").rpc("ks_p_decide_response_approval", {
      p_tenant_id: tenantId,
      p_approval_id: approvalId,
      p_decision: input.decision,
    });
    const value = record(unwrap<unknown>(data, error, "Não foi possível decidir a aprovação"));
    if (value.id !== approvalId || value.tenantId !== tenantId || value.decision !== input.decision) {
      throw new Error("O banco retornou uma decisão de aprovação inconsistente.");
    }
    return value;
  }


  async enqueueLabRun(input: {
    tenantId: string; caseId: string; authorizationRowId: string;
    job: {
      profile: "static-analysis" | "web-app-lab" | "api-lab" | "mobile-app-lab" | "network-lab";
      assetId: string; imageDigest: string;
      resourceLimits: { cpuMillicores: number; memoryMiB: number; diskMiB: number; timeoutSeconds: number; maxAttempts: number };
      networkPolicy: { egress: "deny-all"; internetAccess: false; publicDns: false; hostNetwork: false; allowedDestinations: [] };
    };
    idempotencyKey: string;
  }): Promise<unknown> {
    const tenantId = uuid(input.tenantId, "Tenant");
    const caseId = uuid(input.caseId, "Caso");
    const authorizationRowId = uuid(input.authorizationRowId, "Autorização");
    const job = input.job;
    if (!job || !["static-analysis", "web-app-lab", "api-lab", "mobile-app-lab", "network-lab"].includes(job.profile)
      || !SAFE_ID.test(job.assetId) || !/^sha256:[a-f0-9]{64}$/.test(job.imageDigest)) {
      throw new Error("Perfil, ativo ou digest da imagem do laboratório inválido.");
    }
    const limits = job.resourceLimits;
    if (!limits || !Number.isInteger(limits.cpuMillicores) || limits.cpuMillicores < 100 || limits.cpuMillicores > 4000
      || !Number.isInteger(limits.memoryMiB) || limits.memoryMiB < 128 || limits.memoryMiB > 8192
      || !Number.isInteger(limits.diskMiB) || limits.diskMiB < 128 || limits.diskMiB > 16384
      || !Number.isInteger(limits.timeoutSeconds) || limits.timeoutSeconds < 1 || limits.timeoutSeconds > 3600
      || !Number.isInteger(limits.maxAttempts) || limits.maxAttempts < 1 || limits.maxAttempts > 3) {
      throw new Error("Limites de recursos do laboratório inválidos.");
    }
    const network = job.networkPolicy;
    if (!network || network.egress !== "deny-all" || network.internetAccess !== false
      || network.publicDns !== false || network.hostNetwork !== false
      || !Array.isArray(network.allowedDestinations) || network.allowedDestinations.length !== 0) {
      throw new Error("A política de rede deve bloquear toda saída e não permitir destinos.");
    }
    const key = idempotency(input.idempotencyKey);
    const { data, error } = await this.client.schema("ksi_api").rpc("ks_p_enqueue_lab_run", {
      p_tenant_id: tenantId, p_case_id: caseId, p_authorization_row_id: authorizationRowId,
      p_job: job, p_idempotency_key: key,
    });
    const value = record(unwrap<unknown>(data, error, "Não foi possível enfileirar o laboratório"));
    const jobRecord = record(value.job);
    if (jobRecord.tenant_id !== tenantId || jobRecord.case_id !== caseId
      || jobRecord.authorization_id !== authorizationRowId || jobRecord.status !== "queued"
      || typeof value.duplicate !== "boolean") {
      throw new Error("O banco retornou um trabalho de laboratório inconsistente.");
    }
    uuid(jobRecord.id, "Identificador do trabalho");
    return value;
  }

  async cancelLabRun(input: { tenantId: string; runId: string }): Promise<unknown> {
    const tenantId = uuid(input.tenantId, "Tenant");
    const runId = uuid(input.runId, "Trabalho");
    const { data, error } = await this.client.schema("ksi_api").rpc("ks_p_cancel_lab_run", {
      p_tenant_id: tenantId, p_run_id: runId,
    });
    const value = record(unwrap<unknown>(data, error, "Não foi possível cancelar o laboratório"));
    if (value.id !== runId || !["cancelled", "cancel_requested", "cleanup_pending"].includes(String(value.status))) {
      throw new Error("O banco retornou um estado de cancelamento inconsistente.");
    }
    return value;
  }

}


/**
 * Server-only adapter for the trusted queue worker. Construct this with a
 * service-role Supabase client inside a protected backend runtime; never expose
 * that client or these methods to browser/mobile code.
 */
export class PhantomQueueWorkerPersistence {
  constructor(private readonly client: PhantomRpcClient) {}

  async claimNext(workerId: string, leaseSeconds = 120): Promise<Readonly<Record<string, unknown>> | null> {
    if (!SAFE_ID.test(workerId)) throw new Error("Identidade do worker inválida.");
    if (!Number.isInteger(leaseSeconds) || leaseSeconds < 15 || leaseSeconds > 300) {
      throw new Error("Duração do lease inválida.");
    }
    const { data, error } = await this.client.schema("ksi_api").rpc("ks_p_claim_lab_run", {
      p_worker_id: workerId, p_lease_seconds: leaseSeconds,
    });
    const value = record(unwrap<unknown>(data, error, "Não foi possível reivindicar trabalho Phantom"));
    if (value.claimed === false) return null;
    if (value.claimed !== true) throw new Error("O banco retornou um recibo de claim inválido.");
    const job = record(value.job);
    uuid(job.id, "Identificador do trabalho");
    if (job.status !== "leased" || job.lease_owner !== workerId
      || typeof job.lease_until !== "string" || !Number.isFinite(Date.parse(job.lease_until))
      || !Number.isInteger(job.attempts)) {
      throw new Error("O banco retornou um lease de worker inconsistente.");
    }
    return job;
  }

  async heartbeat(input: { runId: string; workerId: string; leaseSeconds?: number }): Promise<unknown> {
    const runId = uuid(input.runId, "Trabalho");
    if (!SAFE_ID.test(input.workerId)) throw new Error("Identidade do worker inválida.");
    const leaseSeconds = input.leaseSeconds ?? 120;
    if (!Number.isInteger(leaseSeconds) || leaseSeconds < 15 || leaseSeconds > 300) {
      throw new Error("Duração do lease inválida.");
    }
    const { data, error } = await this.client.schema("ksi_api").rpc("ks_p_heartbeat_lab_run", {
      p_run_id: runId, p_worker_id: input.workerId, p_lease_seconds: leaseSeconds,
    });
    const value = record(unwrap<unknown>(data, error, "Não foi possível renovar o lease Phantom"));
    if (value.id !== runId || typeof value.leaseUntil !== "string"
      || !Number.isFinite(Date.parse(value.leaseUntil))) {
      throw new Error("O banco retornou um heartbeat inconsistente.");
    }
    return value;
  }

  async transition(input: {
    runId: string; workerId: string;
    nextStatus: "running" | "cleanup_pending" | "completed" | "retry_wait" | "failed" | "cancelled" | "quarantined";
    cleanupVerified?: boolean; isolationVerified?: boolean;
  }): Promise<unknown> {
    const runId = uuid(input.runId, "Trabalho");
    if (!SAFE_ID.test(input.workerId)
      || !["running", "cleanup_pending", "completed", "retry_wait", "failed", "cancelled", "quarantined"].includes(input.nextStatus)) {
      throw new Error("Transição ou identidade de worker inválida.");
    }
    const { data, error } = await this.client.schema("ksi_api").rpc("ks_p_transition_lab_run", {
      p_run_id: runId, p_worker_id: input.workerId, p_next_status: input.nextStatus,
      p_cleanup_verified: input.cleanupVerified === true,
      p_isolation_verified: input.isolationVerified === true,
    });
    const value = record(unwrap<unknown>(data, error, "Não foi possível alterar o estado do trabalho Phantom"));
    if (value.id !== runId || value.status !== input.nextStatus) {
      throw new Error("O banco retornou uma transição Phantom inconsistente.");
    }
    return value;
  }

  async recoverExpiredLeases(limit = 100): Promise<number> {
    if (!Number.isInteger(limit) || limit < 1 || limit > 500) {
      throw new Error("O lote de recuperação deve estar entre 1 e 500.");
    }
    const { data, error } = await this.client.schema("ksi_api").rpc("ks_p_recover_expired_lab_leases", {
      p_limit: limit,
    });
    const value = record(unwrap<unknown>(data, error, "Não foi possível recuperar leases expirados"));
    if (!Number.isInteger(value.quarantinedCount) || (value.quarantinedCount as number) < 0) {
      throw new Error("O banco retornou uma contagem de recuperação inválida.");
    }
    return value.quarantinedCount as number;
  }
}
