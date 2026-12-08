export type KsiMembership = {
  role?: unknown;
  status?: unknown;
};

/**
 * KSI is private to its owner. Membership is fetched server-side by the
 * authenticated user's immutable ID; client metadata and email are not
 * authorization inputs.
 */
export function isKsiOwner(membership: KsiMembership | null | undefined): boolean {
  return membership?.role === "owner" && membership?.status === "approved";
}
