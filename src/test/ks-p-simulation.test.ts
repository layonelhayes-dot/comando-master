import { describe, expect, it } from "vitest";
import { runPhantomSyntheticScenario } from "../lib/specialists/ks-p-simulation";
import { invokeSpecialistThroughRuntime } from "../lib/specialists/runtime";
import type { PhantomAuthorization } from "../lib/specialists/ks-p";

const NOW = Date.parse("2026-12-12T12:00:00.000Z");
const authorization: PhantomAuthorization = {
  id: "auth-lab-001",
  ownerId: "owner-001",
  purpose: "Validar detecções defensivas com telemetria sintética.",
  targetKind: "generated-lab",
  targetAssetIds: ["lab-app-001"],
  excludedAssetIds: [],
  allowedTechniques: ["detection-validation"],
  authorizationEvidenceRef: "evidence://authorizations/lab-001",
  ownerApprovalId: "approval-001",
  issuedAt: "2026-12-12T11:00:00.000Z",
  expiresAt: "2026-12-12T13:00:00.000Z",
  maxDurationSeconds: 1800,
};

describe("KS-P synthetic defensive scenarios", () => {
  it("detects a synthetic authentication anomaly and reports perfect metrics", () => {
    const result = runPhantomSyntheticScenario({
      authorization, assetId: "lab-app-001", scenarioId: "suspicious-authentication",
      enabledDetections: ["detect-auth-anomaly"], now: NOW,
    });
    expect(result.status).toBe("detected");
    expect(result.metrics).toMatchObject({ truePositive: 1, falsePositive: 0, falseNegative: 0, precision: 1, recall: 1, f1: 1 });
    expect(result.safety).toEqual({
      simulationOnly: true, networkAccessed: false, targetModified: false,
      responseExecuted: false, dataAccessed: false, persistence: "none",
    });
  });

  it("records a missed detection when the corresponding rule is absent", () => {
    const result = runPhantomSyntheticScenario({
      authorization, assetId: "lab-app-001", scenarioId: "api-rate-anomaly",
      enabledDetections: ["detect-auth-anomaly"], now: NOW,
    });
    expect(result.status).toBe("missed");
    expect(result.metrics).toMatchObject({ truePositive: 0, falsePositive: 0, falseNegative: 1, precision: 0, recall: 0, f1: 0 });
  });

  it("measures synthetic false positives separately from missed detections", () => {
    const result = runPhantomSyntheticScenario({
      authorization, assetId: "lab-app-001", scenarioId: "suspicious-authentication",
      enabledDetections: ["detect-auth-anomaly"],
      additionalDetectedSignalIds: ["signal-unexpected-001"], now: NOW,
    });
    expect(result.metrics).toMatchObject({
      truePositive: 1, falsePositive: 1, falseNegative: 0,
      precision: 0.5, recall: 1, f1: 0.6667,
    });
    expect(result.falsePositiveSignalIds).toEqual(["signal-unexpected-001"]);
  });

  it("rejects expired, out-of-scope, client-asset and unauthorized scenarios", () => {
    const base = {
      authorization, assetId: "lab-app-001", scenarioId: "integrity-drift" as const,
      enabledDetections: ["detect-integrity-drift"], now: NOW,
    };
    expect(() => runPhantomSyntheticScenario({ ...base, now: Date.parse("2026-12-13T00:00:00Z") })).toThrow(/active/i);
    expect(() => runPhantomSyntheticScenario({ ...base, assetId: "lab-outside-001" })).toThrow(/outside the exact/i);
    expect(() => runPhantomSyntheticScenario({ ...base, authorization: { ...authorization, targetKind: "client-asset" } })).toThrow(/generated-lab/i);
    expect(() => runPhantomSyntheticScenario({
      ...base, authorization: { ...authorization, allowedTechniques: ["configuration-review"] },
    })).toThrow(/not explicitly authorized/i);
  });

  it("routes scenario execution through the central runtime and requires both grants", async () => {
    const input = {
      authorization, assetId: "lab-app-001", scenarioId: "synthetic-data-access",
      enabledDetections: ["detect-data-access"], now: NOW,
    };
    const denied = await invokeSpecialistThroughRuntime({
      requestId: "phantom-sim-denied", component: "ks-p", operation: "run-synthetic-scenario",
      input, grantedPermissions: ["security:inspect"],
    });
    expect(denied.ok).toBe(false);
    const allowed = await invokeSpecialistThroughRuntime({
      requestId: "phantom-sim-allowed", component: "ks-p", operation: "run-synthetic-scenario",
      input, grantedPermissions: ["security:inspect", "security:authorize"],
    });
    expect(allowed.ok).toBe(true);
    if (allowed.ok) expect(allowed.data).toMatchObject({ status: "detected", safety: { simulationOnly: true, networkAccessed: false } });
  });
});
