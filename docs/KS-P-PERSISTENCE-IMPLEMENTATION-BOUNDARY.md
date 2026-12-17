# KS-P persistence architecture — implementation boundary

## Separation and API surface
- `ksi_private` contains Phantom tables and is never exposed through PostgREST.
- `ksi_api` is reserved for narrow RPCs only. It is not configured as an exposed schema in `supabase/config.toml`; do not expose it until the SQL and grants pass independent review.
- The TypeScript persistence adapter uses a user-scoped Supabase client carrying a verified access JWT. It must never use a service-role key or accept a caller-supplied actor identity.
- The `ks-p-api` Edge Function uses that same user-scoped path for normal tenant operations. A separate server-only privileged credential is reserved exclusively for the final authorization-verification RPC after ECDSA verification; it is never returned to clients or passed into the adapter.
- Every RPC derives the actor from `auth.uid()`, checks active tenant membership and role, and binds resources to the same tenant.
- RPCs use `SECURITY DEFINER` only because clients have no direct table grants; each function fixes `search_path = ''`, fully qualifies objects, revokes default PUBLIC/anon execution, and performs explicit JWT identity and tenant-role checks. Function ownership must be reviewed before deployment.

## Data model and proposed RPCs
- `ks_p_tenants` and `ks_p_tenant_members` establish explicit workspace isolation.
- `ks_p_cases` binds investigations to one tenant.
- `ks_p_trusted_signer_keys` stores public JWKs; registration requires tenant-owner role and an AAL2 session.
- `ks_p_authorizations` binds a signed envelope to a case and tenant-local trusted key. New records remain `pending`; SQL does not claim to verify ECDSA signatures.
- `ks_p_evidence_events` is append-only, tenant-bound, ordered and idempotent. The database derives actor identity, server recording time, sequence and SHA-256 chain hash while holding the case row lock.
- `ks_p_lab_runs` binds immutable image digests and lifecycle leases to a tenant-local authorization.
- `ks_p_response_approvals` separates requester and approver.
- `ks_p_detection_events` retains normalized signals and rule versions.
- User-scoped RPCs: `ks_p_create_tenant`, `ks_p_register_trusted_signer_key`, `ks_p_get_trusted_signer_key`, `ks_p_create_case`, `ks_p_register_authorization`, `ks_p_append_evidence_event`, `ks_p_append_detection_event`, `ks_p_get_case_bundle`, `ks_p_request_response_approval` and `ks_p_decide_response_approval`.
- Privileged RPCs: `ks_p_mark_authorization_verified` (server-side verifier only) and `ks_p_expire_response_approvals` (service-role expiry worker only).

## Security requirements before operational use
1. Generate a real migration with the Supabase CLI; the SQL under `docs/sql` is a review proposal, not migration history.
2. Run the migration in an isolated development database and test rollback/re-apply behavior.
3. Audit function owner, `SECURITY DEFINER`, fixed search path, EXECUTE grants and the exact PostgREST exposed-schema list.
4. Test tenant isolation, guessed IDs, membership revocation, role boundaries, idempotency replay, concurrent evidence appends and append-only behavior.
5. Add an independent ECDSA verifier. Authorization records remain `pending` and must never authorize a lab or assessment until a trusted verifier records a verified result. Key enrollment and rotation need independent review.
6. Store evidence blobs in private Storage with object-level access checks, size/type limits, retention and malware-safe handling. Metadata-only event rows are not the evidence object store.
7. Add worker lease, cancellation, retry, cleanup and crash-recovery tests before connecting lab runs to an executor.
8. Do not add `ksi_api` to exposed schemas until the API functions have passed review and staging tests. Keep `ksi_private` unexposed.

## Current status
The private schema and 12 narrow RPC function bodies are now present as SQL proposals. They have been executed in an ephemeral PostgreSQL 16 CI database, including smoke tests for tenant isolation, evidence/detection replay, authorization verification receipts, response approval separation-of-duties and expiry. The TypeScript adapter/API expose matching call contracts. These remain non-production artifacts: no migration file was generated with the Supabase CLI, no KS-P table/RPC exists in the connected production project, and `ksi_api` has not been exposed. The connected Supabase project was only inspected read-only. No Storage bucket, secret, production worker, deployment or paid service was changed.

## Evidence object storage proposal
A separate private-bucket proposal now defines an immutable object path, server-issued short-lived upload/download URLs, server-side SHA-256 verification, bounded size/type metadata, cross-tenant case binding and audited retention. No Storage bucket or Storage policy has been created. The client receives no service-role credential and has no direct bucket access.

## Authenticated Edge Function adapter
A `ks-p-api` Edge Function now exposes an allow-listed request surface for tenant, signer-key, case, authorization, evidence and case-bundle operations. It verifies the bearer token with Supabase Auth, then calls normal RPCs using the same user JWT and publishable/anon key. For authorization verification only, it uses a server-only secret/service-role credential to invoke the restricted finalization RPC after checking the signature against the separately stored trusted public key. This credential is not exposed to clients and is not used by the persistence adapter. The function requires JWT verification at the gateway and caps JSON request bodies at 64 KiB. It remains undeployed and cannot operate until the reviewed SQL migration, RPCs and `ksi_api` exposure are available.


## Verified source-level milestone

The CI contract is now 9 private tables and 12 RPCs. All RPCs are checked for `SECURITY DEFINER`, migration-role ownership, fixed empty `search_path` and no `anon` execution. Detection ingestion and response approval are bound to an active verified authorization and exact asset scope. These controls are validated only in a disposable CI database; they are not yet active in the user's Supabase project.
