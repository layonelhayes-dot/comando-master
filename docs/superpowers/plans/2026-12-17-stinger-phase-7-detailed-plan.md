# STINGER Phase 7 — Detailed Implementation Plan

**Date:** 2026-12-17  
**Status:** Approved approach: GitHub Actions scheduled one-shot worker as a free interim runtime. Production activation remains explicitly out of scope.  
**Branch:** `ksi/stinger-phase-7-worker-activation`  
**Baseline:** Phase 6 branch `ksi/stinger-phase-6-8-integration-validation`, commit `d81f02769d0af826574bf95bdb36a57fe836bc2d`.

## Objective

Enable STINGER to process durable tasks while the KSI interface is closed, initially through a bounded GitHub Actions scheduled runner. This phase is split into preparation, production prerequisites, activation, and operational acceptance. Only preparation and isolated validation may proceed without further approval.

## Approved interim architecture

- GitHub Actions scheduled workflow, every five minutes, runs `node stinger-worker/run-once.mjs`.
- Each scheduled invocation is deliberately bounded to one user/task candidate so a long sequential batch cannot consume the five-minute workflow limit and strand later tasks.
- GitHub Actions concurrency group prevents overlapping poller runs.
- Secrets remain in GitHub Actions encrypted secrets and Supabase Edge Function secrets only.
- Supabase durable queue, lease RPCs, worker authentication and Command Center remain the source of truth.
- Render Background Worker is deferred. It may be reconsidered after the free interim runtime is measured.
- The scheduled workflow remains disabled unless the repository variable `STINGER_WORKER_ENABLED=true` is explicitly set. The Supabase async gate remains separately disabled unless explicitly enabled. Both gates must be reviewed independently.

## Verified baseline and findings

1. The repository already contains:
   - `stinger-worker/worker.mjs`: continuous polling worker and lease-aware dispatch.
   - `stinger-worker/run-once.mjs`: bounded one-shot entry point.
   - `.github/workflows/stinger-queue-worker.yml`: five-minute scheduled workflow with a disabled-by-default repository-variable gate.
   - Worker contract tests and CI invocation through `node --test stinger-worker/*.test.mjs`.
2. The scheduled workflow currently has a five-minute job timeout, while a single Command Center dispatch can wait up to 240 seconds. The worker's general scan can consider up to 50 distinct users sequentially. This is too broad for a five-minute one-shot runner and creates avoidable risk of the workflow ending during a later task. The interim runner must cap each invocation to one candidate.
3. Worker execution requires three server-side values: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, and `STINGER_WORKER_SECRET`. They must never be committed, printed, or placed in client-side KSI code.
4. Production Supabase project is healthy. The durable task/approval/event schema and RPCs exist. The Phase 6 agent-memory migration `202612160001_ksi_native_agent_memory` is not applied to production and the `ksi_agent_memories` table is absent.
5. Production `command-center` is active at version 164 and does not yet contain the reviewed Phase 6 KNIA coordinator changes.
6. No Render service exists in the connected workspace. No worker is currently provisioned.
7. No production migration, deployment, secret modification, repository variable change, or task execution was performed as part of this preparation.

## Work packages

### 7.1 — Read-only reconciliation and release inventory

- Confirm exact Phase 6 source branch/commit and PR status.
- Compare worker protocol with production SQL RPC signatures, Edge Function auth contract, task schema, and current deployed function version.
- Inventory migrations absent from production and classify whether required for basic worker processing or only KNIA memory.
- Review GitHub workflow permissions, triggers, concurrency, timeout, secret references, and activation gates.
- Produce a release manifest listing exact files/migrations/function bundle and known blockers.

**Exit:** reviewed inventory and no unresolved protocol mismatch. No production writes.

### 7.2 — Harden the free one-shot runner

- Bound each scheduled invocation to one user/task candidate.
- Preserve the continuous worker's existing larger bounded scan behavior for a future always-on runtime.
- Add tests proving the one-shot runner uses the one-candidate limit and never dispatches a second task in the same invocation.
- Keep HTTP uncertainty and lease expiry behavior fail-closed; do not automatically replay an uncertain operation.
- Ensure logs contain no credentials or request payloads.

**Exit:** Node contract tests pass and CI verifies the complete worker test suite.

