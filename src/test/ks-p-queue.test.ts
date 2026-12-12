import { describe, expect, it } from "vitest";
import {
  evaluatePhantomLabRunTransition,
  preparePhantomLabJob,
  recoverExpiredPhantomLabLease,
  type PhantomLabJobRequest,
  type PhantomLabAuthorizationRecord,
} from "../lib/specialists/ks-p-queue";
import { invokeSpecialistThroughRuntime } from "../lib/specialists/runtime";

const NOW = Date.parse("2026-12-12T12:00:00.000Z");
const tenantId = "11111111-1111-4111-8111-111111111111";
const caseId = "22222222-2222-4222-8222-222222222222";
const authorizationRowId = "33333333-3333-4333-8333-333333333333";

const authorization: PhantomLabAuthorizationRecord = {
  id: "auth-lab-001",
  rowId: authorizationRowId,
  tenantId,
  caseId,
  ownerId: "owner-001",
  purpose: "Avaliação de um laboratório gerado e isolado.",
  targetKind: "generated-lab",
  targetAssetIds: ["lab-api-001"],
  excludedAssetIds: ["lab-prod-001"],
  allowedTechniques: ["api-security-review"],
  authorizationEvidenceRef: "evidence://authorizations/lab-001",
  ownerApprovalId: "approval-lab-001",
  issuedAt: "2026-12-12T11:00:00.000Z",
  expiresAt: "2026-12-12T13:00:00.000Z",
  maxDurationSeconds: 1800,
  verificationStatus: "verified",
  revokedAt: null,
};

const request: PhantomLabJobRequest = {
  jobId: "44444444-4444-4444-8444-444444444444",
  tenantId,
  caseId,
  authorizationRowId,
  assetId: "lab-api-001",
  profile: "api-lab",
  imageDigest: `sha256:${"a".repeat(64)}`,
  resources: {
    cpuMillicores: 1000,
    memoryMiB: 1024,
    diskMiB: 2048,
    timeoutSeconds: 1200,
    maxAttempts: 2,
  },
  network: {
    egress: "deny-all",
    internetAccess: false,
    publicDns: false,
    hostNetwork: false,
    allowedDestinations: [],
  },
};

