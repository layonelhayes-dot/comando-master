import { Capacitor } from "@capacitor/core";
import { Camera } from "@capacitor/camera";
import { LocalNotifications } from "@capacitor/local-notifications";
import { Preferences } from "@capacitor/preferences";
import { KsiNative } from "../ksi-c/native-bridge";

export type KsiCapability = "device.read" | "network.read" | "camera.permission" | "storage.read" | "storage.write" | "notification.schedule";
export const KSI_CAPABILITIES: readonly KsiCapability[] = ["device.read", "network.read", "camera.permission", "storage.read", "storage.write", "notification.schedule"] as const;

export function isKsiNative(): boolean { return Capacitor.isNativePlatform(); }

export async function getKsiDeviceInfo() {
  if (!isKsiNative()) return { platform: "web", model: "Browser", operatingSystem: "unknown" };
  return KsiNative.getDeviceInfo();
}

export async function getKsiNetworkStatus() {
  if (!isKsiNative()) {
    const connected = typeof navigator === "undefined" ? true : navigator.onLine;
    return { connected, connectionType: connected ? "unknown" : "none" };
  }
  return KsiNative.getNetworkStatus();
}

export async function requestKsiCameraPermission() {
  if (!isKsiNative()) return { camera: "prompt" as const };
  const current = await Camera.checkPermissions();
  if (current.camera === "granted") return current;
  return Camera.requestPermissions({ permissions: ["camera"] });
}

export async function saveKsiLocalFile(name: string, data: string) {
  if (!/^[a-zA-Z0-9._-]{1,100}$/.test(name)) throw new Error("Nome de arquivo inválido.");
  if (isKsiNative()) return KsiNative.writeFile({ name, data });
  localStorage.setItem("ksi.file." + name, data);
  return { uri: "localStorage:ksi.file." + name };
}

export async function readKsiLocalFile(name: string) {
  if (!/^[a-zA-Z0-9._-]{1,100}$/.test(name)) throw new Error("Nome de arquivo inválido.");
  if (isKsiNative()) return KsiNative.readFile({ name });
  const data = localStorage.getItem("ksi.file." + name);
  if (data === null) throw new Error("Arquivo KSI não encontrado.");
  return { data };
}

export async function setKsiLocalValue(key: string, value: string) {
  if (!/^[a-zA-Z0-9._-]{1,120}$/.test(key)) throw new Error("Chave inválida.");
  if (isKsiNative()) { await KsiNative.setValue({ key, value }); return; }
  localStorage.setItem("ksi.core." + key, value);
}

export async function getKsiLocalValue(key: string) {
  if (!/^[a-zA-Z0-9._-]{1,120}$/.test(key)) throw new Error("Chave inválida.");
  if (isKsiNative()) {
    const current = await KsiNative.getValue({ key });
    if (current.value !== null) return current;
    // One-time migration from the previous Capacitor Preferences namespace.
    const legacyKey = key === "snapshot.v1" || key === "outbox.v1" ? "ksi." + key : null;
    if (legacyKey) {
      const legacy = await Preferences.get({ key: legacyKey });
      if (legacy.value !== null) {
        await KsiNative.setValue({ key, value: legacy.value });
        return legacy;
      }
    }
    return current;
  }
  return { value: typeof localStorage === "undefined" ? null : localStorage.getItem("ksi.core." + key) };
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
