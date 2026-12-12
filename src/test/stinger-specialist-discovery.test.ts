import { describe, expect, it } from "vitest";
import { getStingerSpecialist, listStingerSpecialists } from "../lib/specialists";

describe("STINGER specialist discovery", () => {
  it("exposes all twelve registered specialist components including KS-C and KS-P", () => {
    const ids = listStingerSpecialists().map(item => item.id);
    expect(ids).toEqual(["ks-c","ks-bt","ks-t","ks-3d","ks-s","ks-v","ks-i","ks-n","ks-ts","ks-db","ks-f","ks-p"]);
    expect(getStingerSpecialist("ks-db")?.name).toContain("KSI Database");
    expect(getStingerSpecialist("ks-f")?.name).toContain("KSI Forge");
    expect(getStingerSpecialist("ks-p")?.name).toContain("Phantom");
  });
  it("keeps operation policies explicit and distinct", () => {
    expect(getStingerSpecialist("ks-i")?.approvalPolicy).toBe("none");
    expect(getStingerSpecialist("ks-t")?.approvalPolicy).toBe("external-integration-only");
    expect(getStingerSpecialist("ks-n")?.approvalPolicy).toBe("connection-or-write");
    expect(getStingerSpecialist("ks-db")?.approvalPolicy).toBe("database-write");
    expect(getStingerSpecialist("ks-f")?.approvalPolicy).toBe("repository-write");
    expect(getStingerSpecialist("ks-p")?.approvalPolicy).toBe("security-authorization");
  });
});