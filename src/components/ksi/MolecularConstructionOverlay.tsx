import { useEffect, useState, type CSSProperties } from "react";
import { useRouterState } from "@tanstack/react-router";
import { buildMolecularFragmentField } from "@/lib/ksi/molecular-construction";
import { getMolecularAssemblyPlan } from "@/lib/ksi/molecular-assembly-plan";

export function MolecularConstructionOverlay() {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const plan = getMolecularAssemblyPlan("screen");
  const fragments = buildMolecularFragmentField(plan.columns, plan.rows);
  const [active, setActive] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const updatePreference = () => setReducedMotion(media.matches);
    updatePreference();
    media.addEventListener?.("change", updatePreference);
    return () => media.removeEventListener?.("change", updatePreference);
  }, []);

  useEffect(() => {
    // Reduced-motion preferences shorten the assembly; they must not disable MCS.
    setActive(true);
    const duration = reducedMotion ? Math.min(plan.durationMs, 180) : plan.durationMs;
    const timeout = window.setTimeout(() => setActive(false), duration + 180);
    return () => window.clearTimeout(timeout);
  }, [pathname, plan.durationMs, reducedMotion]);

  if (!active) return null;

  return (
    <div className="mcs-construction-overlay" aria-hidden="true" data-mcs-route={pathname} data-mcs-kind="screen" style={{ "--mcs-duration": `${plan.durationMs}ms` } as CSSProperties}>
      <div className="mcs-construction-label">MCS // MOLECULAR ASSEMBLY</div>
      {fragments.map((fragment) => (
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
