import { describe, expect, it, vi } from "vitest";
import { PhantomPersistence } from "../../supabase/functions/_shared/ks-p-persistence";

function mockClient(result: unknown = { sequence: 1, event_hash: "a".repeat(64), duplicate: false }) {
  const rpc = vi.fn().mockResolvedValue({ data: result, error: null });
  const schema = vi.fn().mockReturnValue({ rpc });
  const client = { schema };
  return { client, rpc, schema };
}

describe("KS-P server persistence adapter", () => {
  it("uses the private schema and validates evidence receipts", async () => {
    const { client, rpc, schema } = mockClient();
    const store = new PhantomPersistence(client);
    const result = await store.appendEvidence({
      caseId: "case-0001",
      event: {
        eventId: "event-0001", actorId: "actor-0001", action: "hashed",
        evidenceRef: "evidence://case-0001/item-1", evidenceSha256: "b".repeat(64),
        recordedAt: "2026-12-12T12:00:00.000Z",
      },
      idempotencyKey: "ks-p-evidence-key-0001",
    });
    expect(result).toEqual({ sequence: 1, eventHash: "a".repeat(64), duplicate: false });
    expect(schema).toHaveBeenCalledWith("ksi_private");
    expect(rpc).toHaveBeenCalledWith("ks_p_append_evidence_event", expect.any(Object));
  });

  it("rejects malformed identifiers and idempotency keys before database access", async () => {
    const { client, rpc } = mockClient();
    const store = new PhantomPersistence(client);
    await expect(store.createCase({ actorId: "../bad", title: "Caso válido", idempotencyKey: "ks-p-key-00000001" })).rejects.toThrow(/Ator inválido/);
    await expect(store.createCase({ actorId: "actor-0001", title: "x", idempotencyKey: "ks-p-key-00000001" })).rejects.toThrow(/Título/);
    expect(rpc).not.toHaveBeenCalled();
  });

  it("fails closed when database response is malformed", async () => {
    const { client } = mockClient({ sequence: 1, event_hash: "bad" });
    const store = new PhantomPersistence(client);
    await expect(store.appendEvidence({
      caseId: "case-0001",
      event: { eventId: "event-0001", actorId: "actor-0001", action: "hashed", evidenceRef: "evidence://case-0001/item", evidenceSha256: "b".repeat(64), recordedAt: "2026-12-12T12:00:00.000Z" },
      idempotencyKey: "ks-p-evidence-key-0001",
    })).rejects.toThrow(/recibo de evidência inválido/);
  });
});
