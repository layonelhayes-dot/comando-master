import { describe, expect, it } from "vitest";
import { fragmentMeshGeometry, transformMeshGeometry } from "./molecular";

describe("fragmentMeshGeometry", () => {
  const mesh = [0,0,0, 1,0,0, 0,1,0, 1,0,0, 1,1,0, 0,1,0];
  it("preserves the original mesh when fully assembled", () => {
    expect(Array.from(fragmentMeshGeometry(mesh, { progress: 1 }))).toEqual(mesh);
  });
  it("moves triangle fragments apart before reconstruction", () => {
    const scattered = fragmentMeshGeometry(mesh, { progress: 0 });
    expect(Array.from(scattered)).not.toEqual(mesh);
    expect(scattered).toHaveLength(mesh.length);
    expect(Array.from(scattered).every(Number.isFinite)).toBe(true);
  });
  it("is deterministic and validates input", () => {
    expect(Array.from(fragmentMeshGeometry(mesh, { progress: 0.35 }))).toEqual(Array.from(fragmentMeshGeometry(mesh, { progress: 0.35 })));
    expect(() => fragmentMeshGeometry([0, 1], { progress: 0.5 })).toThrow();
    expect(() => fragmentMeshGeometry(mesh, { progress: 2 })).toThrow();
  });
});

describe("transformMeshGeometry", () => {
  it("applies object scale and translation before fragmentation", () => {
    expect(transformMeshGeometry([1,2,3], {
      position: {x:4,y:5,z:6}, rotation: {x:0,y:0,z:0}, scale: {x:2,y:3,z:4},
    })).toEqual([6,11,18]);
  });
});
