import { scanSecuritySources, type SecuritySourceFile } from "./ks-s";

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
  const parts = datePart.split("-").map(Number);
  const year = parts[0] ?? Number.NaN, month = parts[1] ?? Number.NaN, day = parts[2] ?? Number.NaN;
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
  if (typeof value.authorizationEvidenceRef !== "string" || !EVIDENCE_REF.test(value.authorizationEvidenceRef)) errors.push("A well-formed evidence reference is required; authenticity is not verified here.");
  if (typeof value.ownerApprovalId !== "string" || !SAFE_ID.test(value.ownerApprovalId)) errors.push("An owner approval id is required.");
  const issuedAt = parseStrictTimestamp(value.issuedAt);
  const expiresAt = parseStrictTimestamp(value.expiresAt);
  if (!Number.isFinite(issuedAt) || !Number.isFinite(expiresAt) || expiresAt <= issuedAt) errors.push("Authorization timestamps are invalid.");
  if (typeof value.maxDurationSeconds !== "number" || !Number.isInteger(value.maxDurationSeconds)
    || value.maxDurationSeconds < 1 || value.maxDurationSeconds > 86_400) errors.push("Maximum duration must be between 1 and 86,400 seconds.");
  else if (Number.isFinite(issuedAt) && Number.isFinite(expiresAt)
    && value.maxDurationSeconds > Math.floor((expiresAt - issuedAt) / 1000)) {
    errors.push("Maximum duration cannot exceed the total authorization validity window.");
  }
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
  if (!authorization || !Array.isArray(authorization.targetAssetIds) || !Array.isArray(authorization.excludedAssetIds)) return false;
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


export type PhantomFindingSeverity = "critical" | "high" | "medium" | "low" | "informational";
export type PhantomFinding = Readonly<{
  id: string;
  assetId: string;
  title: string;
  description: string;
  severity: PhantomFindingSeverity;
  confidence: number;
  evidenceRefs: readonly string[];
  priorityScore: number;
}>;

/** Normalizes a finding for a generated lab. Evidence is referenced, never fabricated or fetched. */
export function normalizePhantomFinding(input: {
  authorization: PhantomAuthorization;
  now?: number;
  id: string;
  assetId: string;
  title: string;
  description: string;
  severity: PhantomFindingSeverity;
  confidence: number;
  evidenceRefs: readonly string[];
}): PhantomFinding {
  const authorization = validatePhantomAuthorization(input.authorization, input.now);
  if (!authorization.valid || !authorization.active || input.authorization.targetKind !== "generated-lab") {
    throw new Error("An active generated-lab authorization is required to normalize a Phantom finding.");
  }
  if (!isPhantomAssetInScope(input.authorization, input.assetId)) throw new Error("Finding asset is outside the exact authorized scope.");
  if (!input.authorization.allowedTechniques.includes("vulnerability-assessment")) throw new Error("Vulnerability assessment is not explicitly authorized.");
  if (!SAFE_ID.test(input.id) || typeof input.title !== "string" || !input.title.trim() || input.title.length > 200
    || typeof input.description !== "string" || !input.description.trim() || input.description.length > 4_000) {
    throw new Error("Finding identity, title and description must be valid and bounded.");
  }
  if (!["critical", "high", "medium", "low", "informational"].includes(input.severity)) throw new Error("Unsupported finding severity.");
  if (!Number.isInteger(input.confidence) || input.confidence < 0 || input.confidence > 100) throw new Error("Finding confidence must be an integer from 0 to 100.");
  if (!Array.isArray(input.evidenceRefs) || input.evidenceRefs.length < 1 || input.evidenceRefs.length > 20
    || !input.evidenceRefs.every((ref) => typeof ref === "string" && EVIDENCE_REF.test(ref))
    || new Set(input.evidenceRefs).size !== input.evidenceRefs.length) throw new Error("Findings require unique, bounded evidence references.");
  const severityWeight: Record<PhantomFindingSeverity, number> = {
    critical: 100, high: 80, medium: 55, low: 30, informational: 10,
  };
  const priorityScore = Math.round(severityWeight[input.severity] * (input.confidence / 100));
  return Object.freeze({
    id: input.id, assetId: input.assetId, title: input.title.trim(),
    description: input.description.trim(), severity: input.severity,
    confidence: input.confidence, evidenceRefs: Object.freeze([...input.evidenceRefs]),
    priorityScore,
  });
}

