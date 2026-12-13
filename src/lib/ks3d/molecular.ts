export type MolecularFragmentOptions = { progress: number; spread?: number };

type NumericGeometry = ArrayLike<number>;

function hasOnlyFiniteCoordinates(geometry: NumericGeometry): boolean {
  for (let index = 0; index < geometry.length; index++) {
    if (!Number.isFinite(geometry[index])) return false;
  }
  return true;
}

/** Produces a deterministic, reversible fragment pass over a triangle mesh.
 * Input and output use local-space, non-indexed XYZ triangle positions.
 */
export function fragmentMeshGeometry(
  geometry: NumericGeometry,
  options: MolecularFragmentOptions,
): Float32Array {
  if (geometry.length < 9 || geometry.length % 9 !== 0 || geometry.length > 3_000_000) {
    throw new Error("A malha molecular precisa conter triângulos válidos dentro do limite.");
  }
  if (!hasOnlyFiniteCoordinates(geometry)) {
    throw new Error("A malha molecular contém coordenadas inválidas.");
  }
  if (!Number.isFinite(options.progress) || options.progress < 0 || options.progress > 1) {
    throw new Error("O progresso molecular deve estar entre 0 e 1.");
  }
  const spread = options.spread ?? 2.4;
  if (!Number.isFinite(spread) || spread < 0 || spread > 100) {
    throw new Error("A dispersão molecular está fora do limite.");
  }

  const easedProgress = options.progress * options.progress * (3 - 2 * options.progress);
  const scatter = 1 - easedProgress;
  const result = new Float32Array(geometry.length);
  for (let offset = 0, triangle = 0; offset < geometry.length; offset += 9, triangle++) {
    const cx = (geometry[offset]! + geometry[offset + 3]! + geometry[offset + 6]!) / 3;
    const cy = (geometry[offset + 1]! + geometry[offset + 4]! + geometry[offset + 7]!) / 3;
    const cz = (geometry[offset + 2]! + geometry[offset + 5]! + geometry[offset + 8]!) / 3;
    const seed = (Math.sin((triangle + 1) * 91.731) * 43758.5453) % 1;
    const angle = Math.abs(seed) * Math.PI * 2;
    const vertical = Math.sin((triangle + 1) * 17.17);
    const directionLength = Math.hypot(Math.cos(angle), vertical, Math.sin(angle)) || 1;
    const distance = scatter * spread * (0.55 + Math.abs(Math.sin((triangle + 1) * 7.13)) * 0.9);
    const dx = Math.cos(angle) / directionLength * distance;
    const dy = vertical / directionLength * distance;
    const dz = Math.sin(angle) / directionLength * distance;
    const shrink = 1 - scatter * 0.12;
    const rx = Math.sin((triangle + 1) * 4.71) * scatter * 1.1;
    const ry = Math.cos((triangle + 1) * 8.13) * scatter * 1.3;
    const rz = Math.sin((triangle + 1) * 2.37) * scatter * 0.9;
    const cosX = Math.cos(rx), sinX = Math.sin(rx);
    const cosY = Math.cos(ry), sinY = Math.sin(ry);
    const cosZ = Math.cos(rz), sinZ = Math.sin(rz);

    for (let vertex = 0; vertex < 3; vertex++) {
      const index = offset + vertex * 3;
      let x = (geometry[index]! - cx) * shrink;
      let y = (geometry[index + 1]! - cy) * shrink;
      let z = (geometry[index + 2]! - cz) * shrink;

      const xY = y * cosX - z * sinX, xZ = y * sinX + z * cosX;
      y = xY; z = xZ;
      const yX = x * cosY + z * sinY, yZ = -x * sinY + z * cosY;
      x = yX; z = yZ;
      const zX = x * cosZ - y * sinZ, zY = x * sinZ + y * cosZ;
      x = zX; y = zY;

      result[index] = cx + x + dx;
      result[index + 1] = cy + y + dy;
      result[index + 2] = cz + z + dz;
    }
  }
  return result;
}

/**
 * Builds three temporary molecular tendrils per triangle: each tendril runs
 * from the fragment centroid to one of its vertices. They are a visual
 * scaffold, not physical bonds or a topology-aware molecular simulation.
 */
