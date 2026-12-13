# KS-P — Persistence and runtime deployment gates

Date: 2026-12-12
Status: implementation design; no remote database changes performed.

## Current verified boundary

The Phantom core currently validates authorization structure, plans Cyber Range jobs without provisioning, performs local static heuristics, creates deterministic synthetic detection scenarios, scores findings, and creates a local evidence chain. The central specialist runtime emits metadata-only events through an optional callback. It does not persist them by itself.

The existing `public.ksi_operational_events` table and `public.ksi_record_operational_event` RPC are for KSI operational telemetry. The existing schema's component allow-list does not include `ks-p`; this table is not a Phantom case, authorization, evidence, or forensic ledger. Do not overload it or silently change its deployed contract.

## Proposed persistence boundaries

Use separate server-only tables and RPCs for:
- `ks_p_authorizations`: signed authorization envelope, signer key fingerprint, validity, revocation state, asset scope and technique scope.
- `ks_p_cases`: tenant/customer owner, case state, incident category, severity, exact asset references and timestamps.
- `ks_p_evidence_objects`: immutable object metadata, SHA-256, storage object key, media type, size, retention class and case reference. Do not store raw secrets in event rows.
- `ks_p_evidence_events`: append-only chain entries, actor identity, event time, previous hash, event hash and signature metadata.
- `ks_p_response_approvals`: proposed action, requester, approver, decision, scope binding, expiry and idempotency key.
- `ks_p_lab_runs`: declared lab profile, image digest, network policy, resource ceilings, lifecycle, worker lease and cleanup status.
- `ks_p_detection_events`: normalized signals and rule versions, separated from raw evidence payloads.

## Security model

1. Keep all Phantom tables in a non-exposed schema (proposed `ksi_private`) and deny direct `anon`/ `authenticated` access.
2. Expose narrow RPCs only through a trusted server runtime; do not ship service-role or secret keys to the Android/web client.
3. Derive the acting user from a verified server session. Never trust caller-supplied `user_id`, owner, tenant, role, approval or actor fields.
4. Bind every write to tenant, case, asset, active authorization and an idempotency key. Re-check authorization at execution time, not only at planning time.
5. Use append-only inserts for evidence events; no update/delete RPC for chain entries. Hash canonical event bytes server-side and use a trusted signing key held outside the client.
6. Store evidence blobs in a private bucket with object-level access checks, size/type limits, retention and malware-safe handling. Hash before and after transfer.
7. Keep response plans declarative. High-impact actions require separate, explicit approvals and a second authorization check immediately before execution.
8. Every lab worker must run with deny-egress by default, a private network, no host mounts, no privileged mode, read-only root filesystem where practical, bounded CPU/RAM/storage/time, and automatic teardown. A plan or attestation string is not proof of isolation.

## Required server-side RPC contract (not yet deployed)

- `ks_p_create_case`: creates a case for the authenticated tenant after validating ownership and active contract.
- `ks_p_register_authorization`: validates the signed envelope against a persistent trusted-key registry and records expiry/revocation.
- `ks_p_append_evidence_event`: accepts metadata and a storage object key, computes canonical hashes server-side, serializes writes per case, and rejects duplicate sequence/idempotency keys.
- `ks_p_get_case_bundle`: returns only case-scoped metadata for an authorized actor.
- `ks_p_request_response_approval` / `ks_p_decide_response_approval`: separate request and decision; requester cannot approve own high-impact action.
- `ks_p_claim_lab_job` / `ks_p_complete_lab_job`: lease-based worker protocol with retries, cancellation, heartbeat and cleanup confirmation.

## Cloud execution path

1. API receives an authenticated request and validates session, tenant and role.
2. Policy engine resolves exact asset scope and authorization at current time.
3. Queue stores a declarative job with an idempotency key and strict resource profile.
4. A dedicated worker claims a short lease and launches only a pre-approved lab image by immutable digest.
5. Network policy blocks all egress except explicitly allow-listed internal control-plane paths.
6. Worker streams metadata and findings; evidence objects go to private storage.
7. A supervisor validates worker identity, image digest, network policy, resource ceilings and teardown before marking the run complete.
8. Failed cleanup quarantines the worker and keeps the run in a failed/needs-review state.

## Validation gates before operational status

