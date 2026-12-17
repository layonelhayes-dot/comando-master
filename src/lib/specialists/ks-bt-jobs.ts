import { validateIsolatedRunnerResult, type IsolatedRunnerResult } from "./ks-bt-runner";

export type KsBtJobState = "queued" | "running" | "completed" | "failed" | "cancelled" | "needs_review";
export type KsBtJob = Readonly<{
  id: string;
  userId: string;
  repository: string;
  headSha: string;
  planDigest: string;
  state: KsBtJobState;
  attempts: number;
  maxAttempts: number;
  availableAt: string;
  createdAt: string;
  updatedAt: string;
  leaseToken?: string;
  leaseUntil?: string;
  cancelRequestedAt?: string;
  result?: IsolatedRunnerResult;
}>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const REPOSITORY = /^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/;
const SHA = /^[a-f0-9]{40}$/;
const DIGEST = /^[a-f0-9]{64}$/;
const STATES = new Set<KsBtJobState>(["queued", "running", "completed", "failed", "cancelled", "needs_review"]);

function validTime(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?(?:Z|[+-](?:0\d|1[0-4]):[0-5]\d)$/.test(value)) return false;
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp)) return false;
  const datePart = value.slice(0, 10);
  const date = new Date(datePart + "T00:00:00.000Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === datePart;
}

function cloneJob(job: KsBtJob, patch: Partial<KsBtJob>): KsBtJob {
  return Object.freeze({ ...job, ...patch });
}

export function validateKsBtJob(value: unknown): string[] {
  if (!value || typeof value !== "object" || Array.isArray(value)) return ["KS-BT job must be an object."];
  const job = value as Record<string, unknown>;
  const errors: string[] = [];
  if (typeof job.id !== "string" || !UUID.test(job.id)) errors.push("KS-BT job id must be a UUID.");
  if (typeof job.userId !== "string" || !UUID.test(job.userId)) errors.push("KS-BT job owner id must be a UUID.");
  if (typeof job.repository !== "string" || !REPOSITORY.test(job.repository) || job.repository.split("/").some(part => part === "." || part === "..")) errors.push("KS-BT job repository is invalid.");
  if (typeof job.headSha !== "string" || !SHA.test(job.headSha)) errors.push("KS-BT job requires an immutable commit SHA.");
  if (typeof job.planDigest !== "string" || !DIGEST.test(job.planDigest)) errors.push("KS-BT job plan digest must be SHA-256.");
  if (typeof job.state !== "string" || !STATES.has(job.state as KsBtJobState)) errors.push("KS-BT job state is invalid.");
  if (!Number.isSafeInteger(job.attempts) || (job.attempts as number) < 0) errors.push("KS-BT job attempts must be a non-negative integer.");
  if (!Number.isSafeInteger(job.maxAttempts) || (job.maxAttempts as number) < 1 || (job.maxAttempts as number) > 5) errors.push("KS-BT maxAttempts must be between 1 and 5.");
  if (typeof job.attempts === "number" && typeof job.maxAttempts === "number" && job.attempts > job.maxAttempts) errors.push("KS-BT job attempts exceed maxAttempts.");
  for (const field of ["availableAt", "createdAt", "updatedAt"] as const) {
    if (!validTime(job[field])) errors.push(`KS-BT job ${field} must be a UTC ISO timestamp.`);
  }
  if (validTime(job.createdAt) && validTime(job.updatedAt) && Date.parse(job.updatedAt) < Date.parse(job.createdAt)) {
    errors.push("KS-BT job updatedAt cannot precede createdAt.");
  }
  if (job.state === "running") {
    if (typeof job.leaseToken !== "string" || !UUID.test(job.leaseToken)) errors.push("Running KS-BT job requires a UUID lease token.");
    if (!validTime(job.leaseUntil)) errors.push("Running KS-BT job requires a valid lease expiry.");
    else if (validTime(job.updatedAt) && Date.parse(job.leaseUntil) <= Date.parse(job.updatedAt)) errors.push("Running KS-BT job lease must expire after updatedAt.");
  } else if (job.leaseToken !== undefined || job.leaseUntil !== undefined) {
    errors.push("Non-running KS-BT jobs cannot retain a lease.");
  }
  if (job.cancelRequestedAt !== undefined && !validTime(job.cancelRequestedAt)) errors.push("KS-BT cancellation timestamp is invalid.");
  if (job.cancelRequestedAt !== undefined && job.state !== "running" && job.state !== "cancelled") errors.push("Only running or cancelled jobs may carry a cancellation timestamp.");
  if (job.state === "completed") {
    errors.push(...validateIsolatedRunnerResult(job.result, {
      repository: String(job.repository ?? ""),
      headSha: String(job.headSha ?? ""),
    }));
  }
  return [...new Set(errors)];
}

export function claimKsBtJob(job: KsBtJob, leaseToken: string, now: string, leaseSeconds = 300) {
  const errors = validateKsBtJob(job);
  if (errors.length) return { job: null, errors };
  if (!UUID.test(leaseToken)) errors.push("KS-BT claim requires a fresh UUID lease token.");
  if (!validTime(now)) errors.push("KS-BT claim timestamp must be a UTC ISO timestamp.");
  if (!Number.isSafeInteger(leaseSeconds) || leaseSeconds < 60 || leaseSeconds > 900) errors.push("KS-BT lease must be between 60 and 900 seconds.");
  if (job.state !== "queued") errors.push("Only queued KS-BT jobs can be claimed.");
  if (job.attempts >= job.maxAttempts) errors.push("KS-BT job has exhausted its retry limit.");
  if (Date.parse(job.availableAt) > Date.parse(now)) errors.push("KS-BT job is not available yet.");
  if (errors.length) return { job: null, errors };
  const claimed = cloneJob(job, {
    state: "running",
    attempts: job.attempts + 1,
    leaseToken,
    leaseUntil: new Date(Date.parse(now) + leaseSeconds * 1000).toISOString(),
    updatedAt: now,
  });
  return { job: claimed, errors: [] as string[] };
}

