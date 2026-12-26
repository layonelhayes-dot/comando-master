# STINGER Phase 7.4 — Production Release Preparation (No Activation)

**Date:** 2026-12-18  
**Status:** Preparation in progress; production changes are not authorized.  
**Project:** `yhesbpspjprmeuehxwyp` (`comando-master`)  
**Working branch:** `ksi/stinger-phase-7-worker-activation`  
**Target function:** `command-center`

## 1. Scope and safety boundary

This work package prepares the database migration and matching Edge Function release for review. It does not apply the migration, deploy the function, read or change secrets, enable worker gates, or run production tasks.

## 2. Fresh production inventory

Read-only inspection on 2026-12-18 established:

- Supabase project status: `ACTIVE_HEALTHY`; PostgreSQL 17.12.
- Production migration ledger ends at `20261215183108_ksi_operational_events`.
- Production does not contain migration `202612160001_ksi_native_agent_memory`.
- Production public schema does not contain `ksi_agent_memories`.
- Production Edge Function `command-center` is active at version 164, with JWT verification enabled and 25 deployed source files.
- The deployed version does not contain the Phase 6 KNIA imports/modules. The Phase 6 branch contains the integration, but its runtime bundle must be assembled and audited as one complete dependency closure before deployment.
- Existing production worker primitives and operational event tables remain present.
- Existing Supabase warning: leaked-password protection is disabled. This is pre-existing and outside this release package; it was not changed.

## 3. Migration review — `202612160001_ksi_native_agent_memory`

Reviewed source file:
`supabase/migrations/202612160001_ksi_native_agent_memory.sql`

Intended objects:
- `public.ksi_agent_memories`: UUID primary key, owner UUID FK to `auth.users`, project and agent namespace constraints, bounded memory content, timestamp.
- Scope index on `(user_id, project, agent_id, created_at desc)`.
- RLS enabled.
- Table privileges revoked from `PUBLIC`, `anon`, and `authenticated`; only `service_role` receives SELECT/INSERT/DELETE.
- `public.ksi_save_agent_memory(uuid,text,text,text)`: SECURITY INVOKER function with empty search_path, explicit scope/content validation, transaction-scoped advisory lock, insert, and retention of at most eight rows per user/project/agent.
- Function EXECUTE revoked from `PUBLIC`, `anon`, and `authenticated`; granted only to `service_role`.

### Review observations

1. The migration's privilege model is intentionally server-only. The service-role key must never be exposed to browser or mobile clients.
2. RLS is enabled with no user-facing policies; direct client access is denied by privilege revocation. The trusted server role is the only intended caller.
3. The RPC is SECURITY INVOKER, not SECURITY DEFINER. This avoids an unnecessary privilege escalation path.
4. The advisory lock serializes retention operations for the same user/project/agent scope.
5. The retention query is bounded to eight records, but its tie-break ordering is `created_at desc, id desc`; this is deterministic.
6. SQL-side credential filtering and application-side `containsPotentialCredential` filtering are separate defenses. Neither should be treated as perfect secret detection.
7. The migration references `auth.users` and uses `gen_random_uuid()`, already consistent with the project's existing Supabase/Postgres environment.

No production DDL was executed. A disposable database validation is still required as part of the release gate before any production migration approval.

## 4. Edge Function release inventory

Production currently serves version 164 with 25 deployed files. Phase 6 KNIA code introduces imports and runtime dependencies absent from that deployed inventory, including at minimum:

- `native-intelligence.ts`
- `native-intelligence-engines.ts`
- `native-agent-orchestration.ts`
- `native-agent-security.ts`
- `agent-memory.ts`
- `programmer-tools.ts`
- `test-engineer-tools.ts`
- Any additional direct/transitive imports required by these modules and their tests/configuration.

The exact deployment payload must be generated from the reviewed Phase 6 branch commit `d81f02769d0af826574bf95bdb36a57fe836bc2d`, not copied from the current production function. It must include the complete transitive import closure, preserve existing production behavior, and be checked for path correctness and missing files. Test files should not be deployed unless required by runtime imports (normally they are not).

