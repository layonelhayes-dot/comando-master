import { describe, expect, it } from "vitest";
import { getCommandCenterFailure } from "../lib/stinger-response-guard";

describe("STINGER Command Center response guard", () => {
  it("rejects empty, scalar, null and array responses", () => {
    expect(getCommandCenterFailure(null)).toMatch(/resposta inválida/i);
    expect(getCommandCenterFailure("ok")).toMatch(/resposta inválida/i);
    expect(getCommandCenterFailure([])).toMatch(/resposta inválida/i);
    expect(getCommandCenterFailure({})).toMatch(/resposta vazia/i);
  });
  it("does not treat explicit server-side failures as completed operations", () => {
    expect(getCommandCenterFailure({ success: false, message: "Denied" })).toBe("Denied");
    expect(getCommandCenterFailure({ error: "Unauthorized" })).toBe("Unauthorized");
    expect(getCommandCenterFailure({ error: null })).toMatch(/erro inválido/i);
    expect(getCommandCenterFailure({ success: "yes" })).toMatch(/status de sucesso inválido/i);
  });
  it("accepts structured successful responses", () => {
    expect(getCommandCenterFailure({ success: true, result: { id: "1" } })).toBeNull();
    expect(getCommandCenterFailure({ reply: "Hello" })).toBeNull();
  });
});