export type PhantomDetectionMetrics = Readonly<{
  truePositive: number;
  falsePositive: number;
  falseNegative: number;
  precision: number;
  recall: number;
  f1: number;
}>;

/** Compares deterministic lab ground truth with observed detections; it does not inspect a live environment. */
export function comparePhantomDetections(input: {
  expectedSignalIds: readonly string[];
  detectedSignalIds: readonly string[];
}): PhantomDetectionMetrics {
  const validIds = (ids: readonly string[]) => Array.isArray(ids) && ids.length <= 500
    && ids.every((id) => typeof id === "string" && SAFE_ID.test(id))
    && new Set(ids).size === ids.length;
  if (!validIds(input.expectedSignalIds) || input.expectedSignalIds.length === 0 || !validIds(input.detectedSignalIds)) {
    throw new Error("Expected and detected signal ids must be unique, safe, and bounded; expected signals cannot be empty.");
  }
  const expected = new Set(input.expectedSignalIds);
  const detected = new Set(input.detectedSignalIds);
  const truePositive = [...expected].filter((id) => detected.has(id)).length;
  const falseNegative = expected.size - truePositive;
  const falsePositive = detected.size - truePositive;
  const precision = truePositive + falsePositive === 0 ? 0 : truePositive / (truePositive + falsePositive);
  const recall = truePositive + falseNegative === 0 ? 0 : truePositive / (truePositive + falseNegative);
  const f1 = precision + recall === 0 ? 0 : 2 * precision * recall / (precision + recall);
  return Object.freeze({
    truePositive, falsePositive, falseNegative,
    precision: Number(precision.toFixed(4)),
    recall: Number(recall.toFixed(4)),
    f1: Number(f1.toFixed(4)),
  });
}

export type PhantomRiskBand = "critical" | "high" | "medium" | "low";
export type PhantomRiskContext = Readonly<{
  exploitability: number;
  exposure: "internet" | "internal" | "isolated-lab";
  assetCriticality: "critical" | "high" | "medium" | "low";
  dataSensitivity: "restricted" | "confidential" | "internal" | "public";
  activeExploitation: boolean;
  compensatingControls: "none" | "partial" | "strong";
}>;

export type PhantomRiskAssessment = Readonly<{
  findingId: string;
  model: "KS-P-EXPLAINABLE-RISK-v1";
  isCvss: false;
  score: number;
  band: PhantomRiskBand;
  confidence: number;
  requiresHumanReview: boolean;
  factors: readonly Readonly<{ key: string; input: string | number; weight: number; contribution: number }>[];
  modifiers: readonly Readonly<{ key: string; points: number; reason: string }>[];
  recommendedAction: string;
}>;

/**
 * Transparent triage heuristic for prioritization, not a CVSS calculator or
 * proof of exploitability. It never executes tests or applies remediation.
 */
