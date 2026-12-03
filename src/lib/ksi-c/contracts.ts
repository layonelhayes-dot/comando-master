/** Public, versioned contracts owned by the KSI runtime (KSIC). */
export type KsiCRuntimeState = "cold" | "starting" | "ready" | "degraded" | "stopped";
export type KsiCCapability = "device.read" | "network.read" | "camera.permission" | "camera.capture" | "storage.read" | "storage.write" | "file.read" | "file.write" | "notification.schedule" | "cloud.sync";
export type KsiCModuleState = "registered" | "starting" | "ready" | "degraded" | "stopped";
export interface KsiCModule {
  readonly id: string;
  readonly version: string;
  readonly capabilities: readonly KsiCCapability[];
  readonly dependencies?: readonly string[];
  initialize?(): Promise<void>;
  shutdown?(): Promise<void>;
  healthCheck?(): Promise<boolean>;
}
export interface KsiCModuleInfo { id: string; version: string; state: KsiCModuleState; capabilities: readonly KsiCCapability[]; dependencies: readonly string[]; error?: string; }
export interface KsiCRuntimeInfo {
  name: "KSIC"; version: string; state: KsiCRuntimeState; platform: string; native: boolean;
  capabilities: readonly KsiCCapability[]; modules: readonly KsiCModuleInfo[]; startedAt: string | null;
}
export interface KsiCAdapter {
  isNative(): boolean;
  getDeviceInfo(): Promise<{ platform: string; model: string; operatingSystem: string }>;
  getNetworkStatus(): Promise<{ connected: boolean; connectionType: string }>;
}
