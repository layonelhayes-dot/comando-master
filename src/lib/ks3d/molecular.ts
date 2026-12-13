import { buildPrimitiveGeometry, type PrimitiveKind } from "./engine";

export type MolecularFragmentOptions = { progress: number; spread?: number; assemblyOrder?: Uint32Array };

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

  const assemblyOrder = options.assemblyOrder;
  if (assemblyOrder && (assemblyOrder.length !== geometry.length / 9 || new Set(assemblyOrder).size !== assemblyOrder.length || Array.from(assemblyOrder).some(index => index >= assemblyOrder.length))) {
    throw new Error("Cronograma molecular incompatível com a malha.");
  }
  const easedProgress = options.progress * options.progress * (3 - 2 * options.progress);
  if (easedProgress === 1) return new Float32Array(Array.from(geometry));
  const rank = assemblyOrder ? new Uint32Array(assemblyOrder.length) : null;
  if (rank && assemblyOrder) assemblyOrder.forEach((triangle, order) => { rank[triangle] = order; });
  const result = new Float32Array(geometry.length);
  for (let offset = 0, triangle = 0; offset < geometry.length; offset += 9, triangle++) {
    const delay = rank ? (rank[triangle]! / Math.max(1, rank.length - 1)) * 0.42 : 0;
    const localProgress = Math.max(0, Math.min(1, (easedProgress - delay) / (1 - delay)));
    const scatter = 1 - localProgress;
    const cx = (geometry[offset]! + geometry[offset + 3]! + geometry[offset + 6]!) / 3;
    const cy = (geometry[offset + 1]! + geometry[offset + 4]! + geometry[offset + 7]!) / 3;
    const cz = (geometry[offset + 2]! + geometry[offset + 5]! + geometry[offset + 8]!) / 3;
    const seed = (Math.sin((triangle + 1) * 91.731) * 43758.5453) % 1;
    const angle = Math.abs(seed) * Math.PI * 2;
    const vertical = Math.sin((triangle + 1) * 17.17);
    const directionLength = Math.hypot(Math.cos(angle), vertical, Math.sin(angle)) || 1;
    const distance = scatter * spread * (0.55 + Math.abs(Math.sin((triangle + 1) * 7.13)) * 0.9);
    const orbit = Math.sin(easedProgress * Math.PI) * spread * 0.2;
    const dx = Math.cos(angle) / directionLength * distance + Math.sin(angle + easedProgress * Math.PI * 2) * orbit;
    const dy = vertical / directionLength * distance + Math.cos(angle * 1.7 + easedProgress * Math.PI) * orbit * 0.45;
    const dz = Math.sin(angle) / directionLength * distance + Math.cos(angle + easedProgress * Math.PI * 2) * orbit;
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
/**
 * Converts each surface triangle into a closed, thin triangular prism.
 * Each prism has two caps and three side walls, giving every shard actual
 * thickness instead of rendering a zero-thickness surface triangle.
 *
 * The 8x expansion is capped to protect memory on mobile devices.
 */
export function buildVolumetricMolecularFragments(
  geometry: NumericGeometry,
  thicknessRatio = 0.035,
): Float32Array {
  if (geometry.length < 9 || geometry.length % 9 !== 0 || geometry.length > 90_000) {
    throw new Error("A malha excede o limite para fragmentos volumétricos.");
  }
  if (!hasOnlyFiniteCoordinates(geometry) || !Number.isFinite(thicknessRatio) ||
      thicknessRatio <= 0 || thicknessRatio > 0.25) {
    throw new Error("Parâmetros inválidos para fragmentação volumétrica.");
  }

  const output = new Float32Array((geometry.length / 9) * 72);
  let cursor = 0;
  const emit = (a: number[], b: number[], c: number[]) => {
    output.set([...a, ...b, ...c], cursor);
    cursor += 9;
  };

  for (let offset = 0; offset < geometry.length; offset += 9) {
    const a = [geometry[offset]!, geometry[offset + 1]!, geometry[offset + 2]!];
    const b = [geometry[offset + 3]!, geometry[offset + 4]!, geometry[offset + 5]!];
    const c = [geometry[offset + 6]!, geometry[offset + 7]!, geometry[offset + 8]!];
    const ab = [b[0]-a[0], b[1]-a[1], b[2]-a[2]];
    const ac = [c[0]-a[0], c[1]-a[1], c[2]-a[2]];
    let nx = ab[1]*ac[2]-ab[2]*ac[1];
    let ny = ab[2]*ac[0]-ab[0]*ac[2];
    let nz = ab[0]*ac[1]-ab[1]*ac[0];
    const normalLength = Math.hypot(nx, ny, nz);
    if (normalLength < 1e-10) {
      throw new Error("Fragmento degenerado: não é possível fabricar um volume estável.");
    } else {
      nx /= normalLength; ny /= normalLength; nz /= normalLength;
    }
    const edgeA = Math.hypot(...ab);
    const edgeB = Math.hypot(c[0]-b[0], c[1]-b[1], c[2]-b[2]);
    const edgeC = Math.hypot(a[0]-c[0], a[1]-c[1], a[2]-c[2]);
    const half = Math.max(edgeA, edgeB, edgeC, 0.001) * thicknessRatio * 0.5;
    const front = [a,b,c].map(p => [p[0]+nx*half,p[1]+ny*half,p[2]+nz*half]);
    const back = [a,b,c].map(p => [p[0]-nx*half,p[1]-ny*half,p[2]-nz*half]);
    emit(front[0]!, front[1]!, front[2]!);
    emit(back[2]!, back[1]!, back[0]!);
    for (let edge = 0; edge < 3; edge++) {
      const next = (edge + 1) % 3;
      emit(front[edge]!, back[edge]!, back[next]!);
      emit(front[edge]!, back[next]!, front[next]!);
    }
  }
  return output;
}

/**
 * Relaxes displaced fragment centroids using anchor attraction, neighbor
 * springs and short-range repulsion. This is a bounded positional solver
 * (not a full rigid-body or molecular-dynamics engine).
 */
export function relaxMolecularFragments(
  sourceGeometry: NumericGeometry,
  displacedGeometry: NumericGeometry,
  topology: Uint32Array,
  progress: number,
  iterations = 4,
): Float32Array {
  if (sourceGeometry.length < 9 || sourceGeometry.length % 9 !== 0 ||
      sourceGeometry.length !== displacedGeometry.length ||
      topology.length % 4 !== 0 ||
      !hasOnlyFiniteCoordinates(sourceGeometry) ||
      !hasOnlyFiniteCoordinates(displacedGeometry) ||
      !Number.isFinite(progress) || progress < 0 || progress > 1 ||
      !Number.isInteger(iterations) || iterations < 1 || iterations > 12) {
    throw new Error("Parâmetros inválidos para o solver molecular.");
  }
  if (progress === 1) return new Float32Array(Array.from(sourceGeometry));

  const count = sourceGeometry.length / 9;
  const original = new Float32Array(count * 3);
  const current = new Float32Array(count * 3);
  for (let triangle = 0; triangle < count; triangle++) {
    const offset = triangle * 9, center = triangle * 3;
    for (let axis = 0; axis < 3; axis++) {
      original[center + axis] = (sourceGeometry[offset + axis]! +
        sourceGeometry[offset + 3 + axis]! + sourceGeometry[offset + 6 + axis]!) / 3;
      current[center + axis] = (displacedGeometry[offset + axis]! +
        displacedGeometry[offset + 3 + axis]! + displacedGeometry[offset + 6 + axis]!) / 3;
    }
  }

  const neighbors: number[][] = Array.from({ length: count }, () => []);
  for (let index = 0; index < topology.length; index += 4) {
    const a = topology[index]!, b = topology[index + 2]!;
    if (a >= count || b >= count || a === b) throw new Error("Topologia molecular incompatível.");
    neighbors[a]!.push(b);
    neighbors[b]!.push(a);
  }

  // A spatial hash adds bounded short-range collision avoidance between
  // fragments that are not necessarily adjacent in the source surface.
  let edgeTotal = 0;
  let edgeCount = 0;
  for (let offset = 0; offset < sourceGeometry.length; offset += 9) {
    const ax = sourceGeometry[offset]!, ay = sourceGeometry[offset + 1]!, az = sourceGeometry[offset + 2]!;
    const bx = sourceGeometry[offset + 3]!, by = sourceGeometry[offset + 4]!, bz = sourceGeometry[offset + 5]!;
    const cx = sourceGeometry[offset + 6]!, cy = sourceGeometry[offset + 7]!, cz = sourceGeometry[offset + 8]!;
    edgeTotal += Math.hypot(bx-ax, by-ay, bz-az) + Math.hypot(cx-bx, cy-by, cz-bz) + Math.hypot(ax-cx, ay-cy, az-cz);
    edgeCount += 3;
  }
  const cellSize = Math.max(0.01, (edgeTotal / Math.max(1, edgeCount)) * 0.4);
  const collisionDistance = cellSize * 0.6;
  const cellKey = (x: number, y: number, z: number) => `${x},${y},${z}`;
  const anchorStrength = 0.08 + progress * 0.72;
  for (let step = 0; step < iterations; step++) {
    const cells = new Map<string, number[]>();
    for (let triangle = 0; triangle < count; triangle++) {
      const base = triangle * 3;
      const key = cellKey(
        Math.floor(current[base]! / cellSize),
        Math.floor(current[base + 1]! / cellSize),
        Math.floor(current[base + 2]! / cellSize),
      );
      const bucket = cells.get(key);
      if (bucket) bucket.push(triangle);
      else cells.set(key, [triangle]);
    }
    const next = new Float32Array(current);
    for (let triangle = 0; triangle < count; triangle++) {
      const base = triangle * 3;
      let fx = (original[base]! - current[base]!) * anchorStrength;
      let fy = (original[base + 1]! - current[base + 1]!) * anchorStrength;
      let fz = (original[base + 2]! - current[base + 2]!) * anchorStrength;
      for (const neighbor of neighbors[triangle]!) {
        const other = neighbor * 3;
        const dx = current[other]! - current[base]!;
        const dy = current[other + 1]! - current[base + 1]!;
        const dz = current[other + 2]! - current[base + 2]!;
        const distance = Math.hypot(dx, dy, dz) || 1e-6;
        const ox = original[other]! - original[base]!;
        const oy = original[other + 1]! - original[base + 1]!;
        const oz = original[other + 2]! - original[base + 2]!;
        const rest = Math.hypot(ox, oy, oz);
        const minimum = Math.max(0.002, rest * 0.42);
        const spring = (distance - rest) * 0.11;
        const repulsion = distance < minimum ? (minimum - distance) * 0.18 : 0;
        const force = (spring - repulsion) / distance;
        fx += dx * force;
        fy += dy * force;
        fz += dz * force;
      }
      const cellX = Math.floor(current[base]! / cellSize);
      const cellY = Math.floor(current[base + 1]! / cellSize);
      const cellZ = Math.floor(current[base + 2]! / cellSize);
      let collisionChecks = 0;
      for (let ox = -1; ox <= 1 && collisionChecks < 96; ox++) {
        for (let oy = -1; oy <= 1 && collisionChecks < 96; oy++) {
          for (let oz = -1; oz <= 1 && collisionChecks < 96; oz++) {
            const bucket = cells.get(cellKey(cellX + ox, cellY + oy, cellZ + oz));
            if (!bucket) continue;
            for (const otherTriangle of bucket) {
              if (otherTriangle === triangle || collisionChecks >= 96) continue;
              collisionChecks++;
              const other = otherTriangle * 3;
              let dx = current[base]! - current[other]!;
              let dy = current[base + 1]! - current[other + 1]!;
              let dz = current[base + 2]! - current[other + 2]!;
              let distance = Math.hypot(dx, dy, dz);
              if (distance >= collisionDistance) continue;
              if (distance < 1e-6) {
                const angle = (triangle + 1) * 12.9898 + (otherTriangle + 1) * 78.233;
                dx = Math.cos(angle); dy = Math.sin(angle * 0.73); dz = Math.cos(angle * 1.31);
                distance = Math.hypot(dx, dy, dz) || 1;
              }
              const force = ((collisionDistance - distance) * 0.24) / distance;
              fx += dx * force;
              fy += dy * force;
              fz += dz * force;
            }
          }
        }
      }
      next[base] = current[base]! + Math.max(-0.18, Math.min(0.18, fx));
      next[base + 1] = current[base + 1]! + Math.max(-0.18, Math.min(0.18, fy));
      next[base + 2] = current[base + 2]! + Math.max(-0.18, Math.min(0.18, fz));
    }
    current.set(next);
  }

  const output = new Float32Array(displacedGeometry.length);
  for (let triangle = 0; triangle < count; triangle++) {
    const offset = triangle * 9, center = triangle * 3;
    const dx = current[center]! - (
      displacedGeometry[offset]! + displacedGeometry[offset + 3]! + displacedGeometry[offset + 6]!) / 3;
    const dy = current[center + 1]! - (
      displacedGeometry[offset + 1]! + displacedGeometry[offset + 4]! + displacedGeometry[offset + 7]!) / 3;
    const dz = current[center + 2]! - (
      displacedGeometry[offset + 2]! + displacedGeometry[offset + 5]! + displacedGeometry[offset + 8]!) / 3;
    for (let vertex = 0; vertex < 3; vertex++) {
      const index = offset + vertex * 3;
      output[index] = displacedGeometry[index]! + dx;
      output[index + 1] = displacedGeometry[index + 1]! + dy;
      output[index + 2] = displacedGeometry[index + 2]! + dz;
    }
  }
  return output;
}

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
 * the renderer's mobile-friendly geometry budget.
 */

/**
 * Finds shared triangle edges and creates two-segment molecular bridges
 * between neighboring fragment centroids through the shared-edge midpoint.
 * This is a deterministic mesh-adjacency scaffold, not a force simulation.
 */
export function buildMolecularBondTopology(sourceGeometry: NumericGeometry): Uint32Array {
  if (sourceGeometry.length < 9 || sourceGeometry.length % 9 !== 0 || sourceGeometry.length > 3_000_000) {
    throw new Error("A malha precisa conter triângulos válidos para gerar conexões.");
  }
  if (!hasOnlyFiniteCoordinates(sourceGeometry)) {
    throw new Error("A malha contém coordenadas inválidas para gerar conexões.");
  }

  type EdgeOwner = { triangle: number; edge: number };
  const edges = new Map<string, EdgeOwner>();
  const pairs: number[] = [];
  const quantize = (value: number) => Math.round(value * 100_000);
  const pointKey = (x: number, y: number, z: number) => `${quantize(x)},${quantize(y)},${quantize(z)}`;
  const maxBonds = 25_000;

  for (let offset = 0, triangle = 0; offset < sourceGeometry.length && pairs.length < maxBonds * 4; offset += 9, triangle++) {
    const points: [number, number, number][] = [
      [sourceGeometry[offset]!, sourceGeometry[offset + 1]!, sourceGeometry[offset + 2]!],
      [sourceGeometry[offset + 3]!, sourceGeometry[offset + 4]!, sourceGeometry[offset + 5]!],
      [sourceGeometry[offset + 6]!, sourceGeometry[offset + 7]!, sourceGeometry[offset + 8]!],
    ];
    for (let edge = 0; edge < 3; edge++) {
      const a = points[edge]!;
      const b = points[(edge + 1) % 3]!;
      const aKey = pointKey(a[0], a[1], a[2]);
      const bKey = pointKey(b[0], b[1], b[2]);
      const key = aKey < bKey ? `${aKey}|${bKey}` : `${bKey}|${aKey}`;
      const owner = edges.get(key);
      if (owner) {
        pairs.push(owner.triangle, owner.edge, triangle, edge);
        edges.delete(key);
      } else {
        edges.set(key, { triangle, edge });
      }
    }
  }
  return new Uint32Array(pairs);
}

/** Creates a deterministic breadth-first assembly order from mesh adjacency. */
export function buildMolecularAssemblySchedule(topology: Uint32Array, fragmentCount: number): Uint32Array {
  if (!Number.isInteger(fragmentCount) || fragmentCount < 1 || fragmentCount > 333_333 || topology.length % 4 !== 0) {
    throw new Error("Parâmetros inválidos para o cronograma molecular.");
  }
  const neighbors: number[][] = Array.from({ length: fragmentCount }, () => []);
  for (let index = 0; index < topology.length; index += 4) {
    const a = topology[index]!, b = topology[index + 2]!;
    if (a >= fragmentCount || b >= fragmentCount || a === b) throw new Error("Topologia incompatível com o cronograma molecular.");
    neighbors[a]!.push(b); neighbors[b]!.push(a);
  }
  const visited = new Uint8Array(fragmentCount);
  const order: number[] = [];
  while (order.length < fragmentCount) {
    let seed = -1, degree = -1;
    for (let index = 0; index < fragmentCount; index++) {
      if (!visited[index] && neighbors[index]!.length > degree) { seed = index; degree = neighbors[index]!.length; }
    }
    if (seed < 0) break;
    const queue = [seed]; visited[seed] = 1;
    for (let cursor = 0; cursor < queue.length; cursor++) {
      const current = queue[cursor]!; order.push(current);
      const adjacent = [...neighbors[current]!].sort((a, b) => a - b);
      for (const next of adjacent) if (!visited[next]) { visited[next] = 1; queue.push(next); }
    }
  }
  return new Uint32Array(order);
}
export function buildMolecularBondSegmentsFromTopology(
  fragmentedGeometry: NumericGeometry,
  topology: Uint32Array,
): Float32Array {
  if (fragmentedGeometry.length < 9 || fragmentedGeometry.length % 9 !== 0 ||
      !hasOnlyFiniteCoordinates(fragmentedGeometry) || topology.length % 4 !== 0) {
    throw new Error("Dados inválidos para atualizar as conexões moleculares.");
  }
  const triangleCount = fragmentedGeometry.length / 9;
  const bonds = new Float32Array((topology.length / 4) * 18);
  let cursor = 0;

  const point = (triangle: number, vertex: number): [number, number, number] => {
    const offset = triangle * 9 + vertex * 3;
    return [fragmentedGeometry[offset]!, fragmentedGeometry[offset + 1]!, fragmentedGeometry[offset + 2]!];
  };
  const center = (triangle: number): [number, number, number] => {
    const a = point(triangle, 0), b = point(triangle, 1), c = point(triangle, 2);
    return [(a[0]+b[0]+c[0])/3, (a[1]+b[1]+c[1])/3, (a[2]+b[2]+c[2])/3];
  };

  for (let index = 0; index < topology.length; index += 4) {
    const triangleA = topology[index]!, edgeA = topology[index + 1]!;
    const triangleB = topology[index + 2]!, edgeB = topology[index + 3]!;
    if (triangleA >= triangleCount || triangleB >= triangleCount || edgeA > 2 || edgeB > 2) {
      throw new Error("Topologia molecular incompatível com a malha fragmentada.");
    }
    const a0 = point(triangleA, edgeA), a1 = point(triangleA, (edgeA + 1) % 3);
    const b0 = point(triangleB, edgeB), b1 = point(triangleB, (edgeB + 1) % 3);
    const ca = center(triangleA), cb = center(triangleB);
    const joint: [number, number, number] = [
      (a0[0]+a1[0]+b0[0]+b1[0])/4,
      (a0[1]+a1[1]+b0[1]+b1[1])/4,
      (a0[2]+a1[2]+b0[2]+b1[2])/4,
    ];
    bonds.set([...ca, ...joint, ...joint, ...cb], cursor);
    cursor += 18;
  }
  return bonds;
}

export function buildMolecularBondSegments(
  sourceGeometry: NumericGeometry,
  fragmentedGeometry: NumericGeometry = sourceGeometry,
): Float32Array {
  if (sourceGeometry.length !== fragmentedGeometry.length) {
    throw new Error("A geometria das conexões precisa conter triângulos correspondentes.");
  }
  return buildMolecularBondSegmentsFromTopology(
    fragmentedGeometry,
    buildMolecularBondTopology(sourceGeometry),
  );
}

export function subdivideMolecularGeometry(geometry: NumericGeometry): Float32Array {
  if (geometry.length < 9 || geometry.length % 9 !== 0 || geometry.length > 3_000_000) {
    throw new Error("A malha precisa conter triângulos válidos para microfragmentação.");
  }
  if (!hasOnlyFiniteCoordinates(geometry)) {
    throw new Error("A malha contém coordenadas inválidas para microfragmentação.");
  }
  if (geometry.length > 250_000) return new Float32Array(geometry);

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

/** Resolves only supported base forms; unsupported descriptions are never silently replaced. */
export function resolveNanofabricationPrimitiveKind(prompt: string): Exclude<PrimitiveKind, "mesh"> | null {
  const normalized = prompt.normalize("NFD").replace(/[\\u0300-\\u036f]/g, "").toLowerCase();
  const words = new Set(normalized.split(/[^a-z0-9]+/).filter(Boolean));
  if (words.size === 0) return null;
  const choices: Array<{ kind: Exclude<PrimitiveKind, "mesh">; terms: string[] }> = [
    { kind: "sphere", terms: ["esfera", "esferas", "bola", "bolas", "globo", "sphere", "ball", "orb"] },
    { kind: "cylinder", terms: ["cilindro", "cilindros", "tubo", "tubos", "cano", "canos", "coluna", "cylinder", "tube"] },
    { kind: "cone", terms: ["cone", "cones", "conico", "conica", "cone"] },
    { kind: "plane", terms: ["plano", "planos", "placa", "placas", "piso", "plataforma", "plane", "plate"] },
    { kind: "cube", terms: ["cubo", "cubos", "caixa", "caixas", "bloco", "blocos", "cube", "box", "block"] },
  ];
  return choices.find(choice => choice.terms.some(term => words.has(term)))?.kind ?? null;
}

/** Builds a KS-3D primitive as a refined mesh through the molecular fabrication pipeline. */
export function buildNanofabricatedPrimitiveGeometry(kind: Exclude<PrimitiveKind, "mesh">): Float32Array {
  return subdivideMolecularGeometry(buildPrimitiveGeometry(kind));
}

export type MolecularFabricationRecipe = "core" | "spindle" | "turbine";

/**
 * Builds a new closed, rotationally-generated solid from a molecular
 * fabrication recipe. The output is a non-indexed triangle mesh ready for
 * KS-3D addMesh(), export, subdivision and further editing.
 */
export function buildMolecularFabricationGeometry(
  recipe: MolecularFabricationRecipe,
  radialSegments = 32,
): Float32Array {
  if (!Number.isInteger(radialSegments) || radialSegments < 8 || radialSegments > 96) {
    throw new Error("A resolução radial deve ficar entre 8 e 96 segmentos.");
  }
  const profiles: Record<MolecularFabricationRecipe, Array<{ y: number; radius: number }>> = {
    core: [
      { y: -1, radius: 0.28 }, { y: -0.78, radius: 0.48 },
      { y: -0.42, radius: 0.68 }, { y: 0.05, radius: 0.72 },
      { y: 0.48, radius: 0.56 }, { y: 0.82, radius: 0.36 },
      { y: 1, radius: 0.22 },
    ],
    spindle: [
      { y: -1, radius: 0.16 }, { y: -0.72, radius: 0.38 },
      { y: -0.3, radius: 0.62 }, { y: 0, radius: 0.7 },
      { y: 0.3, radius: 0.62 }, { y: 0.72, radius: 0.38 },
      { y: 1, radius: 0.16 },
    ],
    turbine: [
      { y: -1, radius: 0.24 }, { y: -0.78, radius: 0.48 },
      { y: -0.42, radius: 0.58 }, { y: 0, radius: 0.48 },
      { y: 0.42, radius: 0.58 }, { y: 0.78, radius: 0.48 },
      { y: 1, radius: 0.24 },
    ],
  };
  const profile = profiles[recipe];
  if (!profile) throw new Error("Receita de fabricação molecular desconhecida.");

  const output: number[] = [];
  const emit = (a: number[], b: number[], c: number[]) => output.push(...a, ...b, ...c);
  const rings = profile.map((point, ringIndex) => {
    const height = (point.y + 1) * 0.5;
    const twist = recipe === "spindle" ? height * 0.24 : recipe === "turbine" ? height * 0.12 : height * 0.08;
    return Array.from({ length: radialSegments }, (_, segment) => {
      const angle = (segment / radialSegments) * Math.PI * 2 + twist;
      const modulation = recipe === "turbine"
        ? 1 + 0.13 * Math.cos(angle * 6 + point.y * 1.4)
        : recipe === "core"
          ? 1 + 0.025 * Math.cos(angle * 3 + ringIndex * 0.4)
          : 1;
      const radius = point.radius * modulation;
      return [Math.cos(angle) * radius, point.y, Math.sin(angle) * radius];
    });
  });

  for (let ring = 0; ring < rings.length - 1; ring++) {
    const lower = rings[ring]!, upper = rings[ring + 1]!;
    for (let segment = 0; segment < radialSegments; segment++) {
      const next = (segment + 1) % radialSegments;
      const a = lower[segment]!, b = lower[next]!;
      const c = upper[next]!, d = upper[segment]!;
      emit(a, d, b);
      emit(b, d, c);
    }
  }

  const bottomCenter = [0, profile[0]!.y, 0];
  const topCenter = [0, profile[profile.length - 1]!.y, 0];
  const bottom = rings[0]!, top = rings[rings.length - 1]!;
  for (let segment = 0; segment < radialSegments; segment++) {
    const next = (segment + 1) % radialSegments;
    emit(bottomCenter, bottom[segment]!, bottom[next]!);
    emit(topCenter, top[next]!, top[segment]!);
  }
  return new Float32Array(output);
}

export type MolecularMeshValidation = {
  valid: boolean;
  triangleCount: number;
  boundaryEdges: number;
  nonManifoldEdges: number;
  inconsistentWindingEdges: number;
  degenerateTriangles: number;
};

/** Checks whether a triangle mesh is closed, manifold and consistently wound. */
export function validateClosedMolecularMesh(geometry: NumericGeometry): MolecularMeshValidation {
  if (geometry.length < 9 || geometry.length % 9 !== 0 || !hasOnlyFiniteCoordinates(geometry)) {
    throw new Error("Malha inválida para validação molecular.");
  }
  type EdgeRecord = { count: number; orientation: number };
  const edges = new Map<string, EdgeRecord>();
  const quantize = (value: number) => Math.round(value * 1_000_000);
  const pointKey = (x: number, y: number, z: number) => `${quantize(x)},${quantize(y)},${quantize(z)}`;
  let degenerateTriangles = 0;
  for (let offset = 0; offset < geometry.length; offset += 9) {
    const a = [geometry[offset]!, geometry[offset + 1]!, geometry[offset + 2]!];
    const b = [geometry[offset + 3]!, geometry[offset + 4]!, geometry[offset + 5]!];
    const c = [geometry[offset + 6]!, geometry[offset + 7]!, geometry[offset + 8]!];
    const ab = [b[0]-a[0], b[1]-a[1], b[2]-a[2]];
    const ac = [c[0]-a[0], c[1]-a[1], c[2]-a[2]];
    const area2 = Math.hypot(ab[1]*ac[2]-ab[2]*ac[1], ab[2]*ac[0]-ab[0]*ac[2], ab[0]*ac[1]-ab[1]*ac[0]);
    if (area2 < 1e-10) degenerateTriangles++;
    const points = [a,b,c];
    for (let edge = 0; edge < 3; edge++) {
      const from = pointKey(...points[edge]!);
      const to = pointKey(...points[(edge + 1) % 3]!);
      const forward = from < to;
      const key = forward ? `${from}|${to}` : `${to}|${from}`;
      const record = edges.get(key) ?? { count: 0, orientation: 0 };
      record.count++;
      record.orientation += forward ? 1 : -1;
      edges.set(key, record);
    }
  }
  let boundaryEdges = 0, nonManifoldEdges = 0, inconsistentWindingEdges = 0;
  for (const edge of edges.values()) {
    if (edge.count === 1) boundaryEdges++;
    else if (edge.count > 2) nonManifoldEdges++;
    else if (edge.orientation !== 0) inconsistentWindingEdges++;
  }
  return { valid: boundaryEdges === 0 && nonManifoldEdges === 0 && inconsistentWindingEdges === 0 && degenerateTriangles === 0, triangleCount: geometry.length / 9, boundaryEdges, nonManifoldEdges, inconsistentWindingEdges, degenerateTriangles };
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


export type MolecularDynamicsState = {
  positions: Float32Array;
  velocities: Float32Array;
  masses: Float32Array;
  inertias: Float32Array;
  collisionRadii: Float32Array;
  angularVelocities: Float32Array;
  angularRotations: Float32Array;
  sourceNormals: Float32Array;
  neighbors: number[][];
  sourceCenters: Float32Array;
  cellSize: number;
};

/**
 * Creates persistent fragment state for a damped, mass-aware molecular
 * dynamics pass. Positions are fragment centroids; source triangles remain
 * immutable and are translated around those centroids during rendering.
 */
export function createMolecularDynamicsState(
  sourceGeometry: NumericGeometry,
  initialGeometry: NumericGeometry,
  topology: Uint32Array,
): MolecularDynamicsState {
  if (sourceGeometry.length < 9 || sourceGeometry.length > 3_000_000 ||
      sourceGeometry.length % 9 !== 0 ||
      sourceGeometry.length !== initialGeometry.length ||
      !hasOnlyFiniteCoordinates(sourceGeometry) || !hasOnlyFiniteCoordinates(initialGeometry) ||
      topology.length % 4 !== 0) {
    throw new Error("Geometrias ou topologia inválidas para iniciar a dinâmica molecular.");
  }
  const count = sourceGeometry.length / 9;
  const positions = new Float32Array(count * 3);
  const velocities = new Float32Array(count * 3);
  const masses = new Float32Array(count);
  const inertias = new Float32Array(count);
  const collisionRadii = new Float32Array(count);
  const angularVelocities = new Float32Array(count * 3);
  const angularRotations = new Float32Array(count * 3);
  const sourceNormals = new Float32Array(count * 3);
  const sourceCenters = new Float32Array(count * 3);
  const neighbors: number[][] = Array.from({ length: count }, () => []);
  let edgeTotal = 0;
  let edgeCount = 0;

  for (let triangle = 0; triangle < count; triangle++) {
    const offset = triangle * 9;
    const base = triangle * 3;
    for (let axis = 0; axis < 3; axis++) {
      sourceCenters[base + axis] = (sourceGeometry[offset + axis]! +
        sourceGeometry[offset + 3 + axis]! + sourceGeometry[offset + 6 + axis]!) / 3;
      positions[base + axis] = (initialGeometry[offset + axis]! +
        initialGeometry[offset + 3 + axis]! + initialGeometry[offset + 6 + axis]!) / 3;
    }
    const ax = sourceGeometry[offset]!, ay = sourceGeometry[offset + 1]!, az = sourceGeometry[offset + 2]!;
    const bx = sourceGeometry[offset + 3]!, by = sourceGeometry[offset + 4]!, bz = sourceGeometry[offset + 5]!;
    const cx = sourceGeometry[offset + 6]!, cy = sourceGeometry[offset + 7]!, cz = sourceGeometry[offset + 8]!;
    const ab = [bx - ax, by - ay, bz - az];
    const ac = [cx - ax, cy - ay, cz - az];
    let nx = ab[1]! * ac[2]! - ab[2]! * ac[1]!;
    let ny = ab[2]! * ac[0]! - ab[0]! * ac[2]!;
    let nz = ab[0]! * ac[1]! - ab[1]! * ac[0]!;
    const normalLength = Math.hypot(nx, ny, nz);
    if (normalLength > 1e-10) { nx /= normalLength; ny /= normalLength; nz /= normalLength; }
    sourceNormals[base] = nx;
    sourceNormals[base + 1] = ny;
    sourceNormals[base + 2] = nz;
    const area = normalLength * 0.5;
    const mass = Math.max(0.025, Math.min(25, area));
    masses[triangle] = mass;
    const edgeA = Math.hypot(bx - ax, by - ay, bz - az);
    const edgeB = Math.hypot(cx - bx, cy - by, cz - bz);
    const edgeC = Math.hypot(ax - cx, ay - cy, az - cz);
    const meanEdge = (edgeA + edgeB + edgeC) / 3;
    inertias[triangle] = Math.max(0.001, mass * meanEdge * meanEdge / 6);
    collisionRadii[triangle] = Math.max(0.005, Math.min(2, meanEdge * 0.12));
    edgeTotal += edgeA + edgeB + edgeC;
    edgeCount += 3;
  }

  for (let index = 0; index < topology.length; index += 4) {
    const a = topology[index]!, b = topology[index + 2]!;
    if (a >= count || b >= count || a === b) {
      throw new Error("Topologia incompatível com a dinâmica molecular.");
    }
    if (!neighbors[a]!.includes(b)) neighbors[a]!.push(b);
    if (!neighbors[b]!.includes(a)) neighbors[b]!.push(a);
  }

  return {
    positions,
    velocities,
    masses,
    inertias,
    collisionRadii,
    angularVelocities,
    angularRotations,
    sourceNormals,
    neighbors,
    sourceCenters,
    cellSize: Math.max(0.01, (edgeTotal / Math.max(1, edgeCount)) * 0.4),
  };
}

/**
 * Advances one bounded semi-implicit Euler step using fragment mass,
 * velocity, damping, adjacency springs, anchor attraction and spatial-hash
 * collision avoidance. The returned surface preserves each target triangle's
 * local shape while moving its centroid through the persistent simulation.
 */
export function stepMolecularFragmentDynamics(
  targetGeometry: NumericGeometry,
  state: MolecularDynamicsState,
  progress: number,
  deltaTime: number,
): Float32Array {
  const count = state.positions.length / 3;
  if (!(state.positions instanceof Float32Array) ||
      !(state.velocities instanceof Float32Array) ||
      !(state.masses instanceof Float32Array) ||
      !(state.inertias instanceof Float32Array) ||
      !(state.collisionRadii instanceof Float32Array) ||
      !(state.angularVelocities instanceof Float32Array) ||
      !(state.angularRotations instanceof Float32Array) ||
      !(state.sourceNormals instanceof Float32Array) ||
      !(state.sourceCenters instanceof Float32Array) ||
      state.positions.length < 3 || state.positions.length % 3 !== 0 ||
      state.velocities.length !== state.positions.length ||
      state.sourceCenters.length !== state.positions.length ||
      state.masses.length !== count || state.inertias.length !== count ||
      state.collisionRadii.length !== count ||
      state.masses.some((mass) => !Number.isFinite(mass) || mass <= 0) ||
      state.angularVelocities.length !== state.positions.length ||
      state.angularRotations.length !== state.positions.length ||
      state.sourceNormals.length !== state.positions.length ||
      state.neighbors.length !== count ||
      !Number.isFinite(state.cellSize) || state.cellSize <= 0 ||
      targetGeometry.length !== count * 9 || !hasOnlyFiniteCoordinates(targetGeometry) ||
      !Number.isFinite(progress) || progress < 0 || progress > 1 ||
      !Number.isFinite(deltaTime) || deltaTime < 0 || deltaTime > 1) {
    throw new Error("Parâmetros inválidos para avançar a dinâmica molecular.");
  }
  if (progress === 1) {
    state.positions.set(state.sourceCenters);
    state.velocities.fill(0);
    state.angularVelocities.fill(0);
    state.angularRotations.fill(0);
    return new Float32Array(Array.from(targetGeometry));
  }

  const dt = Math.max(0.001, Math.min(1 / 30, deltaTime || 1 / 60));
  const cellSize = state.cellSize;
  const key = (x: number, y: number, z: number) => `${x},${y},${z}`;
  const cells = new Map<string, number[]>();
  for (let triangle = 0; triangle < count; triangle++) {
    const base = triangle * 3;
    const cell = key(
      Math.floor(state.positions[base]! / cellSize),
      Math.floor(state.positions[base + 1]! / cellSize),
      Math.floor(state.positions[base + 2]! / cellSize),
    );
    const bucket = cells.get(cell);
    if (bucket) bucket.push(triangle);
    else cells.set(cell, [triangle]);
  }

  const nextPositions = new Float32Array(state.positions);
  const nextVelocities = new Float32Array(state.velocities);
  const anchorStiffness = 2.5 + progress * 34;
  const springStiffness = 2.2;
  const damping = Math.exp(-5.5 * dt);

  for (let triangle = 0; triangle < count; triangle++) {
    const base = triangle * 3;
    const offset = triangle * 9;
    const targetX = (targetGeometry[offset]! + targetGeometry[offset + 3]! + targetGeometry[offset + 6]!) / 3;
    const targetY = (targetGeometry[offset + 1]! + targetGeometry[offset + 4]! + targetGeometry[offset + 7]!) / 3;
    const targetZ = (targetGeometry[offset + 2]! + targetGeometry[offset + 5]! + targetGeometry[offset + 8]!) / 3;
    const px = state.positions[base]!, py = state.positions[base + 1]!, pz = state.positions[base + 2]!;
    let fx = (targetX - px) * anchorStiffness;
    let fy = (targetY - py) * anchorStiffness;
    let fz = (targetZ - pz) * anchorStiffness;

    for (const neighbor of state.neighbors[triangle]!) {
      const other = neighbor * 3;
      const dx = state.positions[other]! - px;
      const dy = state.positions[other + 1]! - py;
      const dz = state.positions[other + 2]! - pz;
      const distance = Math.hypot(dx, dy, dz) || 1e-6;
      const sx = state.sourceCenters[other]! - state.sourceCenters[base]!;
      const sy = state.sourceCenters[other + 1]! - state.sourceCenters[base + 1]!;
      const sz = state.sourceCenters[other + 2]! - state.sourceCenters[base + 2]!;
      const restLength = Math.hypot(sx, sy, sz);
      const force = ((distance - restLength) * springStiffness) / distance;
      fx += dx * force;
      fy += dy * force;
      fz += dz * force;
    }

    const cellX = Math.floor(px / cellSize);
    const cellY = Math.floor(py / cellSize);
    const cellZ = Math.floor(pz / cellSize);
    let checks = 0;
    for (let ox = -1; ox <= 1 && checks < 32; ox++) {
      for (let oy = -1; oy <= 1 && checks < 32; oy++) {
        for (let oz = -1; oz <= 1 && checks < 32; oz++) {
          const bucket = cells.get(key(cellX + ox, cellY + oy, cellZ + oz));
          if (!bucket) continue;
          for (const otherTriangle of bucket) {
            if (otherTriangle === triangle || checks >= 32) continue;
            checks++;
            const other = otherTriangle * 3;
            let dx = px - state.positions[other]!;
            let dy = py - state.positions[other + 1]!;
            let dz = pz - state.positions[other + 2]!;
            let distance = Math.hypot(dx, dy, dz);
            const collisionDistance = Math.max(cellSize * 0.2, state.collisionRadii[triangle]! + state.collisionRadii[otherTriangle]!);
            if (distance >= collisionDistance) continue;
            if (distance < 1e-6) {
              const seed = (triangle + 1) * 12.9898 + (otherTriangle + 1) * 78.233;
              const directionLength = Math.hypot(dx = Math.cos(seed), dy = Math.sin(seed * 0.73), dz = Math.cos(seed * 1.31)) || 1;
              dx /= directionLength; dy /= directionLength; dz /= directionLength;
              distance = 1e-6;
            }
            const repulsion = ((collisionDistance - distance) * 8) / distance;
            fx += dx * repulsion;
            fy += dy * repulsion;
            fz += dz * repulsion;
          }
        }
      }
    }

    const edgeABX = targetGeometry[offset + 3]! - targetGeometry[offset]!;
    const edgeABY = targetGeometry[offset + 4]! - targetGeometry[offset + 1]!;
    const edgeABZ = targetGeometry[offset + 5]! - targetGeometry[offset + 2]!;
    const edgeACX = targetGeometry[offset + 6]! - targetGeometry[offset]!;
    const edgeACY = targetGeometry[offset + 7]! - targetGeometry[offset + 1]!;
    const edgeACZ = targetGeometry[offset + 8]! - targetGeometry[offset + 2]!;
    let normalX = edgeABY * edgeACZ - edgeABZ * edgeACY;
    let normalY = edgeABZ * edgeACX - edgeABX * edgeACZ;
    let normalZ = edgeABX * edgeACY - edgeABY * edgeACX;
    const targetNormalLength = Math.hypot(normalX, normalY, normalZ) || 1;
    normalX /= targetNormalLength; normalY /= targetNormalLength; normalZ /= targetNormalLength;
    const sourceNormalX = state.sourceNormals[base]!;
    const sourceNormalY = state.sourceNormals[base + 1]!;
    const sourceNormalZ = state.sourceNormals[base + 2]!;
    const torqueX = (normalY * sourceNormalZ - normalZ * sourceNormalY) * (1 - progress) * 5;
    const torqueY = (normalZ * sourceNormalX - normalX * sourceNormalZ) * (1 - progress) * 5;
    const torqueZ = (normalX * sourceNormalY - normalY * sourceNormalX) * (1 - progress) * 5;
    const inverseInertia = 1 / state.inertias[triangle]!;
    let avx = (state.angularVelocities[base]! + torqueX * inverseInertia * dt) * damping;
    let avy = (state.angularVelocities[base + 1]! + torqueY * inverseInertia * dt) * damping;
    let avz = (state.angularVelocities[base + 2]! + torqueZ * inverseInertia * dt) * damping;
    const angularSpeed = Math.hypot(avx, avy, avz);
    if (angularSpeed > 8) {
      const scale = 8 / angularSpeed;
      avx *= scale; avy *= scale; avz *= scale;
    }
    state.angularVelocities[base] = avx;
    state.angularVelocities[base + 1] = avy;
    state.angularVelocities[base + 2] = avz;
    state.angularRotations[base] += avx * dt;
    state.angularRotations[base + 1] += avy * dt;
    state.angularRotations[base + 2] += avz * dt;

    const inverseMass = 1 / state.masses[triangle]!;
    let vx = (state.velocities[base]! + fx * inverseMass * dt) * damping;
    let vy = (state.velocities[base + 1]! + fy * inverseMass * dt) * damping;
    let vz = (state.velocities[base + 2]! + fz * inverseMass * dt) * damping;
    const speed = Math.hypot(vx, vy, vz);
    if (speed > 12) {
      const scale = 12 / speed;
      vx *= scale; vy *= scale; vz *= scale;
    }
    nextVelocities[base] = vx;
    nextVelocities[base + 1] = vy;
    nextVelocities[base + 2] = vz;
    nextPositions[base] = px + vx * dt;
    nextPositions[base + 1] = py + vy * dt;
    nextPositions[base + 2] = pz + vz * dt;
  }

  state.positions.set(nextPositions);
  state.velocities.set(nextVelocities);
  const output = new Float32Array(targetGeometry.length);
  for (let triangle = 0; triangle < count; triangle++) {
    const offset = triangle * 9;
    const base = triangle * 3;
    const targetX = (targetGeometry[offset]! + targetGeometry[offset + 3]! + targetGeometry[offset + 6]!) / 3;
    const targetY = (targetGeometry[offset + 1]! + targetGeometry[offset + 4]! + targetGeometry[offset + 7]!) / 3;
    const targetZ = (targetGeometry[offset + 2]! + targetGeometry[offset + 5]! + targetGeometry[offset + 8]!) / 3;
    const dx = state.positions[base]! - targetX;
    const dy = state.positions[base + 1]! - targetY;
    const dz = state.positions[base + 2]! - targetZ;
    const rx = state.angularRotations[base]!;
    const ry = state.angularRotations[base + 1]!;
    const rz = state.angularRotations[base + 2]!;
    const cx = Math.cos(rx), sx = Math.sin(rx);
    const cy = Math.cos(ry), sy = Math.sin(ry);
    const cz = Math.cos(rz), sz = Math.sin(rz);
    for (let vertex = 0; vertex < 3; vertex++) {
      const index = offset + vertex * 3;
      let x = targetGeometry[index]! - targetX;
      let y = targetGeometry[index + 1]! - targetY;
      let z = targetGeometry[index + 2]! - targetZ;
      const xy = y * cx - z * sx, xz = y * sx + z * cx;
      y = xy; z = xz;
      const yx = x * cy + z * sy, yz = -x * sy + z * cy;
      x = yx; z = yz;
      const zx = x * cz - y * sz, zy = x * sz + y * cz;
      x = zx; y = zy;
      output[index] = targetX + x + dx;
      output[index + 1] = targetY + y + dy;
      output[index + 2] = targetZ + z + dz;
    }
  }
  return output;
}