export function assessPhantomRisk(input: {
  finding: Pick<PhantomFinding, "id" | "severity" | "confidence" | "evidenceRefs">;
  context: PhantomRiskContext;
}): PhantomRiskAssessment {
  const finding = input?.finding;
  const context = input?.context;
  const severityValues: Record<PhantomFindingSeverity, number> = {
    critical: 100, high: 85, medium: 65, low: 40, informational: 15,
  };
  const exposureValues = { internet: 100, internal: 55, "isolated-lab": 15 } as const;
  const criticalityValues = { critical: 100, high: 80, medium: 55, low: 25 } as const;
  const sensitivityValues = { restricted: 100, confidential: 80, internal: 50, public: 20 } as const;
  if (!finding || !SAFE_ID.test(finding.id) || !Object.prototype.hasOwnProperty.call(severityValues, finding.severity)
    || !Number.isInteger(finding.confidence) || finding.confidence < 0 || finding.confidence > 100
    || !Array.isArray(finding.evidenceRefs) || finding.evidenceRefs.length < 1 || finding.evidenceRefs.length > 20
    || !finding.evidenceRefs.every((ref) => typeof ref === "string" && EVIDENCE_REF.test(ref))
    || new Set(finding.evidenceRefs).size !== finding.evidenceRefs.length) {
    throw new Error("Risk assessment requires a valid finding with bounded evidence references.");
  }
  if (!context || !Number.isInteger(context.exploitability) || context.exploitability < 0 || context.exploitability > 100
    || !Object.prototype.hasOwnProperty.call(exposureValues, context.exposure)
    || !Object.prototype.hasOwnProperty.call(criticalityValues, context.assetCriticality)
    || !Object.prototype.hasOwnProperty.call(sensitivityValues, context.dataSensitivity)
    || typeof context.activeExploitation !== "boolean"
    || !["none", "partial", "strong"].includes(context.compensatingControls)) {
    throw new Error("Risk context contains unsupported values or is outside its bounds.");
  }
  const factors = [
    { key: "severity", input: finding.severity, value: severityValues[finding.severity], weight: 0.35 },
    { key: "exploitability", input: context.exploitability, value: context.exploitability, weight: 0.20 },
    { key: "exposure", input: context.exposure, value: exposureValues[context.exposure], weight: 0.15 },
    { key: "assetCriticality", input: context.assetCriticality, value: criticalityValues[context.assetCriticality], weight: 0.15 },
    { key: "dataSensitivity", input: context.dataSensitivity, value: sensitivityValues[context.dataSensitivity], weight: 0.15 },
  ].map((factor) => ({
    key: factor.key,
    input: factor.input,
    weight: factor.weight,
    contribution: Number((factor.value * factor.weight).toFixed(2)),
  }));
  const baseScore = factors.reduce((total, factor) => total + factor.contribution, 0);
  const activeBonus = context.activeExploitation ? 12 : 0;
  const controlReduction = context.compensatingControls === "strong" ? 12
    : context.compensatingControls === "partial" ? 6 : 0;
  const score = Math.max(0, Math.min(100, Math.round(baseScore + activeBonus - controlReduction)));
  const band: PhantomRiskBand = score >= 85 ? "critical" : score >= 70 ? "high" : score >= 45 ? "medium" : "low";
  const modifiers = [
    ...(activeBonus ? [{ key: "active-exploitation", points: activeBonus, reason: "Exploração ativa declarada aumenta a urgência." }] : []),
    ...(controlReduction ? [{ key: "compensating-controls", points: -controlReduction, reason: "Controles compensatórios reduzem parcialmente a exposição estimada." }] : []),
  ];
  const recommendedAction = band === "critical"
    ? "Escalonar para revisão humana imediata e preparar mitigação autorizada."
    : band === "high"
      ? "Priorizar validação técnica e plano de mitigação com aprovação."
      : band === "medium"
        ? "Programar correção e validar a eficácia dos controles compensatórios."
        : "Registrar e acompanhar no ciclo normal de revisão.";
  return Object.freeze({
    findingId: finding.id,
    model: "KS-P-EXPLAINABLE-RISK-v1",
    isCvss: false,
    score,
    band,
    confidence: finding.confidence,
    requiresHumanReview: band === "critical" || band === "high",
    factors: Object.freeze(factors.map((factor) => Object.freeze(factor))),
    modifiers: Object.freeze(modifiers.map((modifier) => Object.freeze(modifier))),
    recommendedAction,
  });
}

export type PhantomStaticAssessmentFinding = Readonly<{
  id: string;
  assetId: string;
  title: string;
  description: string;
  severity: PhantomFindingSeverity;
  heuristicConfidence: number;
  evidence: Readonly<{
    sourcePath: string;
    lineNumber: number;
    redactedSnippet: string;
    sha256: string;
    persistence: "session-only";
  }>;
}>;

/**
 * Runs Sentinel's bounded static heuristics against a generated-lab source bundle.
 * It requires an active, exact-scope authorization and returns redacted, session-only
 * evidence. It does not inspect client assets, execute code, access the network, or persist files.
 */
