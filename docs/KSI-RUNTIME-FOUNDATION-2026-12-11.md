# KSI Runtime Foundation — 2026-12-11

## Scope

This change introduces a safe in-process dispatch boundary for deterministic specialist operations. It is a foundation, not the persistent distributed runtime or background worker described in the ecosystem roadmap.

## Implemented

- Central operation allowlist by specialist and operation.
- Operation-level permission checks instead of requiring every permission listed on a specialist descriptor.
- Explicit rejection of unknown operations and development-only components.
- Request correlation IDs.
- Metadata-only execution events (component, operation, outcome, timestamp, duration, error code).
- Optional event callback so a future persistent event store can consume sanitized metadata.
- Tests for permission denial, read-only treasury analysis, disabled KS-DB/KS-F, unknown operations and telemetry redaction.

## Safety boundaries

The runtime delegates only to `invokeSpecialistLocalOperation`. It does not run shell commands, access the network, read/write files, connect to databases, execute payments, deploy applications, or mutate Git repositories. KS-DB and KS-F remain disabled.

Events are emitted to the optional callback but are **not persisted by this change**. A durable event store, queue, worker process, lease recovery, cancellation, idempotency across restarts and distributed coordination remain future work.

## Integration status

The existing local specialist dispatcher remains available. The new runtime is exported from the specialist module index, but the main STINGER HTTP execution path is not yet routed through it. That integration requires a separate server-side authorization design and tests; this change does not claim it is complete.
