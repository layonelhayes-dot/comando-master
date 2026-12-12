import { describe, expect, it } from "vitest";
import { generateVaultSigningKeyPair } from "../lib/specialists/ks-v";
import {
  buildPhantomEvidenceChain,
  verifyPhantomEvidenceChain,
  sealPhantomEvidenceChain,
  verifySealedPhantomEvidenceChain,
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


  it("seals the event chain with the KS-V signing flow and verifies against a separate trusted key", async () => {
    const chain = await buildPhantomEvidenceChain("case-001", entries);
    const keyPair = await generateVaultSigningKeyPair();
    const sealed = await sealPhantomEvidenceChain(chain, keyPair);
    const trusted = await crypto.subtle.exportKey("jwk", keyPair.publicKey);
    const result = await verifySealedPhantomEvidenceChain(sealed, trusted);
    expect(result).toMatchObject({
      valid: true, signatureValid: true, rootHash: sealed.rootHash,
      checkedEvents: 2, evidencePersisted: false,
    });
    expect(sealed.persistence).toBe("not-persisted");
  });

  it("rejects altered evidence and a different trusted signer", async () => {
    const chain = await buildPhantomEvidenceChain("case-001", entries);
    const keyPair = await generateVaultSigningKeyPair();
    const otherPair = await generateVaultSigningKeyPair();
    const sealed = await sealPhantomEvidenceChain(chain, keyPair);
    const wrongKey = await crypto.subtle.exportKey("jwk", otherPair.publicKey);
    expect((await verifySealedPhantomEvidenceChain(sealed, wrongKey)).valid).toBe(false);
    const tampered = {
      ...sealed,
      chain: {
        ...sealed.chain,
        entries: sealed.chain.entries.map((entry, index) =>
          index === 0 ? { ...entry, actorId: "changed-actor-001" } : entry),
      },
    };
    const trusted = await crypto.subtle.exportKey("jwk", keyPair.publicKey);
    expect((await verifySealedPhantomEvidenceChain(tampered, trusted)).valid).toBe(false);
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
