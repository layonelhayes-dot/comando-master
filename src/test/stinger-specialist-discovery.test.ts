import { describe, expect, it } from "vitest";
import { getStingerSpecialist, listStingerSpecialists } from "../lib/specialists";

describe("STINGER specialist discovery", () => {
  it("exposes all requested specialists but not KS-DB or KS-F", () => {
    const ids = listStingerSpecialists().map(item=>item.id);
    expect(ids).toEqual(["ks-bt","ks-t","ks-3d","ks-s","ks-v","ks-i","ks-n","ks-ts"]);
    expect(getStingerSpecialist("ks-db" as never)).toBeNull();
  });
  it("does not grant external execution permission by discovery", () => {
    expect(getStingerSpecialist("ks-i")?.approvalPolicy).toBe("none");\n    expect(getStingerSpecialist("ks-t")?.approvalPolicy).toBe("external-integration-only");\n    expect(getStingerSpecialist("ks-n")?.approvalPolicy).toBe("connection-or-write");
  });
});