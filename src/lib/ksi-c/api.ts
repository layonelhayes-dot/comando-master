/**
 * Public KSIC application API.
 * KSI-created applications should depend on this surface, never Capacitor plugins.
 */
import { onKsiEvent, emitKsiEvent } from "./events";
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
