import { Capacitor } from "@capacitor/core";
import { Camera } from "@capacitor/camera";
import { Device } from "@capacitor/device";
import { Filesystem, Directory } from "@capacitor/filesystem";
import { LocalNotifications } from "@capacitor/local-notifications";
import { Network } from "@capacitor/network";
import { Preferences } from "@capacitor/preferences";

/**
 * KSI Core native bridge.
 * Keep native access behind this module so future AI tools cannot call plugins directly.
 * Files are restricted to the app-private data directory.
 */
export type KsiCapability =
  | "device.read"
  | "network.read"
  | "camera.permission"
  | "storage.read"
  | "storage.write"
  | "notification.schedule";

export const KSI_CAPABILITIES: readonly KsiCapability[] = [
  "device.read", "network.read", "camera.permission",
  "storage.read", "storage.write", "notification.schedule",
] as const;

export function isKsiNative(): boolean {
  return Capacitor.isNativePlatform();
}

export async function getKsiDeviceInfo() {
  if (!isKsiNative()) return { platform: "web", model: "Browser", operatingSystem: "unknown" };
  const info = await Device.getInfo();
  return { platform: info.platform, model: info.model, operatingSystem: info.operatingSystem, osVersion: info.osVersion, manufacturer: info.manufacturer, isVirtual: info.isVirtual };
}

export async function getKsiNetworkStatus() {
  return Network.getStatus();
}

export async function requestKsiCameraPermission() {
  if (!isKsiNative()) return { camera: "prompt" as const };
  const current = await Camera.checkPermissions();
  if (current.camera === "granted") return current;
  return Camera.requestPermissions({ permissions: ["camera"] });
}

/** Read/write only inside the app private data directory. */
export async function saveKsiLocalFile(name: string, data: string) {
  if (!/^[a-zA-Z0-9._-]{1,100}$/.test(name)) throw new Error("Nome de arquivo inválido.");
  return Filesystem.writeFile({ path: "ksi/" + name, data, directory: Directory.Data, recursive: true });
}

export async function readKsiLocalFile(name: string) {
  if (!/^[a-zA-Z0-9._-]{1,100}$/.test(name)) throw new Error("Nome de arquivo inválido.");
  return Filesystem.readFile({ path: "ksi/" + name, directory: Directory.Data });
}

/** Namespaced key/value storage for small settings and metadata. */
export async function setKsiLocalValue(key: string, value: string) {
  if (!/^[a-zA-Z0-9._-]{1,120}$/.test(key)) throw new Error("Chave inválida.");
  await Preferences.set({ key: "ksi.core." + key, value });
}

export async function getKsiLocalValue(key: string) {
  if (!/^[a-zA-Z0-9._-]{1,120}$/.test(key)) throw new Error("Chave inválida.");
  return Preferences.get({ key: "ksi.core." + key });
}

export async function scheduleKsiNotification(title: string, body: string, at = new Date(Date.now() + 60_000)) {
  if (!title.trim() || !body.trim()) throw new Error("Título e mensagem são obrigatórios.");
  const permission = await LocalNotifications.checkPermissions();
  const granted = permission.display === "granted" ? permission : await LocalNotifications.requestPermissions();
  if (granted.display !== "granted") throw new Error("Permissão de notificações não concedida.");
  const id = Math.floor(Date.now() % 2_000_000_000);
  await LocalNotifications.schedule({ notifications: [{ id, title: title.slice(0, 100), body: body.slice(0, 500), schedule: { at } }] });
  return { id };
}
