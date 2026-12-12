export type PhantomTechnique =
  | "asset-inventory" | "configuration-review" | "vulnerability-assessment"
  | "web-security-review" | "api-security-review" | "mobile-security-review"
  | "network-security-review" | "detection-validation" | "incident-tabletop";

export type PhantomAuthorization = Readonly<{
  id: string;
  ownerId: string;
  purpose: string;
  targetKind: "generated-lab" | "client-asset";
  targetAssetIds: readonly string[];
  excludedAssetIds: readonly string[];
  allowedTechniques: readonly PhantomTechnique[];
  authorizationEvidenceRef: string;
  ownerApprovalId: string;
  issuedAt: string;
  expiresAt: string;
  maxDurationSeconds: number;
}>;

export type PhantomOperationImpact = "observe" | "analyze" | "lab-exercise" | "reversible-response" | "high-impact";

const MAX_ASSETS = 100;
const MAX_TECHNIQUES = 30;
const TECHNIQUES = new Set<PhantomTechnique>([
  "asset-inventory", "configuration-review", "vulnerability-assessment",
  "web-security-review", "api-security-review", "mobile-security-review",
  "network-security-review", "detection-validation", "incident-tabletop",
]);
const SAFE_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{2,127}$/;
const EVIDENCE_REF = /^(?:evidence|vault):\/\/(?!\.{1,2}(?:\/|$))(?!.*\/\.{1,2}(?:\/|$))[A-Za-z0-9._:/-]{3,240}$/;
const ISO_TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}
function parseStrictTimestamp(value: unknown): number {
  if (typeof value !== "string") return Number.NaN;
  const match = ISO_TIMESTAMP.exec(value);
  if (!match) return Number.NaN;
  const datePart = value.slice(0, 10);
  const [year, month, day] = datePart.split("-").map(Number);
  const calendarDate = new Date(Date.UTC(year, month - 1, day));
  if (calendarDate.getUTCFullYear() !== year || calendarDate.getUTCMonth() !== month - 1 || calendarDate.getUTCDate() !== day) return Number.NaN;
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? timestamp : Number.NaN;
}
function uniqueSafeIds(value: unknown): value is readonly string[] {
  return Array.isArray(value) && value.length > 0 && value.length <= MAX_ASSETS
    && value.every((item) => typeof item === "string" && SAFE_ID.test(item))
    && new Set(value).size === value.length;
}

/** Validates an authorization record. It does not authenticate its issuer or verify the referenced evidence. */
export function validatePhantomAuthorization(
  value: unknown,
  now: number = Date.now(),
): { valid: boolean; active: boolean; errors: string[] } {
  if (!isRecord(value)) return { valid: false, active: false, errors: ["Authorization must be an object."] };
  const errors: string[] = [];
  if (typeof value.id !== "string" || !SAFE_ID.test(value.id)) errors.push("Invalid authorization id.");
  if (typeof value.ownerId !== "string" || !SAFE_ID.test(value.ownerId)) errors.push("A valid owner id is required.");
  if (typeof value.purpose !== "string" || !value.purpose.trim() || value.purpose.length > 500) errors.push("A bounded purpose is required.");
  if (value.targetKind !== "generated-lab" && value.targetKind !== "client-asset") errors.push("Unsupported target kind.");
  if (!uniqueSafeIds(value.targetAssetIds)) errors.push("Target assets must be a non-empty, unique list of safe identifiers.");
  if (!Array.isArray(value.excludedAssetIds) || value.excludedAssetIds.length > MAX_ASSETS
    || !value.excludedAssetIds.every((item) => typeof item === "string" && SAFE_ID.test(item))
    || new Set(value.excludedAssetIds).size !== value.excludedAssetIds.length) errors.push("Excluded assets must be a bounded, unique list of safe identifiers.");
  if (!Array.isArray(value.allowedTechniques) || value.allowedTechniques.length === 0
    || value.allowedTechniques.length > MAX_TECHNIQUES
    || !value.allowedTechniques.every((item) => TECHNIQUES.has(item as PhantomTechnique))
    || new Set(value.allowedTechniques).size !== value.allowedTechniques.length) errors.push("Allowed techniques must be a non-empty list of supported techniques.");
  if (typeof value.authorizationEvidenceRef !== "string" || !EVIDENCE_REF.test(value.authorizationEvidenceRef)) errors.push("A verifiable evidence reference is required.");
  if (typeof value.ownerApprovalId !== "string" || !SAFE_ID.test(value.ownerApprovalId)) errors.push("An owner approval id is required.");
  const issuedAt = parseStrictTimestamp(value.issuedAt);
  const expiresAt = parseStrictTimestamp(value.expiresAt);
  if (!Number.isFinite(issuedAt) || !Number.isFinite(expiresAt) || expiresAt <= issuedAt) errors.push("Authorization timestamps are invalid.");
  if (typeof value.maxDurationSeconds !== "number" || !Number.isInteger(value.maxDurationSeconds)
    || value.maxDurationSeconds < 1 || value.maxDurationSeconds > 86_400) errors.push("Maximum duration must be between 1 and 86,400 seconds.");
  if (Array.isArray(value.targetAssetIds) && Array.isArray(value.excludedAssetIds)
    && value.targetAssetIds.some((asset) => (value.excludedAssetIds as unknown[]).includes(asset))) errors.push("An asset cannot be both included and excluded.");
  const valid = errors.length === 0;
  return { valid, active: valid && issuedAt <= now && expiresAt > now, errors };
}

