import { describe, expect, it } from "vitest";
import { buildMolecularFragmentField } from "./molecular-construction";

describe("MCS molecular fragment field", () => {
  it("creates a deterministic field with the requested fragment count", () => {
    const first = buildMolecularFragmentField(8, 6);
    const second = buildMolecularFragmentField(8, 6);
    expect(first).toHaveLength(48);
    expect(first).toEqual(second);
  });

  it("keeps fragment coordinates and animation values finite", () => {
    for (const fragment of buildMolecularFragmentField()) {
      expect(Number.isFinite(fragment.left)).toBe(true);
      expect(Number.isFinite(fragment.top)).toBe(true);
      expect(Number.isFinite(fragment.driftX)).toBe(true);
      expect(Number.isFinite(fragment.driftY)).toBe(true);
      expect(fragment.width).toBeGreaterThan(0);
      expect(fragment.height).toBeGreaterThan(0);
    }
  });

  it("builds the compact component field used by local interface regions", () => {
    expect(buildMolecularFragmentField(6, 5)).toHaveLength(30);
    expect(buildMolecularFragmentField(6, 5)).toEqual(buildMolecularFragmentField(6, 5));
  });

  it("rejects invalid or excessive grid dimensions", () => {
    expect(() => buildMolecularFragmentField(1, 8)).toThrow(RangeError);
    expect(() => buildMolecularFragmentField(25, 8)).toThrow(RangeError);
    expect(() => buildMolecularFragmentField(8, 2.5)).toThrow(RangeError);
  });
});
