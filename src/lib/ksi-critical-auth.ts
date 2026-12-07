export type KsiReauthenticationClient = {
  getUser(): Promise<{
    data: { user: { id: string; email?: string | null } | null };
    error: unknown | null;
  }>;
  signInWithPassword(credentials: { email: string; password: string }): Promise<{
    data: { session: unknown | null; user: { id: string } | null };
    error: unknown | null;
  }>;
};

/**
 * Re-authenticate the currently signed-in KSI identity before an operation
 * that requires a fresh auth_time claim. The client/backend still validates
 * the returned access token; this helper never returns credentials.
 */
export async function reauthenticateKsiUser(
  auth: KsiReauthenticationClient,
  password: string,
): Promise<string> {
  if (typeof password !== "string" || password.length === 0) {
    throw new Error("Informe sua senha KSI para confirmar esta operação.");
  }
  const current = await auth.getUser();
  if (current.error || !current.data.user?.email) {
    throw new Error("Não foi possível identificar a conta KSI autenticada.");
  }

  const expectedUserId = current.data.user.id;
  const result = await auth.signInWithPassword({
    email: current.data.user.email,
    password,
  });
  if (result.error) {
    throw new Error("Reautenticação não concluída. Confira sua senha e tente novamente.");
  }
  if (!result.data.session || result.data.user?.id !== expectedUserId) {
    throw new Error("A reautenticação não corresponde à conta KSI atual.");
  }
  return expectedUserId;
}
