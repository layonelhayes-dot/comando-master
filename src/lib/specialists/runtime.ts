import type { SpecialistId, SpecialistPermission } from "./contracts";
import { getSpecialist } from "./registry";
import { invokeSpecialistLocalOperation } from "./index";

export type SpecialistRuntimeEvent = Readonly<{
  requestId: string;
  component: SpecialistId | "ksi";
  operation: string;
  outcome: "succeeded" | "rejected" | "failed";
  occurredAt: string;
  durationMs: number;
  errorCode?: string;
}>;

export type SpecialistRuntimeRequest = Readonly<{
  requestId: string;
  component: SpecialistId;
  operation: string;
  input: unknown;
  grantedPermissions: readonly SpecialistPermission[];
}>;

export type SpecialistRuntimeResult =
  | Readonly<{ ok: true; data: unknown; event: SpecialistRuntimeEvent; telemetryDelivered: boolean }>
  | Readonly<{ ok: false; error: string; event: SpecialistRuntimeEvent; telemetryDelivered: boolean }>;

type OperationPermissionMap = Readonly<Record<string, readonly SpecialistPermission[]>>;

/**
 * Permissions are assigned per operation, not copied wholesale from the component
 * descriptor. This keeps read-only analysis from requiring write permissions.
 */
const OPERATION_PERMISSIONS: Partial<Record<SpecialistId, OperationPermissionMap>> = {
  "ks-c": {
    "validate-build-request": ["project:read"],
    "validate-app-manifest": ["project:read"],
    "create-source-project-plan": ["project:read"],
  },
  "ks-bt": {
    "create-runner-plan": ["project:read"],
    "validate-runner-result": ["project:read"],
    "evaluate-delivery-gate": ["project:read"],
    "create-test-plan": ["project:read"],
    "summarize-results": ["project:read"],
    "group-failures": ["project:read"],
    "evaluate-plan": ["project:read"],
  },
  "ks-t": {
    evaluate: ["project:read"],
    rank: ["project:read"],
    report: ["project:read"],
  },
  "ks-3d": {
    "create-box": ["assets:write"],
    "create-sphere": ["assets:write"],
    "create-cylinder": ["assets:write"],
    "create-cone": ["assets:write"],
    "validate-mesh": ["assets:write"],
    "transform-mesh": ["assets:write"],
    "merge-meshes": ["assets:write"],
    "mesh-bounds": ["assets:write"],
    "export-obj": ["assets:write"],
    "export-stl": ["assets:write"],
  },
  "ks-s": {
    "scan-sources": ["security:inspect", "project:read"],
    "inspect-evidence": ["security:inspect"],
    "normalize-findings": ["security:inspect"],
    report: ["security:inspect"],
  },
  "ks-v": {
    "encrypt-backup": ["project:read"],
    "decrypt-backup": ["project:read"],
    "create-manifest": ["project:read"],
    "verify-manifest": ["project:read"],
    "restore-preflight": ["project:read"],
    "signed-restore-preflight": ["project:read"],
  },
  "ks-i": {
    aggregate: ["project:read"],
    bottlenecks: ["project:read"],
    report: ["project:read"],
    "latency-distribution": ["project:read"],
  },
  "ks-n": {
    "validate-endpoint": ["network:read"],
    "retry-delay": ["network:read"],
    "can-invoke": ["network:read"],
    "validate-resolved-addresses": ["network:read"],
    "validate-redirect-chain": ["network:read"],
    "validate-pinned-target": ["network:read"],
  },
  "ks-ts": {
    "create-entry": ["finance:write"],
    summarize: ["finance:read"],
    budget: ["finance:read"],
  },
  "ks-p": {
    "validate-authorization": ["security:authorize"],
    "evaluate-operation": ["security:authorize"],
    "create-lab-plan": ["security:lab-plan"],
    "validate-isolation-attestation": ["security:lab-plan"],
    "normalize-finding": ["security:authorize"],
    "compare-detections": ["security:inspect"],
    "assess-risk": ["security:inspect"],
    "run-static-assessment": ["security:inspect", "security:authorize"],
    "run-synthetic-scenario": ["security:inspect", "security:authorize"],
    "list-synthetic-scenarios": ["security:inspect"],
    "create-response-plan": ["security:inspect"],
    "prepare-lab-job": ["security:lab-plan", "security:authorize"],
    "evaluate-lab-run-transition": ["security:lab-plan"],
    "recover-expired-lab-lease": ["security:lab-plan"],
    "correlate-detections": ["security:inspect"],
    "build-case-timeline": ["security:inspect"],
    "create-case-report": ["security:inspect"],
    "verify-case-report": ["security:inspect"],
    "verify-signed-case-report": ["security:inspect"],
    "evaluate-report-signer-trust": ["security:inspect"],
    "verify-runtime-attestation": ["security:lab-plan"],
    "verify-cleanup-receipt": ["security:lab-plan"],
  },
};

export type SpecialistRuntimeOperation = Readonly<{
  operation: string;
  requiredPermissions: readonly SpecialistPermission[];
}>;

/** Lists only operations registered in the central deterministic runtime. */
export function listSpecialistRuntimeOperations(component: SpecialistId): readonly SpecialistRuntimeOperation[] {
  const operations = OPERATION_PERMISSIONS[component];
  if (!operations) return [];
  return Object.entries(operations).map(([operation, requiredPermissions]) => Object.freeze({
    operation,
    requiredPermissions: Object.freeze([...(requiredPermissions ?? [])]),
  }));
}