The preserved production v164 function has `verify_jwt=true`. The candidate branch moves Command Center to `verify_jwt=false` because modern Supabase secret API keys are not JWTs and must be sent only in `apikey`. This is safe only because the handler explicitly verifies the worker API key plus independent worker secret, and verifies user JWTs with `auth.getUser` before user-scoped actions. The rollback package preserves the v164 `verify_jwt=true` configuration separately. This candidate-only authentication change requires Deno tests, isolated bundle validation, and a full review before any production approval.

## 5. Required pre-deployment validation

Before requesting production approval:

- [ ] Reconcile all 25 production files against the reviewed branch runtime files.
- [ ] Produce an explicit manifest of every deployable file and its source commit/blob SHA.
- [ ] Trace every static and dynamic import from `index.ts`; prove every runtime dependency is included.
- [ ] Confirm `agent-memory.ts` calls the RPC with the exact parameter names and expected return/error contract.
- [ ] Confirm the coordinator writes separate Programmer/Test Engineer memories and fails closed if persistence fails.
- [ ] Confirm KNIA enablement and cost-consent gates remain off by default.
- [ ] Confirm worker async gate and worker-secret checks remain independent and fail closed.
- [ ] Confirm candidate `verify_jwt=false` is paired with complete handler-level authentication for every non-OPTIONS request; confirm worker API key and independent secret checks, user JWT verification with `auth.getUser`, CORS behavior, request limits, redaction, and task lease fencing. Keep the v164 rollback config at `verify_jwt=true`.
- [ ] Run Deno tests and type-check on the exact release commit.
- [ ] Run the migration against a disposable database, verify table/index/function/grants/RLS, exercise save/load/retention/isolation/credential rejection, and run Supabase security/performance issues/advisors.
- [ ] Prepare a rollback package: prior function version/source manifest and a database rollback decision. Do not automatically drop agent-memory data after deployment; rollback should disable the new code path first and preserve evidence/data.
- [ ] Record exact deployment order and health checks.

## 6. Deployment order proposal (not authorization)

1. Obtain explicit approval to apply the reviewed memory migration to production.
2. Apply migration and verify table, function, grants, RLS, and a safe service-role-only smoke test.
3. Obtain separate explicit approval to deploy the reviewed Edge Function bundle.
4. Deploy the complete reviewed `command-center` bundle with JWT verification enabled.
5. Verify health and non-mutating function behavior while KNIA/async gates remain disabled.
6. Only later, after credential readiness and separate approval, consider activating the worker.

The database migration and Edge Function deployment are separate production changes and require separate approvals.

## 7. Current verdict

**7.4 is not complete yet.** The production baseline and migration have been inspected and the release risks identified. The remaining work is the complete runtime dependency manifest, exact-source audit, disposable database validation, and tested rollback/health-check procedure.

No production change was made. No credentials or secret values were accessed. No worker was activated. No live model request was made.


## 8. Follow-up audit — 2026-12-19

### SQL-side credential filter hardening

A comparison of the migration's SQL validation with the KNIA application detector found that the application layer recognized additional credential families that the database RPC did not independently reject. The database-side filter was expanded to cover, among others:

- GitHub fine-grained tokens (`github_pat_`) and classic GitHub token prefixes.
- AWS access-key identifiers (`AKIA` / `ASIA`) and credential assignment names.
- NVIDIA API tokens (`nvapi-`).
- Google API keys (`AIza`), bearer tokens, Supabase secret/publishable keys, Vercel/Render tokens, Stripe-style live/test keys, and webhook secrets.
- Generic `client_secret`, `private_key`, and related credential assignments.

This is defense in depth, not a guarantee of perfect secret detection. The application-side detector remains required.

The isolated database workflow was expanded with synthetic fixtures for GitHub, AWS, NVIDIA, bearer, client-secret, Supabase, and Vercel patterns. The fixtures contain no real credentials.

### Release bundle inventory progress

- The reviewed branch contains 30 non-test TypeScript files under `supabase/functions/command-center/`.
- The branch `index.ts` additionally imports shared source files under `src/lib/`, including `secret-redaction.ts`, `specialists/ks-s.ts`, and the newly introduced `specialists/multi-ai-teams.ts`.
- Production version 164 currently includes the first two shared source files but not the new `multi-ai-teams.ts` module or the seven new KNIA modules in the function directory.
- This is an inventory checkpoint, not the final deploy manifest. The full transitive import closure, exact source/blob SHAs, and any runtime configuration files still need a final machine-checked reconciliation.

