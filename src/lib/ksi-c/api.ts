/**
 * Public KSIC application API.
 * KSI-created applications should depend on this surface, never Capacitor plugins.
 */
import { onKsiEvent, emitKsiEvent } from "./events";
import type { KsiCCapability } from "./contracts";
import { isKsiCapability } from "./app-manifest";
import {
  captureKsiPhoto,
  getKsiDeviceInfo,
  getKsiNetworkStatus,
  getKsiLocalValue,
  readKsiLocalFile,
  requestKsiCameraPermission,
  saveKsiLocalFile,
  scheduleKsiNotification,
  setKsiLocalValue,
} from "../ksi-core/native";

export const ksi = Object.freeze({
  events: Object.freeze({
    on: onKsiEvent,
    emit: emitKsiEvent,
  }),
  device: Object.freeze({
    getInfo: getKsiDeviceInfo,
  }),
  network: Object.freeze({
    getStatus: getKsiNetworkStatus,
  }),
  storage: Object.freeze({
    get: getKsiLocalValue,
    set: setKsiLocalValue,
  }),
  files: Object.freeze({
    read: readKsiLocalFile,
    write: saveKsiLocalFile,
  }),
  camera: Object.freeze({
    requestPermission: requestKsiCameraPermission,
    capture: captureKsiPhoto,
  }),
  notifications: Object.freeze({
    schedule: (title: string, body: string, at?: Date) =>
      scheduleKsiNotification(title, body, at),
  }),
});

export type KsiPublicApi = typeof ksi;


/**
 * Creates a least-privilege API surface for one generated application.
 * Capabilities are checked at call time; an app cannot access a native API
 * merely because another app or module has requested that capability.
 */
export function createKsiScopedApi(grantedCapabilities: readonly KsiCCapability[]) {
  if (!Array.isArray(grantedCapabilities) || grantedCapabilities.some(capability => !isKsiCapability(capability))) {
    throw new Error("Invalid KSI capability grant list.");
  }
  // Snapshot grants so callers cannot mutate the original array to escalate access later.
  const grants = new Set<KsiCCapability>(grantedCapabilities);
  const requireCapability = (capability: KsiCCapability) => {
    if (!grants.has(capability)) {
      throw new Error(`KSI capability not granted: ${capability}`);
    }
  };

  return Object.freeze({
    events: Object.freeze({ on: onKsiEvent, emit: emitKsiEvent }),
    device: Object.freeze({
      getInfo: () => { requireCapability("device.read"); return getKsiDeviceInfo(); },
    }),
    network: Object.freeze({
      getStatus: () => { requireCapability("network.read"); return getKsiNetworkStatus(); },
    }),
    storage: Object.freeze({
      get: (key: string) => { requireCapability("storage.read"); return getKsiLocalValue(key); },
      set: (key: string, value: string) => { requireCapability("storage.write"); return setKsiLocalValue(key, value); },
    }),
    files: Object.freeze({
      read: (name: string) => { requireCapability("file.read"); return readKsiLocalFile(name); },
      write: (name: string, data: string) => { requireCapability("file.write"); return saveKsiLocalFile(name, data); },
    }),
    camera: Object.freeze({
      requestPermission: () => { requireCapability("camera.permission"); return requestKsiCameraPermission(); },
      capture: () => { requireCapability("camera.capture"); return captureKsiPhoto(); },
    }),
    notifications: Object.freeze({
      schedule: (title: string, body: string, at?: Date) => {
        requireCapability("notification.schedule");
        return scheduleKsiNotification(title, body, at);
      },
    }),
  });
}
