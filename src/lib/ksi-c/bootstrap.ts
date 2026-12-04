import { registerKsiCModule } from "./modules";
import { getKsiDeviceInfo, getKsiNetworkStatus, getKsiLocalValue, isKsiNative } from "../ksi-core/native";

/** Built-in KSIC modules are registered before the runtime is booted. */
registerKsiCModule({
  id: "ksi.platform",
  version: "1.0.0",
  capabilities: ["device.read", "network.read", "camera.permission", "camera.capture", "notification.schedule"],
  async initialize() {
    await getKsiDeviceInfo();
    await getKsiNetworkStatus();
  },
  async healthCheck() {
    const device = await getKsiDeviceInfo();
    return typeof device.platform === "string" && device.platform.length > 0;
  },
});

registerKsiCModule({
  id: "ksi.storage",
  version: "1.0.0",
  capabilities: ["storage.read", "storage.write"],
  async initialize() {
    // A read-only probe avoids overwriting user data during runtime startup.
    await getKsiLocalValue("__ksic_runtime_health");
  },
  async healthCheck() {
    const result = await getKsiLocalValue("__ksic_runtime_health");
    return result !== null && typeof result === "object" && "value" in result;
  },
});

registerKsiCModule({
  id: "ksi.files",
  version: "1.0.0",
  capabilities: ["file.read", "file.write"],
  dependencies: ["ksi.storage"],
  async healthCheck() {
    return isKsiNative() || typeof localStorage !== "undefined";
  },
});
