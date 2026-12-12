# KS-P persistence architecture — implementation boundary

## Separation and API surface
- `ksi_private` contains Phantom tables and is never exposed through PostgREST.
- `ksi_api` is the only intended exposed schema and will contain narrow RPCs only; it is not implemented yet.
- The adapter uses a user-scoped Supabase client carrying a verified access JWT. It must never use a service-role key or accept a caller-supplied actor identity.
- Every RPC must derive the actor from `auth.uid()`, check active tenant membership and role, and bind all resources to the same tenant.

## Data model
- tenants and tenant_members establish explicit workspace isolation.
- cases bind investigations to one tenant.
- trusted_signer_keys support independent key registration, rotation and revocation.
- authorizations bind a signed envelope to a case and a tenant-local trusted key.
- evidence_events are append-only, tenant-bound, ordered and idempotent.
- lab_runs bind immutable image digests and lifecycle leases to a tenant-local authorization.
- response_approvals separate requester and approver.
- detection_events retain normalized signals and rule versions.

## Security requirements before RPC implementation
1. Generate a real migration from the reviewed proposal; this SQL file is design-only.
2. Add SECURITY DEFINER RPCs in `ksi_api` with an empty/explicit safe search_path, fixed ownership and EXECUTE granted only to authenticated.
3. Add active tenant membership and role checks to every RPC. A tenant ID supplied by the client is only a selector; membership must independently authorize it.
4. Derive actor IDs with `auth.uid()`. Never accept actor, owner, role, approval or membership claims from client input.
5. Verify authorization signatures against an active trusted public key before registration; store key ID and signature metadata.
6. Compute canonical event hashes in the database, lock the case row while allocating sequence numbers, enforce idempotency and reject duplicate/replayed event IDs.
7. Keep evidence rows append-only: no update/delete grants or RPCs. Store evidence blobs in private Storage with bounded metadata, object access checks, size/type limits and retention.
8. Use composite tenant foreign keys for every relationship; test cross-tenant references and concurrent evidence appends.
9. Add tests for membership revocation, role boundaries, replay, signer rotation/revocation, evidence tampering, lease expiry, cancellation and cleanup failure.
10. Add `ksi_api` to Supabase's exposed schemas only after RPC review. Keep `ksi_private` unexposed.

## Current status
The TypeScript adapter is a contract only. RPCs and tables are not deployed, so persistence is not operational. No Supabase production schema, Storage bucket, secrets, worker, or paid service was changed.