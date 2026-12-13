import { useEffect, useState, type CSSProperties, type ReactNode, type MouseEventHandler } from "react";
import { buildMolecularFragmentField } from "@/lib/ksi/molecular-construction";
import { getMolecularAssemblyPlan, type MolecularAssemblyKind } from "@/lib/ksi/molecular-assembly-plan";
import { decorateMolecularTree } from "@/lib/ksi/molecular-tree";

type MolecularAssemblyProps = {
  children: ReactNode;
  active?: boolean;
  className?: string;
  label?: string;
  triggerKey?: string | number;
  kind?: MolecularAssemblyKind;
  onClick?: MouseEventHandler<HTMLDivElement>;
  "aria-label"?: string;
  role?: string;
  "aria-modal"?: boolean;
  "aria-labelledby"?: string;
};

/** Reusable molecular reveal for an individual KSI interface region. */
export function MolecularAssembly({ children, active = true, className = "", label, triggerKey, kind = "panel", onClick, "aria-label": ariaLabel, role, "aria-modal": ariaModal, "aria-labelledby": ariaLabelledBy }: MolecularAssemblyProps) {
  const plan = getMolecularAssemblyPlan(kind);
  const [assembling, setAssembling] = useState(false);
  useEffect(() => {
    if (!active || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setAssembling(false);
      return;
    }
    setAssembling(true);
    const timeout = window.setTimeout(() => setAssembling(false), plan.durationMs + 180);
    return () => window.clearTimeout(timeout);
  }, [active, triggerKey, plan.durationMs]);

  return (
    <div className={`mcs-region ${className}`} data-mcs-assembling={assembling ? "true" : "false"} data-mcs-kind={kind} aria-label={ariaLabel} aria-modal={ariaModal} aria-labelledby={ariaLabelledBy} role={role} onClick={onClick} style={{ "--mcs-duration": `${plan.durationMs}ms` } as CSSProperties}>
      {decorateMolecularTree(children, assembling)}
      {assembling && <div className="mcs-region-field" aria-hidden="true">
        <span className="mcs-region-label">{label ?? `MCS // ${plan.label} ASSEMBLY`}</span>
        {buildMolecularFragmentField(plan.columns, plan.rows).map((fragment) => (
          <span key={fragment.id} className="mcs-region-fragment" style={{
            left: `${fragment.left}%`, top: `${fragment.top}%`,
            width: `${fragment.width}%`, height: `${fragment.height}%`,
            clipPath: fragment.clipPath,
            "--mcs-drift-x": `${fragment.driftX * 0.65}px`,
            "--mcs-drift-y": `${fragment.driftY * 0.65}px`,
            "--mcs-rotation": `${fragment.rotation * 0.7}deg`,
            "--mcs-delay": `${fragment.delay}ms`,
          } as CSSProperties} />
        ))}
      </div>}
    </div>
  );
}
