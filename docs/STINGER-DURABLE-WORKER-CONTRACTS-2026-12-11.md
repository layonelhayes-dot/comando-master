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
