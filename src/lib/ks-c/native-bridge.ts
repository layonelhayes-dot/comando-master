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

type KsiHostRequest = { id: string; method: string; args: Record<string, unknown> };
type KsiHostResponse = { id: string; ok: boolean; result?: unknown; error?: string };
type KsiHostMessageEvent = { data: unknown };
type KsiHostObject = {
  platform?: string;
  postMessage(message: string): void;
  addEventListener(type: "message", listener: (event: KsiHostMessageEvent) => void): void;
  removeEventListener?(type: "message", listener: (event: KsiHostMessageEvent) => void): void;
};

declare global {
  interface Window { KSIHost?: KsiHostObject }
}

const pendingHostCalls = new Map<string, { resolve: (value: unknown) => void; reject: (reason: Error) => void; timer: ReturnType<typeof setTimeout> }>();
let hostSequence = 0;
let listenerInstalled = false;
const ALLOWED_HOST_METHODS = new Set(["device.info", "network.status", "storage.set", "storage.get", "file.write", "file.read", "camera.permission", "camera.capture", "notification.schedule"]);
const MAX_ANDROID_HOST_MESSAGE_BYTES = 160_000;
const MAX_TAURI_HOST_MESSAGE_BYTES = 1_000_000;
const MAX_PENDING_HOST_CALLS = 64;

function handleHostMessage(event: KsiHostMessageEvent): void {
  let response: KsiHostResponse;
  try {
    response = typeof event.data === "string" ? JSON.parse(event.data) as KsiHostResponse : event.data as KsiHostResponse;
  } catch {
    return;
  }
  if (!response || typeof response.id !== "string") return;
  const pending = pendingHostCalls.get(response.id);
  if (!pending) return;
  clearTimeout(pending.timer);
  pendingHostCalls.delete(response.id);
  if (response.ok === true) pending.resolve(response.result);
  else pending.reject(new Error(response.error || "KSI Android host request failed."));
}

function installHostListener(): void {
  if (typeof window === "undefined" || !window.KSIHost || listenerInstalled) return;
  window.KSIHost.addEventListener("message", handleHostMessage);
  listenerInstalled = true;
}

/** True only when the first-party Android WebMessage transport is injected. */
export function isKsiHostAvailable(): boolean {
  return typeof window !== "undefined"
    && typeof window.KSIHost?.postMessage === "function"
    && typeof window.KSIHost?.addEventListener === "function";
}

/** True only for the Tauri v2 host adapter; Android keeps its Capacitor camera/notification plugins. */
export function isKsiTauriHostAvailable(): boolean {
  return isKsiHostAvailable() && window.KSIHost?.platform === "windows-tauri";
}

/** Sends a typed request over the independent KSI Android host transport. */
export function callKsiHost<T>(method: string, args: Record<string, unknown> = {}): Promise<T> {
  if (!ALLOWED_HOST_METHODS.has(method)) return Promise.reject(new Error("KSI Android host method is not allowed."));
  if (!args || typeof args !== "object" || Array.isArray(args)) return Promise.reject(new Error("KSI Android host arguments must be an object."));
  installHostListener();
  const host = typeof window === "undefined" ? undefined : window.KSIHost;
  if (!host || !isKsiHostAvailable()) return Promise.reject(new Error("KSI Android host bridge is unavailable."));
  if (pendingHostCalls.size >= MAX_PENDING_HOST_CALLS) {
    return Promise.reject(new Error("KSI Android host is busy; too many pending requests."));
  }
  const id = "ksi-" + Date.now().toString(36) + "-" + (++hostSequence).toString(36);
  let payload: string;
  try {
    payload = JSON.stringify({ id, method, args } satisfies KsiHostRequest);
    const maxMessageBytes = window.KSIHost?.platform === "windows-tauri"
      ? MAX_TAURI_HOST_MESSAGE_BYTES
      : MAX_ANDROID_HOST_MESSAGE_BYTES;
    if (new TextEncoder().encode(payload).byteLength > maxMessageBytes) {
      return Promise.reject(new Error("KSI native host request exceeds the message size limit."));
    }
  } catch {
    return Promise.reject(new Error("KSI Android host request could not be serialized."));
  }
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      pendingHostCalls.delete(id);
      reject(new Error("KSI Android host request timed out."));
    }, 15_000);
    pendingHostCalls.set(id, { resolve: resolve as (value: unknown) => void, reject, timer });
    try {
      host.postMessage(payload);
    } catch (error) {
      clearTimeout(timer);
      pendingHostCalls.delete(id);
      reject(error instanceof Error ? error : new Error("Could not send request to KSI Android host."));
    }
  });
}

/** Capacitor remains a compatibility adapter for capabilities not migrated yet. */
export const KscNative = registerPlugin<KsiNativePlugin>("KSINative");
