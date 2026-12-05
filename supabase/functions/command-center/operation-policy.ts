/**
 * Central risk gate for external side effects. Read-only tools and reversible
 * work in isolated branches remain autonomous; destructive/production actions
 * must carry an explicit confirmation from the authenticated UI.
 */
const CRITICAL_ACTIONS = new Set([
  "github-dispatch",
  "github-create-repository",\n  "browser-automate",
  "github-merge",
  "github-delete",
  "vercel-deploy",
  "vercel-domain-change",
  "render-deploy",
  "render-delete",
  "supabase-delete",
  "supabase-permission-change",
  "credential-revoke",
  "integration-configure",
  "integration-configure-platform",
]);

export function requiresCriticalConfirmation(action: string): boolean {
  return CRITICAL_ACTIONS.has(action);
}

export function hasCriticalConfirmation(action: string, confirmedCritical: unknown): boolean {
  return !requiresCriticalConfirmation(action) || confirmedCritical === true;
}
