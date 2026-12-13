import { useEffect, useRef, useState, type CSSProperties, type ReactNode, type MouseEventHandler } from "react";
import { buildMolecularFragmentField } from "@/lib/ksi/molecular-construction";
import { getMolecularAssemblyPlan, type MolecularAssemblyKind } from "@/lib/ksi/molecular-assembly-plan";
import { decorateMolecularTree, getMolecularNodeGeometry } from "@/lib/ksi/molecular-tree";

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

/** Reusable molecular reveal with geometry calibrated against each rendered DOM node. */
export function MolecularAssembly({ children, active = true, className = "", label, triggerKey, kind = "panel", onClick, "aria-label": ariaLabel, role, "aria-modal": ariaModal, "aria-labelledby": ariaLabelledBy }: MolecularAssemblyProps) {
  const plan = getMolecularAssemblyPlan(kind);
  const rootRef = useRef<HTMLDivElement>(null);
  const [assembling, setAssembling] = useState(false);

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;

    const applyMeasuredGeometry = (node: Element, width?: number, height?: number) => {
      const index = Number(node.getAttribute("data-mcs-node-index"));
      if (!Number.isInteger(index) || index < 0) return;
      const rect = node.getBoundingClientRect();
      const measuredWidth = width && width > 0 ? width : rect.width || (node as HTMLElement).clientWidth || 1;
      const measuredHeight = height && height > 0 ? height : rect.height || (node as HTMLElement).clientHeight || 1;
      const geometry = getMolecularNodeGeometry(index, measuredWidth, measuredHeight);
      const element = node as HTMLElement;
      element.dataset.mcsNodeSize = geometry.size;
      element.dataset.mcsNodeFragments = String(geometry.fragmentCount);
      element.style.setProperty("--mcs-node-clip", geometry.clipPath);
      element.style.setProperty("--mcs-node-drift-x", `${geometry.driftX}px`);
      element.style.setProperty("--mcs-node-drift-y", `${geometry.driftY}px`);
      element.style.setProperty("--mcs-node-rotation", `${geometry.rotation}deg`);
      element.style.setProperty("--mcs-node-duration-factor", String(geometry.durationFactor));
      element.style.setProperty("--mcs-node-width", `${Math.round(measuredWidth)}px`);
      element.style.setProperty("--mcs-node-height", `${Math.round(measuredHeight)}px`);
    };

    const observed = new WeakSet<Element>();
    const resizeObserver = typeof ResizeObserver === "undefined" ? null : new ResizeObserver((entries) => {
      for (const entry of entries) {
        applyMeasuredGeometry(entry.target, entry.contentRect.width, entry.contentRect.height);
      }
    });

    const syncNodes = () => {
      const nodes = Array.from(root.querySelectorAll<HTMLElement>("*")).filter((node) =>
        node.closest(".mcs-region") === root && !node.closest(".mcs-region-field")
      );
      let nextIndex = nodes.reduce((max, node) => {
        if (!node.hasAttribute("data-mcs-node-index")) return max;
        const value = Number(node.getAttribute("data-mcs-node-index"));
        return Number.isInteger(value) && value >= 0 ? Math.max(max, value + 1) : max;
      }, 0);
      for (const node of nodes) {
        if (!node.hasAttribute("data-mcs-node")) {
          node.setAttribute("data-mcs-node", "true");
          node.setAttribute("data-mcs-node-index", String(nextIndex++));
        }
        node.setAttribute("data-mcs-node-active", root.dataset.mcsAssembling === "true" ? "true" : "false");
        applyMeasuredGeometry(node);
        if (resizeObserver && !observed.has(node)) {
          resizeObserver.observe(node);
          observed.add(node);
        }
      }
    };

    syncNodes();
    const mutationObserver = typeof MutationObserver === "undefined" ? null : new MutationObserver(syncNodes);
    mutationObserver?.observe(root, { childList: true, subtree: true });

    return () => {
      mutationObserver?.disconnect();
      resizeObserver?.disconnect();
    };
  }, [assembling]);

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
    <div ref={rootRef} className={`mcs-region ${className}`} data-mcs-assembling={assembling ? "true" : "false"} data-mcs-kind={kind} aria-label={ariaLabel} aria-modal={ariaModal} aria-labelledby={ariaLabelledBy} role={role} onClick={onClick} style={{ "--mcs-duration": `${plan.durationMs}ms` } as CSSProperties}>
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