- [ ] Supabase migration reviewed and applied in a development environment.
- [ ] RLS, grants, RPC execute permissions and security-definer search paths independently audited.
- [ ] Tenant isolation tests cover cross-tenant read/write, guessed IDs, replay and revoked authorization.
- [ ] Evidence chain survives process restart and detects mutation, deletion, reordering and stale timestamps.
- [ ] Key rotation, revocation, recovery and signer identity are tested.
- [ ] Worker image is pinned by digest; isolation and deny-egress are verified from outside the worker.
- [ ] Cancellation, lease expiry, retries, cleanup and crash recovery are tested.
- [ ] No customer asset can be scanned unless exact scope and current approval are revalidated.
- [ ] Independent security review and controlled pilot completed.

## Explicit non-goals of this change

No migration was applied, no production schema was modified, no worker was provisioned, no cloud service was purchased, no external scan was run, and no containment or recovery action was executed. The design does not claim forensic-grade chain of custody or 95% completion.


## Follow-up architecture refinement — API and tenant isolation

A code/schema review found that a non-exposed `ksi_private` schema cannot be called directly through the Supabase PostgREST client. The adapter now targets a separate `ksi_api` schema intended for narrow RPCs only; the data tables remain in `ksi_private`. The API schema must not be exposed until RPC security review is complete.

The persistence proposal now includes explicit `ks_p_tenants` and `ks_p_tenant_members` tables. Each RPC must derive the actor from `auth.uid()`, verify active membership and role, and bind resource relationships with composite tenant foreign keys. The adapter no longer accepts caller-supplied actor IDs; evidence actor identity is derived by the future database RPC.

Evidence rows are append-only at the database privilege layer. The proposal revokes UPDATE and DELETE from the service role for that table. Cross-tenant relationships are constrained for cases, signer keys, authorizations and lab runs.

These are design and contract improvements only. RPC implementations, migration execution and production API schema configuration remain pending.

## Narrow RPC source proposal

A separate source proposal now defines the first authenticated RPC surface:
- create tenant and owner membership;
- register tenant signer public keys (requires AAL2 and tenant-owner membership);
- create cases with tenant membership and idempotency checks;
- register authorization envelopes as `pending`;
- append evidence with database-derived actor, server timestamp, per-case row locking, SHA-256 chaining and idempotency;
- retrieve a tenant-authorized case bundle.

Composite tenant foreign keys are included for signer keys, authorizations, cases and lab-run authorization references. The RPC proposal uses fixed empty search paths and explicit `auth.uid()`/membership checks. It remains source-only; no function is deployed or exposed through PostgREST.

Important limitation: the SQL does not verify ECDSA signatures. An authorization remains `pending` until a separate, independently reviewed verifier is implemented. No lab worker may consume pending or rejected authorizations. The database JSONB-text hash format is deliberately distinct from the existing in-memory JavaScript evidence-chain format; do not compare their roots as if they were byte-identical.

The SQL proposals have not been parsed or executed against a development database in this workflow. They are not yet safe to apply. Required next validation includes CLI-generated migration history, development database execution, pgTAP tests for tenant isolation/replay/concurrency/append-only behavior, function-owner and grants review, and independent cryptographic verification.

## Security hardening pass — 2026-12-12
- Signer JWK enrollment now restricts keys to public ECDSA P-256 material, validates 43-character base64url coordinates and rejects unknown/private fields.
- SQL key fingerprint now uses the exact compact JSON property order used by `canonicalPublicJwk()` in `ks-p-authorization.ts` (`crv,kty,x,y`), avoiding JSONB whitespace/property-order drift.
- Signature storage now requires the standard Base64 encoding of a 64-byte P-256 ECDSA signature. This is format validation only, not cryptographic verification.
- Authorization envelope validation now checks safe owner/approval IDs, evidence reference format, timestamp shape, allowed technique values, unique scope entries, no included/excluded overlap and duration bounds.
- Authorization registration, evidence append and case-bundle reads reject suspended tenants.
- Evidence events validate the observed timestamp and evidence reference, and idempotent replay is bound to the original actor and observed timestamp.
- Adapter tests cover valid public P-256 JWKs, private/non-P-256 JWK rejection and malformed signature rejection.

These SQL changes remain proposals for production deployment, but they have now been parsed and executed in an ephemeral PostgreSQL 16 CI database. The trusted Edge Function performs ECDSA P-256 verification; the service-role-only finalization RPC checks the verifier receipt and its tenant, authorization, envelope and signature-digest bindings. No production migration has been applied.

