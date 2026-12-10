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