export async function runPhantomStaticAssessment(input: {
  authorization: PhantomAuthorization;
  assetId: string;
  scanId: string;
  files: readonly SecuritySourceFile[];
  now?: number;
}) {
  const authorization = validatePhantomAuthorization(input?.authorization, input?.now);
  if (!authorization.valid || !authorization.active
    || input.authorization.targetKind !== "generated-lab") {
    throw new Error("An active generated-lab authorization is required for static assessment.");
  }
  if (!isPhantomAssetInScope(input.authorization, input.assetId)) {
    throw new Error("Static assessment asset is outside the exact authorized scope.");
  }
  if (!input.authorization.allowedTechniques.includes("vulnerability-assessment")) {
    throw new Error("Vulnerability assessment is not explicitly authorized.");
  }
  if (!SAFE_ID.test(input.scanId) || input.scanId.length > 110) throw new Error("A valid static assessment id of at most 110 characters is required.");
  const scan = scanSecuritySources(input.files);
  const severityMap: Record<"critical" | "high" | "medium" | "low" | "info", PhantomFindingSeverity> = {
    critical: "critical", high: "high", medium: "medium", low: "low", info: "informational",
  };
  const confidenceMap = { critical: 85, high: 75, medium: 65, low: 55, info: 45 } as const;
  const findings: PhantomStaticAssessmentFinding[] = [];
  for (let index = 0; index < scan.findings.length; index += 1) {
    const finding = scan.findings[index]!;
    const ruleId = finding.source.startsWith("ksi-static:") ? finding.source.slice("ksi-static:".length) : "unknown-rule";
    const marker = `:${ruleId}:`;
    const markerIndex = finding.id.lastIndexOf(marker);
    const lineNumber = Number(finding.id.slice(finding.id.lastIndexOf(":") + 1));
    const sourceCandidates = input.files.filter(file => finding.id.startsWith(`${file.path.slice(0, 80)}${marker}`));
    const sourcePath = sourceCandidates.length === 1 ? sourceCandidates[0]!.path : "unknown-source";
    if (markerIndex < 0 || !Number.isSafeInteger(lineNumber) || lineNumber < 1 || sourcePath === "unknown-source") {
      throw new Error("Sentinel returned a finding with invalid source provenance.");
    }
    const redactedSnippet = finding.evidence ?? finding.message;
    if (!globalThis.crypto?.subtle) throw new Error("Web Crypto SHA-256 is unavailable for evidence hashing.");
    const digest = await globalThis.crypto.subtle.digest("SHA-256", new TextEncoder().encode(redactedSnippet));
    const sha256 = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
    findings.push(Object.freeze({
      id: `${input.scanId}:f${String(index + 1).padStart(4, "0")}`,
      assetId: input.assetId,
      title: finding.message,
      description: `Regra ${ruleId} identificada em ${sourcePath}, linha ${lineNumber}. Resultado heurístico; requer validação humana.`,
      severity: severityMap[finding.severity],
      heuristicConfidence: confidenceMap[finding.severity],
      evidence: Object.freeze({
        sourcePath, lineNumber, redactedSnippet, sha256, persistence: "session-only" as const,
      }),
    }));
  }
  return Object.freeze({
    scanId: input.scanId,
    authorizationId: input.authorization.id,
    assetId: input.assetId,
    scanner: scan.scanner,
    status: scan.status,
    filesScanned: scan.filesScanned,
    bytesScanned: scan.bytesScanned,
    findings: Object.freeze(findings),
    evidencePersisted: false as const,
    executionPerformed: false as const,
    notice: "Avaliação estática heurística local via KS-S Sentinel; evidências redigidas permanecem apenas nesta resposta e precisam ser persistidas/verificadas antes de integrar uma cadeia de custódia.",
  });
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
  const planningTime = input.now ?? Date.now();
  const remainingAuthorizationSeconds = Math.floor((parseStrictTimestamp(input.authorization.expiresAt) - planningTime) / 1000);
  if (input.maxDurationSeconds > remainingAuthorizationSeconds) throw new Error("Lab duration would extend beyond the authorization expiry.");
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
