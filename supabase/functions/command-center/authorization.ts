export type KsiAuthUser = {
  id?: string | null;
};

/**
 * Fail-closed owner gate for repository and code-execution operations.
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
      error: "A conta proprietária do KSI não foi configurada no servidor (KSI_OWNER_USER_ID).",
    };
  }
  const userId = typeof user?.id === "string" ? user.id.trim() : "";
  if (!userId || userId !== ownerId) {
    return {
      status: 403,
      error: "Esta operação está disponível somente para a conta proprietária do KSI.",
    };
  }
  return null;
}
