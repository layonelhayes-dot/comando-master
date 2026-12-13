import { describe, expect, it } from "vitest";
import { invokeSpecialistThroughRuntime } from "../lib/specialists/runtime";
import { buildPhantomCaseTimeline } from "../lib/specialists/ks-p-timeline";

describe("KS-P case timeline reconstruction", () => {
  it("merges persisted case records chronologically and preserves timestamp provenance", () => {
    const result = buildPhantomCaseTimeline({
      authorizations: [{ id: "auth-row-001", authorizationId: "auth-client-001", verificationStatus: "verified", issuedAt: "2026-12-12T09:00:00.000Z", revokedAt: null }],
      evidenceEvents: [{ eventId: "evidence-001", action: "hashed", evidenceRef: "vault://ks-p-evidence/tenant/case/file.pdf", evidenceSha256: "a".repeat(64), recordedAt: "2026-12-12T09:02:00.000Z", actorId: "actor-001" }],
      detectionEvents: [{ id: "detection-001", detectedAt: "2026-12-12T09:01:00.000Z", severity: "high", ruleId: "auth-anomaly", ruleVersion: "1.0.0", assetId: "asset-api-001", createdBy: "actor-001" }],
      responseApprovals: [{ id: "approval-001", decision: "approved", createdAt: "2026-12-12T09:03:00.000Z", decidedAt: "2026-12-12T09:04:00.000Z", decidedBy: "approver-001" }],
      labRunEvents: [{ id: "lab-event-001", eventType: "claimed", createdAt: "2026-12-12T09:05:00.000Z", toStatus: "leased", actorId: null }],
    });
    expect(result.timelineEventCount).toBe(5);
    expect(result.timeline.map((event) => event.source)).toEqual(["authorization", "detection", "evidence", "response-approval", "lab-run"]);
    expect(result.timeline[1].timestampKind).toBe("detected");
    expect(result.timeline[3].timestampKind).toBe("decided");
  });

  it("deduplicates repeated source IDs and rejects invalid timestamps or oversized bundles", () => {
    const row = { eventId: "evidence-001", action: "hashed", evidenceRef: "vault://evidence/file.pdf", evidenceSha256: "a".repeat(64), recordedAt: "2026-12-12T09:02:00.000Z", actorId: null };
    const result = buildPhantomCaseTimeline({ evidenceEvents: [row, row] });
    expect(result.duplicateCount).toBe(1);
    expect(result.timelineEventCount).toBe(1);
    expect(() => buildPhantomCaseTimeline({ evidenceEvents: [{ ...row, recordedAt: "2026-02-30T09:02:00.000Z" }] })).toThrow();
    expect(() => buildPhantomCaseTimeline({ evidenceEvents: Array.from({ length: 2_001 }, (_, i) => ({ ...row, eventId: `event-${i}-001` })) })).toThrow();
  });
});

it("runs through the central runtime and enforces security:inspect", async () => {
  const allowed = await invokeSpecialistThroughRuntime({
    requestId: "case-timeline-001",
    component: "ks-p",
    operation: "build-case-timeline",
    input: { evidenceEvents: [{ eventId: "evidence-001", action: "hashed", evidenceRef: "vault://evidence/file.pdf", evidenceSha256: "a".repeat(64), recordedAt: "2026-12-12T09:02:00.000Z", actorId: null }] },
    grantedPermissions: ["security:inspect"],
  });
  expect(allowed.ok).toBe(true);
  const denied = await invokeSpecialistThroughRuntime({
    requestId: "case-timeline-002",
    component: "ks-p",
    operation: "build-case-timeline",
    input: { evidenceEvents: [] },
    grantedPermissions: [],
  });
  expect(denied.ok).toBe(false);
});
