import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { buildMolecularFragmentField } from "./molecular-construction";
import { getMolecularAssemblyPlan } from "./molecular-assembly-plan";
import { createElement, isValidElement, type CSSProperties } from "react";
import { decorateMolecularTree } from "./molecular-tree";

describe("MCS molecular fragment field", () => {
  it("creates a deterministic field with the requested fragment count", () => {
    const first = buildMolecularFragmentField(8, 6);
    const second = buildMolecularFragmentField(8, 6);
    expect(first).toHaveLength(48);
    expect(first).toEqual(second);
  });

  it("keeps fragment coordinates and animation values finite", () => {
    for (const fragment of buildMolecularFragmentField()) {
      expect(Number.isFinite(fragment.left)).toBe(true);
      expect(Number.isFinite(fragment.top)).toBe(true);
      expect(Number.isFinite(fragment.driftX)).toBe(true);
      expect(Number.isFinite(fragment.driftY)).toBe(true);
      expect(fragment.width).toBeGreaterThan(0);
      expect(fragment.height).toBeGreaterThan(0);
    }
  });

  it("builds the compact component field used by local interface regions", () => {
    expect(buildMolecularFragmentField(6, 5)).toHaveLength(30);
    expect(buildMolecularFragmentField(6, 5)).toEqual(buildMolecularFragmentField(6, 5));
  });

  it("rejects invalid or excessive grid dimensions", () => {
    expect(() => buildMolecularFragmentField(1, 8)).toThrow(RangeError);
    expect(() => buildMolecularFragmentField(25, 8)).toThrow(RangeError);
    expect(() => buildMolecularFragmentField(8, 2.5)).toThrow(RangeError);
  });
});


describe("MCS component assembly plans", () => {
  it("provides distinct deterministic profiles for each interface component class", () => {
    const kinds = ["screen", "panel", "menu", "modal", "toolbar", "widget"] as const;
    for (const kind of kinds) {
      const first = getMolecularAssemblyPlan(kind);
      expect(first).toEqual(getMolecularAssemblyPlan(kind));
      expect(first.columns).toBeGreaterThanOrEqual(2);
      expect(first.rows).toBeGreaterThanOrEqual(2);
      expect(first.durationMs).toBeGreaterThan(0);
      expect(first.label.length).toBeGreaterThan(0);
    }
    expect(getMolecularAssemblyPlan("menu").durationMs).toBeLessThan(getMolecularAssemblyPlan("modal").durationMs);
  });
});


describe("MCS molecular element tree", () => {
  it("decorates nested real DOM elements without inserting layout wrappers", () => {
    const source = createElement("section", null,
      createElement("button", { type: "button" }, "Open"),
      createElement("div", null, createElement("span", null, "Status")),
    );
    const result = decorateMolecularTree(source, true);
    expect(isValidElement(result)).toBe(true);
    if (!isValidElement<Record<string, unknown>>(result)) return;
    expect(result.type).toBe("section");
    expect(result.props["data-mcs-node-active"]).toBe("true");
    const children = result.props.children as unknown[];
    expect(children).toHaveLength(2);
    expect(isValidElement(children[0])).toBe(true);
    expect(isValidElement(children[1])).toBe(true);
    if (isValidElement<Record<string, unknown>>(children[0]) && isValidElement<Record<string, unknown>>(children[1])) {
      expect(children[0].type).toBe("button");
      expect(children[0].props["data-mcs-node"]).toBe("true");
      expect(children[1].props["data-mcs-node"]).toBe("true");
      const nested = children[1].props.children;
      expect(isValidElement(nested)).toBe(true);
      if (isValidElement<Record<string, unknown>>(nested)) expect(nested.props["data-mcs-node"]).toBe("true");
    }
  });

  it("preserves original inline styles and disables assembly when inactive", () => {
    const result = decorateMolecularTree(createElement("button", { style: { opacity: 0.7 } }, "Save"), false);
    expect(isValidElement(result)).toBe(true);
    if (isValidElement<Record<string, unknown>>(result)) {
      expect(result.props["data-mcs-node-active"]).toBe("false");
      const style = result.props.style as CSSProperties & { "--mcs-node-delay"?: string };
      expect(style.opacity).toBe(0.7);
      expect(style["--mcs-node-delay"]).toBe("0ms");
    }
  });
});


describe("MCS per-element molecular geometry", () => {
  it("creates stable, distinct, bounded fragment geometry for real interface nodes", async () => {
    const { getMolecularNodeGeometry } = await import("./molecular-tree");
    const first = getMolecularNodeGeometry(3);
    expect(first).toEqual(getMolecularNodeGeometry(3));
    expect(first.index).toBe(3);
    expect(first.clipPath).toMatch(/^polygon\(.+\)$/);
    expect(first.delayMs).toBeGreaterThanOrEqual(0);
    expect(Math.abs(first.driftX)).toBeLessThanOrEqual(18);
    expect(Math.abs(first.driftY)).toBeLessThanOrEqual(18);
    expect(first).not.toEqual(getMolecularNodeGeometry(4));
  });

  it("rejects invalid molecular node indices", async () => {
    const { getMolecularNodeGeometry } = await import("./molecular-tree");
    expect(() => getMolecularNodeGeometry(-1)).toThrow(RangeError);
    expect(() => getMolecularNodeGeometry(1.5)).toThrow(RangeError);
  });

  it("assigns a unique geometry sequence while preserving original styles", () => {
    const source = createElement("section", null,
      createElement("button", { style: { opacity: 0.7 } }, "Open"),
      createElement("span", null, "Status"),
    );
    const result = decorateMolecularTree(source, true);
    if (!isValidElement<Record<string, unknown>>(result)) throw new Error("Expected a decorated root element");
    const children = result.props.children as ReactElement<Record<string, unknown>>[];
    expect(children[0].props["data-mcs-node-index"]).toBe(0);
    expect(children[1].props["data-mcs-node-index"]).toBe(1);
    const style = children[0].props.style as CSSProperties & { "--mcs-node-clip"?: string };
    expect(style.opacity).toBe(0.7);
    expect(style["--mcs-node-clip"]).toContain("polygon(");
  });
});


