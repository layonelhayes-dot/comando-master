import { describe, expect, it } from "vitest";
import { SPECIALIST_CATALOG, getSpecialist, validateSpecialistDescriptor } from "../lib/specialists/registry";

describe("free-first specialist registry", () => {
  it("contains nine operational modules, two development-only modules and the KS-P foundation", () => {
    expect(SPECIALIST_CATALOG.map(item => item.id)).toEqual(["ks-c","ks-bt","ks-t","ks-3d","ks-s","ks-v","ks-i","ks-n","ks-ts","ks-db","ks-f","ks-p"]);
    expect(getSpecialist("ks-db")?.status).toBe("development-only");
    expect(getSpecialist("ks-f")?.status).toBe("development-only");
    expect(getSpecialist("ks-p")?.status).toBe("core-implemented");
  });
  it("has unique, valid descriptors and permission metadata", () => {
    expect(new Set(SPECIALIST_CATALOG.map(item => item.id)).size).toBe(12);
    for (const item of SPECIALIST_CATALOG) expect(validateSpecialistDescriptor(item)).toEqual([]);
  });
  it("looks up modules without exposing mutable catalog state", () => {
    expect(getSpecialist("ks-bt")?.name).toBe("KSI Build & Testing");
    expect(Object.isFrozen(SPECIALIST_CATALOG)).toBe(true);
  });
});