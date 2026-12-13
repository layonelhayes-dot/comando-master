import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { buildMolecularFragmentField } from "@/lib/ksi/molecular-construction";

type MolecularAssemblyProps = {
  children: ReactNode;
  active?: boolean;
  className?: string;
  label?: string;
  triggerKey?: string | number;
};

/** Reusable molecular reveal for an individual KSI interface region. */
export function MolecularAssembly({ children, active = true, className = "", label = "MCS // COMPONENT ASSEMBLY", triggerKey }: MolecularAssemblyProps) {
  const [assembling, setAssembling] = useState(false);
  useEffect(() => {
    if (!active || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setAssembling(false);
      return;
    }
    setAssembling(true);
    const timeout = window.setTimeout(() => setAssembling(false), 920);
    return () => window.clearTimeout(timeout);
  }, [active, triggerKey]);

  return (
    <div className={`mcs-region ${className}`} data-mcs-assembling={assembling ? "true" : "false"}>
      {children}
      {assembling && <div className="mcs-region-field" aria-hidden="true">
        <span className="mcs-region-label">{label}</span>
        {buildMolecularFragmentField(6, 5).map((fragment) => (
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
