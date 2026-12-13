import { describe, expect, it } from "vitest";
import {
  fingerprintPhantomAuthorizationPublicKey,
  generatePhantomAuthorizationKeyPair,
  signPhantomAuthorization,
  verifySignedPhantomAuthorization,
} from "../lib/specialists/ks-p-authorization";
import type { PhantomAuthorization } from "../lib/specialists/ks-p";

const NOW = Date.parse("2026-12-12T12:00:00.000Z");
const authorization: PhantomAuthorization = {
  id: "auth-signed-001",
  ownerId: "owner-001",
  purpose: "Autorização assinada para laboratório isolado.",
  targetKind: "generated-lab",
  targetAssetIds: ["lab-api-001", "lab-app-001"],
  excludedAssetIds: ["lab-prod-001"],
  allowedTechniques: ["configuration-review", "vulnerability-assessment"],
  authorizationEvidenceRef: "evidence://authorizations/signed-001",
  ownerApprovalId: "approval-signed-001",
  issuedAt: "2026-12-12T11:00:00.000Z",
  expiresAt: "2026-12-12T13:00:00.000Z",
  maxDurationSeconds: 1800,
};

describe("KS-P signed authorization", () => {
  it("produces the database-compatible canonical P-256 key fingerprint", async () => {
    const fingerprint = await fingerprintPhantomAuthorizationPublicKey({
      kty: "EC", crv: "P-256", x: "A".repeat(43), y: "B".repeat(43),
    });
    expect(fingerprint).toBe("dd7ef224fe88ca6549161590c561f7a348c3f7482ec9c635e7cfa527f8a55d10");
  });

  it("signs and verifies an active authorization against a separately supplied trusted key", async () => {
    const pair = await generatePhantomAuthorizationKeyPair();
    const signed = await signPhantomAuthorization(authorization, pair, NOW);
    const trusted = await crypto.subtle.exportKey("jwk", pair.publicKey);
    const result = await verifySignedPhantomAuthorization(signed, trusted, NOW);
    expect(result).toMatchObject({ valid: true, active: true, signatureValid: true, authorization: { id: authorization.id } });
  });

  it("rejects tampering with signed scope or owner", async () => {
    const pair = await generatePhantomAuthorizationKeyPair();
    const signed = await signPhantomAuthorization(authorization, pair, NOW);
    const trusted = await crypto.subtle.exportKey("jwk", pair.publicKey);
    const tampered = {
      ...signed,
      authorization: { ...signed.authorization, targetAssetIds: ["lab-attacker-001"] },
    };
    const result = await verifySignedPhantomAuthorization(tampered, trusted, NOW);
    expect(result.valid).toBe(false);
    expect(result.signatureValid).toBe(false);
  });

  it("rejects an untrusted signer even when its signature is otherwise valid", async () => {
    const pair = await generatePhantomAuthorizationKeyPair();
    const otherPair = await generatePhantomAuthorizationKeyPair();
    const signed = await signPhantomAuthorization(authorization, pair, NOW);
    const untrusted = await crypto.subtle.exportKey("jwk", otherPair.publicKey);
    expect((await verifySignedPhantomAuthorization(signed, untrusted, NOW)).valid).toBe(false);
  });

  it("rejects a mismatched private and public key pair before signing", async () => {
    const pair = await generatePhantomAuthorizationKeyPair();
    const otherPair = await generatePhantomAuthorizationKeyPair();
    await expect(signPhantomAuthorization(authorization, {
      privateKey: pair.privateKey, publicKey: otherPair.publicKey,
    }, NOW)).rejects.toThrow(/do not form a matching pair/i);
  });

  it("rejects expired authorizations and malformed signature encodings", async () => {
    const pair = await generatePhantomAuthorizationKeyPair();
    const signed = await signPhantomAuthorization(authorization, pair, NOW);
    const trusted = await crypto.subtle.exportKey("jwk", pair.publicKey);
    expect((await verifySignedPhantomAuthorization(signed, trusted, NOW + 2 * 60 * 60 * 1000)).valid).toBe(false);
    const malformed = { ...signed, signature: { ...signed.signature, value: "not-base64" } };
    expect((await verifySignedPhantomAuthorization(malformed, trusted, NOW)).valid).toBe(false);
  });

  it("does not accept a public key embedded in the untrusted package as a trust source", async () => {
    const pair = await generatePhantomAuthorizationKeyPair();
    const signed = await signPhantomAuthorization(authorization, pair, NOW);
    const trusted = await crypto.subtle.exportKey("jwk", pair.publicKey);
    expect((await verifySignedPhantomAuthorization(signed, trusted, NOW)).valid).toBe(true);
    expect((await verifySignedPhantomAuthorization(signed, { ...trusted, x: "A".repeat(43) }, NOW)).valid).toBe(false);
  });
});
