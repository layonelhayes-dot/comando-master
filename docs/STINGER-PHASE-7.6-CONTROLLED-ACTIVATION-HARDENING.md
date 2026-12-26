# STINGER Phase 7.6: Controlled activation hardening

**Status:** Branch-only implementation; production remains disabled.

## Changes

- Added a fail-closed server-side check: the private worker endpoint accepts processing only when STINGER_ASYNC_WORKER_ENABLED is exactly true.
- Added an authenticated `worker-ready` preflight. Every worker cycle must pass this server-side gate before it reads the queue or claims a task.
- Kept the GitHub Actions repository variable STINGER_WORKER_ENABLED as an independent scheduler gate. Both controls must be enabled separately.
- Increased the scheduled one-shot workflow timeout from five to ten minutes. The queue cycle still claims at most one task per invocation; the Command Center request retains its bounded 240-second timeout.
- Added SIGTERM/SIGINT handling to the one-shot process. Once a task has been claimed, the runner allows that bounded dispatch to finish instead of exiting immediately; no automatic replay is introduced.
- Added a Node test for the fail-closed gate and wired it with the one-shot tests into the bundle-validation workflow.

## Operational limits

- Turning off the GitHub repository variable prevents future scheduled dispatches; it does not cancel a workflow already running.
- Safe enable order: enable the Supabase server gate first, verify readiness, then enable the GitHub scheduler variable.
- Safe disable order: disable the GitHub scheduler variable first, wait for active Actions runs and claimed tasks to finish, then disable the Supabase server gate.
- The preflight is checked before queue reads/claims, but it is not an atomic transaction with the later claim. Do not switch off the server gate while an invocation may be between preflight and claim.
- Turning off the Supabase environment gate does not forcibly terminate a task already executing inside an Edge Function isolate.
- If the runner loses its response, the runner does not retry the task. The existing lease and review-required recovery path remains authoritative.
- A ten-minute workflow timeout provides margin around the bounded request, but does not prove end-to-end execution or recovery in production.

## Explicitly not performed

- No GitHub repository variable or secret was read or changed.
- No Supabase secret or environment variable was read or changed.
- No production migration or Edge Function deployment was performed.
- No queue task was claimed or executed.
- No PR was merged; main was not changed.
- Both activation gates remain under the owner's separate control.

## Required verification before activation

1. CI must pass the worker readiness, gate and one-shot tests, including proof that a disabled server gate causes zero queue reads/claims.
2. The candidate Edge Function bundle must load in isolated Supabase and the preserved rollback bundle must remain loadable.
3. Confirm production environment contains STINGER_ASYNC_WORKER_ENABLED=false or is unset before any release.
4. Review the enable/disable order, deployment target and rollback procedure.
5. Obtain separate explicit approval before changing either activation gate, deploying the candidate, or running a production task.