export function heartbeatKsBtJob(job: KsBtJob, leaseToken: string, now: string, leaseSeconds = 300) {
  const errors = validateKsBtJob(job);
  if (errors.length) return { job: null, errors };
  if (job.state !== "running" || job.leaseToken !== leaseToken) errors.push("KS-BT heartbeat lease does not match the active job.");
  if (!validTime(now) || !validTime(job.leaseUntil) || Date.parse(job.leaseUntil) <= Date.parse(now)) errors.push("KS-BT heartbeat cannot renew an expired lease.");
  if (!Number.isSafeInteger(leaseSeconds) || leaseSeconds < 60 || leaseSeconds > 900) errors.push("KS-BT lease must be between 60 and 900 seconds.");
  if (errors.length) return { job: null, errors };
  return { job: cloneJob(job, {
    leaseUntil: new Date(Date.parse(now) + leaseSeconds * 1000).toISOString(),
    updatedAt: now,
  }), errors: [] as string[] };
}

export function requestKsBtJobCancellation(job: KsBtJob, now: string) {
  const errors = validateKsBtJob(job);
  if (errors.length) return { job: null, errors };
  if (!validTime(now)) errors.push("KS-BT cancellation timestamp is invalid.");
  if (job.state === "queued") {
    if (errors.length) return { job: null, errors };
    return { job: cloneJob(job, { state: "cancelled", updatedAt: now, cancelRequestedAt: now }), errors: [] as string[] };
  }
  if (job.state === "running") {
    if (job.cancelRequestedAt) errors.push("KS-BT cancellation has already been requested.");
    if (errors.length) return { job: null, errors };
    return { job: cloneJob(job, { cancelRequestedAt: now, updatedAt: now }), errors: [] as string[] };
  }
  errors.push("Only queued or running KS-BT jobs can be cancelled.");
  return { job: null, errors };
}

export function finalizeKsBtJob(job: KsBtJob, leaseToken: string, now: string, result: IsolatedRunnerResult) {
  const errors = validateKsBtJob(job);
  if (errors.length) return { job: null, errors };
  if (!validTime(now)) errors.push("KS-BT finalization timestamp is invalid.");
  if (job.state !== "running" || job.leaseToken !== leaseToken) errors.push("KS-BT finalization lease does not match the active job.");
  if (!validTime(job.leaseUntil) || Date.parse(job.leaseUntil) <= Date.parse(now)) errors.push("KS-BT cannot finalize after its lease expires.");
  errors.push(...validateIsolatedRunnerResult(result, { repository: job.repository, headSha: job.headSha }));
  if (errors.length) return { job: null, errors: [...new Set(errors)] };
  const cancelled = job.cancelRequestedAt !== undefined;
  const finalState: KsBtJobState = cancelled || result.status === "cancelled"
    ? "cancelled"
    : result.status === "failed" ? "failed" : "completed";
  const { leaseToken: _leaseToken, leaseUntil: _leaseUntil, ...withoutLease } = job;
  return {
    job: Object.freeze({ ...withoutLease, state: finalState, updatedAt: now, result }),
    errors: [] as string[],
  };
}

export function expireKsBtJobLease(job: KsBtJob, now: string) {
  const errors = validateKsBtJob(job);
  if (errors.length) return { job: null, errors };
  if (!validTime(now)) errors.push("KS-BT lease reconciliation timestamp is invalid.");
  if (job.state !== "running" || !validTime(job.leaseUntil) || Date.parse(job.leaseUntil) > Date.parse(now)) {
    errors.push("KS-BT job does not have an expired active lease.");
  }
  if (errors.length) return { job: null, errors };
  const { leaseToken: _leaseToken, leaseUntil: _leaseUntil, ...withoutLease } = job;
  return {
    job: Object.freeze({ ...withoutLease, state: "needs_review", updatedAt: now }),
    errors: [] as string[],
  };
}

/** Requeue is always explicit and is never allowed for an uncertain/expired job. */
export function requeueFailedKsBtJob(job: KsBtJob, now: string, ownerApproved: boolean) {
  const errors = validateKsBtJob(job);
  if (errors.length) return { job: null, errors };
  if (!validTime(now)) errors.push("KS-BT retry timestamp is invalid.");
  if (ownerApproved !== true) errors.push("Explicit owner approval is required to retry a KS-BT job.");
  if (job.state !== "failed") errors.push("Only known-failed KS-BT jobs can be retried; uncertain jobs require review.");
  if (job.attempts >= job.maxAttempts) errors.push("KS-BT job has exhausted its retry limit.");
  if (errors.length) return { job: null, errors };
  const { cancelRequestedAt: _cancelRequestedAt, result: _result, ...withoutCancellation } = job;
  return {
    job: Object.freeze({ ...withoutCancellation, state: "queued", availableAt: now, updatedAt: now }),
    errors: [] as string[],
  };
}
