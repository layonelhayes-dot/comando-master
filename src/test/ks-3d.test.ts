import { describe, expect, it } from "vitest";
import { calculateMeshBounds, createBoxMesh, createConeMesh, createCylinderMesh, createSphereMesh, exportMeshToAsciiStl, exportMeshToObj, mergeMeshes, transformMesh, validateMesh } from "../lib/specialists/ks-3d";


function expectOutwardNormals(mesh: { vertices: readonly (readonly [number, number, number])[]; faces: readonly (readonly [number, number, number])[] }) {
  for (const face of mesh.faces) {
    const a = mesh.vertices[face[0]]!, b = mesh.vertices[face[1]]!, c = mesh.vertices[face[2]]!;
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const cx = (a[0] + b[0] + c[0]) / 3;
    const cy = (a[1] + b[1] + c[1]) / 3;
    const cz = (a[2] + b[2] + c[2]) / 3;
    expect(nx * cx + ny * cy + nz * cz).toBeGreaterThan(0);
  }
}

describe("KS-3D offline geometry", () => {
  it("creates a closed box mesh with expected bounds", () => {
    const mesh = createBoxMesh(2, 4, 6);
    expect(validateMesh(mesh)).toEqual([]);
    expect(mesh.vertices).toHaveLength(8);
    expect(mesh.faces).toHaveLength(12);
  });

  it("exports deterministic OBJ and ASCII STL", () => {
    const mesh = createBoxMesh(1, 1, 1);
    expect(exportMeshToObj(mesh)).toContain("f 1 3 2");
    expect(exportMeshToAsciiStl(mesh)).toContain("solid ksi");
    expect(exportMeshToAsciiStl(mesh).match(/facet normal/g)).toHaveLength(12);
  });

  it("rejects non-finite vertices, invalid indices, and oversized meshes", () => {
    expect(validateMesh({ vertices: [[NaN, 0, 0], [1, 0, 0], [0, 1, 0]], faces: [[0, 1, 2]] } as never))
      .toContain("Vertex coordinates must be finite numbers within supported bounds.");
    expect(validateMesh({ vertices: [[0, 0, 0], [1, 0, 0], [0, 1, 0]], faces: [[0, 1, 9]] } as never))
      .toContain("Face index is outside the vertex array.");
    expect(() => exportMeshToObj({ vertices: [], faces: [] } as never)).toThrow();
  });

  it("fails closed on malformed runtime structures and degenerate faces", () => {
    expect(validateMesh(null as never)).toContain("Mesh must contain vertex and face arrays.");
    expect(validateMesh({ vertices: "bad", faces: [] } as never))
      .toContain("Mesh must contain vertex and face arrays.");
    expect(validateMesh({
      vertices: [[0, 0, 0], [1, 1, 1], [2, 2, 2]],
      faces: [[0, 1, 2]],
    } as never)).toContain("Mesh contains a degenerate triangle.");
  });

  it("rejects coordinates outside safe numeric bounds and oversized face collections", () => {
    expect(validateMesh({
      vertices: [[20_000_000, 0, 0], [0, 1, 0], [0, 0, 1]],
      faces: [[0, 1, 2]],
    } as never)).toContain("Vertex coordinates must be finite numbers within supported bounds.");
    const vertices = [[0, 0, 0], [1, 0, 0], [0, 1, 0]] as const;
    const faces = Array.from({ length: 50_001 }, () => [0, 1, 2] as const);
    expect(validateMesh({ vertices, faces })).toContain("Mesh face count is outside supported limits.");
  });
  it("generates bounded sphere, cylinder and cone meshes", () => {
    const sphere = createSphereMesh(2, 16, 8);
    const cylinder = createCylinderMesh(2, 4, 16);
    const cone = createConeMesh(2, 4, 16);
    expect(validateMesh(sphere)).toEqual([]);
    expect(validateMesh(cylinder)).toEqual([]);
    expect(validateMesh(cone)).toEqual([]);
    expectOutwardNormals(createBoxMesh(1, 1, 1));
    expectOutwardNormals(sphere);
    expectOutwardNormals(cylinder);
    expectOutwardNormals(cone);
    expect(sphere.vertices.length).toBe(2 + 7 * 16);
    expect(cylinder.faces.length).toBe(64);
    expect(cone.faces.length).toBe(32);
  });

  it("rejects invalid primitive dimensions and excessive tessellation", () => {
    expect(() => createSphereMesh(0, 16, 8)).toThrow();
    expect(() => createSphereMesh(1, 129, 8)).toThrow(/segments/i);
    expect(() => createSphereMesh(1, 16, 65)).toThrow(/rings/i);
    expect(() => createCylinderMesh(1, -1)).toThrow();
    expect(() => createConeMesh(1, 1, 2)).toThrow(/segments/i);
  });

});


describe("KS-3D mesh transformations and composition", () => {
  it("transforms a mesh without mutating the original and keeps valid topology", () => {
    const source = createBoxMesh(2, 2, 2);
    const transformed = transformMesh(source, {
      scale: [2, 1, 1],
      translation: [3, 0, 0],
      rotationRadians: [0, 0, 0],
    });
    expect(source.vertices[0]).toEqual([-1, -1, -1]);
    expect(transformed.vertices[0]).toEqual([1, -1, -1]);
    expect(validateMesh(transformed)).toEqual([]);
  });

  it("preserves outward face winding when a transform mirrors an axis", () => {
    const source = createBoxMesh(1, 1, 1);
    const mirrored = transformMesh(source, { scale: [-1, 1, 1] });
    expect(validateMesh(mirrored)).toEqual([]);
    expect(mirrored.faces[0]).toEqual([0, 1, 2]);
    expectOutwardNormals(mirrored);
  });

  it("merges multiple meshes with correctly offset face indices", () => {
    const merged = mergeMeshes([createBoxMesh(1, 1, 1), createBoxMesh(2, 2, 2)]);
    expect(merged.vertices).toHaveLength(16);
    expect(merged.faces).toHaveLength(24);
    expect(Math.max(...merged.faces.flat())).toBe(15);
  });

  it("calculates bounds and rejects oversized or invalid mesh composition", () => {
    expect(calculateMeshBounds(createBoxMesh(2, 4, 6))).toMatchObject({
      min: [-1, -2, -3], max: [1, 2, 3], size: [2, 4, 6],
    });
    expect(() => mergeMeshes([])).toThrow(/between 1 and 100/);
    expect(() => transformMesh(createBoxMesh(1, 1, 1), { scale: [0, 1, 1] })).toThrow(/three finite/);
  });
});
