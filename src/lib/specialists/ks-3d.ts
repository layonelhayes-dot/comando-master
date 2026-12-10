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
