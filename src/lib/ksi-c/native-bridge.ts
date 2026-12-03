import { registerPlugin } from "@capacitor/core";

export interface KsiNativePlugin {
  getDeviceInfo(): Promise<{ platform: string; model: string; operatingSystem: string; osVersion: string; manufacturer: string; isVirtual: boolean }>;
  getNetworkStatus(): Promise<{ connected: boolean; connectionType: string }>;
  setValue(options: { key: string; value: string }): Promise<void>;
  getValue(options: { key: string }): Promise<{ value: string | null }>;
}

/** Native Kotlin implementation registered by the Android host application. */
export const KsiNative = registerPlugin<KsiNativePlugin>("KSINative");
