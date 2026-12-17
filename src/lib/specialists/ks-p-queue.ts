import { validatePhantomAuthorization, type PhantomAuthorization } from "./ks-p";

export type PhantomLabProfile = "static-analysis" | "web-app-lab" | "api-lab" | "mobile-app-lab" | "network-lab";
export type PhantomLabResourceLimits = Readonly<{
  cpuMillicores: number;
  memoryMiB: number;
  diskMiB: number;
  timeoutSeconds: number;
  maxAttempts: number;
}>;
export type PhantomLabNetworkPolicy = Readonly<{
  egress: "deny-all";
  internetAccess: false;
  publicDns: false;
  hostNetwork: false;
  allowedDestinations: readonly [];
}>;
export type PhantomLabAuthorizationRecord = PhantomAuthorization & Readonly<{
  rowId: string;
  tenantId: string;
  caseId: string;
  verificationStatus: "pending" | "verified" | "rejected";
  revokedAt: string | null;
}>;
export type PhantomLabJobRequest = Readonly<{
  jobId: string;
  tenantId: string;
  caseId: string;
  authorizationRowId: string;
  assetId: string;
  profile: PhantomLabProfile;
  imageDigest: string;
  resources: PhantomLabResourceLimits;
  network: PhantomLabNetworkPolicy;
}>;
export type PhantomLabRunStatus =
  | "queued" | "leased" | "running" | "cancel-requested" | "cleanup-pending"
  | "retry-wait" | "completed" | "failed" | "cancelled" | "quarantined";

export type PhantomLabTransitionInput = Readonly<{
  from: PhantomLabRunStatus;
  to: PhantomLabRunStatus;
  attempts: number;
  maxAttempts: number;
  leaseOwner?: string;
  actorLeaseOwner?: string;
  leaseExpiresAt?: string;
  now?: number;
  cleanupVerified?: boolean;
  isolationVerified?: boolean;
  requesterAuthorized?: boolean;
  supervisorApproved?: boolean;
}>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SAFE_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{2,127}$/;
const IMAGE_DIGEST = /^sha256:[a-f0-9]{64}$/;
const ISO_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/;

const PROFILE_TECHNIQUES: Readonly<Record<PhantomLabProfile, readonly PhantomAuthorization["allowedTechniques"][number][]>> = {
  "static-analysis": ["asset-inventory", "configuration-review", "vulnerability-assessment"],
  "web-app-lab": ["web-security-review"],
  "api-lab": ["api-security-review"],
  "mobile-app-lab": ["mobile-security-review"],
  "network-lab": ["network-security-review"],
};

const TRANSITIONS: Readonly<Record<PhantomLabRunStatus, readonly PhantomLabRunStatus[]>> = {
  queued: ["leased", "cancel-requested", "cancelled"],
  leased: ["running", "cancel-requested", "cleanup-pending", "quarantined"],
  running: ["cancel-requested", "cleanup-pending", "quarantined"],
  "cancel-requested": ["cleanup-pending", "quarantined"],
  "cleanup-pending": ["completed", "retry-wait", "failed", "cancelled", "quarantined"],
  "retry-wait": ["queued", "cancelled"],
  completed: [],
  failed: [],
  cancelled: [],
  quarantined: ["cleanup-pending"],
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}
function validIsoTime(value: unknown): number {
  if (typeof value !== "string" || !ISO_TIME.test(value)) return Number.NaN;
  const [year, month, day] = value.slice(0, 10).split("-").map(Number);
  if (year === undefined || month === undefined || day === undefined) return Number.NaN;
  const calendar = new Date(Date.UTC(year, month - 1, day));
  if (calendar.getUTCFullYear() !== year || calendar.getUTCMonth() !== month - 1
    || calendar.getUTCDate() !== day) return Number.NaN;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.getTime() : Number.NaN;
}
function boundedInteger(value: unknown, min: number, max: number): boolean {
  return typeof value === "number" && Number.isInteger(value) && value >= min && value <= max;
}

function hasOnlyKeys(value: unknown, allowed: readonly string[]): boolean {
  return isRecord(value) && Object.keys(value).every(key => allowed.includes(key));
}

/**
 * Validates a declarative lab request. It never enqueues or starts a worker.
 * Only generated-lab assets and verified, active authorizations are accepted.
 */
