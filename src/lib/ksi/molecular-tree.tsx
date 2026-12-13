import { cloneElement, isValidElement, type CSSProperties, type ReactElement, type ReactNode } from "react";

type Sequence = { current: number };

export type MolecularNodeGeometry = {
  index: number;
  delayMs: number;
  driftX: number;
  driftY: number;
  rotation: number;
  clipPath: string;
};

function seededUnit(seed: number): number {
  const value = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return value - Math.floor(value);
}

/** Stable per-element fragment geometry; bounded so the reveal never travels far from its layout box. */
export function getMolecularNodeGeometry(index: number): MolecularNodeGeometry {
  if (!Number.isInteger(index) || index < 0) throw new RangeError("MCS node index must be a non-negative integer.");
  const points = Array.from({ length: 6 }, (_, point) => {
    const angle = (point / 6) * Math.PI * 2 + (seededUnit(index * 29 + point * 41 + 3) - 0.5) * 0.22;
    const radius = 34 + seededUnit(index * 31 + point * 43 + 9) * 12;
    const x = 50 + Math.cos(angle) * radius;
    const y = 50 + Math.sin(angle) * radius;
    return `${x.toFixed(1)}% ${y.toFixed(1)}%`;
  });
  const angle = seededUnit(index + 701) * Math.PI * 2;
  const distance = 5 + seededUnit(index + 809) * 13;
  return {
    index,
    delayMs: (index % 18) * 22,
    driftX: Number((Math.cos(angle) * distance).toFixed(2)),
    driftY: Number((Math.sin(angle) * distance).toFixed(2)),
    rotation: Number(((seededUnit(index + 907) - 0.5) * 18).toFixed(2)),
    clipPath: `polygon(${points.join(", ")})`,
  };
}

/** Decorates existing DOM nodes without adding layout wrappers, giving every node its own molecular fragment path. */
export function decorateMolecularTree(node: ReactNode, active: boolean, sequence: Sequence = { current: 0 }): ReactNode {
  if (Array.isArray(node)) return node.map((child) => decorateMolecularTree(child, active, sequence));
  if (!isValidElement(node)) return node;

  const element = node as ReactElement<Record<string, unknown>>;
  const children = element.props.children as ReactNode;
  const decoratedChildren = children === undefined ? undefined : decorateMolecularTree(children, active, sequence);

  if (typeof element.type !== "string") {
    return decoratedChildren === undefined ? element : cloneElement(element, {}, decoratedChildren);
  }

  const geometry = getMolecularNodeGeometry(sequence.current++);
  const existingStyle = element.props.style && typeof element.props.style === "object"
    ? element.props.style as CSSProperties
    : {};
  return cloneElement(element, {
    "data-mcs-node": "true",
    "data-mcs-node-active": active ? "true" : "false",
    "data-mcs-node-index": geometry.index,
    style: {
      ...existingStyle,
      "--mcs-node-delay": `${geometry.delayMs}ms`,
      "--mcs-node-drift-x": `${geometry.driftX}px`,
      "--mcs-node-drift-y": `${geometry.driftY}px`,
      "--mcs-node-rotation": `${geometry.rotation}deg`,
      "--mcs-node-clip": geometry.clipPath,
    } as CSSProperties,
  }, decoratedChildren);
}