### Validation evidence and limitations

- PR validation run `50408579939` passed all three jobs on the pre-hardening head `9349ed0266748424c261dad9a023cbf25d1fb1df`.
- The SQL filter and isolated workflow test changes were committed afterward (`141b63a2f3f27dccf861f6e5288509747e022fd0` and `9906022ae84a06184d6c5fea032434f9515ef447`).
- Current-head validation run `50551649576` is executing against source commit `7bb9f61dba444736fc5cb6e3b19fdb571c2c42ed`: the STINGER Deno/type-check job has passed; web tests/build and Android APK verification were still running at the latest check.
- Isolated Supabase workflow run `50551649522` failed before database startup: `supabase/setup-cli@v1` could not resolve `version: latest` because the GitHub API rate limit was exceeded. The migration itself did not run. The cleanup step also emitted a secondary `supabase: command not found` because the CLI was never installed.
- Corrected the workflow in commit `4220e9e2f0e6c640aff6d19e5577b2e443a3e5a3`: pinned Supabase CLI to `2.67.1` (the version already used by the controlled deployment workflow) and guarded cleanup so it skips safely when the CLI is absent.
- New isolated validation run `50551821337` and PR validation run `50551821303` were created for the workflow correction and were pending at the latest check; no database test result is available yet.
- Security scan `50551649589` passed. On the pre-workflow-fix validation run `50551649576`, the STINGER Deno/type-check and web tests/build jobs passed; the Android APK compile remained in progress at the latest check.
- A candidate runtime inventory with 30 function-directory TypeScript files and three shared `src/lib/` dependencies is recorded in `docs/STINGER-PHASE-7.4-COMMAND-CENTER-MANIFEST.md`. This is not yet the final dependency-closure approval; import tracing and source/blob SHA reconciliation remain required.
- No production DDL, Edge Function deployment, secret access/change, worker activation, paid model call, or production task execution occurred.

### Updated remaining 7.4 work

- [ ] Obtain successful isolated Supabase workflow evidence for the latest migration and fixtures.
- [ ] Run current-head Deno tests, type-check, full PR CI, and security scan after the hardening changes.
- [x] Record the candidate runtime file inventory and source/blob SHAs in `docs/STINGER-PHASE-7.4-COMMAND-CENTER-MANIFEST.md`.
- [ ] Complete the transitive import-closure audit and confirm every candidate file is required.
- [ ] Complete a rollback package and non-mutating post-deploy health-check procedure.

**Status remains: 7.4 in progress, not complete.**


## 9. Follow-up audit — 2026-12-19 (latest reconciliation)

### Validation results superseding the pending status above

- Isolated Supabase database run `50551821337` completed successfully on the corrected CLI setup. It rebuilt the disposable database from repository migrations, verified STINGER schema/RLS/RPC grants, exercised agent-memory persistence, eight-record retention, user/project/agent isolation, credential rejection fixtures (GitHub, AWS, NVIDIA, bearer, client-secret, Supabase, Vercel), path-traversal rejection, and six worker contract tests. No production database was used.
- PR validation run `50551862045` completed successfully on source commit `66a931a6d8d35caee7e59972007a90d164f9ec99`: STINGER Deno type-check, web tests/production build, and standalone KS-C Android compile all passed.
- Security scan `50551858403` completed successfully on the same source commit.
- The migration RPC's explicit credential pre-check was then aligned with the table CHECK constraint in commit `26c9889270635a516cfd6516e0b83553818e52db`. This removes validation drift: credential families rejected by the table are now also rejected explicitly by the RPC before insertion.
- Security scan `50554116291` passed for that hardening commit. The repeat isolated database, PR validation, and Android build runs were still in progress when this note was prepared; their final results are a release gate and must be checked before closing 7.4.

### Rollback source preservation

- Captured the exact currently deployed `command-center` v164 source returned by Supabase in `docs/rollback/command-center-v164-source.json`.
- Verified the saved JSON parses, contains 25 unique source files with contents, and records `verify_jwt=true`.
- A static scan found no matches for common literal credential formats. This is not a replacement for a full secret scanner.
- Added `docs/rollback/COMMAND-CENTER-V164-ROLLBACK.md` with the recovery sequence and the non-destructive database rollback policy.
- The snapshot and procedure are recovery preparation only. Restoration has not been executed or production-tested.

