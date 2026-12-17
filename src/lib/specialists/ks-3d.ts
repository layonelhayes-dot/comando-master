export type Mesh = Readonly<{
  vertices: readonly (readonly [number, number, number])[];
  faces: readonly (readonly [number, number, number])[];
}>;

const MAX_VERTICES = 100_000;
const MAX_FACES = 50_000;
const MAX_COORDINATE = 10_000_000;
const MAX_EXPORT_CHARS = 20_000_000;

export function createBoxMesh(width: number, height: number, depth: number): Mesh {
  for (const [name, value] of Object.entries({ width, height, depth })) {
    if (!Number.isFinite(value) || value <= 0 || value > 10_000) {
      throw new Error(`${name} must be finite and between 0 and 10000.`);
    }
  }
  const x = width / 2, y = height / 2, z = depth / 2;
  return {
    vertices: [[-x,-y,-z],[x,-y,-z],[x,y,-z],[-x,y,-z],[-x,-y,z],[x,-y,z],[x,y,z],[-x,y,z]],
    faces: [[0,2,1],[0,3,2],[4,5,6],[4,6,7],[0,1,5],[0,5,4],[3,7,6],[3,6,2],[0,4,7],[0,7,3],[1,2,6],[1,6,5]],
  };
}


function validatePrimitiveDimensions(values: Record<string, number>, minimum = 0.000001) {
  for (const [name, value] of Object.entries(values)) {
    if (!Number.isFinite(value) || value < minimum || value > 10_000) {
      throw new Error(`${name} must be finite and between ${minimum} and 10000.`);
    }
  }
}

function validateSegments(segments: number, min = 3, max = 128) {
  if (!Number.isInteger(segments) || segments < min || segments > max) {
    throw new Error(`segments must be an integer between ${min} and ${max}.`);
  }
}

/** Generates a UV sphere with bounded tessellation and no duplicated pole vertices. */
export function createSphereMesh(radius: number, segments = 24, rings = 12): Mesh {
  validatePrimitiveDimensions({ radius });
  validateSegments(segments);
  if (!Number.isInteger(rings) || rings < 3 || rings > 64) {
    throw new Error("rings must be an integer between 3 and 64.");
  }
  const vertices: [number, number, number][] = [[0, radius, 0]];
  for (let ring = 1; ring < rings; ring++) {
    const theta = Math.PI * ring / rings;
    for (let segment = 0; segment < segments; segment++) {
      const phi = 2 * Math.PI * segment / segments;
      vertices.push([
        radius * Math.sin(theta) * Math.cos(phi),
        radius * Math.cos(theta),
        radius * Math.sin(theta) * Math.sin(phi),
      ]);
    }
  }
  const southPole = vertices.length;
  vertices.push([0, -radius, 0]);
  const faces: [number, number, number][] = [];
  for (let segment = 0; segment < segments; segment++) {
    const next = (segment + 1) % segments;
    faces.push([0, 1 + next, 1 + segment]);
  }
  for (let ring = 0; ring < rings - 2; ring++) {
    const current = 1 + ring * segments;
    const nextRing = current + segments;
    for (let segment = 0; segment < segments; segment++) {
      const next = (segment + 1) % segments;
      const a = current + segment, b = current + next;
      const c = nextRing + next, d = nextRing + segment;
      faces.push([a, b, c], [a, c, d]);
    }
  }
  const lastRing = 1 + (rings - 2) * segments;
  for (let segment = 0; segment < segments; segment++) {
    const next = (segment + 1) % segments;
    faces.push([lastRing + segment, lastRing + next, southPole]);
  }
  const mesh = { vertices, faces };
  assertMesh(mesh);
  return mesh;
}

/** Generates a capped cylinder with bounded radial tessellation. */
export function createCylinderMesh(radius: number, height: number, segments = 32): Mesh {
  validatePrimitiveDimensions({ radius, height });
  validateSegments(segments);
  const vertices: [number, number, number][] = [];
  for (const y of [-height / 2, height / 2]) {
    for (let segment = 0; segment < segments; segment++) {
      const angle = 2 * Math.PI * segment / segments;
      vertices.push([radius * Math.cos(angle), y, radius * Math.sin(angle)]);
    }
  }
  const bottomCenter = vertices.length;
  vertices.push([0, -height / 2, 0]);
  const topCenter = vertices.length;
  vertices.push([0, height / 2, 0]);
  const faces: [number, number, number][] = [];
  for (let segment = 0; segment < segments; segment++) {
    const next = (segment + 1) % segments;
    const bottom = segment, bottomNext = next;
    const top = segments + segment, topNext = segments + next;
    faces.push([bottom, topNext, bottomNext], [bottom, top, topNext]);
    faces.push([bottomCenter, bottom, bottomNext], [topCenter, topNext, top]);
  }
  const mesh = { vertices, faces };
  assertMesh(mesh);
  return mesh;
}

