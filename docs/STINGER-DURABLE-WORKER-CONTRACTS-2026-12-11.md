# STINGER Durable Worker Contracts — 2026-12-11

## Implemented in source

- Lease duration validation (15–900 seconds).
- Bounded task step identifiers.
- Checkpoint/evidence validation with size, depth and credential checks.
- Explicit finalization states and retry delay limits.
- SQL RPC migration for atomic claim, lease heartbeat, checkpoint and finalization.
- Claiming uses row locks with `SKIP LOCKED`.
- Each claim issues a fresh UUIDv4 lease token; heartbeat, checkpoint and finalization require that token, fencing off stale workers from later attempts.
- Lease-expiry reconciliation preserves prior checkpoint/evidence and appends uncertainty metadata.
- Expired running tasks are marked as uncertain and require review; they are not automatically replayed.
- Expiry reconciliation preserves the previous checkpoint and evidence, adding lease-expiry metadata instead of overwriting the execution history.
- Checkpointed tasks are resumable only when the checkpoint explicitly contains `resumeSafe: true`.
- RPC execution is restricted to `service_role`.

## Important limitation

This is the database protocol and validation layer, not a running background worker. No external worker service, scheduler, cron, migration application, Edge Function deployment or production change was performed. The existing STINGER request path still executes synchronously. A separately provisioned worker must use the RPCs with service-role credentials held only in its server environment, and must verify idempotency before resuming external side effects.

## Operational safety

The lease API refuses to renew or finalize an expired lease. A task with uncertain external effects is marked for review rather than replayed. This intentionally favors preventing duplicate GitHub mutations over automatic retry.


## Background worker implementation — source completed, activation gated

- Added `stinger-worker/worker.mjs`: a Node poller that reads eligible queue owners with the service-role key, claims tasks through `ksi_claim_stinger_task`, and calls the authenticated internal worker route. It contains no provider or GitHub credentials.
- Added a private `worker-process` route to `command-center`. It requires the exact Supabase service-role credential in both `Authorization: Bearer` and `apikey`, plus a separate `STINGER_WORKER_SECRET` header. Each credential is compared in constant time; the worker secret alone is insufficient.
- The route verifies the active task lease/token, the consumed one-time approval, project, branch, request digest and exact head SHA before invoking the existing STINGER executor.
- A 60-second heartbeat renews a 300-second lease. Finalization is lease-fenced through `ksi_finalize_stinger_task`; uncertain execution is marked for review and is never replayed automatically.
- Added an opt-in async enqueue path gated by `STINGER_ASYNC_WORKER_ENABLED=true`. The default remains synchronous/off until the owner provisions the worker and applies the migrations.
- The KSI client polls the authenticated `task-status` endpoint after an async enqueue and maps persisted completion evidence to the existing execution result contract.
- Requests/context containing detected credential material or private keys are rejected before the one-time approval is consumed.
- Added 3 Node tests for worker configuration, claim validation and claim/dispatch behavior. They run in the PR validation workflow.

## Owner activation sequence

1. Review and approve migrations `202612110001`, `202612110002` and `202612110003`; apply them to the intended Supabase project.
2. Deploy the updated `command-center` Edge Function.
3. Set a cryptographically random `STINGER_WORKER_SECRET` (at least 32 characters) in the Edge Function secrets.
4. Provision the Render Background Worker from this repository using the settings in `stinger-worker/README.md`. Configure `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` and the exact same `STINGER_WORKER_SECRET` in Render.
5. Confirm the worker starts and polls successfully.
6. Only then set `STINGER_ASYNC_WORKER_ENABLED=true` in the Edge Function and run one low-risk, owner-approved task.

The worker service is not provisioned or deployed by this branch. The async flag remains off by default. The Edge Function deployment, migrations, secret entry and Render service can affect production or incur compute charges and are reserved for the owner phase.

## Remaining execution limits

- STINGER execution is still performed inside the authenticated Edge Function request initiated by the worker; the poller provides durable dispatch, leases and recovery classification, not an unlimited execution runtime.
- The current executor is monolithic: it does not emit intermediate progress checkpoints during repository analysis/code generation. A timed-out or lease-lost execution is classified as uncertain and requires owner review.
- Cancellation of an in-flight external operation and automatic safe replay are intentionally not enabled.


## Stage-level execution progress checkpoints

The asynchronous STINGER execution path now persists metadata-only checkpoints between major phases:

- Repository and approved SHA loaded.
- CI context loaded.
- Supplementary analysis completed.
- Relevant files selected and read.
- Patch generated and validated.
- Git blobs and commit object created.
- Isolated branch created.
- Pull Request created.

Each checkpoint preserves the original approval ID, request digest, branch and exact head SHA, adds a bounded stage/progress/timestamp, sets `resumeSafe: false`, and renews the active lease through `ksi_checkpoint_stinger_task`. If checkpoint persistence fails, execution stops and the task is treated as uncertain; it does not continue without a durable record.

These checkpoints improve visibility and lease renewal but **do not yet implement mid-operation resume**. Long-running provider calls are still protected by the heartbeat, and an expired task remains review-required rather than being replayed automatically. No prompt, file contents, generated code, provider output or credentials are included in checkpoints.

## Internal worker authentication hardening

The private route now validates both server-side credentials before parsing or processing the task: the Supabase service-role key and the independently generated worker secret. Missing or mismatched values are rejected. A Deno contract test covers valid credentials and missing/incorrect bearer, API-key and worker-secret values; the PR validation workflow runs this test and type-checks the imported module. This does not make the service-role key safe to expose: it remains restricted to the worker and Supabase server environments.