### Current production state, read-only confirmed

- Supabase project remains `ACTIVE_HEALTHY`, PostgreSQL 17.12.
- Production migration ledger still ends at `20261215183108_ksi_operational_events`; `202612160001_ksi_native_agent_memory` remains unapplied and `public.ksi_agent_memories` remains absent.
- Production `command-center` remains active at version 164 with `verify_jwt=true`.
- No production migration, Edge Function deployment, secret access/change, worker activation, or production task execution occurred.

### Advisor review

- Security advisor still reports the pre-existing leaked-password protection warning. It was not changed in this release preparation.
- The RLS-without-policy INFO findings concern existing server-restricted tables; the intended memory table has no direct client grants and is designed for the trusted server role only.
- Performance advisor reports unused-index INFO findings on the existing early-stage schema. No indexes were removed because production usage is still limited and this release does not require index cleanup.

### Remaining 7.4 gates

- [ ] Confirm the latest repeat isolated DB, PR validation, and Android build runs pass after the RPC credential-filter alignment.
- [ ] Complete a machine-checked transitive runtime import closure and reconcile the exact deployable file set against v164.
- [ ] Validate the rollback materialization/redeployment procedure without touching production.
- [ ] Finalize the non-mutating health-check checklist and exact release sequence.

**Status remains: 7.4 in progress. Production remains untouched.**


## 10. Follow-up audit — 2026-12-19 (dependency and CI reconciliation)

### Current CI evidence

The following completed runs were re-opened and their job/step results inspected:

- PR validation `50554205436`: all three jobs succeeded. The STINGER Deno job passed helper tests, KNIA orchestration and persistence tests, engine adapter tests, type-checks, and `deno check` for Command Center. The web job passed dependency audit, lint, automated tests, worker/KS-BT/KS-C contracts, and production build. The standalone KS-C Android compile and APK verification job passed.
- Security scan `50554201565`: full-history Gitleaks job succeeded.
- Isolated database validation `50554116305`: disposable Supabase stack started, migrations rebuilt the database, schema/RLS/RPC permissions passed, agent-memory persistence/retention/isolation/credential rejection passed, and worker contract tests passed.
- Android build `50554116312`: debug APK and AAB were built; package/launch metadata and artifact provenance verification passed.

These are CI validations of the PR source. They do not constitute production deployment, production migration, live worker activation, or real-device acceptance testing.

### Static runtime import-closure reconciliation

The candidate manifest was compared against the source blobs on the working branch. The entrypoint `supabase/functions/command-center/index.ts` has 30 import declarations: 27 function-local modules and three shared `src/lib/` modules. The two additional function-local modules not imported directly by the entrypoint are reached transitively through KNIA modules:

- `native-agent-security.ts`, imported by `native-intelligence.ts`, `native-agent-orchestration.ts`, `programmer-tools.ts`, and `test-engineer-tools.ts`.
- `test-engineer-tools.ts`, imported by `native-intelligence.ts` and `native-agent-orchestration.ts`.

Other transitive local edges include `agent-memory.ts` and `native-agent-orchestration.ts` to `native-intelligence.ts`, `native-intelligence-engines.ts` to `native-intelligence.ts` and `nemotron-provider.ts`, `task-orchestration.ts` to `http-guards.ts`, and `multi-ai-collaboration.ts` to `src/lib/specialists/multi-ai-teams.ts`.

The reconciled runtime set is 30 TypeScript files under `supabase/functions/command-center/` plus the three shared source files under `src/lib/`. Every listed source path was fetched from the working branch and its blob SHA matched the manifest. The entrypoint has no dynamic `import()` calls or `import.meta` resource references. External runtime imports at the entrypoint are `npm:@supabase/supabase-js@2` and `npm:fflate@0.8.2`; the file-processing helper also uses the pinned `fflate@0.8.2` import. No additional static local dependency path was found in the inspected runtime modules.

