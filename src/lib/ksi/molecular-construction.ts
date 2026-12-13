export type MolecularFragment = {
  id: string;
  left: number;
  top: number;
  width: number;
  height: number;
  driftX: number;
  driftY: number;
  rotation: number;
  delay: number;
  clipPath: string;
};

function seededUnit(seed: number): number {
  const value = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return value - Math.floor(value);
}

/** Creates a stable, bounded field of interface fragments for MCS transitions. */
export function buildMolecularFragmentField(columns = 8, rows = 8): MolecularFragment[] {
  if (!Number.isInteger(columns) || !Number.isInteger(rows) || columns < 2 || rows < 2 || columns > 24 || rows > 24) {
    throw new RangeError("MCS fragment grid must be between 2 and 24 cells per axis.");
  }

  const fragments: MolecularFragment[] = [];
  const width = 100 / columns;
  const height = 100 / rows;

  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const index = row * columns + column;
      const jitterX = (seededUnit(index + 1) - 0.5) * width * 0.18;
      const jitterY = (seededUnit(index + 101) - 0.5) * height * 0.18;
      const angle = seededUnit(index + 211) * Math.PI * 2;
      const distance = 18 + seededUnit(index + 307) * 34;
      fragments.push({
        id: `mcs-fragment-${index}`,
        left: column * width + jitterX,
        top: row * height + jitterY,
        width: width + 0.35,
        height: height + 0.35,
        driftX: Math.cos(angle) * distance,
        driftY: Math.sin(angle) * distance,
        rotation: (seededUnit(index + 401) - 0.5) * 95,
        delay: seededUnit(index + 503) * 180,
        clipPath: "polygon(4% 0, 96% 3%, 100% 94%, 7% 100%, 0 12%)",
      });
    }
  }
  return fragments;
}

export const DEFAULT_MCS_FRAGMENT_FIELD = buildMolecularFragmentField(8, 8);
