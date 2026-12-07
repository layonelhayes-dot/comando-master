import { describe, expect, it } from "vitest";
import {
  getStingerDiabloRequestConfig,
  isStingerReasoningMode,
} from "../lib/stinger-diablo-config";

describe("STINGER DIABLO request configuration", () => {
  it("selects the documented high-capability model and maximum reasoning effort", () => {
    expect(getStingerDiabloRequestConfig()).toEqual({
      model: "gpt-6.2-astra",
      reasoning: { effort: "max", mode: "pro" },
      service_tier: "fast",
      max_output_tokens: 25_000,
    });
  });

  it("accepts only the two supported reasoning modes", () => {
    expect(isStingerReasoningMode("standard")).toBe(true);
    expect(isStingerReasoningMode("diablo")).toBe(true);
    expect(isStingerReasoningMode("max")).toBe(false);
    expect(isStingerReasoningMode(null)).toBe(false);
    expect(isStingerReasoningMode({})).toBe(false);
  });
});
