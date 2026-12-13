import { describe, expect, it, vi, beforeAll } from "vitest";
import { webcrypto } from "node:crypto";
beforeAll(() => { Object.defineProperty(globalThis, "crypto", { value: webcrypto, configurable: true }); });
import { invokeSpecialistThroughRuntime, listSpecialistRuntimeOperations } from "../lib/specialists/runtime";

const baseRequest = {
  requestId: "ksi-runtime-0001",
  component: "ks-i" as const,
  operation: "aggregate",
  input: {
    events: [{
      id: "event-1",
      component: "stinger",
      operation: "build",
      durationMs: 25,
      success: true,
      occurredAt: "2026-12-11T00:00:00.000Z",
    }],
  },
  grantedPermissions: ["project:read"] as const,
};

describe("central specialist runtime", () => {
  it("exposes only the deterministic operations registered for each specialist", () => {
    expect(listSpecialistRuntimeOperations("ks-c").map(item => item.operation)).toEqual(expect.arrayContaining(["validate-build-request", "validate-app-manifest", "create-source-project-plan"]));
    expect(listSpecialistRuntimeOperations("ks-3d").map(item => item.operation)).toContain("create-box");
    expect(listSpecialistRuntimeOperations("ks-t").map(item => item.operation)).toEqual(expect.arrayContaining(["evaluate", "rank", "report"]));
    expect(listSpecialistRuntimeOperations("ks-n").map(item => item.operation)).toContain("validate-pinned-target");
    expect(listSpecialistRuntimeOperations("ks-ts").find(item => item.operation === "create-entry")?.requiredPermissions).toEqual(["finance:write"]);
    expect(listSpecialistRuntimeOperations("ks-p").map(item => item.operation)).toEqual(expect.arrayContaining([
      "run-synthetic-scenario",
      "create-response-plan",
      "prepare-lab-job",
      "evaluate-lab-run-transition",
      "recover-expired-lab-lease",
      "correlate-detections",
      "build-case-timeline",
      "create-case-report",
      "verify-case-report",
      "verify-signed-case-report",
      "evaluate-report-signer-trust",
      "verify-runtime-attestation",
      "verify-cleanup-receipt",
    ]));
    expect(listSpecialistRuntimeOperations("ks-f")).toEqual([]);
    expect(listSpecialistRuntimeOperations("ks-db")).toEqual([]);
  });

  it("runs KS-C build-contract validation before any package dispatch", async () => {
    const result = await invokeSpecialistThroughRuntime({
      requestId: "ksi-runtime-ksc",
      component: "ks-c",
      operation: "validate-build-request",
      input: { request: { appName: "KSI Test", applicationId: "com.ksi.test", target: "native-android", variant: "debug", sourceRevision: "a".repeat(40) } },
      grantedPermissions: ["project:read"],
    });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.data).toMatchObject({ valid: true, errors: [] });
  });

  it("validates KS-C app manifests and immutable source intake plans", async () => {
    const manifest = await invokeSpecialistThroughRuntime({
      requestId: "ksi-runtime-ksc-manifest",
      component: "ks-c",
      operation: "validate-app-manifest",
      input: { manifest: { id: "com.ksi.sample", version: "1.0.0", displayName: "KSI Sample", target: "ios", minimumKsiApi: "1.0.0", requestedCapabilities: ["network.read"] } },
      grantedPermissions: ["project:read"],
    });
    expect(manifest.ok).toBe(true);
    if (manifest.ok) expect(manifest.data).toEqual({ valid: true });

    const intake = await invokeSpecialistThroughRuntime({
      requestId: "ksi-runtime-ksc-intake",
      component: "ks-c",
      operation: "create-source-project-plan",
      input: {
        request: { repository: "owner/sample", appName: "KSI Sample", applicationId: "com.ksi.sample", target: "ios", variant: "release", sourceRevision: "b".repeat(40) },
        sourcePaths: ["package.json", "capacitor.config.ts"],
      },
      grantedPermissions: ["project:read"],
    });
    expect(intake.ok).toBe(true);
    if (intake.ok) expect(intake.data).toMatchObject({ valid: true, stack: "capacitor", plan: { target: "ios", sourceRevision: "b".repeat(40) } });
  });

  it("dispatches registered local operations and emits metadata-only events", async () => {
    const onEvent = vi.fn();
    const result = await invokeSpecialistThroughRuntime(baseRequest, {
      now: (() => { let value = 10; return () => value++; })(),
      timestamp: () => "2026-12-11T00:00:00.000Z",
      onEvent,
    });

    expect(result.ok).toBe(true);
    expect(result.event).toMatchObject({
      requestId: baseRequest.requestId,
      component: "ks-i",
      operation: "aggregate",
      outcome: "succeeded",
    });
    expect(onEvent).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(result.event)).not.toContain("event-1");
  });


  it("does not convert a successful operation into a failure when the telemetry sink fails", async () => {
    const result = await invokeSpecialistThroughRuntime(baseRequest, {
      onEvent: async () => { throw new Error("telemetry unavailable"); },
    });
    expect(result.ok).toBe(true);
    expect(result.telemetryDelivered).toBe(false);
  });


  it("routes encrypted KS-V backup creation through read-scoped runtime permissions", async () => {
    const result = await invokeSpecialistThroughRuntime({
      requestId: "ksi-runtime-vault",
      component: "ks-v",
      operation: "encrypt-backup",
      input: { files: [{ path: "src/a.ts", content: "export const a = 1;" }], passphrase: "vault-passphrase-long-enough" },
      grantedPermissions: ["project:read"],
    });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.data).toMatchObject({ version: 1, cipher: "AES-256-GCM" });
  });

  it("routes runner planning and pinned connector validation through operation-level grants", async () => {
    const runner = await invokeSpecialistThroughRuntime({
      requestId: "ksi-runtime-runner",
      component: "ks-bt",
      operation: "create-runner-plan",
      input: { repository: "owner/project", headSha: "a".repeat(40), paths: ["package.json", "package-lock.json"] },
      grantedPermissions: ["project:read"],
    });
    expect(runner.ok).toBe(true);

    const pinned = await invokeSpecialistThroughRuntime({
      requestId: "ksi-runtime-network",
      component: "ks-n",
      operation: "validate-pinned-target",
      input: { url: "https://api.example.com", resolvedAddresses: ["8.8.8.8"], connectedAddress: "8.8.8.8" },
      grantedPermissions: ["network:read"],
    });
    expect(pinned.ok).toBe(true);
  });

  it("rejects operations when the caller lacks the operation-specific permission", async () => {
    const result = await invokeSpecialistThroughRuntime({
      ...baseRequest,
      grantedPermissions: [],
    });

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.event.errorCode).toBe("permission_denied");
  });

  it("does not require write permission for read-only treasury analysis", async () => {
    const result = await invokeSpecialistThroughRuntime({
      requestId: "ksi-runtime-0002",
      component: "ks-ts",
      operation: "summarize",
      input: { entries: [] },
      grantedPermissions: ["finance:read"],
    });

    expect(result.ok).toBe(true);
  });

  it("keeps KS-DB and KS-F blocked even when permissions are supplied", async () => {
    for (const component of ["ks-db", "ks-f"] as const) {
      const result = await invokeSpecialistThroughRuntime({
        requestId: `ksi-runtime-${component}`,
        component,
        operation: "inspect",
        input: {},
        grantedPermissions: ["database:read", "database:write", "repository:read", "repository:write"],
      });
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.event.errorCode).toBe("component_disabled");
    }
  });

  it("rejects unknown operations and malformed request identifiers", async () => {
    const unknown = await invokeSpecialistThroughRuntime({ ...baseRequest, operation: "shell" });
    const invalid = await invokeSpecialistThroughRuntime({ ...baseRequest, requestId: "bad" });

    expect(unknown.ok).toBe(false);
    if (!unknown.ok) expect(unknown.event.errorCode).toBe("unknown_operation");
    expect(invalid.ok).toBe(false);
    if (!invalid.ok) expect(invalid.event.errorCode).toBe("invalid_request_id");
  });

  it("reports local operation failures without exposing the input payload in telemetry", async () => {
    const onEvent = vi.fn();
    const result = await invokeSpecialistThroughRuntime({
      ...baseRequest,
      operation: "aggregate",
      input: null,
    }, { onEvent });

    expect(result.ok).toBe(false);
    expect(onEvent).toHaveBeenCalledWith(expect.objectContaining({
      outcome: "failed",
      errorCode: "specialist_operation_failed",
    }));
    expect(JSON.stringify(onEvent.mock.calls)).not.toContain("secret");
  });
  it("fails closed for malformed, unknown, duplicate, or oversized permission grants", async () => {
    const malformedGrants = [
      null,
      {},
      "project:read",
      [null],
      ["admin"],
      ["project:read", "project:read"],
      Array.from({ length: 14 }, () => "project:read"),
    ];
    for (const grants of malformedGrants) {
      const result = await invokeSpecialistThroughRuntime({
        ...baseRequest,
        grantedPermissions: grants as never,
      });
      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.event.errorCode).toBe("invalid_runtime_request");
    }
  });

  it("does not resolve inherited object properties as registered operations", async () => {
    for (const operation of ["constructor", "toString", "__proto__"]) {
      const result = await invokeSpecialistThroughRuntime({
        ...baseRequest,
        operation,
      });
      expect(result.ok).toBe(false);
      if (!result.ok) expect(["unknown_operation", "invalid_runtime_request"]).toContain(result.event.errorCode);
    }
  });


  it("routes the KS-BT delivery gate through the central read-only runtime", async () => {
    const sha = "e".repeat(40);
    const result = await invokeSpecialistThroughRuntime({
      requestId: "ksi-runtime-delivery-gate",
      component: "ks-bt",
      operation: "evaluate-delivery-gate",
      input: {
        repository: "owner/project",
        headSha: sha,
        build: { repository: "owner/project", headSha: sha, status: "passed", artifactRefs: ["artifact://build/1"] },
        tests: {
          repository: "owner/project", headSha: sha, platform: "node", status: "passed",
          testCount: 2, passed: 2, failed: 0, skipped: 0, durationMs: 20,
          evidenceRefs: ["artifact://tests/1"],
        },
        security: {
          repository: "owner/project", headSha: sha, status: "passed",
          criticalFindings: 0, highFindings: 0, evidenceRefs: ["artifact://security/1"],
        },
      },
      grantedPermissions: ["project:read"],
    });
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.data).toMatchObject({ status: "ready", headSha: sha });
  });

});