**Important remaining packaging gate:** this is a source-level import-closure audit plus Deno CI type-check, not yet proof that the pinned Supabase CLI 2.67.1 deploy bundler packages imports outside `supabase/functions/` from `src/lib/` exactly as intended. Before release approval, run a non-production local function-serve/bundle validation using the pinned CLI and verify the resulting function starts and resolves all three shared files. Do not use production deploy as a test.

### Rollback procedure validation status

The v164 JSON snapshot remains structurally validated (25 unique files, file contents present, `verify_jwt=true`, recorded source checksum). The written procedure is still not technically exercised end-to-end: no isolated reconstruction plus CLI bundle/restore test has been completed. The snapshot is preserved, but the recovery package must not yet be called a tested rollback.

### Remaining 7.4 gates

- [x] Reconcile the candidate static import graph and all 33 source-file blob SHAs against the manifest.
- [x] Reconcile successful repeat PR, security, isolated-database, and Android CI results.
- [ ] Run pinned Supabase CLI 2.67.1 local serve/bundle validation for the exact candidate, including the three imports from `src/lib/`.
- [ ] Reconstruct the v164 snapshot in an isolated workspace and validate the rollback bundle without connecting to production.
- [ ] Complete a final exact-file comparison of the candidate runtime set against all 25 v164 deployed files and record the diff.
- [ ] Finalize the non-mutating post-deploy health-check checklist and release sequence.

**Status remains: 7.4 in progress. No production changes are authorized or performed by this preparation.**


## 11. Follow-up audit — 2026-12-19 (candidate versus production v164)

The candidate manifest and preserved v164 JSON snapshot were parsed and compared by exact repository-relative path:

- Candidate runtime inventory: **33 files** (30 under the function directory + 3 shared source files).
- Production v164 snapshot: **25 files**.
- Exact path overlap: **25 files**.
- Candidate-only paths: **8 files**.
- Production-only paths: **0 files**.

The eight candidate-only files are exactly the KNIA additions and their new shared team contract:

- `supabase/functions/command-center/agent-memory.ts`
- `supabase/functions/command-center/native-agent-orchestration.ts`
- `supabase/functions/command-center/native-agent-security.ts`
- `supabase/functions/command-center/native-intelligence-engines.ts`
- `supabase/functions/command-center/native-intelligence.ts`
- `supabase/functions/command-center/programmer-tools.ts`
- `supabase/functions/command-center/test-engineer-tools.ts`
- `src/lib/specialists/multi-ai-teams.ts`

All 25 v164 paths remain represented in the candidate inventory; no deployed baseline path is silently omitted. The eight new paths correspond to the Phase 6 KNIA runtime integration and the shared collaboration-team contract. This is a path-level reconciliation, not a behavioral equivalence proof; the CI tests and Deno checks provide the separate code-level evidence.

The v164 snapshot path validation also confirms 25 unique file entries and `verify_jwt=true`. No candidate-versus-baseline path mismatch was found.

### Updated remaining gates

- [x] Complete source-level static import-closure reconciliation and source SHA matching.
- [x] Compare the exact candidate file path set against the 25-file v164 snapshot (25 shared, 8 candidate-only, 0 production-only).
- [x] Reconcile the successful PR, security, isolated database, and Android CI runs.
- [ ] Validate Supabase CLI 2.67.1 local serve/bundle behavior for the three shared imports outside `supabase/functions/`.
- [ ] Reconstruct the v164 snapshot in an isolated workspace and validate the rollback bundle without connecting to production.
- [ ] Finalize the non-mutating post-deploy health-check checklist and release sequence.

**Status remains: 7.4 in progress. No production migration, deploy, secret access/change, or worker activation has occurred.**


## 12. Follow-up audit — 2026-12-19 (v164 rollback snapshot integrity)

The preserved rollback JSON was parsed and checked without writing files or connecting to production:

- Version `164`, `verify_jwt=true`, 25 unique paths, all 25 contents present.
- Every path is under the approved function/shared-source roots; no absolute or traversal paths.
- The entrypoint exists.
- All 25 files are reachable from the entrypoint through the captured relative static imports; no unresolved local static imports and no unreachable snapshot files.
- The snapshot contains 280,206 UTF-8 characters of source.
- The scan for the checked common literal token/private-key patterns returned no matching file. This remains a limited static scan, not a complete secret-detection guarantee.
- The recorded Supabase source checksum remains `7dd574f08854983ffe42f405d9ae75346a9d780037eef63182d1f2944a40cddf`.

