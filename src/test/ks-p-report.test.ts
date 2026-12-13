import { describe, expect, it } from "vitest";
import { fingerprintPhantomAuthorizationPublicKey, generatePhantomAuthorizationKeyPair } from "../lib/specialists/ks-p-authorization";
import {
  createPhantomCaseReport,
  signPhantomCaseReport,
  verifyPhantomCaseReport,
  verifySignedPhantomCaseReport,
} from "../lib/specialists/ks-p-report";
import { invokeSpecialistThroughRuntime } from "../lib/specialists/runtime";

const tenantId = "11111111-1111-4111-8111-111111111111";
const caseId = "22222222-2222-4222-8222-222222222222";
const bundle = {
  evidenceEvents: [{
    eventId: "evidence-001",
    action: "hashed",
    evidenceRef: "vault://ks-p-evidence/tenant/case/file.pdf",
    evidenceSha256: "a".repeat(64),
    recordedAt: "2026-12-12T09:02:00.000Z",
    actorId: "actor-001",
  }],
};

describe("KS-P integrity-bound case reports", () => {
  it("creates a stable SHA-256 report and verifies it", async () => {
    const input = { tenantId, caseId, generatedAt: "2026-12-12T10:00:00.000Z", bundle };
    const first = await createPhantomCaseReport(input);
    const second = await createPhantomCaseReport(input);
    expect(first.integrity.digest).toBe(second.integrity.digest);
    expect(first.timelineEventCount).toBe(1);
    expect(await verifyPhantomCaseReport(first)).toMatchObject({ valid: true, errors: [] });
  });

  it("detects timeline tampering and rejects malformed report metadata", async () => {
    const report = await createPhantomCaseReport({
      tenantId, caseId, generatedAt: "2026-12-12T10:00:00.000Z", bundle,
    });
    const changed = { ...report, timeline: report.timeline.map((event) => ({ ...event, summary: "tampered" })) };
    expect((await verifyPhantomCaseReport(changed)).valid).toBe(false);
    expect((await verifyPhantomCaseReport({ ...report, timelineEventCount: 9 })).valid).toBe(false);
  });

  it("rejects invalid scope identifiers and impossible timestamps", async () => {
    await expect(createPhantomCaseReport({
      tenantId: "not-a-uuid", caseId, generatedAt: "2026-12-12T10:00:00.000Z", bundle,
    })).rejects.toThrow();
    await expect(createPhantomCaseReport({
      tenantId, caseId, generatedAt: "2026-02-30T10:00:00.000Z", bundle,
    })).rejects.toThrow();
  });

  it("is exposed only through the central runtime with security:inspect", async () => {
    const input = { tenantId, caseId, generatedAt: "2026-12-12T10:00:00.000Z", bundle };
    const allowed = await invokeSpecialistThroughRuntime({
      requestId: "case-report-001",
      component: "ks-p",
      operation: "create-case-report",
      input,
      grantedPermissions: ["security:inspect"],
    });
    expect(allowed.ok).toBe(true);
    const denied = await invokeSpecialistThroughRuntime({
      requestId: "case-report-002",
      component: "ks-p",
      operation: "create-case-report",
      input,
      grantedPermissions: [],
    });
    expect(denied.ok).toBe(false);
  });

  it("signs reports with non-exportable P-256 keys and verifies against an independently trusted public key", async () => {
    const report = await createPhantomCaseReport({
      tenantId, caseId, generatedAt: "2026-12-12T10:00:00.000Z", bundle,
    });
    const pair = await generatePhantomAuthorizationKeyPair();
    const publicJwk = await crypto.subtle.exportKey("jwk", pair.publicKey);
    const signed = await signPhantomCaseReport(report, pair);
    expect(signed.signature.keyId).toBe(await fingerprintPhantomAuthorizationPublicKey(publicJwk));
    expect(await verifySignedPhantomCaseReport(signed, publicJwk)).toMatchObject({
      valid: true, integrityValid: true, signatureValid: true,
    });
  });

  it("rejects altered signed reports, untrusted signers and malformed signatures", async () => {
    const report = await createPhantomCaseReport({
      tenantId, caseId, generatedAt: "2026-12-12T10:00:00.000Z", bundle,
    });
    const pair = await generatePhantomAuthorizationKeyPair();
    const otherPair = await generatePhantomAuthorizationKeyPair();
    const publicJwk = await crypto.subtle.exportKey("jwk", pair.publicKey);
    const signed = await signPhantomCaseReport(report, pair);
    const tampered = { ...signed, report: { ...signed.report, timeline: [] } };
    expect((await verifySignedPhantomCaseReport(tampered, publicJwk)).valid).toBe(false);
    const otherPublicJwk = await crypto.subtle.exportKey("jwk", otherPair.publicKey);
    expect((await verifySignedPhantomCaseReport(signed, otherPublicJwk)).valid).toBe(false);
    expect((await verifySignedPhantomCaseReport({ ...signed, signature: { ...signed.signature, value: "bad" } }, publicJwk)).valid).toBe(false);
  });

  it("exposes signed-report verification through the central runtime with security:inspect", async () => {
    const report = await createPhantomCaseReport({
      tenantId, caseId, generatedAt: "2026-12-12T10:00:00.000Z", bundle,
    });
    const pair = await generatePhantomAuthorizationKeyPair();
    const publicJwk = await crypto.subtle.exportKey("jwk", pair.publicKey);
    const signed = await signPhantomCaseReport(report, pair);
    const allowed = await invokeSpecialistThroughRuntime({
      requestId: "case-signature-001",
      component: "ks-p",
      operation: "verify-signed-case-report",
      input: { signedReport: signed, trustedPublicKey: publicJwk },
      grantedPermissions: ["security:inspect"],
    });
    expect(allowed.ok).toBe(true);
    const denied = await invokeSpecialistThroughRuntime({
      requestId: "case-signature-002",
      component: "ks-p",
      operation: "verify-signed-case-report",
      input: { signedReport: signed, trustedPublicKey: publicJwk },
      grantedPermissions: [],
    });
    expect(denied.ok).toBe(false);
  });
});
