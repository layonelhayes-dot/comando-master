/**
 * Central risk gate for external side effects. Read-only tools and reversible
 * work in isolated branches remain autonomous; destructive/production actions
 * must carry an explicit confirmation from the authenticated UI.
 */
const CRITICAL_ACTIONS = new Set([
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
  "integration-configure",
  "integration-configure-platform",
]);

export function requiresCriticalConfirmation(action: string): boolean {
  return CRITICAL_ACTIONS.has(action);
}

export function hasCriticalConfirmation(action: string, confirmedCritical: unknown): boolean {
  return !requiresCriticalConfirmation(action) || confirmedCritical === true;
}

/** A critical action requires a fresh Supabase password reauthentication (auth_time claim). */
export function hasRecentAuthentication(jwt: string, nowSeconds = Math.floor(Date.now() / 1000), maxAgeSeconds = 300): boolean {
  try {
    const parts = jwt.split(".");
    if (parts.length !== 3) return false;
    const normalized = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const payload = JSON.parse(atob(normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "="))) as { auth_time?: unknown };
    return typeof payload.auth_time === "number" &&
      Number.isInteger(payload.auth_time) &&
      payload.auth_time <= nowSeconds + 30 &&
      nowSeconds - payload.auth_time <= maxAgeSeconds;
  } catch {
    return false;
  }
}
