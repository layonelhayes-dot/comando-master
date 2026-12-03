/** Public contracts owned by KSIC (KSI Capacitor-compatible runtime). */
export type KsiCRuntimeState = "cold" | "starting" | "ready" | "degraded";
export type KsiCCapability =
  | "device.read"
  | "network.read"
  | "camera.permission"
  | "storage.read"
  | "storage.write"
  | "notification.schedule";

export interface KsiCRuntimeInfo {
  name: "KSIC";
  version: "0.1.0";
  state: KsiCRuntimeState;
  platform: string;
  native: boolean;
  capabilities: readonly KsiCCapability[];
  startedAt: string;
}

export interface KsiCAdapter {
  isNative(): boolean;
  getDeviceInfo(): Promise<{ platform: string; model: string; operatingSystem: string }>;
  getNetworkStatus(): Promise<{ connected: boolean; connectionType: string }>;
}