/** Exact-match scope check: no wildcards, suffix matching, DNS expansion, or implicit sub-assets. */
export function isPhantomAssetInScope(
  authorization: PhantomAuthorization,
  assetId: string,
): boolean {
  if (typeof assetId !== "string" || !SAFE_ID.test(assetId)) return false;
  if (authorization.excludedAssetIds.includes(assetId)) return false;
  return authorization.targetAssetIds.includes(assetId);
}

/**
 * Produces a policy decision only. It never launches scans, exploits, network calls,
 * containment, or changes to an asset.
 */
export function evaluatePhantomOperation(input: {
  authorization: PhantomAuthorization;
  assetId: string;
  impact: PhantomOperationImpact;
  technique: PhantomTechnique;
  now?: number;
}): {
  decision: "denied" | "eligible-for-lab-planning" | "approval-required";
  executionPermitted: false;
  reason: string;
} {
  const validation = validatePhantomAuthorization(input.authorization, input.now);
  if (!validation.valid || !validation.active) {
    return { decision: "denied", executionPermitted: false, reason: "Authorization is invalid, expired, or not yet active." };
  }
  if (input.authorization.targetKind !== "generated-lab") {
    return { decision: "denied", executionPermitted: false, reason: "Client-asset authorization requires an external authorization verifier that is not integrated." };
  }
  if (!isPhantomAssetInScope(input.authorization, input.assetId)) {
    return { decision: "denied", executionPermitted: false, reason: "Asset is outside the exact authorized scope or explicitly excluded." };
  }
  if (!TECHNIQUES.has(input.technique) || !input.authorization.allowedTechniques.includes(input.technique)) {
    return { decision: "denied", executionPermitted: false, reason: "Technique is not explicitly authorized." };
  }
  if (!["observe", "analyze", "lab-exercise", "reversible-response", "high-impact"].includes(input.impact)) {
    return { decision: "denied", executionPermitted: false, reason: "Unknown operation impact; deny by default." };
  }
  if (input.impact === "high-impact" || input.impact === "reversible-response") {
    return { decision: "approval-required", executionPermitted: false, reason: "Response and high-impact operations require a separate, operation-specific approval." };
  }
  if (input.impact === "lab-exercise") {
    return { decision: "eligible-for-lab-planning", executionPermitted: false, reason: "Eligible for planning only; no trusted isolated executor is connected." };
  }
  return { decision: "eligible-for-lab-planning", executionPermitted: false, reason: "Policy check passed for planning; execution remains disabled." };
}

export type CyberRangePlan = Readonly<{
  id: string;
  ownerId: string;
  objective: string;
  labAssetIds: readonly string[];
  scenarioIds: readonly string[];
  maxDurationSeconds: number;
  resourceLimits: Readonly<{ cpuCores: number; memoryMiB: number; storageMiB: number }>;
  networkPolicy: "deny-egress";
  isolationRequired: true;
  provisioningStatus: "not-provisioned";
  executionEnabled: false;
}>;

