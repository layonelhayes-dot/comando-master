import { describe, expect, it } from "vitest";
import {
  createCyberRangePlan,
  comparePhantomDetections,
  assessPhantomRisk,
  runPhantomStaticAssessment,
  evaluatePhantomOperation,
  normalizePhantomFinding,
  isPhantomAssetInScope,
  validateCyberRangeIsolationAttestation,
  validatePhantomAuthorization,
  type PhantomAuthorization,
} from "../lib/specialists/ks-p";
import { invokeSpecialistThroughRuntime } from "../lib/specialists/runtime";
import { getSpecialist } from "../lib/specialists/registry";

const NOW = Date.parse("2026-12-12T12:00:00.000Z");
const authorization: PhantomAuthorization = {
  id: "auth-lab-001",
  ownerId: "owner-001",
  purpose: "Exercício de validação em laboratório descartável.",
  targetKind: "generated-lab",
  targetAssetIds: ["lab-app-001", "lab-api-001"],
  excludedAssetIds: ["lab-db-excluded"],
  allowedTechniques: ["configuration-review", "vulnerability-assessment", "detection-validation"],
  authorizationEvidenceRef: "evidence://authorizations/lab-001",
  ownerApprovalId: "approval-001",
  issuedAt: "2026-12-12T11:00:00.000Z",
  expiresAt: "2026-12-12T13:00:00.000Z",
  maxDurationSeconds: 1800,
};

