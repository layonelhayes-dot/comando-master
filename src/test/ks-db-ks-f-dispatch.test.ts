import { describe, expect, it } from "vitest";
import { invokeSpecialistLocalOperation, listStingerSpecialists, validateSpecialistDescriptor } from "../lib/specialists";

describe("KS-DB and KS-F registration", () => {
  it("publishes both components as independent KSI components", () => {
    const ids = listStingerSpecialists().map(item => item.id);
    expect(ids).toContain("ks-db");
    expect(ids).toContain("ks-f");
    for (const item of listStingerSpecialists()) expect(validateSpecialistDescriptor(item)).toEqual([]);
  });
  it("keeps KS-DB and KS-F disabled in the runtime dispatcher", async () => {
    const result = await invokeSpecialistLocalOperation("ks-db", "select", {
      dialect: "postgres", table: "projects", columns: ["id"], filters: [{ column: "id", operator: "eq", value: "p1" }]
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/development-only|desativado/i);
  });
  it("rejects KS-F operations until its runtime activation is authorized", async () => {
    const result = await invokeSpecialistLocalOperation("ks-f", "commit-plan", {
      message: "Initial commit", branch: "main", files: [{ path: "README.md", content: "# Project" }]
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toMatch(/development-only|desativado/i);
  });
});