### 7.3 — Validate the workflow without activating it

- Verify YAML structure, least-privilege `contents: read`, pinned major action versions, concurrency, timeout, schedule, and secret references.
- Verify missing secrets cause a sanitized failure if a manually authorized test is ever run, without exposing values.
- Keep `if: vars.STINGER_WORKER_ENABLED == 'true'` unchanged.
- Keep schedule and manual trigger unable to process tasks while the repository variable is unset/false.
- Run only static/contract CI on the branch; do not set repository variables or secrets.

**Exit:** CI passes and the workflow remains inactive.

### 7.4 — Production database and Edge Function release preparation

- Review the exact Phase 6 memory migration and all dependent code.
- Confirm whether worker-only execution can run safely without KNIA memory. If not, require migration and function deployment before enabling queue processing.
- Prepare a production migration checklist, backup/rollback plan, and function release manifest.
- No migration or function deployment until separately approved.

**Exit:** exact changes, order, rollback and verification queries are documented.

### 7.5 — Credential and workflow configuration readiness

- Define where each secret belongs and who consumes it:
  - GitHub Actions: Supabase URL, service-role key, worker shared secret.
  - Supabase Edge Function: matching worker shared secret and any required KNIA/provider settings.
- Generate secrets only in the destination secret manager or user-controlled dashboard. Never request pasted values in chat.
- Confirm service-role credential is server-only and that the worker secret is independent, high entropy, and at least 32 characters.
- Do not create, rotate, retrieve, or modify secrets in this preparation stage.

**Exit:** checklist complete; secret values remain outside source control and chat.

### 7.6 — Controlled activation (separate explicit approval required)

- Apply the approved migration(s), if required.
- Deploy the reviewed Edge Function bundle.
- Add/verify GitHub encrypted secrets and Supabase function secrets.
- Verify the worker's authentication and health with task execution still gated.
- Only after all checks, request separate approval to set the GitHub repository variable `STINGER_WORKER_ENABLED=true` and the Supabase `STINGER_ASYNC_WORKER_ENABLED=true` gate.
- Do not enable paid provider inference as part of worker activation.

**Exit:** both gates enabled only with explicit approval and a recorded change log.

### 7.7 — Controlled operational tests

After activation approval:
- Submit one low-risk test task through the approved path.
- Verify claim, lease token, heartbeat/checkpoint, finalization, and operational event evidence.
- Close the KSI interface and verify the scheduled runner processes the task.
- Verify no second execution is created on retry, duplicate schedule, HTTP timeout, or lost response.
- Confirm failed/uncertain work is marked for review and not automatically replayed.
- Measure schedule delay and task completion time.

**Exit:** end-to-end evidence recorded. No unsupported claim of continuous/instant processing; the interim cadence is periodic.

### 7.8 — Final audit and acceptance

- Audit all changed code, workflow configuration, SQL, Edge Function callers, secret boundaries, and operational logs.
- Run worker tests, full PR CI, secret scanning, dependency audit, and isolated database tests as applicable.
- Document known limitations: best-effort schedule cadence, one task candidate per run, GitHub Actions runtime ceilings, no always-on process.
- Do not declare STINGER production-operational until end-to-end processing and recovery have been observed.

**Exit:** evidence-backed acceptance report and owner approval.

## Current implementation actions authorized now

- Branch-only code changes and tests.
- Documentation, release manifests, and rollback/checklist preparation.
- CI on an isolated branch or draft PR.
- Read-only production inspection.

## Explicitly not authorized by this approval

- Merge to `main` or to the Phase 6 integration branch.
- Set `STINGER_WORKER_ENABLED` or `STINGER_ASYNC_WORKER_ENABLED`.
- Add, read, rotate, or modify production/GitHub secrets.
- Apply production migrations.
- Deploy or replace the production `command-center` Edge Function.
- Execute real queue tasks or invoke paid models.
- Create Render services or accept recurring charges.

## Phase 7 acceptance standard

STINGER is operational only after the approved runner has processed a real approved task while KSI is closed, with verified task state transitions and audit evidence, and after failure/recovery tests prove no unsafe duplicate execution. A passing build or inactive scheduled workflow is not operational acceptance.


## Progress log — 2026-12-17

### 7.1 Read-only reconciliation: complete