describe("KS-P Phantom foundation", () => {
  it("registers KS-P as a real specialist with explicitly limited capabilities", () => {
    const descriptor = getSpecialist("ks-p");
    expect(descriptor?.name).toContain("Phantom");
    expect(descriptor?.capabilities).toContain("exact-asset-scope");
    expect(descriptor?.description).toMatch(/não provisiona laboratórios/i);
  });

  it("validates an active authorization without claiming to verify its issuer", () => {
    expect(validatePhantomAuthorization(authorization, NOW)).toEqual({
      valid: true, active: true, errors: [],
    });
  });

  it("rejects expired, malformed, overlapping and wildcard scopes", () => {
    expect(validatePhantomAuthorization(authorization, Date.parse("2026-12-13T00:00:00Z")).active).toBe(false);
    expect(validatePhantomAuthorization({ ...authorization, targetAssetIds: ["*"] }, NOW).valid).toBe(false);
    expect(validatePhantomAuthorization({
      ...authorization, excludedAssetIds: ["lab-app-001"],
    }, NOW).valid).toBe(false);
  });

  it("uses exact asset matching and applies explicit exclusions", () => {
    expect(isPhantomAssetInScope(authorization, "lab-app-001")).toBe(true);
    expect(isPhantomAssetInScope(authorization, "lab-db-excluded")).toBe(false);
    expect(isPhantomAssetInScope(authorization, "lab-app-001.attacker.invalid")).toBe(false);
    expect(isPhantomAssetInScope(authorization, "*")).toBe(false);
  });

  it("never authorizes execution and blocks client assets without an external verifier", () => {
    const clientAuth = { ...authorization, targetKind: "client-asset" as const };
    const result = evaluatePhantomOperation({
      authorization: clientAuth, assetId: "lab-app-001", impact: "analyze",
      technique: "configuration-review", now: NOW,
    });
    expect(result.decision).toBe("denied");
    expect(result.executionPermitted).toBe(false);
  });

  it("requires separate approval for response and high-impact operations", () => {
    const result = evaluatePhantomOperation({
      authorization, assetId: "lab-app-001", impact: "high-impact",
      technique: "vulnerability-assessment", now: NOW,
    });
    expect(result.decision).toBe("approval-required");
    expect(result.executionPermitted).toBe(false);
  });

  it("creates a bounded deny-egress plan without provisioning or enabling execution", () => {
    const plan = createCyberRangePlan({
      authorization, now: NOW,
      id: "plan-001", ownerId: "owner-001", objective: "Validate defensive detections.",
      labAssetIds: ["lab-app-001"], scenarioIds: ["scenario-001"],
      maxDurationSeconds: 900,
      resourceLimits: { cpuCores: 2, memoryMiB: 1024, storageMiB: 2048 },
    });
    expect(plan.networkPolicy).toBe("deny-egress");
    expect(plan.provisioningStatus).toBe("not-provisioned");
    expect(plan.executionEnabled).toBe(false);
    expect(() => createCyberRangePlan({
      authorization, now: NOW,
      id: "plan-002", ownerId: "owner-001", objective: "bad",
      labAssetIds: ["lab-app-001"], scenarioIds: ["scenario-001"],
      maxDurationSeconds: 900,
      resourceLimits: { cpuCores: 100, memoryMiB: 1024, storageMiB: 2048 },
    })).toThrow(/resource limits/i);
  });

  it("denies unknown impact levels instead of treating them as low risk", () => {
    const result = evaluatePhantomOperation({
      authorization, assetId: "lab-app-001", impact: "unknown" as never,
      technique: "configuration-review", now: NOW,
    });
    expect(result.decision).toBe("denied");
    expect(result.executionPermitted).toBe(false);
  });

  it("binds Cyber Range plans to the active authorization owner, assets and duration", () => {
    const base = {
      authorization, now: NOW,
      id: "plan-bound-001", ownerId: "owner-001",
      objective: "Validate detections.", labAssetIds: ["lab-app-001"],
      scenarioIds: ["scenario-001"], maxDurationSeconds: 900,
      resourceLimits: { cpuCores: 1, memoryMiB: 512, storageMiB: 512 },
    };
    expect(() => createCyberRangePlan({ ...base, labAssetIds: ["lab-db-excluded"] })).toThrow(/explicitly included/i);
    expect(() => createCyberRangePlan({ ...base, ownerId: "other-owner" })).toThrow(/belong to this owner/i);
    expect(() => createCyberRangePlan({ ...base, maxDurationSeconds: 1801 })).toThrow(/authorization maximum/i);
  });

  it("prevents a lab plan from outliving the authorization expiry", () => {
    const shortWindow = {
      ...authorization,
      expiresAt: "2026-12-12T11:20:00.000Z",
      maxDurationSeconds: 1800,
    };
    expect(validatePhantomAuthorization(shortWindow, NOW).valid).toBe(false);
    const activeShortWindow = { ...authorization, expiresAt: "2026-12-12T12:10:00.000Z", maxDurationSeconds: 1800 };
    expect(() => createCyberRangePlan({
      authorization: activeShortWindow, now: NOW,
      id: "plan-expiry-001", ownerId: "owner-001", objective: "Must stop before expiry.",
      labAssetIds: ["lab-app-001"], scenarioIds: ["scenario-001"],
      maxDurationSeconds: 601,
      resourceLimits: { cpuCores: 1, memoryMiB: 512, storageMiB: 512 },
    })).toThrow(/beyond the authorization expiry/i);
  });

  it("rejects traversal-like evidence references", () => {
    expect(validatePhantomAuthorization({
      ...authorization, authorizationEvidenceRef: "evidence://../outside",
    }, NOW).valid).toBe(false);
    expect(validatePhantomAuthorization({
      ...authorization, authorizationEvidenceRef: "vault://cases/../outside",
    }, NOW).valid).toBe(false);
  });

  it("requires timezone-qualified ISO timestamps for authorizations", () => {
    expect(validatePhantomAuthorization({
      ...authorization, issuedAt: "2026-12-12 11:00:00", expiresAt: "2026-12-12 13:00:00",
    }, NOW).valid).toBe(false);
  });

  it("rejects impossible calendar dates in authorization and isolation evidence", () => {
    expect(validatePhantomAuthorization({
      ...authorization, issuedAt: "2026-02-30T11:00:00.000Z",
    }, NOW).valid).toBe(false);
    const result = validateCyberRangeIsolationAttestation({
      labId: "lab-001", verifierId: "adapter-001",
      evidenceRef: "evidence://cyber-range/lab-001",
      verifiedAt: "2026-02-30T12:00:00.000Z",
      controls: {
        denyEgress: true, blockHostMetadata: true, isolateFromProduction: true,
        isolateOtherLabs: true, enforceResourceLimits: true, expireCredentials: true,
        cleanupOnTermination: true,
      },
    });
    expect(result.structurallyValid).toBe(false);
    expect(result.canStartExercise).toBe(false);
  });

  it("never trusts caller-supplied isolation booleans without a trusted verifier", () => {
    const attestation = validateCyberRangeIsolationAttestation({
      labId: "lab-001", verifierId: "adapter-001",
      evidenceRef: "evidence://cyber-range/lab-001",
      verifiedAt: "2026-12-12T12:00:00.000Z",
      controls: {
        denyEgress: true, blockHostMetadata: true, isolateFromProduction: true,
        isolateOtherLabs: true, enforceResourceLimits: true, expireCredentials: true,
        cleanupOnTermination: true,
      },
    });
    expect(attestation.structurallyValid).toBe(true);
    expect(attestation.trusted).toBe(false);
    expect(attestation.canStartExercise).toBe(false);
  });

  it("normalizes evidence-backed findings only for authorized lab assets", () => {
    const finding = normalizePhantomFinding({
      authorization, now: NOW, id: "finding-001", assetId: "lab-app-001",
      title: "Weak security header", description: "A required header is absent in the generated lab.",
      severity: "medium", confidence: 80,
      evidenceRefs: ["evidence://findings/finding-001"],
    });
    expect(finding.priorityScore).toBe(44);
    expect(finding.evidenceRefs).toEqual(["evidence://findings/finding-001"]);
    expect(() => normalizePhantomFinding({
      authorization, now: NOW, id: "finding-002", assetId: "lab-db-excluded",
      title: "Out of scope", description: "Must be rejected.",
      severity: "high", confidence: 90, evidenceRefs: ["evidence://findings/finding-002"],
    })).toThrow(/outside the exact authorized scope/i);
    expect(() => normalizePhantomFinding({
      authorization, now: NOW, id: "finding-003", assetId: "lab-app-001",
      title: "No evidence", description: "Must have traceable evidence.",
      severity: "high", confidence: 90, evidenceRefs: ["https://unverified.invalid/evidence"],
    })).toThrow(/evidence references/i);
  });

  it("computes Purple Team precision, recall and F1 from explicit ground truth", () => {
    expect(comparePhantomDetections({
      expectedSignalIds: ["signal-001", "signal-002", "signal-003"],
      detectedSignalIds: ["signal-001", "signal-003", "signal-false"],
    })).toEqual({
      truePositive: 2, falsePositive: 1, falseNegative: 1,
      precision: 0.6667, recall: 0.6667, f1: 0.6667,
    });
    expect(() => comparePhantomDetections({
      expectedSignalIds: ["*"], detectedSignalIds: [],
    })).toThrow(/unique, safe, and bounded/i);
  });

  it("routes finding and detection analysis through operation-level security grants", async () => {
    const findingDenied = await invokeSpecialistThroughRuntime({
      requestId: "phantom-finding-denied", component: "ks-p", operation: "normalize-finding",
      input: {
        authorization, now: NOW, id: "finding-004", assetId: "lab-app-001",
        title: "Test finding", description: "Test description.",
        severity: "low", confidence: 75, evidenceRefs: ["evidence://findings/finding-004"],
      },
      grantedPermissions: ["security:inspect"],
    });
    expect(findingDenied.ok).toBe(false);

    const metricsAllowed = await invokeSpecialistThroughRuntime({
      requestId: "phantom-metrics-allowed", component: "ks-p", operation: "compare-detections",
      input: { expectedSignalIds: ["signal-001"], detectedSignalIds: ["signal-001"] },
      grantedPermissions: ["security:inspect"],
    });
    expect(metricsAllowed.ok).toBe(true);
    if (metricsAllowed.ok) expect(metricsAllowed.data).toMatchObject({ truePositive: 1, falsePositive: 0, falseNegative: 0, f1: 1 });
  });


  it("scores risk transparently without presenting the heuristic as CVSS", () => {
    const assessment = assessPhantomRisk({
      finding: {
        id: "finding-risk-001", severity: "critical", confidence: 92,
        evidenceRefs: ["evidence://findings/risk-001"],
      },
      context: {
        exploitability: 90, exposure: "internet", assetCriticality: "critical",
        dataSensitivity: "restricted", activeExploitation: true, compensatingControls: "none",
      },
    });
    expect(assessment).toMatchObject({
      model: "KS-P-EXPLAINABLE-RISK-v1", isCvss: false,
      score: 100, band: "critical", confidence: 92, requiresHumanReview: true,
    });
    expect(assessment.factors.reduce((sum, factor) => sum + factor.weight, 0)).toBeCloseTo(1);
    expect(assessment.recommendedAction).toMatch(/revisão humana imediata/i);
  });

  it("accounts for isolation and strong compensating controls without changing confidence", () => {
    const assessment = assessPhantomRisk({
      finding: {
        id: "finding-risk-002", severity: "low", confidence: 55,
        evidenceRefs: ["vault://findings/risk-002"],
      },
      context: {
        exploitability: 10, exposure: "isolated-lab", assetCriticality: "low",
        dataSensitivity: "public", activeExploitation: false, compensatingControls: "strong",
      },
    });
    expect(assessment.band).toBe("low");
    expect(assessment.confidence).toBe(55);
    expect(assessment.modifiers).toContainEqual(expect.objectContaining({ key: "compensating-controls", points: -12 }));
  });

  it("rejects malformed risk evidence and out-of-range context", () => {
    expect(() => assessPhantomRisk({
      finding: { id: "finding-risk-003", severity: "high", confidence: 80, evidenceRefs: [] },
      context: {
        exploitability: 50, exposure: "internet", assetCriticality: "high",
        dataSensitivity: "confidential", activeExploitation: false, compensatingControls: "none",
      },
    })).toThrow(/valid finding/i);
    expect(() => assessPhantomRisk({
      finding: { id: "finding-risk-004", severity: "high", confidence: 80, evidenceRefs: ["evidence://findings/004"] },
      context: {
        exploitability: 101, exposure: "internet", assetCriticality: "high",
        dataSensitivity: "confidential", activeExploitation: false, compensatingControls: "none",
      },
    })).toThrow(/risk context/i);
  });

  it("routes risk assessment through the central runtime with inspection permission", async () => {
    const denied = await invokeSpecialistThroughRuntime({
      requestId: "phantom-risk-denied", component: "ks-p", operation: "assess-risk",
      input: {
        finding: { id: "finding-risk-005", severity: "high", confidence: 85, evidenceRefs: ["evidence://findings/005"] },
        context: {
          exploitability: 80, exposure: "internet", assetCriticality: "critical",
          dataSensitivity: "restricted", activeExploitation: false, compensatingControls: "none",
        },
      },
      grantedPermissions: ["security:authorize"],
    });
    expect(denied.ok).toBe(false);
    const allowed = await invokeSpecialistThroughRuntime({
      requestId: "phantom-risk-allowed", component: "ks-p", operation: "assess-risk",
      input: {
        finding: { id: "finding-risk-005", severity: "high", confidence: 85, evidenceRefs: ["evidence://findings/005"] },
        context: {
          exploitability: 80, exposure: "internet", assetCriticality: "critical",
          dataSensitivity: "restricted", activeExploitation: false, compensatingControls: "none",
        },
      },
      grantedPermissions: ["security:inspect"],
    });
    expect(allowed.ok).toBe(true);
    if (allowed.ok) expect(allowed.data).toMatchObject({ model: "KS-P-EXPLAINABLE-RISK-v1", isCvss: false });
  });


  it("runs Sentinel static heuristics only for an explicitly authorized generated-lab asset", async () => {
    const result = await runPhantomStaticAssessment({
      authorization, now: NOW, assetId: "lab-app-001", scanId: "static-scan-001",
      files: [{ path: "src/app.ts", content: "function render(input) { return eval(input); }" }],
    });
    expect(result).toMatchObject({
      scanner: "ksi-static-heuristics", status: "executed",
      filesScanned: 1, evidencePersisted: false, executionPerformed: false,
    });
    expect(result.findings).toHaveLength(1);
    expect(result.findings[0]).toMatchObject({
      assetId: "lab-app-001", severity: "high", heuristicConfidence: 75,
      evidence: { sourcePath: "src/app.ts", lineNumber: 1, persistence: "session-only" },
    });
    expect(result.findings[0].evidence.sha256).toMatch(/^[a-f0-9]{64}$/);
  });

  it("rejects static assessment outside scope, for client assets, or without vulnerability authorization", async () => {
    await expect(runPhantomStaticAssessment({
      authorization, now: NOW, assetId: "lab-db-excluded", scanId: "static-scan-002",
      files: [{ path: "src/app.ts", content: "eval(input);" }],
    })).rejects.toThrow(/outside the exact authorized scope/i);
    await expect(runPhantomStaticAssessment({
      authorization: { ...authorization, targetKind: "client-asset" }, now: NOW,
      assetId: "lab-app-001", scanId: "static-scan-003",
      files: [{ path: "src/app.ts", content: "eval(input);" }],
    })).rejects.toThrow(/generated-lab authorization/i);
    await expect(runPhantomStaticAssessment({
      authorization: { ...authorization, allowedTechniques: ["configuration-review"] }, now: NOW,
      assetId: "lab-app-001", scanId: "static-scan-004",
      files: [{ path: "src/app.ts", content: "eval(input);" }],
    })).rejects.toThrow(/not explicitly authorized/i);
  });

  it("routes Sentinel-backed static assessment through the central runtime with both grants", async () => {
    const input = {
      authorization, now: NOW, assetId: "lab-app-001", scanId: "static-scan-005",
      files: [{ path: "src/app.ts", content: "eval(input);" }],
    };
    const denied = await invokeSpecialistThroughRuntime({
      requestId: "phantom-static-denied", component: "ks-p", operation: "run-static-assessment",
      input, grantedPermissions: ["security:inspect"],
    });
    expect(denied.ok).toBe(false);
    const allowed = await invokeSpecialistThroughRuntime({
      requestId: "phantom-static-allowed", component: "ks-p", operation: "run-static-assessment",
      input, grantedPermissions: ["security:inspect", "security:authorize"],
    });
    expect(allowed.ok).toBe(true);
    if (allowed.ok) expect(allowed.data).toMatchObject({ scanner: "ksi-static-heuristics", executionPerformed: false });
  });

  it("routes planning through the central runtime and enforces dedicated grants", async () => {
    const denied = await invokeSpecialistThroughRuntime({
      requestId: "phantom-plan-denied",
      component: "ks-p", operation: "create-lab-plan",
      input: {
        authorization, now: NOW,
        id: "plan-001", ownerId: "owner-001", objective: "Validate detections.",
        labAssetIds: ["lab-app-001"], scenarioIds: ["scenario-001"],
        maxDurationSeconds: 300,
        resourceLimits: { cpuCores: 1, memoryMiB: 512, storageMiB: 512 },
      },
      grantedPermissions: ["security:inspect"],
    });
    expect(denied.ok).toBe(false);
    if (!denied.ok) expect(denied.event.errorCode).toBe("permission_denied");

    const allowed = await invokeSpecialistThroughRuntime({
      requestId: "phantom-plan-allowed",
      component: "ks-p", operation: "create-lab-plan",
      input: {
        authorization, now: NOW,
        id: "plan-001", ownerId: "owner-001", objective: "Validate detections.",
        labAssetIds: ["lab-app-001"], scenarioIds: ["scenario-001"],
        maxDurationSeconds: 300,
        resourceLimits: { cpuCores: 1, memoryMiB: 512, storageMiB: 512 },
      },
      grantedPermissions: ["security:lab-plan"],
    });
    expect(allowed.ok).toBe(true);
    if (allowed.ok) expect(allowed.data).toMatchObject({
      provisioningStatus: "not-provisioned", executionEnabled: false,
    });
  });
});
