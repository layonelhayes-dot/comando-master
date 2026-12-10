import { describe, expect, it } from "vitest";
import { invokeSpecialistLocalOperation } from "../lib/specialists";

describe("specialist dispatcher safety boundaries", () => {
  it("bounds array inputs before specialist processing", async () => {
    const candidates = Array.from({ length: 1_001 }, (_, index) => ({
      id: `candidate-${index}`,
      name: "candidate",
    }));

    const result = await invokeSpecialistLocalOperation("ks-t", "rank", { candidates });

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain("1,000-item safety limit");
  });

  it("rejects oversized serialized payloads before specialist processing", async () => {
    const result = await invokeSpecialistLocalOperation("ks-t", "evaluate", {
      candidate: { name: "x".repeat(10 * 1024 * 1024) },
    });

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain("10 MiB safety limit");
  });

  it("rejects non-serializable input", async () => {
    const input: Record<string, unknown> = {};
    input.self = input;

    const result = await invokeSpecialistLocalOperation("ks-bt", "create-test-plan", input);

    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain("serializable JSON");
  });

  it.each(["ks-db", "ks-f"] as const)(
    "keeps %s unavailable to STINGER while it is development-only",
    async (id) => {
      const result = await invokeSpecialistLocalOperation(id, "inspect", {});

      expect(result.ok).toBe(false);
      if (!result.ok) expect(result.error).toContain("em desenvolvimento");
    },
  );
});
