import {
  getKsiDeviceInfo,
  getKsiNetworkStatus,
  isKsiNative,
  KSI_CAPABILITIES,
} from "../ksi-core/native";
import type { KsiCAdapter, KsiCRuntimeInfo } from "./contracts";

const adapter: KsiCAdapter = {
  isNative: isKsiNative,
  getDeviceInfo: getKsiDeviceInfo,
  getNetworkStatus: getKsiNetworkStatus,
};

let runtimeInfo: KsiCRuntimeInfo | null = null;
let bootPromise: Promise<KsiCRuntimeInfo> | null = null;

/**
 * KSIC is the platform-owned runtime boundary. The current adapter uses
 * Capacitor internally while native Kotlin services are implemented and
 * validated capability-by-capability. App features must target this API,
 * never import Capacitor plugins directly.
 */
export function bootKsiCRuntime(): Promise<KsiCRuntimeInfo> {
  if (runtimeInfo?.state === "ready") return Promise.resolve(runtimeInfo);
  if (bootPromise) return bootPromise;

  bootPromise = (async () => {
    const startedAt = new Date().toISOString();
    try {
      const device = await adapter.getDeviceInfo();
      await adapter.getNetworkStatus();
      runtimeInfo = {
        name: "KSIC",
        version: "0.1.0",
        state: "ready",
        platform: device.platform,
        native: adapter.isNative(),
        capabilities: KSI_CAPABILITIES,
        startedAt,
      };
    } catch (error) {
      runtimeInfo = {
        name: "KSIC",
        version: "0.1.0",
        state: "degraded",
        platform: "unknown",
        native: adapter.isNative(),
        capabilities: [],
        startedAt,
      };
      bootPromise = null;
      throw error;
    }
    return runtimeInfo;
  })();

  return bootPromise;
}

export function getKsiCRuntimeInfo(): KsiCRuntimeInfo | null {
  return runtimeInfo;
}
