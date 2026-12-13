# KS-P Cyber Range — queue and worker lifecycle contract

Date: 2026-12-12  
Status: persistent database queue contract implemented; no worker process or isolated runner is deployed.

## Lab request gate

`preparePhantomLabJob` validates a declarative job request before a trusted queue accepts it. It requires:
- UUID identifiers for the job, tenant, case and persisted authorization row;
- an immutable `sha256:<digest>` image reference;
- a generated-lab asset that is explicitly included and not excluded by the authorization;
- authorization status `verified`, not revoked, structurally valid and currently active;
- a profile whose required technique is explicitly allowed by that authorization;
- a timeout no longer than the authorization's remaining duration;
- bounded CPU, memory, disk, timeout and retry limits;
- deny-all egress, no public DNS, no host networking and no allowed destinations.

The database enqueue RPC independently validates the persisted authorization row, profile/technique mapping, exact asset scope, resource limits and deny-all network policy. A successful enqueue creates a durable `queued` row in `ksi_private.ks_p_lab_runs`; it does not start a container or execute a lab payload.

## Persistent RPC operations

The private database is controlled through narrow `ksi_api` RPCs:
- `ks_p_enqueue_lab_run` — authenticated tenant member, idempotent enqueue;
- `ks_p_claim_lab_run` — service-role worker only, row-locking claim with `SKIP LOCKED`, bounded lease and attempt counter;
- `ks_p_heartbeat_lab_run` — renews only a live lease owned by the same worker and refuses to extend active execution after authorization expiry/revocation;
- `ks_p_transition_lab_run` — worker-owned, allow-listed lifecycle transitions;
- `ks_p_cancel_lab_run` — authorized tenant member can cancel queued work or request cancellation of active work;
- `ks_p_recover_expired_lab_leases` — service-role recovery moves expired active leases to `quarantined`, never automatically requeues them.

The authenticated Edge Function exposes enqueue and cancel actions. Worker-only operations are not exposed through that user API. The service-role RPCs are not executable by `anon` or `authenticated`.

## Lifecycle

Allowed states are:
- `queued`
- `leased`
- `running`
- `cancel_requested` (database representation of cancel-requested)
- `cleanup_pending`
- `retry_wait`
- `completed`
- `failed`
- `cancelled`
- `quarantined`

Safety requirements:
- A claim requires a bounded lease and the claiming worker's identity.
- Worker transitions must be bound to the current, unexpired lease owner.
- Cancellation requires an authorized requester; it does not stop or delete a running environment by itself.
- The current transition RPC accepts cleanup/isolation attestations only from the trusted service-role path. These are worker-reported attestations, not yet independently verified runtime evidence.
- Retry requires a cleanup attestation and remaining retry budget.
- Quarantined work is not automatically requeued. Supervisor-controlled recovery is not implemented.
- Expired leases are moved to quarantine, never directly back to the queue.
- Authorization expiry/revocation prevents new claims and normal lease renewal; cleanup must still be completed or the run quarantined.

## Current implementation

Implemented:
- deterministic policy functions `preparePhantomLabJob`, `evaluatePhantomLabRunTransition` and `recoverExpiredPhantomLabLease`;
- six database RPCs for persistent enqueue, claim, heartbeat, transition, cancellation and expired-lease recovery;
- narrow authenticated Edge API actions for enqueue and cancellation;
- SQL smoke coverage for idempotent enqueue, role restrictions, claim, heartbeat, cancellation, cleanup/completion attestations and quarantine recovery;
- CI checks for the queue RPC definitions and the PostgreSQL smoke test.

The SQL and RPC files remain proposals in the draft pull request. They have not been applied to the user's Supabase project.

## Not implemented

No deployed queue, worker process, heartbeat scheduler, image registry, sandbox provisioner, network namespace, egress enforcement, snapshot/restore, cleanup controller, independently verifiable runtime isolation attestation or supervisor recovery flow exists. No lab job has been enqueued in the user's Supabase project or executed. The isolated PostgreSQL CI test is a contract test, not proof of a production Supabase deployment.

Every lab request is bound to the exact persisted authorization row, tenant and case IDs. Matching only the authorization's human-readable ID or asset list is insufficient.

The request, authorization context, resource-limit object and network-policy object reject unknown fields so that a future runner cannot silently interpret unvalidated options.
