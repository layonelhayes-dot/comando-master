/**
 * Central risk gate for external side effects. Critical operations require
 * explicit owner confirmation. Repository execution additionally uses a
 * server-issued, one-time approval bound to the exact request.
 */
const READ_ONLY_ACTIONS = new Set([
  "alerts",
  "analyze",
  "analyze-image",
  "browser-plan",
  "chat",
  "chat-openai",
  "edit-image",
  "file-process",
  "generate-image",
  "github-file",
  "github-pr-checks",
  "github-repositories",
  "github-runs",
  "github-tree",
  "github-workflows",
  "integration-list",
  "integration-test",
  "integration-test-provider",
  "intelligence-events",
  "ks-c-generate-spec",
  "render-services",
  "task-history",
  "task-status",
  "vercel-projects",
  "web-search",
]);

// Provider-backed requests can consume paid API quota or credits. They require
// the same explicit owner confirmation as mutating operations.
const COST_SENSITIVE_ACTIONS = new Set([
  "analyze",
  "analyze-image",
  "browser-plan",
  "chat",
  "chat-openai",
  "edit-image",
  "generate-image",
  "integration-test-provider",
  "web-search",
]);

const CRITICAL_ACTIONS = new Set([
  "execute",
  "repair-pr",
  "operation-approval-issue",
  "github-dispatch",
  "github-create-repository",
  "browser-automate",
  "github-merge",
  "github-delete",
  "vercel-deploy",
  "vercel-domain-change",
  "render-deploy",
  "render-delete",
  "supabase-delete",
  "supabase-permission-change",
  "credential-revoke",
  "integration-save",
  "integration-configure",
  "integration-configure-platform",
]);

export function requiresCriticalConfirmation(action: string): boolean {
  // Fail closed: a newly added or unknown action is critical until explicitly
  // classified as read-only in this policy.
  return !READ_ONLY_ACTIONS.has(action) || CRITICAL_ACTIONS.has(action) || COST_SENSITIVE_ACTIONS.has(action);
}

export function hasCriticalConfirmation(action: string, confirmedCritical: unknown): boolean {
  return !requiresCriticalConfirmation(action) || confirmedCritical === true;
}

export async function createOperationRequestDigest(project: string, branch: string, request: string, context = "", headSha = ""): Promise<string> {
  const normalizedHeadSha = headSha.trim().toLowerCase();
  if (!/^[0-9a-f]{40}$/.test(normalizedHeadSha)) {
    throw new Error("A aprovação exige o SHA completo de 40 caracteres da branch.");
  }
  const payload = JSON.stringify([project, branch, request, context, normalizedHeadSha]);
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(payload));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}
