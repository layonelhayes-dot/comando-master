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
  "ks-c-generate-spec",
  "render-services",
  "task-history",
  "vercel-projects",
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
  return !READ_ONLY_ACTIONS.has(action) || CRITICAL_ACTIONS.has(action);
}

export function hasCriticalConfirmation(action: string, confirmedCritical: unknown): boolean {
  return !requiresCriticalConfirmation(action) || confirmedCritical === true;
}

export async function createOperationRequestDigest(project: string, branch: string, request: string, context = ""): Promise<string> {
  const payload = JSON.stringify([project, branch, request, context]);
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(payload));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}
