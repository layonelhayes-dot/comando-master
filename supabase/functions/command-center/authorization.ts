export type KsiAuthUser = {
  id?: string | null;
};

/**
 * Fail-closed single-identity gate for every private KSI operation.
 * The owner is identified by immutable Supabase Auth user ID, never by email.
 */
export function getKsiOwnerAccessError(
  user: KsiAuthUser | null | undefined,
  configuredOwnerId: string | null | undefined,
): { status: 403 | 503; error: string } | null {
  const ownerId = typeof configuredOwnerId === "string" ? configuredOwnerId.trim() : "";
  if (!ownerId) {
    return {
      status: 503,
      error: "A identidade autorizada do KSI não foi configurada no servidor (KSI_OWNER_USER_ID).",
    };
  }
  const userId = typeof user?.id === "string" ? user.id.trim() : "";
  if (!userId || userId !== ownerId) {
    return {
      status: 403,
      error: "Acesso negado: esta identidade não está autorizada a acessar o KSI.",
    };
  }
  return null;
}
