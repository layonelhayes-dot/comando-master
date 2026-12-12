# KS-P Cyber Range — queue and worker lifecycle contract

Date: 2026-12-12  
Status: deterministic policy contract only; no queue or worker is running.

## Lab request gate

`preparePhantomLabJob` validates a declarative job request before a future trusted queue can accept it. It requires:
- UUID identifiers for the job, tenant, case and persisted authorization row;
- an immutable `sha256:<digest>` image reference;
- a generated-lab asset that is explicitly included and not excluded by the authorization;
- authorization status `verified`, not revoked, structurally valid and currently active;
- a profile whose required technique is explicitly allowed by that authorization;
- a timeout no longer than the authorization's remaining duration;
- bounded CPU, memory, disk, timeout and retry limits;
- deny-all egress, no public DNS, no host networking and no allowed destinations.

A valid request is marked eligible for a future trusted queue, but always returns `executionEnabled=false` and `queueStatus=not-enqueued`. The isolated runner is not implemented.

## Lifecycle

Allowed states are:
- `queued`
- `leased`
- `running`
- `cancel-requested`
- `cleanup-pending`
- `retry-wait`
- `completed`
- `failed`
- `cancelled`
- `quarantined`

Safety requirements:
- A claim requires a bounded lease and the claiming worker's identity.
- Worker transitions must be bound to the current lease owner.
- Cancellation requires an authorized requester; it does not stop or delete a running environment by itself.
- Completion requires both independently verified isolation and verified cleanup.
- Retry requires verified cleanup and remaining retry budget.
- A quarantined runner can re-enter cleanup only after explicit supervisor approval.
- Expired or malformed leases go to quarantine, never directly back to the queue.

## Current implementation

Implemented as deterministic local policy functions:
- `preparePhantomLabJob`
- `evaluatePhantomLabRunTransition`
- `recoverExpiredPhantomLabLease`

Registered through the KS-P specialist dispatcher with operation-level `security:lab-plan` and `security:authorize` grants. Tests cover authorization status, exact scope, profile/technique matching, immutable image digests, resource/network constraints, lease ownership, cleanup, retries, cancellation, supervisor recovery and quarantine.

## Not implemented

No database queue RPCs, queue table mutations, worker process, lease heartbeat, image registry, sandbox provisioner, network namespace, egress enforcement, snapshot/restore, cleanup controller or runtime isolation attestation is implemented. The policy contract is not evidence that a lab can safely run. No lab job was enqueued or executed.

Every lab request is additionally bound to the exact persisted authorization row, tenant and case IDs. Matching only the authorization's human-readable ID or asset list is insufficient; all three persisted identifiers must match before the request can be considered eligible.

The request, authorization context, resource-limit object and network-policy object also reject unknown fields. This prevents future runner adapters from silently interpreting caller-supplied options that the policy layer did not validate.
