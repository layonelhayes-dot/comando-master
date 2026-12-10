import { SPECIALIST_CATALOG, getSpecialist } from "./registry";
import type { SpecialistId } from "./contracts";
export { SPECIALIST_CATALOG, getSpecialist } from "./registry";
export type { SpecialistDescriptor, SpecialistId, SpecialistPermission, SpecialistResult } from "./contracts";
export * from "./ks-bt";
export * from "./ks-t";
export * from "./ks-3d";
export * from "./ks-s";
export * from "./ks-v";
export * from "./ks-i";
export * from "./ks-n";
export * from "./ks-ts";
export function listStingerSpecialists(){return SPECIALIST_CATALOG;}
export function getStingerSpecialist(id:SpecialistId){return getSpecialist(id);}
