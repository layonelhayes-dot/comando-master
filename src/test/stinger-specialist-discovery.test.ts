import { describe, expect, it } from "vitest";
import { getStingerSpecialist, listStingerSpecialists } from "../lib/specialists";

describe("STINGER specialist discovery", () => {
  it("exposes all ten specialist components including KS-DB and KS-F", () => {
    const ids = listStingerSpecialists().map(item => item.id);
    expect(ids).toEqual(["ks-bt","ks-t","ks-3d","ks-s","ks-v","ks-i","ks-n","ks-ts","ks-db","ks-f"]);
    expect(getStingerSpecialist("ks-db")?.name).toContain("KSI Database");
    expect(getStingerSpecialist("ks-f")?.name).toContain("KSI Forge");
  });
  it("keeps operation policies explicit and distinct", () => {
    expect(getStingerSpecialist("ks-i")?.approvalPolicy).toBe("none");
    expect(getStingerSpecialist("ks-t")?.approvalPolicy).toBe("external-integration-only");
    expect(getStingerSpecialist("ks-n")?.approvalPolicy).toBe("connection-or-write");
    expect(getStingerSpecialist("ks-db")?.approvalPolicy).toBe("database-write");
    expect(getStingerSpecialist("ks-f")?.approvalPolicy).toBe("repository-write");
  });
});