export function preparePhantomLabJob(input: {
  request: PhantomLabJobRequest;
  authorization: PhantomLabAuthorizationRecord;
  now?: number;
}): {
  valid: boolean;
  eligibleForTrustedQueue: boolean;
  executionEnabled: false;
  queueStatus: "not-enqueued";
  blockers: string[];
  errors: string[];
} {
  const { request, authorization } = input;
  const now = input.now ?? Date.now();
  const errors: string[] = [];
  const blockers = ["trusted-isolated-runner-not-integrated"];

  if (!hasOnlyKeys(request, ["jobId","tenantId","caseId","authorizationRowId","assetId","profile","imageDigest","resources","network"])) {
    errors.push("Lab request contains unknown or invalid fields.");
  }
  if (!request || !UUID.test(request.jobId) || !UUID.test(request.tenantId)
    || !UUID.test(request.caseId) || !UUID.test(request.authorizationRowId)) {
    errors.push("Job, tenant, case and authorization row IDs must be UUIDs.");
  }
  if (!request || !SAFE_ID.test(request.assetId)) errors.push("A safe generated-lab asset ID is required.");
  if (!request || !Object.hasOwn(PROFILE_TECHNIQUES, request.profile)) errors.push("Unsupported lab profile.");
  if (!request || !IMAGE_DIGEST.test(request.imageDigest)) errors.push("Lab image must be pinned by an immutable SHA-256 digest.");

  if (!hasOnlyKeys(authorization, ["id","ownerId","purpose","targetKind","targetAssetIds","excludedAssetIds","allowedTechniques","authorizationEvidenceRef","ownerApprovalId","issuedAt","expiresAt","maxDurationSeconds","rowId","tenantId","caseId","verificationStatus","revokedAt"])) {
    errors.push("Persisted authorization contains unknown or invalid fields.");
  }
  if (!authorization || authorization.verificationStatus !== "verified" || authorization.revokedAt !== null) {
    errors.push("A verified, non-revoked authorization is required.");
  } else {
    if (!UUID.test(authorization.rowId) || !UUID.test(authorization.tenantId) || !UUID.test(authorization.caseId)
      || request.tenantId !== authorization.tenantId
      || request.caseId !== authorization.caseId
      || request.authorizationRowId !== authorization.rowId) {
      errors.push("The lab request must bind to the exact persisted tenant, case and authorization row.");
    }
    const validation = validatePhantomAuthorization(authorization, now);
    if (!validation.valid || !validation.active) errors.push("The authorization must be structurally valid and active.");
    if (authorization.targetKind !== "generated-lab") errors.push("Cyber Range jobs may target generated-lab assets only.");
    if (request && !authorization.targetAssetIds.includes(request.assetId)) errors.push("The lab asset is outside the exact authorized scope.");
    if (request && authorization.excludedAssetIds.includes(request.assetId)) errors.push("The lab asset is explicitly excluded.");
    if (request && Object.hasOwn(PROFILE_TECHNIQUES, request.profile)
      && !PROFILE_TECHNIQUES[request.profile].some(technique => authorization.allowedTechniques.includes(technique))) {
      errors.push("The authorization does not permit the selected lab profile.");
    }
    if (request && request.resources && request.resources.timeoutSeconds > authorization.maxDurationSeconds) {
      errors.push("Lab timeout exceeds the authorization duration limit.");
    }
  }

  if (!request || !hasOnlyKeys(request.resources, ["cpuMillicores","memoryMiB","diskMiB","timeoutSeconds","maxAttempts"])
    || !boundedInteger(request.resources.cpuMillicores, 100, 4000)
    || !boundedInteger(request.resources.memoryMiB, 128, 8192)
    || !boundedInteger(request.resources.diskMiB, 128, 16384)
    || !boundedInteger(request.resources.timeoutSeconds, 1, 3600)
    || !boundedInteger(request.resources.maxAttempts, 1, 3)) {
    errors.push("Resource limits are missing or exceed the bounded lab profile.");
  }

  if (!request || !hasOnlyKeys(request.network, ["egress","internetAccess","publicDns","hostNetwork","allowedDestinations"])
    || request.network.egress !== "deny-all"
    || request.network.internetAccess !== false
    || request.network.publicDns !== false
    || request.network.hostNetwork !== false
    || !Array.isArray(request.network.allowedDestinations)
    || request.network.allowedDestinations.length !== 0) {
    errors.push("Lab network policy must deny all egress, public DNS and host networking.");
  }

  return {
    valid: errors.length === 0,
    eligibleForTrustedQueue: errors.length === 0,
    executionEnabled: false,
    queueStatus: "not-enqueued",
    blockers,
    errors,
  };
}