export function buildMolecularFilamentSegments(
  fragmentedGeometry: NumericGeometry,
): Float32Array {
  if (fragmentedGeometry.length < 9 || fragmentedGeometry.length % 9 !== 0 || fragmentedGeometry.length > 3_000_000) {
    throw new Error("A geometria dos filamentos precisa conter triângulos válidos.");
  }
  if (!hasOnlyFiniteCoordinates(fragmentedGeometry)) {
    throw new Error("A geometria dos filamentos contém coordenadas inválidas.");
  }

  const segments = new Float32Array((fragmentedGeometry.length / 9) * 18);
  let cursor = 0;
  for (let offset = 0; offset < fragmentedGeometry.length; offset += 9) {
    const cx = (fragmentedGeometry[offset]! + fragmentedGeometry[offset + 3]! + fragmentedGeometry[offset + 6]!) / 3;
    const cy = (fragmentedGeometry[offset + 1]! + fragmentedGeometry[offset + 4]! + fragmentedGeometry[offset + 7]!) / 3;
    const cz = (fragmentedGeometry[offset + 2]! + fragmentedGeometry[offset + 5]! + fragmentedGeometry[offset + 8]!) / 3;
    for (let vertex = 0; vertex < 3; vertex++) {
      const index = offset + vertex * 3;
      segments[cursor++] = cx;
      segments[cursor++] = cy;
      segments[cursor++] = cz;
      segments[cursor++] = fragmentedGeometry[index]!;
      segments[cursor++] = fragmentedGeometry[index + 1]!;
      segments[cursor++] = fragmentedGeometry[index + 2]!;
    }
  }
  return segments;
}


/**
 * Splits each source triangle into four smaller surface fragments. The
 * original surface is preserved exactly; the extra pieces create finer
 * independently moving units for the molecular pass.
 *
 * Very large inputs are left untouched to keep the expanded geometry under
 * the renderer's 3-million-float safety ceiling.
 */

/**
 * Finds shared triangle edges and creates two-segment molecular bridges
 * between neighboring fragment centroids through the shared-edge midpoint.
 * This is a deterministic mesh-adjacency scaffold, not a force simulation.
 */
export function buildMolecularBondSegments(
  sourceGeometry: NumericGeometry,
  fragmentedGeometry: NumericGeometry = sourceGeometry,
): Float32Array {
  if (sourceGeometry.length < 9 || sourceGeometry.length % 9 !== 0 ||
      sourceGeometry.length > 3_000_000 || fragmentedGeometry.length !== sourceGeometry.length) {
    throw new Error("A geometria das conexões precisa conter triângulos correspondentes.");
  }
  if (!hasOnlyFiniteCoordinates(sourceGeometry) || !hasOnlyFiniteCoordinates(fragmentedGeometry)) {
    throw new Error("A geometria das conexões contém coordenadas inválidas.");
  }

  type EdgeOwner = { center: [number, number, number]; midpoint: [number, number, number] };
  const edges = new Map<string, EdgeOwner>();
  const bonds: number[] = [];
  const quantize = (value: number) => Math.round(value * 100_000);
  const pointKey = (x: number, y: number, z: number) => `${quantize(x)},${quantize(y)},${quantize(z)}`;
  const maxBonds = 120_000;

  for (let offset = 0; offset < sourceGeometry.length && bonds.length < maxBonds * 18; offset += 9) {
    const points: [number, number, number][] = [
      [sourceGeometry[offset]!, sourceGeometry[offset + 1]!, sourceGeometry[offset + 2]!],
      [sourceGeometry[offset + 3]!, sourceGeometry[offset + 4]!, sourceGeometry[offset + 5]!],
      [sourceGeometry[offset + 6]!, sourceGeometry[offset + 7]!, sourceGeometry[offset + 8]!],
    ];
    const moved: [number, number, number][] = [
      [fragmentedGeometry[offset]!, fragmentedGeometry[offset + 1]!, fragmentedGeometry[offset + 2]!],
      [fragmentedGeometry[offset + 3]!, fragmentedGeometry[offset + 4]!, fragmentedGeometry[offset + 5]!],
      [fragmentedGeometry[offset + 6]!, fragmentedGeometry[offset + 7]!, fragmentedGeometry[offset + 8]!],
    ];
    const center: [number, number, number] = [
      (moved[0][0] + moved[1][0] + moved[2][0]) / 3,
      (moved[0][1] + moved[1][1] + moved[2][1]) / 3,
      (moved[0][2] + moved[1][2] + moved[2][2]) / 3,
    ];

    for (let edgeIndex = 0; edgeIndex < 3; edgeIndex++) {
      const a = points[edgeIndex]!;
      const b = points[(edgeIndex + 1) % 3]!;
      const aKey = pointKey(a[0], a[1], a[2]);
      const bKey = pointKey(b[0], b[1], b[2]);
      const key = aKey < bKey ? `${aKey}|${bKey}` : `${bKey}|${aKey}`;
      const movedA = moved[edgeIndex]!;
      const movedB = moved[(edgeIndex + 1) % 3]!;
      const midpoint: [number, number, number] = [
        (movedA[0] + movedB[0]) / 2,
        (movedA[1] + movedB[1]) / 2,
        (movedA[2] + movedB[2]) / 2,
      ];
      const owner = edges.get(key);
      if (owner) {
        const joint: [number, number, number] = [
          (owner.midpoint[0] + midpoint[0]) / 2,
          (owner.midpoint[1] + midpoint[1]) / 2,
          (owner.midpoint[2] + midpoint[2]) / 2,
        ];
        bonds.push(
          owner.center[0], owner.center[1], owner.center[2],
          joint[0], joint[1], joint[2],
          joint[0], joint[1], joint[2],
          center[0], center[1], center[2],
        );
        edges.delete(key);
      } else {
        edges.set(key, { center, midpoint });
      }
    }
  }
  return new Float32Array(bonds);
}

