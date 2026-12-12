# KS-P persistence architecture — implementation boundary

This directory contains a design-only schema proposal. It is deliberately not a migration and has not been applied to Supabase.

## Why this model
The current Supabase project already contains KSI operational tables, but none is a Phantom case/evidence/authorization ledger. The KS-P tables are isolated in a non-exposed `ksi_private` schema and are not mixed with STINGER's execution approval ledger.

## Tables
- cases: tenant-bound investigation lifecycle.
- trusted_signer_keys: independently provisioned public keys with rotation/revocation state.
- authorizations: signed scope envelopes, validity and revocation.
- evidence_events: append-only sequence, content hash, previous hash and idempotency.
- lab_runs: immutable image digest, network/resource policy, worker lease and cleanup state.
- response_approvals: action digest, scope snapshot, expiry and separation of requester/approver.
- detection_events: normalized signals and rule versions without raw sensitive payloads.

## Required next implementation
1. Generate a migration using the Supabase CLI in the repository's development workflow; do not paste this proposal directly into production.
2. Add transaction-safe RPCs for create case, register authorization, append evidence, fetch case bundle, request/decide response approval and claim/complete lab job.
3. In every RPC, bind case and actor to a verified tenant membership. The tenant ID must never be accepted as an authorization claim from an untrusted client.
4. Compute canonical hashes inside PostgreSQL or a trusted worker, lock the case row while assigning evidence sequence, and make idempotency unique.
5. Use private Storage for evidence blobs. Store only object keys, bounded metadata and hashes in Postgres.
6. Add tests for cross-tenant access, replay, revoked keys, concurrent append, deletion/reordering, stale timestamps, worker lease expiry, cancellation and cleanup failure.
7. Deploy only after explicit review and approval.

## Current status
The server-only TypeScript adapter is a contract for narrow RPC calls. Until the schema and RPCs are migrated and deployed, calls fail closed. No persistent write is reported as successful. No Supabase production schema or storage bucket was changed.
