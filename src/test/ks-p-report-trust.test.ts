import { describe, expect, it } from "vitest";
import { fingerprintPhantomAuthorizationPublicKey, generatePhantomAuthorizationKeyPair } from "../lib/specialists/ks-p-authorization";
import { createPhantomCaseReport, signPhantomCaseReport } from "../lib/specialists/ks-p-report";
import { evaluatePhantomReportSignerTrust } from "../lib/specialists/ks-p-report-trust";
import { invokeSpecialistThroughRuntime } from "../lib/specialists/runtime";

const tenantId = "11111111-1111-4111-8111-111111111111";
const caseId = "22222222-2222-4222-8222-222222222222";
const otherTenant = "33333333-3333-4333-8333-333333333333";
const bundle = { evidenceEvents: [{
  eventId: "evidence-001", action: "hashed",
  evidenceRef: "vault://ks-p-evidence/tenant/case/file.pdf",
  evidenceSha256: "a".repeat(64), recordedAt: "2026-12-12T09:02:00.000Z", actorId: "actor-001",
}] };

async function fixture() {
  const report = await createPhantomCaseReport({
    tenantId, caseId, generatedAt: "2026-12-12T10:00:00.000Z", bundle,
  });
  const pair = await generatePhantomAuthorizationKeyPair();
  const publicKey = await crypto.subtle.exportKey("jwk", pair.publicKey);
  const keyId = await fingerprintPhantomAuthorizationPublicKey(publicKey);
  const signedReport = await signPhantomCaseReport(report, pair);
  const trustedSigner = {
    keyId, publicKey, status: "active" as const,
    validFrom: "2026-12-01T00:00:00.000Z",
    validUntil: "2027-01-01T00:00:00.000Z",
    tenantIds: [tenantId], caseIds: [caseId],
  };
  return { signedReport, trustedSigner };
}

describe("KS-P trusted report signer governance", () => {
  it("accepts a valid signature from an active, in-period signer scoped to the exact tenant and case", async () => {
    const { signedReport, trustedSigner } = await fixture();
    await expect(evaluatePhantomReportSignerTrust({
      signedReport, trustedSigner, now: Date.parse("2026-12-12T12:00:00.000Z"),
    })).resolves.toMatchObject({ trusted: true, signatureValid: true, keyId: trustedSigner.keyId, errors: [] });
  });

  it("rejects revoked signers and validity windows outside current time", async () => {
    const { signedReport, trustedSigner } = await fixture();
    await expect(evaluatePhantomReportSignerTrust({
      signedReport, trustedSigner: { ...trustedSigner, status: "revoked" },
      now: Date.parse("2026-12-12T12:00:00.000Z"),
    })).resolves.toMatchObject({ trusted: false });
    await expect(evaluatePhantomReportSignerTrust({
      signedReport, trustedSigner, now: Date.parse("2027-01-01T00:00:00.000Z"),
    })).resolves.toMatchObject({ trusted: false });
  });

  it("rejects tenant and case scope mismatches without widening access", async () => {
    const { signedReport, trustedSigner } = await fixture();
    await expect(evaluatePhantomReportSignerTrust({
      signedReport, trustedSigner: { ...trustedSigner, tenantIds: [otherTenant] },
      now: Date.parse("2026-12-12T12:00:00.000Z"),
    })).resolves.toMatchObject({ trusted: false });
    await expect(evaluatePhantomReportSignerTrust({
      signedReport, trustedSigner: { ...trustedSigner, caseIds: ["44444444-4444-4444-8444-444444444444"] },
      now: Date.parse("2026-12-12T12:00:00.000Z"),
    })).resolves.toMatchObject({ trusted: false });
  });

  it("rejects fingerprint mismatch, malformed scope and duplicate scope identifiers", async () => {
    const { signedReport, trustedSigner } = await fixture();
    await expect(evaluatePhantomReportSignerTrust({
      signedReport, trustedSigner: { ...trustedSigner, keyId: "f".repeat(64) },
      now: Date.parse("2026-12-12T12:00:00.000Z"),
    })).resolves.toMatchObject({ trusted: false });
    await expect(evaluatePhantomReportSignerTrust({
      signedReport, trustedSigner: { ...trustedSigner, tenantIds: [tenantId, tenantId] },
      now: Date.parse("2026-12-12T12:00:00.000Z"),
    })).resolves.toMatchObject({ trusted: false });
  });

  it("is routed through the central runtime and requires security:inspect", async () => {
    const { signedReport, trustedSigner } = await fixture();
    const input = { signedReport, trustedSigner, now: Date.parse("2026-12-12T12:00:00.000Z") };
    const allowed = await invokeSpecialistThroughRuntime({
      requestId: "signer-trust-001", component: "ks-p",
      operation: "evaluate-report-signer-trust", input,
      grantedPermissions: ["security:inspect"],
    });
    expect(allowed.ok).toBe(true);
    const denied = await invokeSpecialistThroughRuntime({
      requestId: "signer-trust-002", component: "ks-p",
      operation: "evaluate-report-signer-trust", input, grantedPermissions: [],
    });
    expect(denied.ok).toBe(false);
  });
});
