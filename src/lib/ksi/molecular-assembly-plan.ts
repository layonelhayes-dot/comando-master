export type MolecularAssemblyKind = "screen" | "panel" | "menu" | "modal" | "toolbar" | "widget";

export type MolecularAssemblyPlan = {
  columns: number;
  rows: number;
  durationMs: number;
  label: string;
};

const ASSEMBLY_PLANS: Record<MolecularAssemblyKind, MolecularAssemblyPlan> = {
  screen: { columns: 8, rows: 8, durationMs: 1080, label: "SCREEN" },
  panel: { columns: 6, rows: 5, durationMs: 920, label: "PANEL" },
  menu: { columns: 5, rows: 4, durationMs: 720, label: "MENU" },
  modal: { columns: 7, rows: 6, durationMs: 980, label: "MODAL" },
  toolbar: { columns: 8, rows: 3, durationMs: 680, label: "TOOLBAR" },
  widget: { columns: 4, rows: 4, durationMs: 760, label: "WIDGET" },
};

/** Returns the shared, deterministic assembly profile for a real UI component class. */
export function getMolecularAssemblyPlan(kind: MolecularAssemblyKind): MolecularAssemblyPlan {
  return { ...ASSEMBLY_PLANS[kind] };
}
