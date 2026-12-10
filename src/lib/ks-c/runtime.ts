import { getKsiDeviceInfo, getKsiNetworkStatus, isKscNative } from "../ksi-core/native";
import { emitKsiEvent } from "./events";
import type { KsCAdapter, KsCCapability, KsCRuntimeInfo } from "./contracts";
import { getKsCModuleDefinitions, getKsCModuleInfo, lockKsCModuleRegistry, setKsCModuleState } from "./modules";
const RUNTIME_VERSION = "0.2.0";
const adapter: KsCAdapter = { isNative: isKscNative, getDeviceInfo: getKsiDeviceInfo, getNetworkStatus: getKsiNetworkStatus };
let runtimeInfo: KsCRuntimeInfo | null = null;
let bootPromise: Promise<KsCRuntimeInfo> | null = null;
function snapshot(state: KsCRuntimeInfo["state"], platform: string, native: boolean, startedAt: string | null, capabilities: readonly KsCCapability[]): KsCRuntimeInfo {
  return { name: "KS-C", version: RUNTIME_VERSION, state, platform, native, capabilities, modules: getKsCModuleInfo(), startedAt };
}
/** Starts the KSI-owned runtime and initializes registered modules once. */
export function bootKsCRuntime(): Promise<KsCRuntimeInfo> {
  if (runtimeInfo?.state === "ready") return Promise.resolve(runtimeInfo);
  if (bootPromise) return bootPromise;
  bootPromise = (async () => {
    const startedAt = new Date().toISOString();
    runtimeInfo = snapshot("starting", "unknown", adapter.isNative(), startedAt, []);
    emitKsiEvent("runtime.starting", { name: "KS-C", version: RUNTIME_VERSION, startedAt });
    try {
      // Validate dependencies before locking registration, so a configuration error can be fixed and retried.
      const moduleDefinitions = getKsCModuleDefinitions();
      lockKsCModuleRegistry();
      const device = await adapter.getDeviceInfo();
      await adapter.getNetworkStatus();
      const failed: string[] = [];
      for (const module of moduleDefinitions) {
        const blockedDependency = (module.dependencies ?? []).find(id =>
          getKsCModuleInfo().find(item => item.id === id)?.state !== "ready"
        );
        if (blockedDependency) {
          setKsCModuleState(module.id, "degraded");
          emitKsiEvent("module.degraded", { id: module.id, message: `Dependency not ready: ${blockedDependency}` });
          failed.push(module.id);
          console.error("[KS-C] Module dependency is not ready:", module.id, blockedDependency);
          continue;
        }
        try {
          setKsCModuleState(module.id, "starting");
          emitKsiEvent("module.starting", { id: module.id, version: module.version });
          await module.initialize?.();
          if (module.healthCheck && !(await module.healthCheck())) throw new Error("Module health check failed");
          setKsCModuleState(module.id, "ready");
          emitKsiEvent("module.ready", { id: module.id, version: module.version });
        } catch (error) {
          setKsCModuleState(module.id, "degraded");
          emitKsiEvent("module.degraded", { id: module.id, message: error instanceof Error ? error.message : "Unknown module error" });
          failed.push(module.id);
          console.error("[KS-C] Module initialization failed:", module.id, error);
        }
      }
      const info = getKsCModuleInfo();
      const capabilities = info.filter(item => item.state === "ready").flatMap(item => item.capabilities);
      runtimeInfo = snapshot(failed.length ? "degraded" : "ready", device.platform, adapter.isNative(), startedAt, [...new Set(capabilities)]);
      emitKsiEvent(failed.length ? "runtime.degraded" : "runtime.ready", runtimeInfo);
      // Keep a healthy boot cached, but allow a later boot call to retry
      // degraded modules after permissions, connectivity, or dependencies recover.
      if (failed.length) bootPromise = null;
      return runtimeInfo;
    } catch (error) {
      runtimeInfo = snapshot("degraded", "unknown", adapter.isNative(), startedAt, []);
      emitKsiEvent("runtime.degraded", { ...runtimeInfo, error: error instanceof Error ? error.message : "Runtime startup failed" });
      bootPromise = null; throw error;
    }
  })();
  return bootPromise;
}
export function getKsCRuntimeInfo(): KsCRuntimeInfo | null { return runtimeInfo; }
/** Stops modules in reverse order; the Android host process remains OS-owned. */
export async function stopKsCRuntime(): Promise<void> {
  for (const module of [...getKsCModuleDefinitions()].reverse()) {
    try { await module.shutdown?.(); setKsCModuleState(module.id, "stopped"); }
    catch (error) { console.error("[KS-C] Module shutdown failed:", module.id, error); setKsCModuleState(module.id, "degraded"); }
  }
  if (runtimeInfo) {
    runtimeInfo = { ...runtimeInfo, state: "stopped", modules: getKsCModuleInfo() };
    emitKsiEvent("runtime.stopped", runtimeInfo);
  }
  bootPromise = null;
}
