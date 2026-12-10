import type { KsCCapability } from "./contracts";
import type { KsiBuildTarget } from "./builds";

export interface KsiAppManifest {
  id: string;
  version: string;
  displayName: string;
  target: KsiBuildTarget;
  minimumKsiApi: string;
  requestedCapabilities: readonly KsCCapability[];
}

const APP_ID = /^[a-z][a-z0-9]*(?:[.-][a-z0-9]+)*$/;
const SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*)(?:\.(?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*))*))?(?:\+([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/;
const CAPABILITIES = new Set<KsCCapability>([
  "device.read", "network.read", "camera.permission", "camera.capture",
  "storage.read", "storage.write", "file.read", "file.write",
  "notification.schedule",
]);
const TARGETS = new Set<KsiBuildTarget>(["hybrid", "native-android", "ios", "windows"]);
const MAX_VERSION_LENGTH = 64;
const MAX_DISPLAY_NAME_LENGTH = 60;

function isSafeVersion(value: unknown): value is string {
  return typeof value === "string" && value.length <= MAX_VERSION_LENGTH && SEMVER.test(value);
}

/** Validates declarative app metadata before a package can enter the KS-C pipeline. */
export function validateKsiAppManifest(value: unknown): value is KsiAppManifest {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const manifest = value as Partial<KsiAppManifest>;
  return typeof manifest.id === "string" && APP_ID.test(manifest.id)
    && isSafeVersion(manifest.version)
    && typeof manifest.displayName === "string"
    && manifest.displayName.trim().length > 0
    && manifest.displayName.length <= MAX_DISPLAY_NAME_LENGTH
    && !/[\u0000-\u001f\u007f]/.test(manifest.displayName)
    && typeof manifest.target === "string" && TARGETS.has(manifest.target)
    && isSafeVersion(manifest.minimumKsiApi)
    && Array.isArray(manifest.requestedCapabilities)
    && manifest.requestedCapabilities.length <= CAPABILITIES.size
    && manifest.requestedCapabilities.every(isKsCapability)
    && new Set(manifest.requestedCapabilities).size === manifest.requestedCapabilities.length;
}

/** Runtime guard for capability values received from manifests or external data. */
export function isKsCapability(value: unknown): value is KsCCapability {
  return typeof value === "string" && CAPABILITIES.has(value as KsCCapability);
}

/** Deny-by-default capability check; callers must supply explicit user/app grants. */
export function isKsCapabilityGranted(
  capability: KsCCapability,
  grantedCapabilities: readonly KsCCapability[],
): boolean {
  return isKsCapability(capability)
    && Array.isArray(grantedCapabilities)
    && grantedCapabilities.every(isKsCapability)
    && grantedCapabilities.includes(capability);
}