A read-only query against the connected PostgreSQL project also confirmed that the strict JWK JSON-type checks accept a WebCrypto-shaped public P-256 JWK and reject a string-valued `ext` and numeric coordinate. The SQL-computed fingerprint for a fixed test key matched the SHA-256 of the TypeScript canonical JSON representation. This validates the helper expressions only; it does not execute the proposed schema or RPC functions.

The TypeScript signer now exports `fingerprintPhantomAuthorizationPublicKey()` as the single canonical key-ID helper. Signing and verification both use it, and a fixed-vector unit test asserts the same fingerprint returned by the read-only PostgreSQL expression check.

## Trusted authorization verification flow
- Added an authenticated RPC to retrieve an active tenant-trusted public signer key.
- The `ks-p-api` Edge Function now verifies the signed authorization with `verifySignedPhantomAuthorization()` before storing it.
- After successful verification, a server-only finalization RPC marks the record `verified`. That RPC is executable only by `service_role`, rechecks tenant/key status, authorization expiry/revocation, signature digest and receipt bindings.
- The API supports legacy `SUPABASE_SERVICE_ROLE_KEY` and the current `SUPABASE_SECRET_KEYS` JSON environment. For a new secret key it sends the value only in `apikey`, never as a Bearer JWT. User-scoped operations continue to use the caller's JWT and a publishable/anon key.
- If the trusted server secret or the database RPCs are unavailable, activation fails closed and the authorization remains unverified. No secret was added or changed in the project.

This verifier path is implemented in source but not end-to-end operational until the SQL migration is reviewed/applied, `ksi_api` is explicitly exposed, and the Edge Function is deployed with its normal server-side environment.

### Verification retry and key compatibility
The authorization registration endpoint is idempotent across retries: if the database already returns the same authorization as verified, the API returns that verified record instead of attempting a second state transition. If the prior attempt stopped after insertion, the record remains pending and the same request can safely retry verification. User-scoped database calls use the caller JWT; the only privileged operation uses a server-only secret/service-role credential to call the restricted finalization RPC. The adapter itself never accepts or stores that credential.


## Persistent response approvals and detection ledger — 2026-12-12

The SQL proposal and server adapter now include:

- `ks_p_request_response_approval`: creates an immutable approval snapshot only when its referenced authorization is verified, active, unrevoked and explicitly includes the exact asset.
- `ks_p_decide_response_approval`: allows an active owner/admin/approver to approve or reject; the requester cannot approve their own request.
- `ks_p_expire_response_approvals`: service-role-only bounded expiry operation; expired approvals do not need a human approver.
- `ks_p_append_detection_event`: persists a normalized detection only against an active verified authorization and an exact in-scope asset. It binds rule ID/version, severity, confidence, timestamp, actor and event digest; replay is idempotent.
- Case bundles now return authorization, evidence, response-approval and detection-event records.
- Evidence and detection ledgers are append-only for ordinary service-role operations. Authenticated clients have no direct table privileges.

The Edge Function API and TypeScript persistence adapter expose authenticated approval request/decision and detection-ingestion actions. They continue to use the caller's JWT for user-scoped RPCs; privileged finalization/expiry operations remain server-only.

### CI database smoke tests

The isolated PostgreSQL CI job now executes the schema and all 12 RPCs, then verifies:
- tenant creation creates the owner membership atomically;
- cross-tenant case access and case creation are denied;
- evidence append and replay preserve one event/hash;
- public P-256 signer enrollment, pending authorization, verifier-receipt binding and server-only finalization;
- detection ingestion is denied while authorization is pending, succeeds after verification, and is idempotent;
- response approval is denied for pending authorization, requester self-approval is rejected, a second approver can decide, and a privileged expiry pass marks stale requests expired;
- case bundles expose current evidence, detection and approval state;
- every RPC is `SECURITY DEFINER`, owned by the migration role, pins an empty `search_path`, and cannot be executed by `anon`.

The smoke test uses a synthetic signature and a disposable database only to validate database state transitions and grants. It does not test ECDSA cryptography; that is covered by the Edge Function's verification path and its source tests.

### Still blocked on production/runtime gates

No Supabase migration, RPC, schema exposure, secret, bucket or Edge Function was deployed. No actual lab worker, container provisioner, network namespace, egress enforcement, runtime isolation attestation, DAST/API/mobile/network scanner or response executor exists yet. The CI database proves SQL structure and policy behavior in isolation, not production readiness or safe execution.
