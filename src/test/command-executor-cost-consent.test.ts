import { describe, expect, it } from "vitest";
import { requiresProviderCostConsent } from "../lib/stinger-cost-consent";

describe("STINGER provider cost consent", () => {
  it("requires consent for actions that call external model or search providers", () => {
    for (const action of [
      "analyze", "analyze-image", "browser-plan", "chat", "chat-openai",
      "edit-image", "generate-image", "integration-test-provider", "ks-c-generate-spec", "web-search",
    ]) expect(requiresProviderCostConsent(action), action).toBe(true);
  });

  it("does not classify local processing or read-only account discovery as provider cost actions", () => {
    for (const action of [
      "file-process", "github-file", "github-repositories", "integration-list",
      "integration-test", "render-services", "task-history", "vercel-projects",
    ]) expect(requiresProviderCostConsent(action), action).toBe(false);
    expect(requiresProviderCostConsent(null)).toBe(false);
    expect(requiresProviderCostConsent({})).toBe(false);
  });
});