- Confirmed the phase 6 baseline branch and commit recorded above.
- Confirmed the production database has the durable task/approval/event primitives, while the native agent memory migration is not applied.
- Confirmed production `command-center` is still at deployed version 164 and does not include the Phase 6 KNIA code.
- Confirmed the GitHub Actions scheduled workflow is disabled by default through `vars.STINGER_WORKER_ENABLED`, has `contents: read`, a concurrency group, and a five-minute timeout.
- Confirmed the connected Render workspace has no services. Render provisioning is not part of the approved free interim approach.
- No production writes or credential changes occurred.

### 7.2 One-shot hardening: implementation prepared, validation pending

- Added a configurable per-cycle candidate limit to the worker while retaining the existing default limit for a future continuous worker.
- Changed `runWorkerOnce` to process at most one user/task candidate per scheduled invocation. This keeps a sequential batch from exceeding the five-minute GitHub Actions timeout when an individual Edge Function call may take up to 240 seconds.
- Added a contract test proving the scheduled one-shot runner requests a limit of one and dispatches at most one candidate.
- Existing uncertainty/no-replay and expired-lease tests remain in place.
- Awaiting branch CI before declaring 7.2 complete.

### Current safety state

- The scheduled workflow remains gated off.
- No GitHub repository variables or secrets were changed.
- No Supabase secrets, migrations, Edge Function deployment, or production task processing occurred.
- No PR has been merged and `main` remains untouched.


## Progress log — 2026-12-18

### 7.2 — Complete (branch implementation and validation)

- Completed a full review of the changed worker implementation, one-shot entry point, one-shot contract tests, and their worker-cycle contracts.
- Confirmed one-shot uses a hard per-cycle candidate limit of one; the continuous worker retains its default limit of 50.
- Confirmed expired leases are scanned independently and passed through the atomic claim RPC for safe uncertain-outcome reconciliation.
- Confirmed dispatch requires a normalized running task and valid task/user/lease identifiers; non-2xx dispatch is not automatically replayed.
- Confirmed one-shot errors are reported through a generic sanitized message.
- No Critical or Important defect was identified in the 7.2 diff.
- Fresh PR CI run `50177539383` passed all three jobs: STINGER Edge Function/KNIA checks, web lint/audit/tests/build including worker and KS-BT contracts plus KS-C specifications, and standalone Android template compile/APK verification.
- PR #65 remains open, draft, unmerged, and mergeable. No main-branch change.

### 7.3 — Complete (inactive workflow static review only)

- Reviewed the existing scheduled/manual workflow, disabled-by-default repository-variable gate, least-privilege permissions, concurrency, five-minute timeout, server-side secret references, fixed-string secret-presence checks, and one-shot invocation.
- No repository variable or secret was changed; workflow was not dispatched and no production queue task was claimed.
- Static review found no blocker. Runtime behavior with production credentials remains intentionally untested until separately approved.

### Current authorization boundary

Proceed with 7.4 release preparation and 7.5 credential-readiness documentation only. Production migration, Edge Function deployment, secret creation/read/rotation, repository-variable changes, async gate activation, real task execution, paid inference, Render provisioning, and PR merge remain unauthorized without separate explicit approval.

### Corrected sequence

The authoritative Phase 7 sequence is the 7.1–7.8 work-package sequence in this detailed plan. An older sequence in the initial design document that labeled 7.2 as database/function preparation was inconsistent and is superseded by the progress log and detailed plan: 7.2 is one-shot runner hardening; 7.3 is inactive workflow review; 7.4 is database and Edge Function release preparation.


## 7.4 progress — 2026-12-18

- Read-only production inventory refreshed: project ACTIVE_HEALTHY, PostgreSQL 17.12, migration ledger ends at `20261215183108_ksi_operational_events`, agent-memory migration/table absent, Command Center version 164 with 25 deployed files and JWT verification enabled.
- Reviewed the full source of `202612160001_ksi_native_agent_memory.sql`, including table constraints, index, RLS, table/function grants, SECURITY INVOKER RPC, validation, advisory lock, and eight-record retention.
- Confirmed production Command Center is not yet the KNIA-integrated Phase 6 build. A deployment must use the complete reviewed branch dependency closure, not only the changed `index.ts`.
- Supabase security issue query returned the pre-existing warning `auth_leaked_password_protection` (leaked-password protection disabled). It was not modified and is not caused by this release.
- Created `docs/STINGER-PHASE-7.4-RELEASE-PREPARATION.md` with the baseline, migration review, deployment inventory, validation checklist, and rollback/deployment order.
- No production DDL, function deployment, secrets access/change, worker activation, paid model call, or production task execution occurred.

