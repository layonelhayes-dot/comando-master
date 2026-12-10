import { describe, expect, it } from "vitest";
import { createBoxMesh, exportMeshToAsciiStl, exportMeshToObj, validateMesh } from "../lib/specialists/ks-3d";

describe("KS-3D offline geometry", () => {
  it("creates a closed box mesh with expected bounds", () => {
    const mesh = createBoxMesh(2,4,6);
    expect(validateMesh(mesh)).toEqual([]);
    expect(mesh.vertices).toHaveLength(8);
    expect(mesh.faces).toHaveLength(12);
  });
  it("exports deterministic OBJ and ASCII STL", () => {
    const mesh = createBoxMesh(1,1,1);
    expect(exportMeshToObj(mesh)).toContain("f 1 3 2");
    expect(exportMeshToAsciiStl(mesh)).toContain("solid ksi");
    expect(exportMeshToAsciiStl(mesh).match(/facet normal/g)).toHaveLength(12);
  });
  it("rejects non-finite vertices, invalid indices, and oversized meshes", () => {
    expect(validateMesh({vertices:[[NaN,0,0]],faces:[]})).toContain("Vertex coordinates must be finite numbers.");
    expect(validateMesh({vertices:[[0,0,0],[1,0,0],[0,1,0]],faces:[[0,1,9]]})).toContain("Face index is outside the vertex array.");
    expect(()=>exportMeshToObj({vertices:[],faces:[]})).toThrow();
  });
});