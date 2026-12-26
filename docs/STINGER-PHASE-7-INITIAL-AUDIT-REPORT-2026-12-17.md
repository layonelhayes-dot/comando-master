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


## Final branch audit — 2026-12-18

### 7.2 — One-shot runner: audited and complete (branch scope)

Reviewed the complete changed implementation files and their contracts:
- `stinger-worker/worker.mjs`: configuration validation, HTTPS requirement, bounded candidate limit (1–50), queue and expired-lease scans, deduplication, claim normalization, lease claim RPC, dispatch boundary, timeout behavior, and daemon default behavior.
- `stinger-worker/run-once.mjs`: one-shot entry point delegates with a hard limit of one; it does not start a daemon loop and does not retry an uncertain dispatch.
- `stinger-worker/run-once.test.mjs`: validates configuration rejection before network access, normal empty scan, and one-candidate/one-claim/one-dispatch behavior even when the fake queue returns more than one row.
- Related workflow contract and CI invocation were inspected. The workflow file is pre-existing on the PR base and is not a changed file in this PR.

Audit conclusions:
- The one-shot path passes a maximum candidate limit of one into both candidate scans and the shared worker cycle.
- The shared continuous worker retains its default maximum of 50; the one-shot change does not silently narrow the future daemon.
- Expired leases are scanned independently and sent through the atomic claim RPC so uncertain expired work can be marked for review rather than left indefinitely running.
- Claim payloads are normalized before dispatch; only a valid running task with UUID-shaped task, user, and lease identifiers is dispatched.
- A non-2xx dispatch fails the cycle and is not automatically replayed by the runner. The Edge Function remains responsible for task finalization.
- The one-shot executable catches errors and emits a generic sanitized failure message. No credential values are logged.
- No Critical or Important defect was found in the reviewed 7.2 diff. This is an implementer audit, not an independent external code review.

### Fresh CI evidence

GitHub Actions run `50177539383` (PR validation, commit `b62e6ea45dbf2c8676e6d72facfc9f21ab603c3d`) completed successfully. All three jobs and their steps reported success:
- STINGER Edge Function / KNIA tests and type-check.
- Web lint, dependency audit, worker contracts and one-shot tests, KS-BT contracts, KS-C specifications, and production build.
- Standalone KS-C Android template compile and APK verification.

PR #65 currently remains open, draft, unmerged, and mergeable. Its head is `b62e6ea45dbf2c8676e6d72facfc9f21ab603c3d`; base is `ksi/stinger-phase-6-8-integration-validation`. No changes were made to `main`.

### 7.3 — Inactive workflow static review

Reviewed `.github/workflows/stinger-queue-worker.yml`:
- Scheduled every five minutes and supports manual dispatch.
- Job-level gate requires `vars.STINGER_WORKER_ENABLED == 'true'`; absent/false variable prevents the job steps from running.
- Permissions are limited to `contents: read`.
- Concurrency prevents overlapping poller runs.
- Job timeout is five minutes.
- Runtime secrets are passed only through server-side GitHub Actions secrets.
- Secret presence checks print only fixed variable names and never print secret values.
- Runner invokes the one-shot entry point, not the continuous daemon.
- No repository variable or secret was changed and the workflow was not manually dispatched or activated.

Static review found no blocker for the inactive workflow preparation. The workflow's actual scheduled/manual execution remains deliberately untested because executing it with production credentials could claim real queue work.

### Residual limitations and explicit blockers

- This PR is preparation only. It does not make STINGER production-operational.
- Production `command-center` remains at version 164 and does not include the Phase 6 KNIA integration.
- Production `ksi_agent_memories` migration is still absent.
- Worker credentials and both activation gates remain unconfigured/disabled; no secret values were inspected.
- No real task was claimed, no Edge Function was deployed, no migration applied, no paid inference invoked, and no Render service provisioned.
- End-to-end processing, recovery, and execution while KSI is closed remain unverified and require separate explicit authorization.
- No physical Android device validation was performed.

### Verdict

**7.2 is complete for branch implementation, static audit, and CI validation. 7.3 is complete for inactive-workflow static review.** Neither conclusion means production activation or operational acceptance. Proceed to 7.4 release preparation only; keep all production changes and activation gates untouched.

## Superseding errata — 2026-12-26

The later Phase 7.9 consolidated work supersedes the earlier five-minute timeout and legacy-only credential assumptions recorded above.

- The scheduled one-shot runner now has a ten-minute job ceiling and dispatches at most one candidate per invocation.
- Each worker cycle performs an authenticated server readiness check before reading or claiming any queue task. A disabled server gate must stop the cycle before queue access.
- The worker supports modern Supabase secret API keys and legacy service_role JWTs. Modern secret keys are sent only in the apikey header.
- The candidate Command Center configuration uses verify_jwt=false only because its handler explicitly authenticates worker API-key-plus-secret requests and validates user JWTs with Supabase Auth. The preserved version-164 rollback config remains verify_jwt=true.
- The latest non-executing credential readiness attempt still rejects the configured GitHub API-key value as neither a recognized sb_secret_ key nor a legacy service_role JWT. No secret value was displayed or changed. A correct server secret key remains a human setup prerequisite.
- No production deployment, migration, activation gate change, queue claim, or real task execution occurred. The 7.9 report is authoritative for current verification status.
