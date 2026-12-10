import { describe, expect, it } from "vitest";
import { SPECIALIST_CATALOG, getSpecialist, validateSpecialistDescriptor } from "../lib/specialists/registry";

describe("free-first specialist registry", () => {
  it("contains the eight operational specialists and keeps KS-DB/KS-F development-only", () => {
    const operational = SPECIALIST_CATALOG.filter((item) => item.status !== "development-only");
    const developmentOnly = SPECIALIST_CATALOG.filter((item) => item.status === "development-only");

    expect(operational.map((item) => item.id)).toEqual([
      "ks-bt", "ks-t", "ks-3d", "ks-s", "ks-v", "ks-i", "ks-n", "ks-ts",
    ]);
    expect(developmentOnly.map((item) => item.id)).toEqual(["ks-db", "ks-f"]);
  });

  it("has unique, valid descriptors and permission metadata", () => {
    expect(new Set(SPECIALIST_CATALOG.map((item) => item.id)).size).toBe(10);
    for (const item of SPECIALIST_CATALOG) {
      expect(validateSpecialistDescriptor(item)).toEqual([]);
    }
  });

  it("looks up modules without exposing mutable catalog state", () => {
    expect(getSpecialist("ks-bt")?.name).toBe("KSI Bot Tester");
    expect(getSpecialist("ks-db")?.status).toBe("development-only");
    expect(getSpecialist("ks-f")?.status).toBe("development-only");
    expect(Object.isFrozen(SPECIALIST_CATALOG)).toBe(true);
  });
});
