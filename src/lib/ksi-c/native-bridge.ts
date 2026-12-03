import { registerPlugin } from "@capacitor/core";

export interface KsiNativePlugin {
  getDeviceInfo(): Promise<{ platform: string; model: string; operatingSystem: string; osVersion: string; manufacturer: string; isVirtual: boolean }>;
  getNetworkStatus(): Promise<{ connected: boolean; connectionType: string }>;
  checkCameraPermission(): Promise<{ camera: string }>;
  requestCameraPermission(): Promise<{ camera: string }>;
  capturePhoto(): Promise<{ data: string; format: "jpeg" }>;
  checkNotificationPermission(): Promise<{ display: string }>;
  requestNotificationPermission(): Promise<{ display: string }>;
  scheduleNotification(options: { id: number; title: string; body: string; at: number }): Promise<{ id: number }>;
  setValue(options: { key: string; value: string }): Promise<void>;
  getValue(options: { key: string }): Promise<{ value: string | null }>;
  writeFile(options: { name: string; data: string }): Promise<{ uri: string }>;
  readFile(options: { name: string }): Promise<{ data: string }>;
}

/** First-party Java implementation registered by the generated Android host. */
export const KsiNative = registerPlugin<KsiNativePlugin>("KSINative");