export function subdivideMolecularGeometry(geometry: NumericGeometry): Float32Array {
  if (geometry.length < 9 || geometry.length % 9 !== 0 || geometry.length > 3_000_000) {
    throw new Error("A malha precisa conter triângulos válidos para microfragmentação.");
  }
  if (!hasOnlyFiniteCoordinates(geometry)) {
    throw new Error("A malha contém coordenadas inválidas para microfragmentação.");
  }
  if (geometry.length > 750_000) return new Float32Array(geometry);

  const output = new Float32Array((geometry.length / 9) * 36);
  let cursor = 0;
  for (let offset = 0; offset < geometry.length; offset += 9) {
    const ax = geometry[offset]!, ay = geometry[offset + 1]!, az = geometry[offset + 2]!;
    const bx = geometry[offset + 3]!, by = geometry[offset + 4]!, bz = geometry[offset + 5]!;
    const cx = geometry[offset + 6]!, cy = geometry[offset + 7]!, cz = geometry[offset + 8]!;
    const abx = (ax + bx) / 2, aby = (ay + by) / 2, abz = (az + bz) / 2;
    const bcx = (bx + cx) / 2, bcy = (by + cy) / 2, bcz = (bz + cz) / 2;
    const cax = (cx + ax) / 2, cay = (cy + ay) / 2, caz = (cz + az) / 2;
    const pieces = [
      ax,ay,az, abx,aby,abz, cax,cay,caz,
      abx,aby,abz, bx,by,bz, bcx,bcy,bcz,
      cax,cay,caz, bcx,bcy,bcz, cx,cy,cz,
      abx,aby,abz, bcx,bcy,bcz, cax,cay,caz,
    ];
    output.set(pieces, cursor);
    cursor += pieces.length;
  }
  return output;
}

export type MolecularTransform = {
  position: { x: number; y: number; z: number };
  rotation: { x: number; y: number; z: number };
  scale: { x: number; y: number; z: number };
};

/** Applies the selected KS-3D object's local transform before molecular fragmentation. */
export function transformMeshGeometry(geometry: NumericGeometry, transform: MolecularTransform): number[] {
  if (geometry.length % 3 !== 0 || !hasOnlyFiniteCoordinates(geometry)) {
    throw new Error("Geometria inválida para transformação molecular.");
  }
  const { position: p, rotation: r, scale: s } = transform;
  if (![p.x, p.y, p.z, r.x, r.y, r.z, s.x, s.y, s.z].every(Number.isFinite)) {
    throw new Error("Transformação molecular inválida.");
  }

  const cx = Math.cos(r.x), sx = Math.sin(r.x);
  const cy = Math.cos(r.y), sy = Math.sin(r.y);
  const cz = Math.cos(r.z), sz = Math.sin(r.z);
  const output: number[] = [];
  for (let i = 0; i < geometry.length; i += 3) {
    let x = geometry[i]! * s.x, y = geometry[i + 1]! * s.y, z = geometry[i + 2]! * s.z;
    const rzX = x * cz - y * sz, rzY = x * sz + y * cz;
    x = rzX; y = rzY;
    const rxY = y * cx - z * sx, rxZ = y * sx + z * cx;
    y = rxY; z = rxZ;
    const ryX = x * cy + z * sy, ryZ = -x * sy + z * cy;
    x = ryX; z = ryZ;
    output.push(x + p.x, y + p.y, z + p.z);
  }
  return output;
}
