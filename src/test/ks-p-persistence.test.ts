import { describe, expect, it, vi } from "vitest";
import { PhantomPersistence } from "../../supabase/functions/_shared/ks-p-persistence";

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

  it("rejects private material in a trusted signer JWK before database access", async () => {
    const { client, rpc } = mockClient();
    const store = new PhantomPersistence(client);
    await expect(store.registerTrustedSignerKey({
      tenantId, publicJwk: { kty: "EC", crv: "P-256", x: "x", y: "y", d: "private" },
    })).rejects.toThrow(/somente uma chave pública/);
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

  it("fails closed when database response is malformed", async () => {
    const { client } = mockClient({ sequence: 1, event_hash: "bad" });
    const store = new PhantomPersistence(client);
    await expect(store.appendEvidence({
      tenantId, caseId,
      event: { eventId: "event-0001", action: "hashed", evidenceRef: "evidence://case-0001/item", evidenceSha256: "b".repeat(64), recordedAt: "2026-12-12T12:00:00.000Z" },
      idempotencyKey: "ks-p-evidence-key-0001",
    })).rejects.toThrow(/recibo de evidência inválido/);
  });
});
