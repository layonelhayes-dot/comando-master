# STINGER Phase 7 — Worker Provisioning and Controlled Activation Design

**Date:** 2026-12-17  
**Status:** Approved interim approach: GitHub Actions scheduled one-shot runner. Production activation is not authorized.  
**Base:** Phase 6 validation branch `ksi/stinger-phase-6-8-integration-validation` at `d81f02769d0af826574bf95bdb36a57fe836bc2d`  
**Working branch:** `ksi/stinger-phase-7-worker-activation`

## Intent

Make STINGER able to claim and process persisted tasks while the KSI interface is closed, with durable queue semantics, lease fencing, heartbeat/checkpoints, safe shutdown, no automatic replay after uncertain external effects, and auditable outcomes.

## Current verified state

- Supabase project `yhesbpspjprmeuehxwyp` is `ACTIVE_HEALTHY`.
- Production has `stinger_tasks`, `ksi_operation_approvals`, and `ksi_operational_events`; the Phase 6 migration `202612160001_ksi_native_agent_memory` is not in the production migration ledger and `ksi_agent_memories` is absent from the public schema.
- Production `command-center` Edge Function is active at version 164. It does not yet contain the KNIA integration from the Phase 6 branch.
- The repository already has a continuous Node worker at `stinger-worker/worker.mjs`, a bounded one-shot runner at `stinger-worker/run-once.mjs`, and a scheduled GitHub Actions poller at `.github/workflows/stinger-queue-worker.yml`.
- The GitHub Actions poller is disabled by default, scheduled every five minutes, and is not a continuous process.
- The connected Render workspace currently has no services. A Render background worker would need to be provisioned and may incur recurring compute charges.
- No production migration, deployment, secret change, service creation, or worker activation has been performed in this phase.

## Goals

1. Reconcile the Phase 6 code and database prerequisites before enabling KNIA memory.
2. Select and prepare a runtime for the existing continuous worker.
3. Configure the least-privilege server-side credentials and independent worker secret without exposing their values in chat, Git, browser code, or logs.
4. Deploy a Command Center version compatible with the worker protocol and the reviewed Phase 6 code.
5. Keep asynchronous processing disabled until the worker is healthy and verified.
6. Run controlled end-to-end tests covering claim, heartbeat/lease, execution, checkpoint, completion, interruption, uncertain outcomes, and recovery.
7. Produce a final security and operational audit before declaring the worker operational.

## Non-goals

- No merge to `main` without separate approval.
- No unreviewed production deploy.
- No enabling paid model inference without separate approval.
- No KS-BT durable queue/artifact-store build in this phase.
- No automatic replay of uncertain external operations.
- No exposing service-role keys or worker shared secrets in browser/APK/repository/logs.

## Approaches considered

### A. GitHub Actions scheduled one-shot poller — approved interim runtime

Use the existing `run-once.mjs` runner and the five-minute scheduled workflow. It can process tasks while the KSI interface is closed without creating a continuously running paid service.

Trade-offs: schedule timing is best-effort, each run is bounded by GitHub Actions limits, and this is periodic processing rather than a continuously available daemon. To fit the five-minute job timeout safely, each invocation is limited to one user/task candidate.

### B. Render Background Worker — deferred

The existing Node daemon can run as a private background worker and poll continuously, but this introduces recurring infrastructure cost. Reconsider only after measuring the free interim approach and presenting exact current pricing for approval.

### C. Supabase scheduled invocation — deferred

A scheduled database/Edge Function invocation would require a separate orchestration path and additional runtime/concurrency review. The repository already has a one-shot Node runner, so this is not the simplest first implementation.

## Approved architecture

Use **GitHub Actions scheduled one-shot polling** as the interim runtime. Keep the workflow disabled by default behind the repository variable `STINGER_WORKER_ENABLED`. Keep the Supabase async execution gate independently disabled. Never enable both gates without separate explicit approval. Render remains a future option, not part of this activation.

## Activation sequence

