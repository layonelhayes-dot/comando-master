import { describe, expect, it } from "vitest";
import { createPhantomResponsePlan } from "../lib/specialists/ks-p-response";
import { invokeSpecialistThroughRuntime } from "../lib/specialists/runtime";
import type { PhantomAuthorization } from "../lib/specialists/ks-p";

const NOW = Date.parse("2026-12-12T12:00:00.000Z");
const authorization: PhantomAuthorization = {
  id: "auth-incident-001", ownerId: "owner-001",
  purpose: "Planejamento tabletop de resposta a incidentes.",
  targetKind: "client-asset", targetAssetIds: ["client-app-001"], excludedAssetIds: [],
  allowedTechniques: ["incident-tabletop"],
  authorizationEvidenceRef: "evidence://authorizations/incident-001",
  ownerApprovalId: "approval-incident-001",
  issuedAt: "2026-12-12T11:00:00.000Z", expiresAt: "2026-12-12T13:00:00.000Z",
  maxDurationSeconds: 1800,
};

describe("KS-P incident response planning", () => {
  it("builds a human-reviewed plan without executing containment or recovery", () => {
    const plan = createPhantomResponsePlan({
      authorization, planId: "response-plan-001", incidentId: "incident-001",
      assetId: "client-app-001", incidentType: "credential-compromise",
      priority: "critical", now: NOW,
    });
    expect(plan.steps.length).toBeGreaterThan(0);
    expect(plan.approvalsRequired.length).toBeGreaterThan(0);
    expect(plan.executionEnabled).toBe(false);
    expect(plan.steps.every(step => step.execution === "not-executed")).toBe(true);
    expect(plan.networkAccessed).toBe(false);
    expect(plan.targetModified).toBe(false);
  });

  it("rejects expired, out-of-scope and unauthorized incident plans", () => {
    const input = {
      authorization, planId: "response-plan-002", incidentId: "incident-002",
      assetId: "client-app-001", incidentType: "data-exposure" as const,
      priority: "high" as const, now: NOW,
    };
    expect(() => createPhantomResponsePlan({ ...input, now: Date.parse("2026-12-14T00:00:00Z") })).toThrow(/active/i);
    expect(() => createPhantomResponsePlan({ ...input, assetId: "client-outside-001" })).toThrow(/exact authorized scope/i);
    expect(() => createPhantomResponsePlan({
      ...input, authorization: { ...authorization, allowedTechniques: ["configuration-review"] },
    })).toThrow(/not explicitly authorized/i);
  });

  it("requires the dedicated inspection grant through the central runtime", async () => {
    const input = {
      authorization, planId: "response-plan-003", incidentId: "incident-003",
      assetId: "client-app-001", incidentType: "integrity-drift", priority: "high", now: NOW,
    };
    const denied = await invokeSpecialistThroughRuntime({
      requestId: "phantom-response-denied", component: "ks-p",
      operation: "create-response-plan", input, grantedPermissions: ["security:authorize"],
    });
    expect(denied.ok).toBe(false);
    const allowed = await invokeSpecialistThroughRuntime({
      requestId: "phantom-response-allowed", component: "ks-p",
      operation: "create-response-plan", input, grantedPermissions: ["security:inspect"],
    });
    expect(allowed.ok).toBe(true);
    if (allowed.ok) expect(allowed.data).toMatchObject({ executionEnabled: false, incidentType: "integrity-drift" });
  });
});
