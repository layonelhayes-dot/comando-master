import type { KsiCCapability, KsiCModule, KsiCModuleInfo, KsiCModuleState } from "./contracts";
const modules = new Map<string, KsiCModule>();
const states = new Map<string, KsiCModuleState>();
let registryLocked = false;
export function registerKsiCModule(module: KsiCModule): void {
  if (registryLocked) throw new Error("KSIC module registry is locked after runtime startup.");
  if (!/^[a-z][a-z0-9.-]{1,63}$/.test(module.id)) throw new Error("Invalid KSIC module id.");
  if (!/^\d+\.\d+\.\d+/.test(module.version)) throw new Error("Invalid KSIC module version.");
  if (modules.has(module.id)) throw new Error(`KSIC module already registered: ${module.id}`);
  modules.set(module.id, Object.freeze({ ...module, capabilities: Object.freeze([...module.capabilities]) }));
  states.set(module.id, "registered");
}
export function lockKsiCModuleRegistry(): void { registryLocked = true; }
export function getKsiCModuleDefinitions(): readonly KsiCModule[] { return [...modules.values()]; }
export function getKsiCModuleState(id: string): KsiCModuleState | undefined { return states.get(id); }
export function setKsiCModuleState(id: string, state: KsiCModuleState): void {
  if (!modules.has(id)) throw new Error(`Unknown KSIC module: ${id}`);
  states.set(id, state);
}
export function getKsiCModuleInfo(): readonly KsiCModuleInfo[] {
  return [...modules.values()].map(module => ({ id: module.id, version: module.version, state: states.get(module.id) ?? "registered", capabilities: module.capabilities }));
}
export function getKsiCRegisteredCapabilities(): readonly KsiCCapability[] {
  return [...new Set([...modules.values()].flatMap(module => module.capabilities))];
}
