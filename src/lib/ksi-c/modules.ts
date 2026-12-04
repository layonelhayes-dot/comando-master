import type { KsiCCapability, KsiCModule, KsiCModuleInfo, KsiCModuleState } from "./contracts";

const ALLOWED_CAPABILITIES = new Set<KsiCCapability>([
  "device.read", "network.read", "camera.permission", "camera.capture",
  "storage.read", "storage.write", "file.read", "file.write",
  "notification.schedule", "cloud.sync",
]);

const modules = new Map<string, KsiCModule>();
const states = new Map<string, KsiCModuleState>();
let registryLocked = false;

export function registerKsiCModule(module: KsiCModule): void {
  if (registryLocked) throw new Error("KSIC module registry is locked after runtime startup.");
  if (!module || typeof module !== "object" || Array.isArray(module)) throw new Error("Invalid KSIC module definition.");
  if (typeof module.id !== "string" || !/^[a-z][a-z0-9.-]{1,63}$/.test(module.id)) throw new Error("Invalid KSIC module id.");
  if (!/^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/.test(module.version)) throw new Error("Invalid KSIC module version.");
  if (modules.has(module.id)) throw new Error(`KSIC module already registered: ${module.id}`);
  if (!Array.isArray(module.capabilities) || module.capabilities.some(capability => !ALLOWED_CAPABILITIES.has(capability))) {
    throw new Error("Invalid KSIC module capability.");
  }
  if (new Set(module.capabilities).size !== module.capabilities.length) {
    throw new Error("Duplicate KSIC module capability.");
  }
  if (module.dependencies !== undefined && (!Array.isArray(module.dependencies) ||
      module.dependencies.some(dependency => typeof dependency !== "string"))) {
    throw new Error("Invalid KSIC module dependencies.");
  }
  const dependencies = [...(module.dependencies ?? [])];
  if (new Set(dependencies).size !== dependencies.length) throw new Error("Duplicate KSIC module dependency.");
  if (dependencies.includes(module.id) || dependencies.some(id => !/^[a-z][a-z0-9.-]{1,63}$/.test(id))) {
    throw new Error("Invalid KSIC module dependency.");
  }
  modules.set(module.id, Object.freeze({ ...module, dependencies: Object.freeze(dependencies), capabilities: Object.freeze([...module.capabilities]) }));
  states.set(module.id, "registered");
}

export function lockKsiCModuleRegistry(): void { registryLocked = true; }

/** Returns dependency-first order and rejects missing dependencies or cycles. */
export function getKsiCModuleDefinitions(): readonly KsiCModule[] {
  const ordered: KsiCModule[] = [];
  const visiting = new Set<string>();
  const visited = new Set<string>();
  const visit = (id: string) => {
    if (visited.has(id)) return;
    if (visiting.has(id)) throw new Error(`KSIC module dependency cycle at: ${id}`);
    const module = modules.get(id);
    if (!module) throw new Error(`Missing KSIC module dependency: ${id}`);
    visiting.add(id);
    for (const dependency of module.dependencies ?? []) visit(dependency);
    visiting.delete(id);
    visited.add(id);
    ordered.push(module);
  };
  for (const id of modules.keys()) visit(id);
  return ordered;
}

export function getKsiCModuleState(id: string): KsiCModuleState | undefined { return states.get(id); }
export function setKsiCModuleState(id: string, state: KsiCModuleState): void {
  if (!modules.has(id)) throw new Error(`Unknown KSIC module: ${id}`);
  if (!["registered", "starting", "ready", "degraded", "stopped"].includes(state)) {
    throw new Error("Invalid KSIC module state.");
  }
  states.set(id, state);
}
export function getKsiCModuleInfo(): readonly KsiCModuleInfo[] {
  return [...modules.values()].map(module => ({
    id: module.id,
    version: module.version,
    state: states.get(module.id) ?? "registered",
    capabilities: module.capabilities,
    dependencies: module.dependencies ?? [],
  }));
}
export function getKsiCRegisteredCapabilities(): readonly KsiCCapability[] {
  return [...new Set([...modules.values()].flatMap(module => module.capabilities))];
}
