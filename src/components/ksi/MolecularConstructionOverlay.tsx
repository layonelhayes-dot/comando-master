import { useEffect, useState, type CSSProperties } from "react";
import { useRouterState } from "@tanstack/react-router";
import { DEFAULT_MCS_FRAGMENT_FIELD } from "@/lib/ksi/molecular-construction";

export function MolecularConstructionOverlay() {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const [active, setActive] = useState(false);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setActive(false);
      return;
    }
    setActive(true);
    const timeout = window.setTimeout(() => setActive(false), 1080);
    return () => window.clearTimeout(timeout);
  }, [pathname]);

  if (!active) return null;

  return (
    <div className="mcs-construction-overlay" aria-hidden="true" data-mcs-route={pathname}>
      <div className="mcs-construction-label">MCS // MOLECULAR ASSEMBLY</div>
      {DEFAULT_MCS_FRAGMENT_FIELD.map((fragment) => (
        <span
          className="mcs-construction-fragment"
          key={fragment.id}
          style={{
            left: `${fragment.left}%`,
            top: `${fragment.top}%`,
            width: `${fragment.width}%`,
            height: `${fragment.height}%`,
            clipPath: fragment.clipPath,
            "--mcs-drift-x": `${fragment.driftX}px`,
            "--mcs-drift-y": `${fragment.driftY}px`,
            "--mcs-rotation": `${fragment.rotation}deg`,
            "--mcs-delay": `${fragment.delay}ms`,
          } as CSSProperties}
        />
      ))}
    </div>
  );
}
