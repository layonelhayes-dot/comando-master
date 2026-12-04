import type { KsiCCapability } from "./contracts";
import type { KsiBuildTarget } from "./builds";

export interface KsiAppManifest {
  id: string;
  version: string;
  displayName: string;
  target: KsiBuildTarget;
  minimumKsiApi: string;
  requestedCapabilities: readonly KsiCCapability[];
}

const APP_ID = /^[a-z][a-z0-9.-]{2,63}$/;
const SEMVER = /^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/;
const CAPABILITIES = new Set<KsiCCapability>([
  "device.read", "network.read", "camera.permission", "camera.capture",
  "storage.read", "storage.write", "file.read", "file.write",
  "notification.schedule", "cloud.sync",
]);

/** Validates declarative app metadata before a package can enter the KSIC pipeline. */
export function validateKsiAppManifest(value: unknown): value is KsiAppManifest {
  if (!value || typeof value !== "object") return false;
  const manifest = value as Partial<KsiAppManifest>;
  return typeof manifest.id === "string" && APP_ID.test(manifest.id)
    && typeof manifest.version === "string" && SEMVER.test(manifest.version)
    && typeof manifest.displayName === "string" && manifest.displayName.trim().length > 0
    && manifest.displayName.length <= 60
    && (manifest.target === "hybrid" || manifest.target === "native-android")
    && typeof manifest.minimumKsiApi === "string" && SEMVER.test(manifest.minimumKsiApi)
    && Array.isArray(manifest.requestedCapabilities)
    && manifest.requestedCapabilities.length <= CAPABILITIES.size
    && manifest.requestedCapabilities.every(capability => typeof capability === "string" && CAPABILITIES.has(capability))
    && new Set(manifest.requestedCapabilities).size === manifest.requestedCapabilities.length;
}

/** Runtime guard for capability values received from manifests or external data. */
export function isKsiCapability(value: unknown): value is KsiCCapability {
  return typeof value === "string" && CAPABILITIES.has(value as KsiCCapability);
}

/** Deny-by-default capability check; callers must supply explicit user/app grants. */
export function isKsiCapabilityGranted(
  capability: KsiCCapability,
  grantedCapabilities: readonly KsiCCapability[],
): boolean {
  return grantedCapabilities.includes(capability);
}
