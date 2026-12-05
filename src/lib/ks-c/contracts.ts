/** Public, versioned contracts owned by the KSI runtime (KS-C). */
export type KsCRuntimeState = "cold" | "starting" | "ready" | "degraded" | "stopped";
export type KsCCapability = "device.read" | "network.read" | "camera.permission" | "camera.capture" | "storage.read" | "storage.write" | "file.read" | "file.write" | "notification.schedule";
export type KsCModuleState = "registered" | "starting" | "ready" | "degraded" | "stopped";
export interface KsCModule {
  readonly id: string;
  readonly version: string;
  readonly capabilities: readonly KsCCapability[];
  readonly dependencies?: readonly string[];
  initialize?(): Promise<void>;
  shutdown?(): Promise<void>;
  healthCheck?(): Promise<boolean>;
}
export interface KsCModuleInfo { id: string; version: string; state: KsCModuleState; capabilities: readonly KsCCapability[]; dependencies: readonly string[]; error?: string; }
export interface KsCRuntimeInfo {
  name: "KS-C"; version: string; state: KsCRuntimeState; platform: string; native: boolean;
  capabilities: readonly KsCCapability[]; modules: readonly KsCModuleInfo[]; startedAt: string | null;
}
export interface KsCAdapter {
  isNative(): boolean;
  getDeviceInfo(): Promise<{ platform: string; model: string; operatingSystem: string }>;
  getNetworkStatus(): Promise<{ connected: boolean; connectionType: string }>;
}
