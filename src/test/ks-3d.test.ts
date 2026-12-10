import { describe, expect, it } from "vitest";
import { createBoxMesh, createConeMesh, createCylinderMesh, createSphereMesh, exportMeshToAsciiStl, exportMeshToObj, validateMesh } from "../lib/specialists/ks-3d";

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
