import { describe, expect, it } from "vitest";
import {
  buildPhantomEvidenceChain,
  verifyPhantomEvidenceChain,
  type PhantomEvidenceInput,
} from "../lib/specialists/ks-p-evidence";

const entries: PhantomEvidenceInput[] = [
  {
    eventId: "evidence-event-001", actorId: "analyst-001", action: "collected",
    evidenceRef: "evidence://cases/case-001/item-001",
    evidenceSha256: "a".repeat(64), recordedAt: "2026-12-12T12:00:00.000Z",
  },
  {
    eventId: "evidence-event-002", actorId: "analyst-001", action: "transferred",
    evidenceRef: "evidence://cases/case-001/item-001",
    evidenceSha256: "a".repeat(64), recordedAt: "2026-12-12T12:05:00.000Z",
  },
];

describe("KS-P evidence chain", () => {
  it("builds and verifies an ordered hash chain", async () => {
    const chain = await buildPhantomEvidenceChain("case-001", entries);
    const result = await verifyPhantomEvidenceChain(chain);
    expect(result).toMatchObject({ valid: true, anchored: false, checked: 2, rootHash: chain.entries[1].eventHash });
  });

  it("verifies an independently anchored root hash", async () => {
    const chain = await buildPhantomEvidenceChain("case-001", entries);
    expect(await verifyPhantomEvidenceChain(chain, chain.entries[1].eventHash)).toMatchObject({
      valid: true, anchored: true, checked: 2,
    });
    expect((await verifyPhantomEvidenceChain(chain, "b".repeat(64))).valid).toBe(false);
  });

  it("detects event tampering and broken hash links", async () => {
    const chain = await buildPhantomEvidenceChain("case-001", entries);
    const tampered = {
      ...chain,
      entries: chain.entries.map((entry, index) => index === 0 ? { ...entry, action: "exported" } : entry),
    };
    const result = await verifyPhantomEvidenceChain(tampered);
    expect(result.valid).toBe(false);
    expect(result.checked).toBe(0);
  });

  it("rejects duplicate event ids, out-of-order timestamps, and malformed evidence hashes", async () => {
    await expect(buildPhantomEvidenceChain("case-001", [entries[0], { ...entries[1], eventId: entries[0].eventId }]))
      .rejects.toThrow(/unique/i);
    await expect(buildPhantomEvidenceChain("case-001", [entries[1], { ...entries[0], eventId: "evidence-event-003" }]))
      .rejects.toThrow(/chronologically/i);
    await expect(buildPhantomEvidenceChain("case-001", [{ ...entries[0], evidenceSha256: "not-a-hash" }]))
      .rejects.toThrow(/malformed/i);
  });

  it("rejects traversal-like evidence references and malformed sequence data", async () => {
    await expect(buildPhantomEvidenceChain("case-001", [
      { ...entries[0], evidenceRef: "vault://cases/../outside" },
    ])).rejects.toThrow(/malformed/i);
    const chain = await buildPhantomEvidenceChain("case-001", entries);
    const broken = { ...chain, entries: chain.entries.map((entry, index) => index === 1 ? { ...entry, sequence: 3 } : entry) };
    expect((await verifyPhantomEvidenceChain(broken)).valid).toBe(false);
  });
});
