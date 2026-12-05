import { Capacitor } from "@capacitor/core";
import { Preferences } from "@capacitor/preferences";
import { KscNative, callKsiHost, isKsiHostAvailable } from "../ks-c/native-bridge";

export type KsiCapability = "device.read" | "network.read" | "camera.permission" | "camera.capture" | "storage.read" | "storage.write" | "file.read" | "file.write" | "notification.schedule";
export const KSI_CAPABILITIES: readonly KsiCapability[] = ["device.read", "network.read", "camera.permission", "camera.capture", "storage.read", "storage.write", "file.read", "file.write", "notification.schedule"] as const;

export function isKscNative(): boolean { return isKsiHostAvailable() || Capacitor.isNativePlatform(); }

export async function getKsiDeviceInfo() {
  if (!isKscNative()) return { platform: "web", model: "Browser", operatingSystem: "unknown" };
  if (isKsiHostAvailable()) return callKsiHost<{ platform: string; model: string; operatingSystem: string; osVersion: string; manufacturer: string; isVirtual: boolean }>("device.info");
  return KscNative.getDeviceInfo();
}

export async function getKsiNetworkStatus() {
  if (!isKscNative()) {
    const connected = typeof navigator === "undefined" ? true : navigator.onLine;
    return { connected, connectionType: connected ? "unknown" : "none" };
  }
  if (isKsiHostAvailable()) return callKsiHost<{ connected: boolean; connectionType: string }>("network.status");
  return KscNative.getNetworkStatus();
}

export async function requestKsiCameraPermission() {
  if (!isKscNative()) return { camera: "prompt" };
  const current = await KscNative.checkCameraPermission();
  if (current.camera === "granted") return current;
  return KscNative.requestCameraPermission();
}

export async function saveKsiLocalFile(name: string, data: string) {
  if (!/^[a-zA-Z0-9._-]{1,100}$/.test(name)) throw new Error("Nome de arquivo inválido.");
  if (isKscNative()) {
    if (isKsiHostAvailable()) return callKsiHost<{ uri: string }>("file.write", { name, data });
    return KscNative.writeFile({ name, data });
  }
  localStorage.setItem("ksi.file." + name, data);
  return { uri: "localStorage:ksi.file." + name };
}

export async function readKsiLocalFile(name: string) {
  if (!/^[a-zA-Z0-9._-]{1,100}$/.test(name)) throw new Error("Nome de arquivo inválido.");
  if (isKscNative()) {
    if (isKsiHostAvailable()) return callKsiHost<{ data: string }>("file.read", { name });
    return KscNative.readFile({ name });
  }
  const data = localStorage.getItem("ksi.file." + name);
  if (data === null) throw new Error("Arquivo KSI não encontrado.");
  return { data };
}

export async function setKsiLocalValue(key: string, value: string) {
  if (!/^[a-zA-Z0-9._-]{1,120}$/.test(key)) throw new Error("Chave inválida.");
  if (isKscNative()) {
    if (isKsiHostAvailable()) { await callKsiHost("storage.set", { key, value }); return; }
    await KscNative.setValue({ key, value }); return;
  }
  localStorage.setItem("ksi.core." + key, value);
}

export async function getKsiLocalValue(key: string) {
  if (!/^[a-zA-Z0-9._-]{1,120}$/.test(key)) throw new Error("Chave inválida.");
  if (isKscNative()) {
    const current = isKsiHostAvailable()
      ? await callKsiHost<{ value: string | null }>("storage.get", { key })
      : await KscNative.getValue({ key });
    if (current.value !== null) return current;
    // One-time migration from the previous Capacitor Preferences namespace.
    const legacyKey = key === "snapshot.v1" || key === "outbox.v1" ? "ksi." + key : null;
    if (legacyKey) {
      const legacy = await Preferences.get({ key: legacyKey });
      if (legacy.value !== null) {
        await setKsiLocalValue(key, legacy.value);
        return legacy;
      }
    }
    return current;
  }
  return { value: typeof localStorage === "undefined" ? null : localStorage.getItem("ksi.core." + key) };
}

export async function scheduleKsiNotification(title: string, body: string, at = new Date(Date.now() + 60_000)) {
  if (!title.trim() || !body.trim()) throw new Error("Título e mensagem são obrigatórios.");
  const id = Math.floor(Date.now() % 2_000_000_000);
  if (!isKscNative()) {
    if (typeof Notification === "undefined") throw new Error("Notificações não são suportadas neste navegador.");
    const permission = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
    if (permission !== "granted") throw new Error("Permissão de notificações não concedida.");
    window.setTimeout(() => new Notification(title.slice(0, 100), { body: body.slice(0, 500) }), Math.max(0, at.getTime() - Date.now()));
    return { id };
  }
  const permission = await KscNative.checkNotificationPermission();
  const granted = permission.display === "granted" ? permission : await KscNative.requestNotificationPermission();
  if (granted.display !== "granted") throw new Error("Permissão de notificações não concedida.");
  return KscNative.scheduleNotification({ id, title: title.slice(0, 100), body: body.slice(0, 500), at: at.getTime() });
}

/** Opens the Android camera app and returns a base64 JPEG thumbnail. */
export async function captureKsiPhoto() {
  if (!isKscNative()) throw new Error("A captura de foto KSIC requer o aplicativo Android.");
  return KscNative.capturePhoto();
}
