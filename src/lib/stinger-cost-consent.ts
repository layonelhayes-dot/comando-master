const PROVIDER_COST_ACTIONS = new Set([
  "analyze",
  "analyze-image",
  "browser-plan",
  "chat",
  "chat-openai",
  "multi-ai-collaborate",
  "edit-image",
  "generate-image",
  "integration-test-provider",
  "ks-c-generate-spec",
  "web-search",
]);

/** Provider-backed actions may consume external credits or API quota. */
export function requiresProviderCostConsent(action: unknown): boolean {
  return typeof action === "string" && PROVIDER_COST_ACTIONS.has(action);
}