const REQUEST_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{7,127}$/;
const OPERATION_PATTERN = /^[a-z0-9][a-z0-9-]{0,63}$/;
const ALLOWED_PERMISSIONS = new Set<SpecialistPermission>([
  "project:read", "project:write", "tests:run", "network:read", "network:write",
  "assets:write", "security:inspect", "security:authorize", "security:lab-plan", "finance:read", "finance:write",
  "database:read", "database:write", "repository:read", "repository:write",
]);
const monotonicNow = () => (typeof performance !== "undefined" ? performance.now() : Date.now());

function createEvent(
  request: SpecialistRuntimeRequest,
  outcome: SpecialistRuntimeEvent["outcome"],
  occurredAt: string,
  durationMs: number,
  errorCode?: string,
): SpecialistRuntimeEvent {
  return Object.freeze({
    requestId: request.requestId,
    component: request.component,
    operation: request.operation,
    outcome,
    occurredAt,
    durationMs: Math.max(0, Math.round(durationMs)),
    ...(errorCode ? { errorCode } : {}),
  });
}

/**
 * Safe in-process runtime for deterministic specialist operations.
 * It enforces operation-level permissions and emits metadata-only events.
 * It does not persist events or execute network, shell, filesystem, database,
 * payment, deployment, or repository operations.
 */
export async function invokeSpecialistThroughRuntime(
  request: SpecialistRuntimeRequest,
  options: Readonly<{
    now?: () => number;
    timestamp?: () => string;
    onEvent?: (event: SpecialistRuntimeEvent) => void | Promise<void>;
  }> = {},
): Promise<SpecialistRuntimeResult> {
  const started = (options.now ?? monotonicNow)();
  const timestamp = options.timestamp ?? (() => new Date().toISOString());
  const deliverEvent = async (event: SpecialistRuntimeEvent): Promise<boolean> => {
    if (!options.onEvent) return false;
    try {
      await options.onEvent(event);
      return true;
    } catch {
      return false;
    }
  };
  const finish = async (
    outcome: SpecialistRuntimeEvent["outcome"],
    error?: string,
    errorCode?: string,
  ): Promise<SpecialistRuntimeResult> => {
    const event = createEvent(
      request,
      outcome,
      timestamp(),
      (options.now ?? monotonicNow)() - started,
      errorCode,
    );
    const telemetryDelivered = await deliverEvent(event);
    return error
      ? { ok: false, error, event, telemetryDelivered }
      : { ok: true, data: undefined, event, telemetryDelivered };
  };

  if (!request || typeof request !== "object" || typeof request.requestId !== "string" || !REQUEST_ID_PATTERN.test(request.requestId)) {
    const event: SpecialistRuntimeEvent = Object.freeze({
      requestId: "invalid-request",
      component: "ksi",
      operation: "request-validation",
      outcome: "rejected",
      occurredAt: timestamp(),
      durationMs: 0,
      errorCode: "invalid_request_id",
    });
    const telemetryDelivered = await deliverEvent(event);
    return { ok: false, error: "A valid requestId (8–128 safe characters) is required.", event, telemetryDelivered };
  }

  if (typeof request.component !== "string" || typeof request.operation !== "string"
    || !OPERATION_PATTERN.test(request.operation)
    || !Array.isArray(request.grantedPermissions)
    || request.grantedPermissions.length > ALLOWED_PERMISSIONS.size
    || !request.grantedPermissions.every((permission) =>
      typeof permission === "string" && ALLOWED_PERMISSIONS.has(permission as SpecialistPermission))
    || new Set(request.grantedPermissions).size !== request.grantedPermissions.length) {
    const event: SpecialistRuntimeEvent = Object.freeze({
      requestId: request.requestId,
      component: "ksi",
      operation: "request-validation",
      outcome: "rejected",
      occurredAt: timestamp(),
      durationMs: Math.max(0, Math.round((options.now ?? monotonicNow)() - started)),
      errorCode: "invalid_runtime_request",
    });
    const telemetryDelivered = await deliverEvent(event);
    return { ok: false, error: "The specialist request contains malformed component, operation, or permission data.", event, telemetryDelivered };
  }

  const descriptor = getSpecialist(request.component);
  if (!descriptor) return await finish("rejected", "Unknown specialist.", "unknown_component");
  if (descriptor.status === "development-only") {
    return await finish("rejected", `${request.component.toUpperCase()} remains development-only.`, "component_disabled");
  }

  const operationMap = OPERATION_PERMISSIONS[request.component];
  const permissions = operationMap && Object.prototype.hasOwnProperty.call(operationMap, request.operation)
    ? operationMap[request.operation]
    : undefined;
  if (!permissions) return await finish("rejected", "Operation is not registered in the central runtime.", "unknown_operation");

  const granted = new Set(request.grantedPermissions);
  const missing = permissions.filter(permission => !granted.has(permission));
  if (missing.length) {
    return await finish("rejected", `Missing permission(s): ${missing.join(", ")}.`, "permission_denied");
  }

  const result = await invokeSpecialistLocalOperation(request.component, request.operation, request.input);
  if (!result.ok) return await finish("failed", result.error, "specialist_operation_failed");

  const event = createEvent(request, "succeeded", timestamp(), (options.now ?? monotonicNow)() - started);
  const telemetryDelivered = await deliverEvent(event);
  return { ok: true, data: result.data, event, telemetryDelivered };
}
