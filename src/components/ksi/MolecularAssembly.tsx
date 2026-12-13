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

/** Reusable molecular reveal with incremental DOM observation and live motion preferences. */
export function MolecularAssembly({ children, active = true, className = "", label, triggerKey, kind = "panel", onClick, "aria-label": ariaLabel, role, "aria-modal": ariaModal, "aria-labelledby": ariaLabelledBy }: MolecularAssemblyProps) {
  const plan = getMolecularAssemblyPlan(kind);
  const rootRef = useRef<HTMLDivElement>(null);
  const [assembling, setAssembling] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const updatePreference = () => setReducedMotion(media.matches);
    updatePreference();
    media.addEventListener?.("change", updatePreference);
    return () => media.removeEventListener?.("change", updatePreference);
  }, []);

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
      element.style.setProperty("--mcs-node-delay", `${geometry.delayMs}ms`);
      element.style.setProperty("--mcs-node-width", `${Math.round(measuredWidth)}px`);
      element.style.setProperty("--mcs-node-height", `${Math.round(measuredHeight)}px`);
    };

    const observed = new WeakSet<Element>();
    const pendingReveals = new Map<Element, number>();
    const resizeObserver = typeof ResizeObserver === "undefined" ? null : new ResizeObserver((entries) => {
      for (const entry of entries) {
        applyMeasuredGeometry(entry.target, entry.contentRect.width, entry.contentRect.height);
      }
    });

    const syncNodes = (addedRoots?: Element[]) => {
      const candidates = addedRoots
        ? Array.from(new Set(addedRoots.flatMap((candidate) => [
            candidate,
            ...Array.from(candidate.querySelectorAll<HTMLElement>("*")),
          ])))
        : Array.from(root.querySelectorAll<HTMLElement>("*"));
      const nodes = candidates.filter((node) =>
        node.closest(".mcs-region") === root && !node.closest(".mcs-region-field")
      );
      let nextIndex = Number(root.dataset.mcsNextIndex);
      if (!Number.isInteger(nextIndex) || nextIndex < 0) {
        nextIndex = nodes.reduce((max, node) => {
          const value = Number(node.getAttribute("data-mcs-node-index"));
          return Number.isInteger(value) && value >= 0 ? Math.max(max, value + 1) : max;
        }, 0);
      }

      for (const node of nodes) {
        if (!node.hasAttribute("data-mcs-node")) node.setAttribute("data-mcs-node", "true");
        if (!node.hasAttribute("data-mcs-node-index")) node.setAttribute("data-mcs-node-index", String(nextIndex++));
        const shouldReveal = root.dataset.mcsAssembling === "true" || Boolean(addedRoots) || node.getAttribute("data-mcs-node-active") === "true";
        node.setAttribute("data-mcs-node-active", shouldReveal ? "true" : "false");
        applyMeasuredGeometry(node);
        if (resizeObserver && !observed.has(node)) {
          resizeObserver.observe(node);
          observed.add(node);
        }
        if (addedRoots && shouldReveal) {
          const previousTimer = pendingReveals.get(node);
          if (previousTimer !== undefined) window.clearTimeout(previousTimer);
          const timer = window.setTimeout(() => {
            if (node.isConnected) node.setAttribute("data-mcs-node-active", "false");
            pendingReveals.delete(node);
          }, (reducedMotion ? Math.min(plan.durationMs, 180) : plan.durationMs) + (reducedMotion ? 0 : 374) + 180);
          pendingReveals.set(node, timer);
        }
      }
      root.dataset.mcsNextIndex = String(nextIndex);
    };

    syncNodes();
    const mutationObserver = typeof MutationObserver === "undefined" ? null : new MutationObserver((records) => {
      const added: Element[] = [];
      for (const record of records) {
        for (const node of Array.from(record.addedNodes)) {
          if (node.nodeType === Node.ELEMENT_NODE) added.push(node as Element);
        }
      }
      if (added.length) syncNodes(added);
    });
    mutationObserver?.observe(root, { childList: true, subtree: true });

    return () => {
      mutationObserver?.disconnect();
      resizeObserver?.disconnect();
      for (const timer of pendingReveals.values()) window.clearTimeout(timer);
      pendingReveals.clear();
    };
  }, [assembling, reducedMotion, plan.durationMs]);

  useEffect(() => {
    if (!active) {
      setAssembling(false);
      return;
    }
    setAssembling(true);
    const duration = reducedMotion ? Math.min(plan.durationMs, 180) : plan.durationMs;
    const stagger = reducedMotion ? 0 : 374;
    const timeout = window.setTimeout(() => setAssembling(false), duration + stagger + 100);
    return () => window.clearTimeout(timeout);
  }, [active, triggerKey, plan.durationMs, reducedMotion]);

  return (
    <div ref={rootRef} className={`mcs-region ${className}`} data-mcs-assembling={assembling ? "true" : "false"} data-mcs-kind={kind} aria-label={ariaLabel} aria-modal={ariaModal} aria-labelledby={ariaLabelledBy} role={role} onClick={onClick} style={{ "--mcs-duration": `${reducedMotion ? Math.min(plan.durationMs, 360) : plan.durationMs}ms` } as CSSProperties}>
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
