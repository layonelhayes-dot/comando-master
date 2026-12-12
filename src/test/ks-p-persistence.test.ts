import { describe, expect, it, vi } from "vitest";
import { PhantomPersistence, PhantomQueueWorkerPersistence } from "../../supabase/functions/_shared/ks-p-persistence";

const tenantId = "11111111-1111-4111-8111-111111111111";
const caseId = "22222222-2222-4222-8222-222222222222";

function mockClient(result: unknown = { sequence: 1, event_hash: "a".repeat(64), duplicate: false }) {
  const rpc = vi.fn().mockResolvedValue({ data: result, error: null });
  const schema = vi.fn().mockReturnValue({ rpc });
  const client = { schema };
  return { client, rpc, schema };
}

describe("KS-P server persistence adapter", () => {
  it("uses the narrow API schema and validates evidence receipts", async () => {
    const { client, rpc, schema } = mockClient();
    const store = new PhantomPersistence(client);
    const result = await store.appendEvidence({
      tenantId, caseId,
      event: {
        eventId: "event-0001", action: "hashed",
        evidenceRef: "evidence://case-0001/item-1", evidenceSha256: "b".repeat(64),
        recordedAt: "2026-12-12T12:00:00.000Z",
      },
      idempotencyKey: "ks-p-evidence-key-0001",
    });
    expect(result).toEqual({ sequence: 1, eventHash: "a".repeat(64), duplicate: false });
    expect(schema).toHaveBeenCalledWith("ksi_api");
    expect(rpc).toHaveBeenCalledWith("ks_p_append_evidence_event", expect.objectContaining({
      p_tenant_id: tenantId, p_case_id: caseId,
    }));
  });

  it("loads a trusted signer key only through the authenticated narrow RPC", async () => {
    const publicJwk = {
      kty: "EC", crv: "P-256", x: "A".repeat(43), y: "B".repeat(43),
      key_ops: ["verify"], ext: true,
    };
    const { client, rpc, schema } = mockClient({
      tenantId, keyFingerprint: "c".repeat(64), publicJwk, status: "active",
    });
    const store = new PhantomPersistence(client);
    const result = await store.getTrustedSignerKey({ tenantId, keyFingerprint: "c".repeat(64) });
    expect(result).toEqual({ publicJwk, keyFingerprint: "c".repeat(64) });
    expect(schema).toHaveBeenCalledWith("ksi_api");
    expect(rpc).toHaveBeenCalledWith("ks_p_get_trusted_signer_key", {
      p_tenant_id: tenantId, p_key_fingerprint: "c".repeat(64),
    });
  });

  it("creates a tenant through the narrow RPC without accepting an actor id", async () => {
    const { client, rpc, schema } = mockClient({ id: "tenant-1", status: "active" });
    const store = new PhantomPersistence(client);
    const result = await store.createTenant({ name: "Phantom Operations", idempotencyKey: "ks-p-tenant-key-0001" });
    expect(result).toEqual({ id: "tenant-1", status: "active" });
    expect(schema).toHaveBeenCalledWith("ksi_api");
    expect(rpc).toHaveBeenCalledWith("ks_p_create_tenant", {
      p_name: "Phantom Operations", p_idempotency_key: "ks-p-tenant-key-0001",
    });
  });

  it("accepts only public P-256 JWKs with WebCrypto-compatible coordinates", async () => {
    const { client, rpc } = mockClient({ id: "signer-1", status: "active" });
    const store = new PhantomPersistence(client);
    await store.registerTrustedSignerKey({
      tenantId,
      publicJwk: {
        kty: "EC", crv: "P-256", x: "A".repeat(43), y: "B".repeat(43),
        key_ops: ["verify"], ext: true,
      },
    });
    expect(rpc).toHaveBeenCalledWith("ks_p_register_trusted_signer_key", expect.objectContaining({
      p_tenant_id: tenantId,
      p_public_jwk: expect.objectContaining({ kty: "EC", crv: "P-256" }),
    }));
  });

  it("rejects private or non-P-256 signer JWKs before database access", async () => {
    const { client, rpc } = mockClient();
    const store = new PhantomPersistence(client);
    await expect(store.registerTrustedSignerKey({
      tenantId, publicJwk: { kty: "EC", crv: "P-256", x: "A".repeat(43), y: "B".repeat(43), d: "private" },
    })).rejects.toThrow(/chave pública ECDSA P-256/);
    await expect(store.registerTrustedSignerKey({
      tenantId, publicJwk: { kty: "RSA", crv: "P-256", x: "A".repeat(43), y: "B".repeat(43) },
    })).rejects.toThrow(/chave pública ECDSA P-256/);
    await expect(store.registerTrustedSignerKey({
      tenantId, publicJwk: { kty: "EC", crv: "P-256", x: "short", y: "B".repeat(43) },
    })).rejects.toThrow(/chave pública ECDSA P-256/);
    await expect(store.registerTrustedSignerKey({
      tenantId, publicJwk: { kty: "EC", crv: "P-256", x: "A".repeat(43), y: "B".repeat(43), ext: "true" },
    })).rejects.toThrow(/chave pública ECDSA P-256/);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("returns an already verified authorization on an idempotent retry", async () => {
    const fingerprint = "c".repeat(64);
    const verified = {
      id: "33333333-3333-4333-8333-333333333333",
      tenantId, caseId, signerKeyFingerprint: fingerprint,
      envelopeSha256: "d".repeat(64),
      signatureSha256: "5fa0356d33b1265315128dc1d5b9f7573505f343f3e5a00807b48b998c0de83f",
      verificationStatus: "verified",
    };
    const { client } = mockClient(verified);
    const store = new PhantomPersistence(client);
    const result = await store.registerAuthorization({
      tenantId, caseId, envelope: {} as never,
      signerKeyFingerprint: fingerprint,
      signature: "A".repeat(86) + "==",
      idempotencyKey: "ks-p-auth-key-0000001",
    });
    expect(result.verificationStatus).toBe("verified");
  });

  it("rejects malformed ECDSA signature encoding before database access", async () => {
    const { client, rpc } = mockClient();
    const store = new PhantomPersistence(client);
    await expect(store.registerAuthorization({
      tenantId, caseId,
      envelope: {} as never,
      signerKeyFingerprint: "a".repeat(64),
      signature: "not-a-signature",
      idempotencyKey: "ks-p-auth-key-0000001",
    })).rejects.toThrow(/Base64 de exatamente 64 bytes/);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("rejects malformed identifiers and idempotency keys before database access", async () => {
    const { client, rpc } = mockClient();
    const store = new PhantomPersistence(client);
    await expect(store.createCase({ tenantId: "not-a-uuid", title: "Caso válido", idempotencyKey: "ks-p-key-00000001" })).rejects.toThrow(/Tenant inválido/);
    await expect(store.createCase({ tenantId, title: "x", idempotencyKey: "ks-p-key-00000001" })).rejects.toThrow(/Título/);
    await expect(store.getCaseBundle({ tenantId, caseId: "not-a-uuid" })).rejects.toThrow(/Caso inválido/);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("persists detection events only with a verified authorization binding", async () => {
    const authorizationRowId = "55555555-5555-4555-8555-555555555555";
    const eventId = "66666666-6666-4666-8666-666666666666";
    const { client, rpc, schema } = mockClient({
      id: eventId, tenantId, caseId, authorizationRowId,
      signalDigest: "e".repeat(64), duplicate: false,
    });
    const store = new PhantomPersistence(client);
    const result = await store.appendDetectionEvent({
      tenantId, caseId, authorizationRowId,
      event: {
        ruleId: "sim-auth-anomaly", ruleVersion: "1.0.0",
        assetId: "lab-app-001", severity: "high", confidence: 0.98,
        detectedAt: "2026-12-12T12:00:00.000Z",
      },
      idempotencyKey: "ks-p-detection-key-001",
    });
    expect(result).toMatchObject({ id: eventId, tenantId, caseId, signalDigest: "e".repeat(64), duplicate: false });
    expect(schema).toHaveBeenCalledWith("ksi_api");
    expect(rpc).toHaveBeenCalledWith("ks_p_append_detection_event", expect.objectContaining({
      p_tenant_id: tenantId, p_case_id: caseId, p_authorization_row_id: authorizationRowId,
    }));
  });

  it("rejects invalid detection confidence and identifiers before database access", async () => {
    const { client, rpc } = mockClient();
    const store = new PhantomPersistence(client);
    await expect(store.appendDetectionEvent({
      tenantId, caseId, authorizationRowId: "55555555-5555-4555-8555-555555555555",
      event: {
        ruleId: "sim-auth-anomaly", ruleVersion: "1.0.0", assetId: "lab-app-001",
        severity: "high", confidence: 1.2, detectedAt: "2026-12-12T12:00:00.000Z",
      },
      idempotencyKey: "ks-p-detection-key-001",
    })).rejects.toThrow(/Evento de detecção inválido/);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("requests a persisted response approval with a bounded, immutable scope snapshot", async () => {
    const approvalId = "33333333-3333-4333-8333-333333333333";
    const actionDigest = "d".repeat(64);
    const { client, rpc, schema } = mockClient({
      id: approvalId, tenantId, caseId, actionDigest, decision: "pending",
      scopeSnapshot: { operation: "revoke-session", assetId: "lab-app-001", authorizationId: "authz-lab-001" },
    });
    const store = new PhantomPersistence(client);
    const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();
    const result = await store.requestResponseApproval({
      tenantId, caseId,
      scopeSnapshot: { operation: "revoke-session", assetId: "lab-app-001", authorizationId: "authz-lab-001" },
      expiresAt, idempotencyKey: "ks-p-approval-key-0001",
    });
    expect(result).toMatchObject({ id: approvalId, tenantId, caseId, decision: "pending", actionDigest });
    expect(schema).toHaveBeenCalledWith("ksi_api");
    expect(rpc).toHaveBeenCalledWith("ks_p_request_response_approval", expect.objectContaining({
      p_tenant_id: tenantId, p_case_id: caseId, p_idempotency_key: "ks-p-approval-key-0001",
    }));
  });

  it("rejects oversized or incomplete approval snapshots before database access", async () => {
    const { client, rpc } = mockClient();
    const store = new PhantomPersistence(client);
    const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();
    await expect(store.requestResponseApproval({
      tenantId, caseId, scopeSnapshot: { operation: "revoke-session", assetId: "lab-app-001" },
      expiresAt, idempotencyKey: "ks-p-approval-key-0001",
    })).rejects.toThrow(/escopo da aprovação/i);
    await expect(store.requestResponseApproval({
      tenantId, caseId,
      scopeSnapshot: {
        operation: "revoke-session", assetId: "lab-app-001", authorizationId: "authz-lab-001",
        detail: "x".repeat(9000),
      },
      expiresAt, idempotencyKey: "ks-p-approval-key-0001",
    })).rejects.toThrow(/8 KiB/i);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("persists a second-person approval or rejection through the narrow RPC", async () => {
    const approvalId = "33333333-3333-4333-8333-333333333333";
    const { client, rpc, schema } = mockClient({
      id: approvalId, tenantId, decision: "approved", decidedBy: "44444444-4444-4444-8444-444444444444",
    });
    const store = new PhantomPersistence(client);
    const result = await store.decideResponseApproval({ tenantId, approvalId, decision: "approved" });
    expect(result).toMatchObject({ id: approvalId, tenantId, decision: "approved" });
    expect(schema).toHaveBeenCalledWith("ksi_api");
    expect(rpc).toHaveBeenCalledWith("ks_p_decide_response_approval", {
      p_tenant_id: tenantId, p_approval_id: approvalId, p_decision: "approved",
    });
  });

  it("fails closed when database response is malformed", async () => {
    const { client } = mockClient({ sequence: 1, event_hash: "bad" });
    const store = new PhantomPersistence(client);
    await expect(store.appendEvidence({
      tenantId, caseId,
      event: { eventId: "event-0001", action: "hashed", evidenceRef: "evidence://case-0001/item", evidenceSha256: "b".repeat(64), recordedAt: "2026-12-12T12:00:00.000Z" },
      idempotencyKey: "ks-p-evidence-key-0001",
    })).rejects.toThrow(/recibo de evidência inválido/);
  });

  it("enqueues a bounded, deny-egress lab through the authenticated queue RPC", async () => {
    const runId = "77777777-7777-4777-8777-777777777777";
    const authorizationRowId = "88888888-8888-4888-8888-888888888888";
    const job = {
      profile: "static-analysis" as const,
      assetId: "lab-app-001",
      imageDigest: `sha256:${"a".repeat(64)}`,
      resourceLimits: {
        cpuMillicores: 500, memoryMiB: 512, diskMiB: 1024,
        timeoutSeconds: 300, maxAttempts: 2,
      },
      networkPolicy: {
        egress: "deny-all" as const, internetAccess: false as const,
        publicDns: false as const, hostNetwork: false as const, allowedDestinations: [] as [],
      },
    };
    const { client, rpc, schema } = mockClient({
      job: {
        id: runId, tenant_id: tenantId, case_id: caseId,
        authorization_id: authorizationRowId, status: "queued",
      },
      duplicate: false,
    });
    const store = new PhantomPersistence(client);
    const result = await store.enqueueLabRun({
      tenantId, caseId, authorizationRowId, job,
      idempotencyKey: "ks-p-queue-enqueue-0001",
    });
    expect(result).toMatchObject({ duplicate: false });
    expect(schema).toHaveBeenCalledWith("ksi_api");
    expect(rpc).toHaveBeenCalledWith("ks_p_enqueue_lab_run", expect.objectContaining({
      p_tenant_id: tenantId, p_case_id: caseId,
      p_authorization_row_id: authorizationRowId,
      p_idempotency_key: "ks-p-queue-enqueue-0001",
    }));
  });

  it("rejects unsafe queue resource or network limits before database access", async () => {
    const { client, rpc } = mockClient();
    const store = new PhantomPersistence(client);
    const job = {
      profile: "static-analysis" as const,
      assetId: "lab-app-001",
      imageDigest: `sha256:${"a".repeat(64)}`,
      resourceLimits: {
        cpuMillicores: 500, memoryMiB: 512, diskMiB: 1024,
        timeoutSeconds: 300, maxAttempts: 2,
      },
      networkPolicy: {
        egress: "deny-all" as const, internetAccess: false as const,
        publicDns: false as const, hostNetwork: false as const, allowedDestinations: [] as [],
      },
    };
    await expect(store.enqueueLabRun({
      tenantId, caseId, authorizationRowId: "88888888-8888-4888-8888-888888888888",
      job: { ...job, networkPolicy: { ...job.networkPolicy, internetAccess: true } as never },
      idempotencyKey: "ks-p-queue-enqueue-0001",
    })).rejects.toThrow(/política de rede/);
    await expect(store.enqueueLabRun({
      tenantId, caseId, authorizationRowId: "88888888-8888-4888-8888-888888888888",
      job: { ...job, resourceLimits: { ...job.resourceLimits, memoryMiB: 99999 } },
      idempotencyKey: "ks-p-queue-enqueue-0001",
    })).rejects.toThrow(/Limites de recursos/);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("cancels a lab run through the tenant-scoped cancellation RPC", async () => {
    const runId = "77777777-7777-4777-8777-777777777777";
    const { client, rpc } = mockClient({ id: runId, status: "cancel_requested" });
    const store = new PhantomPersistence(client);
    const result = await store.cancelLabRun({ tenantId, runId });
    expect(result).toMatchObject({ id: runId, status: "cancel_requested" });
    expect(rpc).toHaveBeenCalledWith("ks_p_cancel_lab_run", {
      p_tenant_id: tenantId, p_run_id: runId,
    });
  });


  it("claims and validates a persisted lab lease through the server-only worker adapter", async () => {
    const runId = "77777777-7777-4777-8777-777777777777";
    const workerId = "phantom-worker-01";
    const { client, rpc, schema } = mockClient({
      claimed: true,
      job: {
        id: runId, status: "leased", lease_owner: workerId,
        lease_until: "2026-12-12T13:00:00.000Z", attempts: 1,
      },
    });
    const worker = new PhantomQueueWorkerPersistence(client);
    const job = await worker.claimNext(workerId, 60);
    expect(job).toMatchObject({ id: runId, status: "leased", lease_owner: workerId });
    expect(schema).toHaveBeenCalledWith("ksi_api");
    expect(rpc).toHaveBeenCalledWith("ks_p_claim_lab_run", {
      p_worker_id: workerId, p_lease_seconds: 60,
    });
  });

  it("renews leases, records worker transitions and recovers expired leases", async () => {
    const runId = "77777777-7777-4777-8777-777777777777";
    const workerId = "phantom-worker-01";
    const { client, rpc } = mockClient({
      id: runId, status: "running", leaseUntil: "2026-12-12T13:00:00.000Z",
    });
    const worker = new PhantomQueueWorkerPersistence(client);
    await worker.heartbeat({ runId, workerId, leaseSeconds: 90 });
    expect(rpc).toHaveBeenNthCalledWith(1, "ks_p_heartbeat_lab_run", {
      p_run_id: runId, p_worker_id: workerId, p_lease_seconds: 90,
    });

    rpc.mockResolvedValueOnce({ data: { id: runId, status: "cleanup_pending" }, error: null });
    await worker.transition({ runId, workerId, nextStatus: "cleanup_pending" });
    expect(rpc).toHaveBeenNthCalledWith(2, "ks_p_transition_lab_run", {
      p_run_id: runId, p_worker_id: workerId, p_next_status: "cleanup_pending",
      p_cleanup_verified: false, p_isolation_verified: false,
    });

    rpc.mockResolvedValueOnce({ data: { quarantinedCount: 2 }, error: null });
    await expect(worker.recoverExpiredLeases(20)).resolves.toBe(2);
    expect(rpc).toHaveBeenNthCalledWith(3, "ks_p_recover_expired_lab_leases", { p_limit: 20 });
  });

  it("rejects malformed worker identity and lease bounds before RPC access", async () => {
    const { client, rpc } = mockClient();
    const worker = new PhantomQueueWorkerPersistence(client);
    await expect(worker.claimNext("bad worker", 60)).rejects.toThrow(/Identidade do worker/);
    await expect(worker.claimNext("phantom-worker-01", 301)).rejects.toThrow(/Duração do lease/);
    await expect(worker.recoverExpiredLeases(501)).rejects.toThrow(/lote de recuperação/);
    expect(rpc).not.toHaveBeenCalled();
  });

});
