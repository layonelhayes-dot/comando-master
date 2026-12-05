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
