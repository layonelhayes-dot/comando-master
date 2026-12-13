import { describe, expect, it } from "vitest";
import { createPhantomCaseReport, verifyPhantomCaseReport } from "../lib/specialists/ks-p-report";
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
});
