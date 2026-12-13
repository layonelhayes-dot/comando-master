import { cloneElement, isValidElement, type CSSProperties, type ReactElement, type ReactNode } from "react";

type Sequence = { current: number };

export type MolecularNodeSize = "micro" | "compact" | "regular" | "large";

export type MolecularNodeGeometry = {
  index: number;
  delayMs: number;
  driftX: number;
  driftY: number;
  rotation: number;
  clipPath: string;
  fragmentCount: number;
  size: MolecularNodeSize;
  durationFactor: number;
};

function seededUnit(seed: number): number {
  const value = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return value - Math.floor(value);
}

export function classifyMolecularNodeSize(width: number, height: number): MolecularNodeSize {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width < 0 || height < 0) {
    throw new RangeError("MCS node dimensions must be finite and non-negative.");
  }
  const area = width * height;
  if (area < 1_200) return "micro";
  if (area < 9_000) return "compact";
  if (area < 50_000) return "regular";
  return "large";
}

/** Generates a deterministic fragment silhouette scaled to the measured layout box. */
export function getMolecularNodeGeometry(index: number, width = 1, height = 1): MolecularNodeGeometry {
  if (!Number.isInteger(index) || index < 0) throw new RangeError("MCS node index must be a non-negative integer.");
  if (!Number.isFinite(width) || !Number.isFinite(height) || width < 0 || height < 0) {
    throw new RangeError("MCS node dimensions must be finite and non-negative.");
  }

  const size = classifyMolecularNodeSize(width, height);
  const fragmentCount = size === "micro" ? 4 : size === "compact" ? 6 : size === "regular" ? 8 : 10;
  const radiusX = Math.max(25, Math.min(44, 39 + (width / Math.max(height, 1) - 1) * 2));
  const radiusY = Math.max(25, Math.min(44, 39 + (height / Math.max(width, 1) - 1) * 2));
  const points = Array.from({ length: fragmentCount }, (_, point) => {
    const angle = (point / fragmentCount) * Math.PI * 2 + (seededUnit(index * 29 + point * 41 + 3) - 0.5) * 0.22;
    const radius = 0.84 + seededUnit(index * 31 + point * 43 + 9) * 0.16;
    const x = 50 + Math.cos(angle) * radiusX * radius;
    const y = 50 + Math.sin(angle) * radiusY * radius;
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
    fragmentCount,
    size,
    durationFactor: size === "micro" ? 0.68 : size === "compact" ? 0.82 : size === "regular" ? 1 : 1.16,
  };
}

/** Decorates existing DOM nodes without adding layout wrappers. */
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
    "data-mcs-node-size": geometry.size,
    "data-mcs-node-fragments": geometry.fragmentCount,
    style: {
      ...existingStyle,
      "--mcs-node-delay": `${geometry.delayMs}ms`,
      "--mcs-node-drift-x": `${geometry.driftX}px`,
      "--mcs-node-drift-y": `${geometry.driftY}px`,
      "--mcs-node-rotation": `${geometry.rotation}deg`,
      "--mcs-node-clip": geometry.clipPath,
      "--mcs-node-duration-factor": geometry.durationFactor,
    } as CSSProperties,
  }, decoratedChildren);
}