### Remaining 7.4 work

- Build the exact runtime file manifest and transitive import closure from the reviewed Phase 6 branch.
- Reconcile all deployed version-164 files with the proposed release bundle.
- Run migration tests in an isolated/disposable database and verify grants, RLS, RPC, retention, isolation, and secret rejection.
- Validate the exact release commit's Deno test/type-check set.
- Complete rollback and post-deploy health-check instructions.
- Keep production migration and function deployment as two separately approved actions.

**Status: 7.4 preparation started, not complete.**


### 7.4 follow-up — 2026-12-19

- Compared SQL-side memory filtering with the KNIA credential detector and found missing database-side patterns for several provider/cloud token families. Expanded the migration RPC checks for GitHub, AWS, NVIDIA, Google, bearer, Supabase, Vercel/Render, Stripe-style and webhook-secret patterns, plus generic client/private-secret assignments.
- Expanded the disposable Supabase workflow with synthetic negative fixtures for those token families. No real credential values are used.
- Initial release inventory now counts 30 non-test TypeScript files under `supabase/functions/command-center/`; the entrypoint also imports three shared `src/lib/` files. Two shared files are already present in production version 164; `multi-ai-teams.ts` is a new runtime dependency. The exact transitive closure and blob-SHA manifest remain unfinished.
- PR validation run `50408579939` passed on pre-hardening head `9349ed0`. No CI or isolated-database run is yet associated with the updated head `9906022`; the new SQL and fixtures remain unverified by execution.
- Production remains untouched. No migration, Edge Function deployment, secret access/change, worker activation, or production task execution occurred.

**7.4 remains in progress.** Do not advance to 7.5 until isolated migration validation, current-head CI, the exact dependency manifest, and rollback/health-check documentation are complete.


### 7.4 isolated-validation infrastructure correction — 2026-12-19

- First isolated Supabase run `50551649522` stopped before `supabase start`: the setup action could not resolve the floating `latest` CLI version because GitHub API rate limiting was hit. The migration did not execute. The unconditional cleanup then produced a secondary missing-CLI error.
- Corrected `.github/workflows/stinger-isolated-validation.yml` in commit `4220e9e2f0e6c640aff6d19e5577b2e443a3e5a3`: pinned Supabase CLI to `2.67.1` (already used by the controlled deployment workflow) and made cleanup conditional on the CLI being installed.
- Replacement isolated workflow run `50551821337` and PR validation run `50551821303` were created but remained pending at the latest check. No SQL migration execution result is available yet.
- The prior current-head PR run `50551649576` passed STINGER Deno/type-check and web tests/build; Android APK compile was still in progress at the latest check. Security scan `50551649589` passed.

**Do not mark the database migration validated until the corrected isolated workflow completes successfully.**

## Superseding decisions — 2026-12-26

This dated plan is historical. The Phase 7.9 consolidated verification document is authoritative for the current implementation and evidence.

- The one-shot GitHub Actions job now has a ten-minute timeout and processes at most one task candidate per invocation.
- Worker cycles authenticate to the Command Center readiness endpoint before any queue read or claim. The server-side gate must be enabled before the GitHub scheduler gate; disable in reverse order, waiting for in-flight runs/tasks before disabling the server gate.
- Supabase modern secret API keys (sb_secret_) are supported and must be sent only in the apikey header; legacy service_role JWT remains a migration fallback.
- The candidate Command Center uses verify_jwt=false with explicit handler-level authentication for worker requests and user JWTs. The preserved v164 rollback configuration keeps verify_jwt=true.
- Production remains inactive. The non-executing credential check currently fails because the GitHub API-key value does not match either accepted server-key format. No value was read or changed; the owner must supply a valid Supabase secret key in GitHub Actions secrets.
- The 7.6, 7.7 and 7.8 intermediate homologations were consolidated into 7.9 by the owner's instruction. Do not use this initial sequence as the current phase gate list.