/** Generates a cone with a triangulated base and bounded radial tessellation. */
export function createConeMesh(radius: number, height: number, segments = 32): Mesh {
  validatePrimitiveDimensions({ radius, height });
  validateSegments(segments);
  const vertices: [number, number, number][] = [];
  for (let segment = 0; segment < segments; segment++) {
    const angle = 2 * Math.PI * segment / segments;
    vertices.push([radius * Math.cos(angle), -height / 2, radius * Math.sin(angle)]);
  }
  const apex = vertices.length;
  vertices.push([0, height / 2, 0]);
  const center = vertices.length;
  vertices.push([0, -height / 2, 0]);
  const faces: [number, number, number][] = [];
  for (let segment = 0; segment < segments; segment++) {
    const next = (segment + 1) % segments;
    faces.push([segment, apex, next], [center, segment, next]);
  }
  const mesh = { vertices, faces };
  assertMesh(mesh);
  return mesh;
}

export function validateMesh(mesh: Mesh): string[] {
  if (!mesh || typeof mesh !== "object" || !Array.isArray(mesh.vertices) || !Array.isArray(mesh.faces)) {
    return ["Mesh must contain vertex and face arrays."];
  }
  const vertices = mesh.vertices as readonly unknown[];
  const faces = mesh.faces as readonly unknown[];
  const errors: string[] = [];
  if (vertices.length < 3 || vertices.length > MAX_VERTICES) errors.push("Mesh vertex count is outside supported limits.");
  if (faces.length < 1 || faces.length > MAX_FACES) errors.push("Mesh face count is outside supported limits.");
  if (errors.length) return errors;

  for (const raw of vertices) {
    if (!Array.isArray(raw) || raw.length !== 3
      || !raw.every((coordinate) => typeof coordinate === "number"
        && Number.isFinite(coordinate) && Math.abs(coordinate) <= MAX_COORDINATE)) {
      errors.push("Vertex coordinates must be finite numbers within supported bounds.");
      break;
    }
  }
  if (errors.length) return errors;

  const points = vertices as readonly (readonly [number, number, number])[];
  for (const raw of faces) {
    if (!Array.isArray(raw) || raw.length !== 3
      || !raw.every((index) => Number.isInteger(index) && index >= 0 && index < points.length)) {
      errors.push("Face index is outside the vertex array.");
      break;
    }
    const face = raw as unknown as readonly [number, number, number];
    const a = points[face[0]]!, b = points[face[1]]!, c = points[face[2]]!;
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    if (nx === 0 && ny === 0 && nz === 0) {
      errors.push("Mesh contains a degenerate triangle.");
      break;
    }
  }
  return errors;
}

function assertMesh(mesh: Mesh) {
  const errors = validateMesh(mesh);
  if (errors.length) throw new Error(errors.join(" "));
}

function assertExportSize(mesh: Mesh, charsPerVertex: number, charsPerFace: number) {
  const estimated = 1_000 + mesh.vertices.length * charsPerVertex + mesh.faces.length * charsPerFace;
  if (estimated > MAX_EXPORT_CHARS) throw new Error("Mesh export exceeds the supported output size.");
}

export function exportMeshToObj(mesh: Mesh): string {
  assertMesh(mesh);
  assertExportSize(mesh, 100, 48);
  return [
    ...mesh.vertices.map((vertex) => `v ${vertex[0]} ${vertex[1]} ${vertex[2]}`),
    ...mesh.faces.map((face) => `f ${face[0] + 1} ${face[1] + 1} ${face[2] + 1}`),
  ].join("\n") + "\n";
}

export function exportMeshToAsciiStl(mesh: Mesh): string {
  assertMesh(mesh);
  assertExportSize(mesh, 1, 350);
  const lines = ["solid ksi"];
  for (const face of mesh.faces) {
    const a = mesh.vertices[face[0]]!, b = mesh.vertices[face[1]]!, c = mesh.vertices[face[2]]!;
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const length = Math.hypot(nx, ny, nz);
    nx /= length; ny /= length; nz /= length;
    lines.push(
      ` facet normal ${nx} ${ny} ${nz}`, "  outer loop",
      `   vertex ${a.join(" ")}`, `   vertex ${b.join(" ")}`, `   vertex ${c.join(" ")}`,
      "  endloop", " endfacet",
    );
  }
  lines.push("endsolid ksi");
  return lines.join("\n") + "\n";
}