/**
 * Checks queue lifecycle transitions. Expired leases are never automatically
 * requeued: an isolated runner may still be alive and must be quarantined.
 */
export function evaluatePhantomLabRunTransition(input: PhantomLabTransitionInput): {
  valid: boolean;
  errors: string[];
  nextStatus: PhantomLabRunStatus | null;
  executionAllowed: false;
} {
  const errors: string[] = [];
  const now = input.now ?? Date.now();
  if (!Number.isInteger(input.attempts) || input.attempts < 0
    || !Number.isInteger(input.maxAttempts) || input.maxAttempts < 1 || input.maxAttempts > 3
    || input.attempts > input.maxAttempts) {
    errors.push("Attempt counters are invalid.");
  }
  if (!TRANSITIONS[input.from]?.includes(input.to)) errors.push("The requested queue state transition is not allowed.");

  const workerOwned = ["leased", "running", "cancel-requested", "cleanup-pending"].includes(input.from);
  const workerTransition = ["leased", "running", "cleanup-pending", "completed", "retry-wait", "failed", "cancelled"].includes(input.to);
  if (workerOwned && workerTransition
    && (!input.leaseOwner || !SAFE_ID.test(input.leaseOwner)
      || input.actorLeaseOwner !== input.leaseOwner)) {
    errors.push("The current lease owner must authorize this worker transition.");
  }
  if (input.to === "leased") {
    const expiry = validIsoTime(input.leaseExpiresAt);
    if (!input.leaseOwner || !SAFE_ID.test(input.leaseOwner)
      || input.actorLeaseOwner !== input.leaseOwner || !Number.isFinite(expiry)
      || expiry <= now || expiry > now + 5 * 60 * 1000 || input.attempts < 1) {
      errors.push("A bounded, worker-owned lease and incremented attempt counter are required to claim a job.");
    }
  }
  if (input.to === "running") {
    const expiry = validIsoTime(input.leaseExpiresAt);
    if (!Number.isFinite(expiry) || expiry <= now) errors.push("A live worker lease is required to start a job.");
  }
  if (input.to === "cancel-requested" && input.requesterAuthorized !== true) {
    errors.push("A tenant-authorized requester is required to request cancellation.");
  }
  if (input.from === "quarantined" && input.to === "cleanup-pending" && input.supervisorApproved !== true) {
    errors.push("Quarantined runner recovery requires explicit supervisor approval.");
  }
  if (["completed", "retry-wait", "failed"].includes(input.to)
    || (input.to === "cancelled" && workerOwned)) {
    if (input.cleanupVerified !== true) errors.push("Runner cleanup must be independently verified before finalization.");
  }
  if (input.to === "completed" && input.isolationVerified !== true) {
    errors.push("Isolation must be independently verified before marking a lab run complete.");
  }
  if (input.to === "retry-wait" && input.attempts >= input.maxAttempts) {
    errors.push("The job has exhausted its retry budget.");
  }
  if (input.to === "quarantined" && input.cleanupVerified === true) {
    errors.push("A cleaned runner should use a normal cleanup transition, not quarantine.");
  }

  return {
    valid: errors.length === 0,
    errors,
    nextStatus: errors.length === 0 ? input.to : null,
    executionAllowed: false,
  };
}

export function recoverExpiredPhantomLabLease(input: {
  status: PhantomLabRunStatus;
  leaseExpiresAt: string;
  now?: number;
}): {
  expired: boolean;
  nextStatus: PhantomLabRunStatus;
  requeueAutomatically: false;
  cleanupRequired: boolean;
  reason: string;
} {
  const expiry = validIsoTime(input.leaseExpiresAt);
  const now = input.now ?? Date.now();
  const active = input.status === "leased" || input.status === "running" || input.status === "cancel-requested";
  const expired = active && (!Number.isFinite(expiry) || expiry <= now);
  return {
    expired,
    nextStatus: expired ? "quarantined" : input.status,
    requeueAutomatically: false,
    cleanupRequired: expired,
    reason: expired
      ? "Worker lease expired or is malformed; isolate and verify cleanup before any retry."
      : "No expired active lease was detected.",
  };
}
