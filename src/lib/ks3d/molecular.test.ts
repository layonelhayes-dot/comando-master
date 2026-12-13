import { describe, expect, it } from "vitest";
import { fragmentMeshGeometry } from "./molecular";

describe("fragmentMeshGeometry", () => {
  const mesh = [0,0,0, 1,0,0, 0,1,0, 1,0,0, 1,1,0, 0,1,0];
  it("preserves the original mesh when fully assembled", () => {
    expect(Array.from(fragmentMeshGeometry(mesh, { progress: 0 }))).toEqual(mesh);
    expect(Array.from(fragmentMeshGeometry(mesh, { progress: 1 }))).toEqual(mesh);
  });
  it("moves triangle fragments apart during the middle of the cycle", () => {
    const scattered = fragmentMeshGeometry(mesh, { progress: 0.5 });
    expect(Array.from(scattered)).not.toEqual(mesh);
    expect(scattered).toHaveLength(mesh.length);
    expect(Array.from(scattered).every(Number.isFinite)).toBe(true);
  });
  it("is deterministic and validates input", () => {
    expect(Array.from(fragmentMeshGeometry(mesh, { progress: 0.5 }))).toEqual(Array.from(fragmentMeshGeometry(mesh, { progress: 0.5 })));
    expect(() => fragmentMeshGeometry([0, 1], { progress: 0.5 })).toThrow();
    expect(() => fragmentMeshGeometry(mesh, { progress: 2 })).toThrow();
  });
});