This closes the snapshot's structural and static import-integrity checks. It does **not** recreate the files on disk, invoke Supabase CLI, or prove a restored v164 deployment bundle. Therefore rollback is structurally validated, but not yet an end-to-end tested recovery.

### Current 7.4 blockers

1. Non-production Supabase CLI 2.67.1 local serve/bundle validation of the candidate, especially the three shared imports under `src/lib/`.
2. Isolated reconstruction of the v164 snapshot and verification that the pinned CLI can bundle it with the original JWT setting retained.
3. Final release/health checklist and fresh CI evidence for the final reviewed branch head.

No production mutation was made during these checks.


## 13. Final non-production packaging and recovery validation — 2026-12-19

The pinned Supabase CLI 2.67.1 workflow completed successfully on commit `3b936f04620fa7b045dda902f2e5845a02a0b23d`:

- Workflow run `50555345360`, **success**.
- Candidate bundle job `155993409824`, **success**: isolated Supabase stack started, the candidate `command-center` function loaded, and its CORS preflight returned HTTP 200. The isolated stack was stopped successfully.
- v164 recovery job `155993409604`, **success**: all 25 snapshot files were reconstructed in a temporary workspace, the isolated Supabase stack started, the restored v164 function loaded, and its CORS preflight returned HTTP 200. The isolated stack was stopped successfully.
- PR validation run `50555345323`, **success**.
- Security scan run `50555345322`, **success**.

This is the first end-to-end local reconstruction and load test of the saved v164 source snapshot, and the first pinned-CLI local load test of the candidate. It does not perform a production deploy, live migration, real user request, worker execution, or physical Android acceptance test.

### Prepared post-deploy health and release sequence

If a later, separately authorized release is approved, use this sequence:

1. Record the currently deployed Edge Function version, source checksum, `verify_jwt` setting, and applied migration ledger before changing anything.
2. Confirm the approved candidate commit and its green PR/security/database/bundle checks; verify no unexpected source drift.
3. Confirm required secrets by presence/configuration only. Never print, export, or copy secret values into logs or repository files.
4. Apply only the explicitly approved database migration, then verify migration ledger, schema, RLS policies, grants, and RPC execution boundaries.
5. Deploy only the approved `command-center` candidate with `verify_jwt=true`; do not activate either worker gate as part of deployment.
6. Verify deployed function version and JWT setting; inspect logs for startup/import errors and unexpected exceptions.
7. Run authenticated, non-destructive smoke checks for CORS, request validation, authentication rejection, task status, and safe error handling. Do not enqueue a real engineering task as a smoke test.
8. Verify worker gates remain disabled, no task was claimed, no paid provider was called, and no unintended secrets or configuration changed.
9. Compare operational event/log evidence with the pre-deploy baseline and record the final function version, migration IDs, commit SHA, and test evidence.
10. If a health gate fails, stop further rollout. Restore the captured v164 source only through the separately approved recovery procedure; do not automatically reverse or delete database state.

### Final 7.4 technical-preparation checklist

- [x] Complete source-level transitive import inventory and source SHA reconciliation.
- [x] Compare candidate paths with the v164 production snapshot (25 shared, 8 candidate-only, 0 production-only).
- [x] Validate candidate function load using pinned Supabase CLI 2.67.1 in an isolated stack.
- [x] Reconstruct all 25 v164 files and validate the restored function load using pinned Supabase CLI 2.67.1 in an isolated stack.
- [x] Verify both isolated stacks shut down successfully.
- [x] Reconcile successful PR validation, security scan, isolated database, Android, candidate bundle, and v164 recovery runs.
- [x] Prepare non-mutating post-deploy health checks and failure/stop conditions.
- [x] Preserve production v164 snapshot and rollback instructions.

**Phase 7.4 technical preparation: COMPLETE.** This means the release candidate and recovery source have passed the documented non-production preparation gates. It is not production homologation or deployment approval. Production migration, Edge Function deployment, secret changes, worker provisioning/activation, task execution, PR merge, and changes to `main` remain unperformed and require their own explicit approvals.
