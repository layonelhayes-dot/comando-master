import { describe, expect, it } from "vitest";
import {
  claimKsBtJob, expireKsBtJobLease, finalizeKsBtJob, heartbeatKsBtJob,
  requeueFailedKsBtJob, requestKsBtJobCancellation, validateKsBtJob, type KsBtJob,
} from "../lib/specialists/ks-bt-jobs";

const now = "2026-12-12T02:00:00.000Z";
const id = "11111111-1111-4111-8111-111111111111";
const userId = "22222222-2222-4222-8222-222222222222";
const token = "33333333-3333-4333-8333-333333333333";
const sha = "a".repeat(40);
const digest = "b".repeat(64);
const baseJob = (): KsBtJob => ({
  id, userId, repository: "owner/project", headSha: sha, planDigest: digest,
  state: "queued", attempts: 0, maxAttempts: 3, availableAt: now,
  createdAt: now, updatedAt: now,
});

const passingResult = () => ({
  repository: "owner/project", headSha: sha, platform: "node" as const, status: "passed" as const,
  testCount: 2, passed: 2, failed: 0, skipped: 0, durationMs: 100,
  evidenceRefs: ["artifact://tests/report.xml"],
});

describe("KS-BT durable job lifecycle contracts", () => {
  it("validates immutable job identity, plan digest, and bounded attempts", () => {
    expect(validateKsBtJob(baseJob())).toEqual([]);
    expect(validateKsBtJob({ ...baseJob(), headSha: "main" })).toContain("KS-BT job requires an immutable commit SHA.");
    expect(validateKsBtJob({ ...baseJob(), planDigest: "bad" })).toContain("KS-BT job plan digest must be SHA-256.");
    expect(validateKsBtJob({ ...baseJob(), repository: "../project" })).toContain("KS-BT job repository is invalid.");
    expect(validateKsBtJob({ ...baseJob(), updatedAt: "2026-12-12T01:59:59.000Z" })).toContain("KS-BT job updatedAt cannot precede createdAt.");
    expect(validateKsBtJob({ ...baseJob(), maxAttempts: 6 })).toContain("KS-BT maxAttempts must be between 1 and 5.");
  });

  it("claims only due queued jobs and fences them with a fresh lease", () => {
    const claimed = claimKsBtJob(baseJob(), token, now, 300);
    expect(claimed.errors).toEqual([]);
    expect(claimed.job).toMatchObject({ state: "running", attempts: 1, leaseToken: token, leaseUntil: "2026-12-12T02:05:00.000Z" });
    expect(claimKsBtJob(claimed.job!, token, now).errors).toContain("Only queued KS-BT jobs can be claimed.");
    expect(claimKsBtJob({ ...baseJob(), availableAt: "2026-12-12T03:00:00.000Z" }, token, now).errors).toContain("KS-BT job is not available yet.");
  });

  it("renews only the active, unexpired lease token", () => {
    const claimed = claimKsBtJob(baseJob(), token, now).job!;
    expect(heartbeatKsBtJob(claimed, token, "2026-12-12T02:01:00.000Z").job?.leaseUntil).toBe("2026-12-12T02:06:00.000Z");
    expect(heartbeatKsBtJob(claimed, id, "2026-12-12T02:01:00.000Z").errors).toContain("KS-BT heartbeat lease does not match the active job.");
    expect(heartbeatKsBtJob(claimed, token, "2026-12-12T02:06:00.000Z").errors).toContain("KS-BT heartbeat cannot renew an expired lease.");
  });

  it("cancels queued jobs immediately and requests cooperative cancellation for running jobs", () => {
    expect(requestKsBtJobCancellation(baseJob(), now).job?.state).toBe("cancelled");
    const claimed = claimKsBtJob(baseJob(), token, now).job!;
    expect(requestKsBtJobCancellation(claimed, "2026-12-12T02:01:00.000Z").job?.cancelRequestedAt).toBe("2026-12-12T02:01:00.000Z");
  });

  it("finalizes only with the matching active lease and exact repository revision", () => {
    const claimed = claimKsBtJob(baseJob(), token, now).job!;
    const result = finalizeKsBtJob(claimed, token, "2026-12-12T02:01:00.000Z", passingResult());
    expect(result.errors).toEqual([]);
    expect(result.job).toMatchObject({ state: "completed", result: passingResult() });
    expect(result.job?.leaseToken).toBeUndefined();
    expect(finalizeKsBtJob(claimed, id, "2026-12-12T02:01:00.000Z", passingResult()).errors)
      .toContain("KS-BT finalization lease does not match the active job.");
    expect(finalizeKsBtJob(claimed, token, "2026-12-12T02:01:00.000Z", { ...passingResult(), headSha: "c".repeat(40) }).errors)
      .toContain("Runner result commit SHA does not match the requested immutable revision.");
  });

  it("keeps failed runner outcomes failed instead of marking them completed", () => {
    const claimed = claimKsBtJob(baseJob(), token, now).job!;
    const failedResult = {
      ...passingResult(),
      status: "failed" as const,
      testCount: 2,
      passed: 1,
      failed: 1,
      evidenceRefs: ["artifact://tests/failure-report.xml"],
    };
    const result = finalizeKsBtJob(claimed, token, "2026-12-12T02:01:00.000Z", failedResult);
    expect(result.errors).toEqual([]);
    expect(result.job).toMatchObject({ state: "failed", result: failedResult });
  });

  it("never auto-replays expired leases and requires owner approval for known failures", () => {
    const claimed = claimKsBtJob(baseJob(), token, now).job!;
    const expired = expireKsBtJobLease(claimed, "2026-12-12T02:06:00.000Z");
    expect(expired.job?.state).toBe("needs_review");
    expect(requeueFailedKsBtJob(expired.job!, "2026-12-12T02:07:00.000Z", true).errors)
      .toContain("Only known-failed KS-BT jobs can be retried; uncertain jobs require review.");
    const failed = { ...baseJob(), state: "failed" as const, attempts: 1 };
    expect(requeueFailedKsBtJob(failed, "2026-12-12T02:07:00.000Z", false).errors)
      .toContain("Explicit owner approval is required to retry a KS-BT job.");
    expect(requeueFailedKsBtJob(failed, "2026-12-12T02:07:00.000Z", true).job?.state).toBe("queued");
  });

  it("keeps cancellation requests terminal after the active worker finalizes", () => {
    const claimed = claimKsBtJob(baseJob(), token, now).job!;
    const cancelling = requestKsBtJobCancellation(claimed, "2026-12-12T02:01:00.000Z").job!;
    expect(finalizeKsBtJob(cancelling, token, "2026-12-12T02:02:00.000Z", passingResult()).job?.state).toBe("cancelled");
  });
});
