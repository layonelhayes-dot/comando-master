import { SPECIALIST_CATALOG, getSpecialist } from "./registry";
import type { SpecialistId } from "./contracts";
export { SPECIALIST_CATALOG, getSpecialist } from "./registry";
export type { SpecialistDescriptor, SpecialistId, SpecialistPermission, SpecialistResult } from "./contracts";
export function listStingerSpecialists(){return SPECIALIST_CATALOG;}
export function getStingerSpecialist(id:SpecialistId){return getSpecialist(id);}
