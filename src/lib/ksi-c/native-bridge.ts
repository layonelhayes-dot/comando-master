import { registerPlugin } from "@capacitor/core";

export interface KsiNativePlugin {
  getDeviceInfo(): Promise<{ platform: string; model: string; operatingSystem: string; osVersion: string; manufacturer: string; isVirtual: boolean }>;
  getNetworkStatus(): Promise<{ connected: boolean; connectionType: string }>;
  setValue(options: { key: string; value: string }): Promise<void>;
  getValue(options: { key: string }): Promise<{ value: string | null }>;
}

/** First-party Java implementation registered by the generated Android host. */
export const KsiNative = registerPlugin<KsiNativePlugin>("KSINative");
