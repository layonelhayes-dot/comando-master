import { describe, expect, it } from "vitest";
import { invokeSpecialistLocalOperation, listStingerSpecialists, validateSpecialistDescriptor } from "../lib/specialists";
import { STINGER_PLUGIN_CATALOG, isStingerPluginConnected } from "../lib/stinger-plugin-registry";

describe("KS-DB and KS-F development-only registration", () => {
  it("keeps both components in the catalog but explicitly marks them development-only", () => {
    const catalog = listStingerSpecialists();
    for (const id of ["ks-db", "ks-f"] as const) {
      const descriptor = catalog.find(item => item.id === id);
      expect(descriptor?.status).toBe("development-only");
    }
    for (const item of catalog) expect(validateSpecialistDescriptor(item)).toEqual([]);
  });
  it("does not expose either component as an available STINGER plugin", () => {
    for (const id of ["ks-db", "ks-f"] as const) {
      const plugin = STINGER_PLUGIN_CATALOG.find(item => item.id === id);
      expect(plugin?.availability).toBe("planned");
      expect(plugin && isStingerPluginConnected(plugin, [])).toBe(false);
    }
  });
  it("blocks runtime dispatch while preserving the source foundation for development", async () => {
    const db = await invokeSpecialistLocalOperation("ks-db", "select", {
      dialect: "postgres", table: "projects", columns: ["id"], filters: [{ column: "id", operator: "eq", value: "p1" }]
    });
    const forge = await invokeSpecialistLocalOperation("ks-f", "commit-plan", {
      message: "Initial commit", branch: "main", files: [{ path: "README.md", content: "# Project" }]
    });
    expect(db.ok).toBe(false);
    expect(forge.ok).toBe(false);
    if (!db.ok) expect(db.error).toContain("desativado");
    if (!forge.ok) expect(forge.error).toContain("desativado");
  });
});