describe("KS-P Cyber Range queue policy", () => {
  it("validates a generated-lab request without enabling or enqueueing execution", () => {
    const result = preparePhantomLabJob({ request, authorization, now: NOW });
    expect(result).toMatchObject({
      valid: true,
      eligibleForTrustedQueue: true,
      executionEnabled: false,
      queueStatus: "not-enqueued",
      blockers: ["trusted-isolated-runner-not-integrated"],
      errors: [],
    });
  });

  it("rejects unverified, revoked, expired and non-lab authorizations", () => {
    expect(preparePhantomLabJob({
      request, authorization: { ...authorization, verificationStatus: "pending" }, now: NOW,
    }).valid).toBe(false);
    expect(preparePhantomLabJob({
      request, authorization: { ...authorization, revokedAt: "2026-12-12T11:30:00.000Z" }, now: NOW,
    }).valid).toBe(false);
    expect(preparePhantomLabJob({
      request, authorization: { ...authorization, expiresAt: "2026-12-12T11:30:00.000Z" }, now: NOW,
    }).valid).toBe(false);
    expect(preparePhantomLabJob({
      request, authorization: { ...authorization, targetKind: "client-asset" }, now: NOW,
    }).valid).toBe(false);
  });

  it("rejects a request bound to a different persisted tenant, case or authorization row", () => {
    expect(preparePhantomLabJob({
      request: { ...request, tenantId: "99999999-9999-4999-8999-999999999999" },
      authorization, now: NOW,
    }).errors).toContain("The lab request must bind to the exact persisted tenant, case and authorization row.");
    expect(preparePhantomLabJob({
      request: { ...request, caseId: "99999999-9999-4999-8999-999999999999" },
      authorization, now: NOW,
    }).valid).toBe(false);
    expect(preparePhantomLabJob({
      request: { ...request, authorizationRowId: "99999999-9999-4999-8999-999999999999" },
      authorization, now: NOW,
    }).valid).toBe(false);
  });

  it("rejects scope, profile, digest, resource and network-policy mismatches", () => {
    expect(preparePhantomLabJob({
      request: { ...request, assetId: "lab-other-001" }, authorization, now: NOW,
    }).errors).toContain("The lab asset is outside the exact authorized scope.");
    expect(preparePhantomLabJob({
      request: { ...request, profile: "web-app-lab" }, authorization, now: NOW,
    }).errors).toContain("The authorization does not permit the selected lab profile.");
    expect(preparePhantomLabJob({
      request: { ...request, imageDigest: "latest" }, authorization, now: NOW,
    }).valid).toBe(false);
    expect(preparePhantomLabJob({
      request: { ...request, resources: { ...request.resources, timeoutSeconds: 1900 } }, authorization, now: NOW,
    }).valid).toBe(false);
    expect(preparePhantomLabJob({
      request: { ...request, network: { ...request.network, egress: "allow" as never } }, authorization, now: NOW,
    }).valid).toBe(false);
    expect(preparePhantomLabJob({
      request: { ...request, network: { ...request.network, allowEgress: true } as never }, authorization, now: NOW,
    }).valid).toBe(false);
    expect(preparePhantomLabJob({
      request: { ...request, resources: { ...request.resources, gpu: true } as never }, authorization, now: NOW,
    }).valid).toBe(false);
    expect(preparePhantomLabJob({
      request: { ...request, privileged: true } as never, authorization, now: NOW,
    }).valid).toBe(false);
  });

  it("requires a bounded lease and the claiming worker identity", () => {
    const good = evaluatePhantomLabRunTransition({
      from: "queued", to: "leased", attempts: 1, maxAttempts: 2,
      leaseOwner: "worker-001", actorLeaseOwner: "worker-001",
      leaseExpiresAt: "2026-12-12T12:04:00.000Z", now: NOW,
    });
    expect(good).toMatchObject({ valid: true, nextStatus: "leased", executionAllowed: false });

    const wrongOwner = evaluatePhantomLabRunTransition({
      from: "queued", to: "leased", attempts: 1, maxAttempts: 2,
      leaseOwner: "worker-001", actorLeaseOwner: "worker-002",
      leaseExpiresAt: "2026-12-12T12:04:00.000Z", now: NOW,
    });
    expect(wrongOwner.valid).toBe(false);

    const overlongLease = evaluatePhantomLabRunTransition({
      from: "queued", to: "leased", attempts: 1, maxAttempts: 2,
      leaseOwner: "worker-001", actorLeaseOwner: "worker-001",
      leaseExpiresAt: "2026-12-12T12:10:00.000Z", now: NOW,
    });
    expect(overlongLease.valid).toBe(false);
  });

  it("requires cleanup and isolation proof before completion", () => {
    const input = {
      from: "cleanup-pending" as const, to: "completed" as const,
      attempts: 1, maxAttempts: 2, leaseOwner: "worker-001",
      actorLeaseOwner: "worker-001", cleanupVerified: true,
    };
    expect(evaluatePhantomLabRunTransition(input).valid).toBe(false);
    expect(evaluatePhantomLabRunTransition({ ...input, isolationVerified: true })).toMatchObject({
      valid: true, nextStatus: "completed",
    });
  });

  it("requires cleanup before retry and blocks retry after the attempt budget", () => {
    const base = {
      from: "cleanup-pending" as const, to: "retry-wait" as const,
      attempts: 1, maxAttempts: 2, leaseOwner: "worker-001",
      actorLeaseOwner: "worker-001",
    };
    expect(evaluatePhantomLabRunTransition(base).valid).toBe(false);
    expect(evaluatePhantomLabRunTransition({ ...base, cleanupVerified: true }).valid).toBe(true);
    expect(evaluatePhantomLabRunTransition({
      ...base, attempts: 2, cleanupVerified: true,
    }).valid).toBe(false);
  });

  it("quarantines expired leases instead of automatically requeueing them", () => {
    expect(recoverExpiredPhantomLabLease({
      status: "running", leaseExpiresAt: "2026-12-12T11:59:00.000Z", now: NOW,
    })).toMatchObject({
      expired: true, nextStatus: "quarantined",
      requeueAutomatically: false, cleanupRequired: true,
    });
    expect(recoverExpiredPhantomLabLease({
      status: "leased", leaseExpiresAt: "not-a-time", now: NOW,
    })).toMatchObject({ expired: true, nextStatus: "quarantined", cleanupRequired: true });
  });

  it("requires supervisor approval to recover a quarantined runner", () => {
    const input = {
      from: "quarantined" as const, to: "cleanup-pending" as const,
      attempts: 1, maxAttempts: 2,
    };
    expect(evaluatePhantomLabRunTransition(input).valid).toBe(false);
    expect(evaluatePhantomLabRunTransition({ ...input, supervisorApproved: true }).valid).toBe(true);
  });

  it("requires a tenant-authorized requester to request cancellation", () => {
    const input = {
      from: "running" as const, to: "cancel-requested" as const,
      attempts: 1, maxAttempts: 2,
    };
    expect(evaluatePhantomLabRunTransition(input).valid).toBe(false);
    expect(evaluatePhantomLabRunTransition({ ...input, requesterAuthorized: true }).valid).toBe(true);
  });

  it("enforces the central runtime grant for lab queue planning", async () => {
    const denied = await invokeSpecialistThroughRuntime({
      requestId: "phantom-queue-denied", component: "ks-p",
      operation: "prepare-lab-job", input: { request, authorization, now: NOW },
      grantedPermissions: ["security:inspect"],
    });
    expect(denied.ok).toBe(false);

    const allowed = await invokeSpecialistThroughRuntime({
      requestId: "phantom-queue-allowed", component: "ks-p",
      operation: "prepare-lab-job", input: { request, authorization, now: NOW },
      grantedPermissions: ["security:lab-plan", "security:authorize"],
    });
    expect(allowed.ok).toBe(true);
    if (allowed.ok) expect(allowed.data).toMatchObject({ executionEnabled: false, queueStatus: "not-enqueued" });
  });
});