export type MeshVector3 = readonly [number, number, number];
export type MeshTransform = Readonly<{
  translation?: MeshVector3;
  scale?: MeshVector3;
  rotationRadians?: MeshVector3;
}>;

function validateVector(value: unknown, label: string, allowZero: boolean): MeshVector3 {
  if (!Array.isArray(value) || value.length !== 3
    || !value.every(item => typeof item === "number" && Number.isFinite(item)
      && Math.abs(item) <= MAX_COORDINATE && (allowZero || item !== 0))) {
    throw new Error(`${label} must contain three finite, supported coordinates.`);
  }
  return value as unknown as MeshVector3;
}

/** Applies scale, X/Y/Z rotation and translation without mutating the source mesh. */
export function transformMesh(mesh: Mesh, transform: MeshTransform): Mesh {
  const errors = validateMesh(mesh);
  if (errors.length) throw new Error(errors.join(" "));
  const translation = transform.translation === undefined ? [0, 0, 0] as const : validateVector(transform.translation, "Translation", true);
  const scale = transform.scale === undefined ? [1, 1, 1] as const : validateVector(transform.scale, "Scale", false);
  const rotation = transform.rotationRadians === undefined ? [0, 0, 0] as const : validateVector(transform.rotationRadians, "Rotation", true);
  if (scale.some(value => Math.abs(value) > 1_000)) throw new Error("Scale magnitude must not exceed 1000.");

  const [sx, sy, sz] = scale;
  const [rx, ry, rz] = rotation;
  const cosX = Math.cos(rx), sinX = Math.sin(rx);
  const cosY = Math.cos(ry), sinY = Math.sin(ry);
  const cosZ = Math.cos(rz), sinZ = Math.sin(rz);
  const vertices = mesh.vertices.map(([x0, y0, z0]) => {
    const x1 = x0 * sx, y1 = y0 * sy, z1 = z0 * sz;
    const x2 = x1, y2 = y1 * cosX - z1 * sinX, z2 = y1 * sinX + z1 * cosX;
    const x3 = x2 * cosY + z2 * sinY, y3 = y2, z3 = -x2 * sinY + z2 * cosY;
    const x4 = x3 * cosZ - y3 * sinZ, y4 = x3 * sinZ + y3 * cosZ;
    return [x4 + translation[0], y4 + translation[1], z3 + translation[2]] as const;
  });
  if (vertices.some(vertex => vertex.some(value => !Number.isFinite(value) || Math.abs(value) > MAX_COORDINATE))) {
    throw new Error("Transformed mesh exceeds supported coordinate bounds.");
  }
  const mirrored = sx * sy * sz < 0;
  const faces = mesh.faces.map(face => mirrored ? [face[0], face[2], face[1]] as const : [...face] as const);
  const result = { vertices, faces };
  assertMesh(result);
  return result;
}

/** Merges validated meshes while preserving triangle indices and output bounds. */
export function mergeMeshes(meshes: readonly Mesh[]): Mesh {
  if (!Array.isArray(meshes) || meshes.length < 1 || meshes.length > 100) {
    throw new Error("Mesh merge requires between 1 and 100 meshes.");
  }
  const vertices: [number, number, number][] = [];
  const faces: [number, number, number][] = [];
  for (const mesh of meshes) {
    const errors = validateMesh(mesh);
    if (errors.length) throw new Error(errors.join(" "));
    if (vertices.length + mesh.vertices.length > MAX_VERTICES || faces.length + mesh.faces.length > MAX_FACES) {
      throw new Error("Merged mesh exceeds supported vertex or face limits.");
    }
    const offset = vertices.length;
    for (const vertex of mesh.vertices) vertices.push([...vertex] as [number, number, number]);
    for (const face of mesh.faces) faces.push([face[0] + offset, face[1] + offset, face[2] + offset]);
  }
  const result = { vertices, faces };
  assertMesh(result);
  return result;
}

export function calculateMeshBounds(mesh: Mesh) {
  const errors = validateMesh(mesh);
  if (errors.length) throw new Error(errors.join(" "));
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (const vertex of mesh.vertices) {
    for (let axis = 0; axis < 3; axis++) {
      min[axis] = Math.min(min[axis]!, vertex[axis]!);
      max[axis] = Math.max(max[axis]!, vertex[axis]!);
    }
  }
  return {
    min: min as [number, number, number],
    max: max as [number, number, number],
    size: max.map((value, axis) => value - min[axis]!),
    vertexCount: mesh.vertices.length,
    faceCount: mesh.faces.length,
  };
}
