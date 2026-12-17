# STINGER Phase 7 — Initial Audit Report

**Date:** 2026-12-17  
**Branch:** `ksi/stinger-phase-7-worker-activation`  
**Status:** Initial read-only audit complete; one-shot hardening implemented and awaiting CI. Not production-operational.

## Scope

This report covers the Phase 7 initial environment reconciliation and the first branch-only hardening change for the approved GitHub Actions interim runner. It does not claim production activation or end-to-end operation.

## Findings

### Environment and release state

- Supabase production project `yhesbpspjprmeuehxwyp` reported `ACTIVE_HEALTHY`.
- Durable task, approval, operational-event tables and lease RPC primitives exist in production.
- The Phase 6 migration `202612160001_ksi_native_agent_memory` is absent from the production migration ledger; `ksi_agent_memories` is absent from the production public schema.
- Production Edge Function `command-center` is active at version 164 and does not yet contain the Phase 6 KNIA coordinator integration.
- No Render service is provisioned in the connected workspace.
- GitHub Actions workflow `.github/workflows/stinger-queue-worker.yml` is scheduled every five minutes and can also be manually dispatched, but its job is guarded by `vars.STINGER_WORKER_ENABLED == 'true'`. It has `contents: read`, a concurrency group, and a five-minute timeout.
- The workflow references three server-side secrets: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, and `STINGER_WORKER_SECRET`. No secret values were read or changed.

### Finding 7-01 — One-shot batch was too broad for the scheduled job ceiling

The shared worker cycle could scan and sequentially process up to 50 user candidates, while the scheduled workflow has a five-minute timeout and a single Edge Function dispatch may wait up to 240 seconds. This combination could cause a scheduled invocation to be terminated during a later task in a multi-candidate batch.

**Correction implemented on the isolated Phase 7 branch:**
- Added a bounded `maxUsersPerCycle` argument to `runWorkerCycle`, validated from 1 through 50.
- Preserved the default 50-candidate behavior for the future continuous worker.
- Restricted `runWorkerOnce` to one candidate per invocation.
- Added `stinger-worker/run-once.test.mjs` coverage that verifies the one-candidate query limit and only one claim/dispatch.
- Existing no-replay behavior on uncertain dispatch outcomes remains unchanged.

**Validation status:** CI not yet run for this Phase 7 branch at the time of this report. Do not treat this correction as validated until CI passes.

## Safety controls preserved

- GitHub Actions activation variable remains unset/false; workflow remains inactive.
- Supabase `STINGER_ASYNC_WORKER_ENABLED` gate was not changed.
- No GitHub or Supabase secrets were created, read, rotated, or modified.
- No production migration was applied.
- No production Edge Function was deployed.
- No real task was claimed or executed.
- No paid model call was made.
- No Render service was created.
- No PR was merged and no change was made to `main`.

## Remaining blockers

1. Validate the Phase 7 code change through branch CI.
2. Reconcile the complete Phase 6 Edge Function dependency bundle and decide whether memory migration is mandatory before worker processing.
3. Prepare exact production migration and Edge Function deployment manifests with rollback instructions.
4. Confirm secret readiness through presence-only checks in the target secret managers, without revealing values.
5. Obtain separate approvals for every production migration, deploy, secret change, and activation gate.
6. Execute controlled end-to-end and recovery tests only after those approvals.

## Conclusion

The read-only Phase 7.1 audit is complete. The first hardening correction for the free scheduled runner is implemented but not yet CI-validated. STINGER remains non-operational in production until the approved release, credential configuration, activation gates, and real end-to-end recovery tests are completed.
