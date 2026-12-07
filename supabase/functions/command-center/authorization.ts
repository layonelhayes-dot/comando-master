export type KsiMembership = {
  status?: unknown;
};

/**
 * The Command Center is available to every approved KSI member.
 * Callers must fetch membership by the authenticated user's immutable ID
 * using the service role before applying this status check.
 */
export function isApprovedKsiMember(membership: KsiMembership | null | undefined): boolean {
  return membership?.status === "approved";
}


/** Fail-closed owner gate for this single-user KSI installation. */
export function isKsiOwner(userId: unknown, configuredOwnerId: unknown): boolean {
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  return typeof userId === "string" && uuid.test(userId) && typeof configuredOwnerId === "string" && uuid.test(configuredOwnerId) && userId.toLowerCase() === configuredOwnerId.toLowerCase();
}