/** Creates a bounded plan only. Provisioning and exercise execution are intentionally unavailable. */
export function createCyberRangePlan(input: {
  authorization: PhantomAuthorization;
  now?: number;
  id: string;
  ownerId: string;
  objective: string;
  labAssetIds: readonly string[];
  scenarioIds: readonly string[];
  maxDurationSeconds: number;
  resourceLimits: { cpuCores: number; memoryMiB: number; storageMiB: number };
}): CyberRangePlan {
  if (!SAFE_ID.test(input.id) || !SAFE_ID.test(input.ownerId)) throw new Error("A valid plan id and owner id are required.");
  const authorizationCheck = validatePhantomAuthorization(input.authorization, input.now);
  if (!authorizationCheck.valid || !authorizationCheck.active) throw new Error("An active, structurally valid authorization is required to plan a Cyber Range exercise.");
  if (input.authorization.targetKind !== "generated-lab" || input.authorization.ownerId !== input.ownerId) throw new Error("The authorization must belong to this owner and target a generated lab.");
  if (typeof input.objective !== "string" || !input.objective.trim() || input.objective.length > 500) throw new Error("A bounded exercise objective is required.");
  if (!uniqueSafeIds(input.labAssetIds)) throw new Error("Lab assets must be a non-empty, unique list of safe identifiers.");
  if (input.labAssetIds.some((assetId) => !isPhantomAssetInScope(input.authorization, assetId))) throw new Error("Every lab asset must be explicitly included in the authorization and not excluded.");
  if (!Array.isArray(input.scenarioIds) || input.scenarioIds.length < 1 || input.scenarioIds.length > 50
    || !input.scenarioIds.every((id) => typeof id === "string" && SAFE_ID.test(id))
    || new Set(input.scenarioIds).size !== input.scenarioIds.length) throw new Error("Scenario ids must be a bounded, unique list.");
  if (!Number.isInteger(input.maxDurationSeconds) || input.maxDurationSeconds < 1 || input.maxDurationSeconds > 3_600) throw new Error("Lab duration must be between 1 and 3,600 seconds.");
  if (input.maxDurationSeconds > input.authorization.maxDurationSeconds) throw new Error("Lab duration exceeds the authorization maximum.");
  const limits = input.resourceLimits;
  if (!limits || !Number.isInteger(limits.cpuCores) || limits.cpuCores < 1 || limits.cpuCores > 8
    || !Number.isInteger(limits.memoryMiB) || limits.memoryMiB < 256 || limits.memoryMiB > 16_384
    || !Number.isInteger(limits.storageMiB) || limits.storageMiB < 64 || limits.storageMiB > 20_480) {
    throw new Error("Resource limits exceed the safe planning bounds.");
  }
  return Object.freeze({
    id: input.id, ownerId: input.ownerId, objective: input.objective.trim(),
    labAssetIds: Object.freeze([...input.labAssetIds]), scenarioIds: Object.freeze([...input.scenarioIds]),
    maxDurationSeconds: input.maxDurationSeconds,
    resourceLimits: Object.freeze({ ...limits }),
    networkPolicy: "deny-egress", isolationRequired: true,
    provisioningStatus: "not-provisioned", executionEnabled: false,
  });
}

export type CyberRangeIsolationAttestation = Readonly<{
  labId: string;
  verifierId: string;
  evidenceRef: string;
  verifiedAt: string;
  controls: Readonly<{
    denyEgress: boolean;
    blockHostMetadata: boolean;
    isolateFromProduction: boolean;
    isolateOtherLabs: boolean;
    enforceResourceLimits: boolean;
    expireCredentials: boolean;
    cleanupOnTermination: boolean;
  }>;
}>;

/**
 * Checks attestation shape and required controls. Until a trusted provider verifier
 * and signed evidence chain are integrated, a positive attestation is never trusted.
 */
export function validateCyberRangeIsolationAttestation(value: unknown): {
  structurallyValid: boolean;
  trusted: false;
  canStartExercise: false;
  missingControls: string[];
  errors: string[];
} {
  if (!isRecord(value)) return {
    structurallyValid: false, trusted: false, canStartExercise: false,
    missingControls: ["denyEgress", "blockHostMetadata", "isolateFromProduction", "isolateOtherLabs", "enforceResourceLimits", "expireCredentials", "cleanupOnTermination"],
    errors: ["Isolation attestation must be an object."],
  };
  const errors: string[] = [];
  if (typeof value.labId !== "string" || !SAFE_ID.test(value.labId)) errors.push("Invalid lab id.");
  if (typeof value.verifierId !== "string" || !SAFE_ID.test(value.verifierId)) errors.push("Invalid verifier id.");
  if (typeof value.evidenceRef !== "string" || !EVIDENCE_REF.test(value.evidenceRef)) errors.push("A bounded evidence reference is required.");
  if (!Number.isFinite(parseStrictTimestamp(value.verifiedAt))) errors.push("A valid timezone-qualified verification timestamp is required.");
  const controls = isRecord(value.controls) ? value.controls : {};
  const required = ["denyEgress", "blockHostMetadata", "isolateFromProduction", "isolateOtherLabs", "enforceResourceLimits", "expireCredentials", "cleanupOnTermination"] as const;
  const missingControls = required.filter((key) => controls[key] !== true);
  const structurallyValid = errors.length === 0;
  return {
    structurallyValid, trusted: false, canStartExercise: false, missingControls,
    errors: [...errors, ...(structurallyValid ? ["No trusted isolation verifier is integrated; attestation cannot authorize execution."] : [])],
  };
}
