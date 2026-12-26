# STINGER Phase 7.4 — Command Center v164 rollback package

**Status:** Source snapshot preserved; restoration procedure documented but not executed or production-tested.
**Captured:** 2026-12-19
**Project:** `yhesbpspjprmeuehxwyp`
**Function:** `command-center`

## Preserved production baseline

The exact deployed function source returned by Supabase was captured in:

- `docs/rollback/command-center-v164-source.json`
- `docs/rollback/command-center-v164-config.toml` (preserves the v164 `verify_jwt=true` setting)
- Function version: `164`
- `verify_jwt`: `true`
- Runtime files: `25`
- Bundle checksum reported by Supabase (`ezbr_sha256`): `7dd574f08854983ffe42f405d9ae75346a9d780037eef63182d1f2944a40cddf`

The snapshot contains the exact file names and contents returned by Supabase. A static scan for common literal credential formats found no matches. This scan is not a substitute for a full secret scanner.

## Function rollback procedure

If a separately approved Phase 7.4 deployment causes a regression:

1. Keep `STINGER_NATIVE_AGENTS_ENABLED`, `STINGER_NATIVE_AGENTS_COST_APPROVED`, and `STINGER_ASYNC_WORKER_ENABLED` unset or false. Keep the GitHub repository variable `STINGER_WORKER_ENABLED` disabled.
2. Retrieve `command-center-v164-source.json` from this branch.
3. Recreate each entry in its `files` array at its exact repository-relative `name` path. Reject any path outside `supabase/functions/command-center/` and the explicitly captured `src/lib/` paths.
4. Restore the preserved v164 config from `command-center-v164-config.toml`, then use the pinned Supabase CLI version from the validated release workflow (2.67.1) to redeploy `command-center` to project `yhesbpspjprmeuehxwyp`. Do not pass a flag that disables JWT verification.
5. Verify that the function is active, `verify_jwt=true`, and the deployed version is the new rollback deployment. Perform only the approved non-mutating health checks.

This procedure has not been executed. It requires a separate explicit production-deployment approval. The Supabase Dashboard editor does not provide version control or a rollback button; source restoration and redeployment must be performed from the preserved files.

## Database rollback policy

The proposed `202612160001_ksi_native_agent_memory` migration is additive. If it is applied and the Edge Function deployment must be rolled back:

- Do not automatically drop `public.ksi_agent_memories` or its RPC.
- Keep the KNIA feature and cost-consent gates disabled so the new code path remains dormant.
- Restore the function source independently.
- Preserve any memory rows and operational evidence until they can be reviewed. Dropping the table is a separate destructive decision and requires explicit approval.

## Release health checks

After a separately approved migration and deployment, verify:

- Migration ledger contains `202612160001_ksi_native_agent_memory`.
- Table, index, RPC, RLS, and grants match the reviewed migration.
- `command-center` is active and JWT verification remains enabled.
- KNIA enablement and cost-consent gates remain disabled during initial smoke checks.
- Async worker gate and GitHub Actions worker variable remain disabled.
- No agent model request or queue dispatch occurs during non-mutating smoke checks.
- Function logs contain no new runtime/import/authentication errors.
- Existing STINGER behavior remains healthy.

## Safety boundary

This package is a recovery preparation artifact only. It does not authorize or perform a production migration, Edge Function deployment, secret change, gate activation, worker activation, or production task execution.
