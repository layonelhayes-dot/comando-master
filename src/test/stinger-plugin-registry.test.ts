import { describe, expect, it } from "vitest";
import { isStingerPluginConnected, STINGER_PLUGIN_CATALOG } from "../lib/stinger-plugin-registry";

describe("STINGER plugin registry", () => {
  it("marks implemented plugins connected only when their credential provider exists", () => {
    const github = STINGER_PLUGIN_CATALOG.find(plugin => plugin.id === "github")!;
    expect(isStingerPluginConnected(github, ["github"])).toBe(true);
    expect(isStingerPluginConnected(github, ["openai"])).toBe(false);
  });

  it("keeps planned connectors unavailable until implemented", () => {
    const vercel = STINGER_PLUGIN_CATALOG.find(plugin => plugin.id === "vercel")!;
    expect(isStingerPluginConnected(vercel, ["vercel"])).toBe(false);
  });

  it("shares OpenAI availability with image generation", () => {
    const images = STINGER_PLUGIN_CATALOG.find(plugin => plugin.id === "image-generation")!;
    expect(isStingerPluginConnected(images, ["openai"])).toBe(true);
  });
});
