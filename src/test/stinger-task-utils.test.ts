import { describe, expect, it } from "vitest";
import { normalizeStingerTaskTitle } from "../../supabase/functions/command-center/stinger-task-utils";

describe("STINGER task title normalization", () => {
  it("collapses repeated whitespace into a single space", () => {
    expect(normalizeStingerTaskTitle("  Criar   uma\n tela\t de vendas  ")).toBe("Criar uma tela de vendas");
  });

  it("limits persisted titles to 160 characters", () => {
    expect(normalizeStingerTaskTitle("x".repeat(240))).toHaveLength(160);
  });

  it("uses a safe fallback for empty requests", () => {
    expect(normalizeStingerTaskTitle(" \n\t ")).toBe("Execução STINGER");
  });
});
