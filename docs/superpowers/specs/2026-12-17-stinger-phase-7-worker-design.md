# STINGER Phase 7 — Worker Provisioning and Controlled Activation Design

**Date:** 2026-12-17  
**Status:** Proposed for owner approval  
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

### A. Render Background Worker — recommended target

Run the existing Node 22 daemon as a private background worker. It matches the current long-running polling implementation and can poll at the configured five-second interval, handle graceful shutdown, and use the existing lease-aware RPC and Edge Function protocol.

Trade-off: a continuously running service may incur recurring charges. No service should be created until the exact plan and price are shown and the owner explicitly approves the cost.

### B. GitHub Actions scheduled one-shot poller — zero/new-infrastructure fallback

Use the existing `run-once.mjs` runner and the five-minute scheduled workflow. It can process tasks while the UI is closed without a continuously running host.

Trade-off: execution is periodic, not continuous; GitHub scheduling is best-effort and the job is bounded. It is suitable as a low-cost interim path or smoke test, not equivalent to the intended always-on worker.

### C. Supabase scheduled invocation

Use a scheduled database/Edge Function invocation to trigger bounded processing.

Trade-off: this requires a separate scheduled orchestration path and careful handling of function runtime limits, concurrency, and secrets. The current repository already has a Node worker and one-shot runner, so this is not the simplest first implementation.

## Recommended architecture

Use **A as the target production runtime**, with **B retained as a disabled-by-default fallback/testing option**. Do not activate both simultaneously; concurrency is guarded at the task/lease layer, but dual pollers increase operational noise and complicate diagnosis.

## Activation sequence

1. **7.1 — Reconcile prerequisites:** audit Phase 6 branch, migration ledger, production schema, Edge Function source/version, worker code, workflow, and CI. Identify exact reviewed commit and deployment bundle.
2. **7.2 — Prepare database and function release:** review the missing `ksi_agent_memories` migration and the complete Command Center dependency bundle. Apply migration and deploy only after explicit approval for each production change.
3. **7.3 — Prepare runtime:** finalize health/diagnostics, bounded shutdown, concurrency, and operational runbook. Validate locally/CI with synthetic credentials.
4. **7.4 — Provision Render worker:** create a private background worker only after displaying the selected plan and recurring price and receiving explicit cost approval. Configure secrets directly in the provider dashboard/secret store; never ask the owner to paste them into chat.
5. **7.5 — Controlled activation:** verify worker health with async gate still disabled; only then request explicit approval to set `STINGER_ASYNC_WORKER_ENABLED=true`.
6. **7.6 — End-to-end tests:** process a low-risk, explicitly approved task; verify durable state transitions and evidence.
7. **7.7 — Failure/recovery tests:** simulate shutdown, lost responses, lease expiry, provider uncertainty, and duplicate scheduling; verify no unsafe replay.
8. **7.8 — Final audit and operational acceptance:** inspect logs, security, cost, recovery, and task evidence; record residual risks.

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
