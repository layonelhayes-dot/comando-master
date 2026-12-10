import { describe, expect, it } from "vitest";
import { SPECIALIST_CATALOG, getSpecialist, validateSpecialistDescriptor } from "../lib/specialists/registry";

describe("free-first specialist registry", () => {
  it("contains exactly the eight requested modules and excludes KS-DB/KS-F", () => {
    expect(SPECIALIST_CATALOG.map(item => item.id)).toEqual(["ks-bt","ks-t","ks-3d","ks-s","ks-v","ks-i","ks-n","ks-ts"]);
  });
  it("has unique, valid descriptors and permission metadata", () => {
    expect(new Set(SPECIALIST_CATALOG.map(item => item.id)).size).toBe(8);
    for (const item of SPECIALIST_CATALOG) expect(validateSpecialistDescriptor(item)).toEqual([]);
  });
  it("looks up modules without exposing mutable catalog state", () => {
    expect(getSpecialist("ks-bt")?.name).toBe("KSI Bot Tester");
    expect(getSpecialist("ks-db" as never)).toBeNull();
    expect(Object.isFrozen(SPECIALIST_CATALOG)).toBe(true);
  });
});