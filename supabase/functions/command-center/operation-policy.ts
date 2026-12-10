/**
 * Central risk gate for external side effects. Critical operations require
 * an explicit owner confirmation and a server-issued, one-time scoped approval.
 */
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
  return CRITICAL_ACTIONS.has(action);
}

export function hasCriticalConfirmation(action: string, confirmedCritical: unknown): boolean {
  return !requiresCriticalConfirmation(action) || confirmedCritical === true;
}

export async function createOperationRequestDigest(project: string, branch: string, request: string, context = ""): Promise<string> {
  const payload = JSON.stringify([project, branch, request, context]);
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(payload));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}
