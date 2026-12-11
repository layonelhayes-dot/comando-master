import { registerKsCModule } from "./modules";
import type { KsCCapability } from "./contracts";
import { getKsiDeviceInfo, getKsiNetworkStatus, getKsiLocalValue, isKscNative } from "../ksi-core/native";

// Native-only APIs are not advertised in a browser build. The runtime exposes
// only capabilities that the current host can actually provide.
const platformCapabilities: KsCCapability[] = ["device.read", "network.read"];
if (isKscNative()) {
  platformCapabilities.push("camera.permission", "camera.capture", "notification.schedule");
}

/** Built-in KS-C modules are registered before the runtime is booted. */
registerKsCModule({
  id: "ksi.platform",
  version: "1.0.0",
  capabilities: platformCapabilities,
  async initialize() {
    await getKsiDeviceInfo();
    await getKsiNetworkStatus();
  },
  async healthCheck() {
    const device = await getKsiDeviceInfo();
    return typeof device.platform === "string" && device.platform.length > 0;
  },
});

registerKsCModule({
  id: "ksi.storage",
  version: "1.0.0",
  capabilities: ["storage.read", "storage.write"],
  async initialize() {
    // A read-only probe avoids overwriting user data during runtime startup.
    await getKsiLocalValue("__ks-c_runtime_health");
  },
  async healthCheck() {
    const result = await getKsiLocalValue("__ks-c_runtime_health");
    return result !== null && typeof result === "object" && "value" in result;
  },
});

registerKsCModule({
  id: "ksi.files",
  version: "1.0.0",
  capabilities: ["file.read", "file.write"],
  dependencies: ["ksi.storage"],
  async healthCheck() {
    return isKscNative() || typeof localStorage !== "undefined";
  },
});
