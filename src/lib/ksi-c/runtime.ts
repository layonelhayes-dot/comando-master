import { getKsiDeviceInfo, getKsiNetworkStatus, isKsiNative, KSI_CAPABILITIES } from "../ksi-core/native";
import { emitKsiEvent } from "./events";
import type { KsiCAdapter, KsiCCapability, KsiCRuntimeInfo } from "./contracts";
import { getKsiCModuleDefinitions, getKsiCModuleInfo, lockKsiCModuleRegistry, setKsiCModuleState } from "./modules";
const RUNTIME_VERSION = "0.2.0";
const adapter: KsiCAdapter = { isNative: isKsiNative, getDeviceInfo: getKsiDeviceInfo, getNetworkStatus: getKsiNetworkStatus };
let runtimeInfo: KsiCRuntimeInfo | null = null;
let bootPromise: Promise<KsiCRuntimeInfo> | null = null;
function snapshot(state: KsiCRuntimeInfo["state"], platform: string, native: boolean, startedAt: string | null, capabilities: readonly KsiCCapability[]): KsiCRuntimeInfo {
  return { name: "KSIC", version: RUNTIME_VERSION, state, platform, native, capabilities, modules: getKsiCModuleInfo(), startedAt };
}
/** Starts the KSI-owned runtime and initializes registered modules once. */
export function bootKsiCRuntime(): Promise<KsiCRuntimeInfo> {
  if (runtimeInfo?.state === "ready") return Promise.resolve(runtimeInfo);
  if (bootPromise) return bootPromise;
  bootPromise = (async () => {
    const startedAt = new Date().toISOString();
    runtimeInfo = snapshot("starting", "unknown", adapter.isNative(), startedAt, []);
    emitKsiEvent("runtime.starting", { name: "KSIC", version: RUNTIME_VERSION, startedAt });
    try {
      // Validate dependencies before locking registration, so a configuration error can be fixed and retried.
      const moduleDefinitions = getKsiCModuleDefinitions();
      lockKsiCModuleRegistry();
      const device = await adapter.getDeviceInfo();
      await adapter.getNetworkStatus();
      const failed: string[] = [];
      for (const module of moduleDefinitions) {
        const blockedDependency = (module.dependencies ?? []).find(id =>
          getKsiCModuleInfo().find(item => item.id === id)?.state !== "ready"
        );
        if (blockedDependency) {
          setKsiCModuleState(module.id, "degraded");
          emitKsiEvent("module.degraded", { id: module.id, message: `Dependency not ready: ${blockedDependency}` });
          failed.push(module.id);
          console.error("[KSIC] Module dependency is not ready:", module.id, blockedDependency);
          continue;
        }
        try {
          setKsiCModuleState(module.id, "starting");
          emitKsiEvent("module.starting", { id: module.id, version: module.version });
          await module.initialize?.();
          if (module.healthCheck && !(await module.healthCheck())) throw new Error("Module health check failed");
          setKsiCModuleState(module.id, "ready");
          emitKsiEvent("module.ready", { id: module.id, version: module.version });
        } catch (error) {
          setKsiCModuleState(module.id, "degraded");
          emitKsiEvent("module.degraded", { id: module.id, message: error instanceof Error ? error.message : "Unknown module error" });
          failed.push(module.id);
          console.error("[KSIC] Module initialization failed:", module.id, error);
        }
      }
      const info = getKsiCModuleInfo();
      const capabilities = [...KSI_CAPABILITIES, ...info.filter(item => item.state === "ready").flatMap(item => item.capabilities)];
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
export function getKsiCRuntimeInfo(): KsiCRuntimeInfo | null { return runtimeInfo; }
/** Stops modules in reverse order; the Android host process remains OS-owned. */
export async function stopKsiCRuntime(): Promise<void> {
  for (const module of [...getKsiCModuleDefinitions()].reverse()) {
    try { await module.shutdown?.(); setKsiCModuleState(module.id, "stopped"); }
    catch (error) { console.error("[KSIC] Module shutdown failed:", module.id, error); setKsiCModuleState(module.id, "degraded"); }
  }
  if (runtimeInfo) {
    runtimeInfo = { ...runtimeInfo, state: "stopped", modules: getKsiCModuleInfo() };
    emitKsiEvent("runtime.stopped", runtimeInfo);
  }
  bootPromise = null;
}