describe("MCS geometry calibrated to measured element bounds", () => {
  it("selects fragment density from actual element area", async () => {
    const { getMolecularNodeGeometry } = await import("./molecular-tree");
    expect(getMolecularNodeGeometry(2, 20, 20).fragmentCount).toBe(4);
    expect(getMolecularNodeGeometry(2, 80, 60).fragmentCount).toBe(6);
    expect(getMolecularNodeGeometry(2, 180, 120).fragmentCount).toBe(8);
    expect(getMolecularNodeGeometry(2, 420, 240).fragmentCount).toBe(10);
  });

  it("classifies element size and adjusts assembly duration", async () => {
    const { classifyMolecularNodeSize, getMolecularNodeGeometry } = await import("./molecular-tree");
    expect(classifyMolecularNodeSize(20, 20)).toBe("micro");
    expect(classifyMolecularNodeSize(80, 60)).toBe("compact");
    expect(classifyMolecularNodeSize(180, 120)).toBe("regular");
    expect(classifyMolecularNodeSize(420, 240)).toBe("large");
    expect(getMolecularNodeGeometry(1, 20, 20).durationFactor).toBeLessThan(1);
    expect(getMolecularNodeGeometry(1, 420, 240).durationFactor).toBeGreaterThan(1);
  });

  it("rejects invalid dimensions rather than producing unstable fragment geometry", async () => {
    const { getMolecularNodeGeometry, classifyMolecularNodeSize } = await import("./molecular-tree");
    expect(() => getMolecularNodeGeometry(0, Number.NaN, 20)).toThrow(RangeError);
    expect(() => classifyMolecularNodeSize(-1, 20)).toThrow(RangeError);
  });
});


describe("MCS layout safety contracts", () => {
  const stylesheet = readFileSync(`${process.cwd()}/src/styles.css`, "utf8");

  it("clears transform and clipping after the fragment assembly completes", () => {
    expect(stylesheet).toMatch(/@keyframes mcs-node-fragment-assemble[\s\S]*?100%\{opacity:1;filter:none;clip-path:none;transform:none\}/);
  });

  it("does not isolate the route stage and trap fixed mobile descendants", () => {
    expect(stylesheet).toContain(".mcs-region:not(.mcs-route-stage){isolation:isolate}");
    expect(stylesheet).not.toMatch(/\.mcs-region\{[^}]*isolation:isolate/);
  });

  it("keeps every molecular overlay layer and descendant transparent to pointer input", () => {
    expect(stylesheet).toContain(".mcs-construction-overlay *{pointer-events:none!important}");
    expect(stylesheet).toContain(".mcs-region-field *{pointer-events:none!important}");
  });
});


describe("MCS runtime performance and screen integration", () => {
  const assemblySource = readFileSync(`${process.cwd()}/src/components/ksi/MolecularAssembly.tsx`, "utf8");
  const rootSource = readFileSync(`${process.cwd()}/src/routes/__root.tsx`, "utf8");
  const appRouteSource = readFileSync(`${process.cwd()}/src/routes/index.tsx`, "utf8");

  it("does not traverse every descendant in an MCS region", () => {
    expect(assemblySource).not.toContain('querySelectorAll<HTMLElement>("*")');
    expect(assemblySource).not.toContain("decorateMolecularTree(children, assembling)");
    expect(assemblySource).toContain("Array.from(root.children)");
    expect(assemblySource).toContain("subtree: false");
  });

  it("mounts the screen MCS only inside the authenticated command shell", () => {
    expect(rootSource).not.toContain("<MolecularConstructionOverlay />");
    expect(appRouteSource).toContain('<main className="command-shell relative h-[100dvh] min-h-[620px] w-full overflow-hidden text-white">\n      <MolecularConstructionOverlay />');
    expect(appRouteSource).toContain("return <KsiAuthGate><KsiApp /></KsiAuthGate>");
    expect(appRouteSource).not.toContain('<MolecularAssembly kind="screen"');
  });
});


describe("KSI mobile hit-testing safety", () => {
  const mainRouteSource = readFileSync(`${process.cwd()}/src/routes/index.tsx`, "utf8");
  const stylesheet = readFileSync(`${process.cwd()}/src/styles.css`, "utf8");

  it("removes the decorative full-screen network SVG from pointer hit testing", () => {
    expect(mainRouteSource).toContain('aria-hidden="true" pointerEvents="none"');
  });

  it("uses manipulation touch handling for native form and button controls", () => {
    expect(stylesheet).toContain("button, input, textarea, select { touch-action: manipulation; }");
  });

  it("does not globally force pointer events onto every interactive control", () => {
    expect(stylesheet).not.toMatch(/button,\s*a,\s*input,\s*textarea,\s*select,[\s\S]*?pointer-events:\s*auto/);
  });
});