1. **7.1 — Reconcile prerequisites:** audit Phase 6 branch, migration ledger, production schema, Edge Function source/version, worker code, workflow, and CI. Identify exact reviewed commit and deployment bundle.
2. **7.2 — Prepare database and function release:** review the missing `ksi_agent_memories` migration and the complete Command Center dependency bundle. Apply migration and deploy only after explicit approval for each production change.
3. **7.3 — Validate the inactive workflow:** verify schedule, concurrency, permissions, timeout, secret references and disabled-by-default gate. Run static/contract CI only.
4. **7.4 — Prepare database and Edge Function release:** review the missing agent-memory migration and the complete Command Center dependency bundle. Document exact deployment and rollback steps; do not apply/deploy yet.
5. **7.5 — Prepare credentials:** document GitHub encrypted secrets and Supabase Edge Function secret placement. Never paste or commit values.
6. **7.6 — Controlled activation:** after separate approval, apply required migration(s), deploy the reviewed Edge Function, configure secrets and verify health. Request separate approval before enabling either activation gate.
7. **7.7 — End-to-end and recovery tests:** after activation approval, process a low-risk task while KSI is closed; verify state transitions, audit evidence, duplicate protection, timeout and recovery.
8. **7.8 — Final audit and operational acceptance:** inspect logs, security, scheduling cadence, recovery, and evidence; record residual risks.

## Approval boundaries

The user has authorized starting Phase 7 and preparing its design/plan. This does not authorize:
- applying the missing production database migration;
- deploying or replacing the production Edge Function;
- creating Render services or accepting recurring charges;
- creating, retrieving, rotating, or changing secrets;
- enabling the async worker gate;
- enabling paid model calls;
- merging any PR or changing `main`.

Each boundary will be presented with its exact target, effect, and cost where applicable before execution.

## Acceptance criteria

- Worker is running in the approved runtime and authenticates with server-only credentials.
- Worker can process a task with the KSI interface closed.
- Task claim, lease fencing, heartbeat, checkpoints, finalization, and event evidence are verified against the target production schema.
- No duplicate or unsafe replay occurs after uncertain outcomes or interruption.
- KNIA memory works only after the matching migration and Edge Function version are deployed.
- Async gate remains disabled until the worker is healthy; activation is separately approved.
- Logs are sanitized and operational failures are observable.
- Full code/configuration audit and end-to-end evidence are documented.


## Errata — authoritative Phase 7 sequence (2026-12-18)

The activation sequence above contained an outdated duplicate label for 7.2. It is superseded by the approved detailed implementation plan and its progress log. The authoritative work packages are:

1. 7.1 — Read-only reconciliation and release inventory (complete).
2. 7.2 — Harden the free one-shot runner (complete for branch implementation, audit, and CI).
3. 7.3 — Validate the inactive workflow (complete for static review only; no dispatch).
4. 7.4 — Prepare production database and Edge Function release; no production changes.
5. 7.5 — Prepare credential placement/readiness; no secret values accessed or changed.
6. 7.6 — Controlled activation, requiring separate explicit approval.
7. 7.7 — Controlled end-to-end and recovery tests, requiring activation approval.
8. 7.8 — Final audit and operational acceptance.

As of this errata, the workflow remains disabled, the Phase 6 memory migration remains unapplied in production, and the production Command Center remains at version 164. No production task processing has been tested. This design and its static verification do not claim production operation.

## Superseding worker contract — 2026-12-26

This section supersedes the earlier credential and activation assumptions in this initial design.

1. Before any queue read or claim, the worker must call the authenticated Command Center action worker-ready. If the server gate is disabled or either credential is invalid, the cycle stops without queue access.
2. The GitHub Actions scheduler gate and Supabase server gate remain independent. Enable the server gate first, then the scheduler gate. Disable the scheduler first, wait for active runs and tasks to finish, then disable the server gate. The preflight is not atomic with a later claim, so do not disable the server gate while an invocation may be between those steps.
3. Prefer a modern Supabase secret API key (sb_secret_) supplied from GitHub Actions as SUPABASE_SECRET_KEY. Legacy service_role JWT remains supported during migration. Send the key only in the apikey header; never use it as Authorization: Bearer.
4. The candidate Command Center uses verify_jwt=false because it authenticates worker requests in the handler using the API key and independent STINGER_WORKER_SECRET, and validates user JWTs through auth.getUser. The preserved production v164 rollback config remains verify_jwt=true.
5. A shape-only credential workflow does not prove that the GitHub key matches SUPABASE_SECRET_KEYS.default in the deployed Edge Function, and it does not prove that the worker secret matches on both sides. Those checks require a later approved, non-executing connectivity verification.
6. No production deploy, migration, secret change, gate activation, queue claim or task execution is authorized by this design.
