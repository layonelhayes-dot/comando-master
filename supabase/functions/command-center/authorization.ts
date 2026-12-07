export type KsiMembership = {
  status?: unknown;
  role?: unknown;
};

/**
 * The Command Center is available only to the single approved owner.
 * Membership is fetched server-side by immutable auth user ID with service role.
 */
export function isApprovedKsiMember(membership: KsiMembership | null | undefined): boolean {
  return membership?.status === "approved";
}

/** Database-backed owner gate; the role column is writable only by trusted server operations. */
export function isKsiOwner(userId: unknown, membership: KsiMembership | null | undefined): boolean {
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  return typeof userId === "string" && uuid.test(userId) &&
    membership?.status === "approved" && membership?.role === "owner";
}
