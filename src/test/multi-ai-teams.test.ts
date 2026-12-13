import { describe, expect, it } from "vitest";
import {
  AI_PROVIDER_IDS,
  DEFAULT_COMPONENT_TEAMS,
  DEFAULT_MODE_TEAMS,
  getComponentTeam,
  getModeTeam,
  normalizeMultiAiTeamPreferences,
  validateAiProviderTeam,
} from "../lib/specialists/multi-ai-teams";

describe("Multi-IA provider preferences", () => {
  it("keeps the five supported provider identifiers stable", () => {
    expect(AI_PROVIDER_IDS).toEqual(["chatgpt", "gemini", "claude", "nemotron", "deepseek"]);
  });

  it("preserves the existing default rosters for modes and components", () => {
    expect(DEFAULT_MODE_TEAMS.conversar).toEqual(["gemini"]);
    expect(DEFAULT_MODE_TEAMS.planejar).toEqual(["chatgpt", "gemini", "claude"]);
    expect(DEFAULT_MODE_TEAMS.analisar).toEqual(["gemini", "chatgpt"]);
    expect(DEFAULT_MODE_TEAMS.criar).toEqual(["chatgpt", "gemini", "claude", "nemotron"]);
    expect(DEFAULT_COMPONENT_TEAMS.stinger).toEqual(["chatgpt", "gemini", "claude", "nemotron", "deepseek"]);
    expect(DEFAULT_COMPONENT_TEAMS["ks-3d"]).toEqual(["nemotron", "chatgpt", "gemini"]);
  });

  it("accepts a valid custom team without changing its order", () => {
    expect(validateAiProviderTeam(["deepseek", "claude"])).toEqual(["deepseek", "claude"]);
    expect(getModeTeam({ modes: { criar: ["deepseek", "claude"] }, components: {} }, "criar"))
      .toEqual(["deepseek", "claude"]);
  });

  it("rejects empty, unknown, duplicate and oversized provider rosters", () => {
    expect(() => validateAiProviderTeam([])).toThrow();
    expect(() => validateAiProviderTeam(["gemini", "gemini"])).toThrow(/repetir/);
    expect(() => validateAiProviderTeam(["gemini", "unknown"])).toThrow(/desconhecido/);
    expect(() => validateAiProviderTeam(["chatgpt", "gemini", "claude", "nemotron", "deepseek", "other"])).toThrow();
  });

  it("normalizes persisted mode and component selections while discarding invalid entries", () => {
    const normalized = normalizeMultiAiTeamPreferences({
      modes: {
        criar: ["deepseek", "claude"],
        conversar: ["unknown"],
        invalidMode: ["chatgpt"],
      },
      components: {
        stinger: ["deepseek", "chatgpt"],
        "ks-3d": ["nemotron", "nemotron"],
        invalidComponent: ["gemini"],
      },
    });
    expect(normalized.modes).toEqual({ criar: ["deepseek", "claude"] });
    expect(normalized.components).toEqual({ stinger: ["deepseek", "chatgpt"] });
    expect(getModeTeam(normalized, "conversar")).toEqual(DEFAULT_MODE_TEAMS.conversar);
    expect(getComponentTeam(normalized, "ks-3d")).toEqual(DEFAULT_COMPONENT_TEAMS["ks-3d"]);
  });
});
