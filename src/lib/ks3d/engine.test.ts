import { describe, expect, it } from "vitest";
import { buildPrimitiveGeometry, type PrimitiveKind } from "./engine";

describe("KS-3D primitive geometry", () => {
  const kinds: PrimitiveKind[] = ["cube", "sphere", "cylinder", "cone", "plane"];

  it.each(kinds)("creates finite triangle vertices for %s", (kind) => {
    const vertices = buildPrimitiveGeometry(kind);
    expect(vertices.length).toBeGreaterThan(0);
    expect(vertices.length % 9).toBe(0);
    expect(Array.from(vertices).every(Number.isFinite)).toBe(true);
  });

  it("keeps the expected base topology sizes", () => {
    expect(buildPrimitiveGeometry("cube").length).toBe(108);
    expect(buildPrimitiveGeometry("plane").length).toBe(18);
    expect(buildPrimitiveGeometry("sphere").length).toBe(32 * 32 * 6 * 3);
  });
});
