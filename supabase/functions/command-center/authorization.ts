export type KsiAuthUser = {
  email?: string | null;
  email_confirmed_at?: string | null;
};

/**
 * Fail-closed administrator gate for repository and code-execution operations.
 * Returns null only when a confirmed Supabase user matches the server-side allowlist.
 */
export function getKsiAdminAccessError(
  user: KsiAuthUser | null | undefined,
  configuredEmail: string | null | undefined,
): { status: 403 | 503; error: string } | null {
  const allowed = typeof configuredEmail === "string" ? configuredEmail.trim().toLowerCase() : "";
  if (!allowed) {
    return {
      status: 503,
      error: "A autorização administrativa do KSI não foi configurada no servidor (KSI_ALLOWED_EMAIL).",
    };
  }
  const email = typeof user?.email === "string" ? user.email.trim().toLowerCase() : "";
  if (!email || !user?.email_confirmed_at || email !== allowed) {
    return {
      status: 403,
      error: "Esta operação exige a conta administradora do KSI com e-mail confirmado.",
    };
  }
  return null;
}
