# KSI / STINGER / KS-C — Master Engineering Backlog

This is the persistent execution register. It records remaining work, acceptance evidence and dependencies. An item is not complete merely because code or a test exists.

## Operating rules
- Work only on feature branches and pull requests. Never modify main or merge without explicit authorization.
- No production deployment, direct Supabase migration, paid infrastructure, or external credential creation/rotation without specific authorization.
- Supabase schema changes must use the Lovable-managed workflow in AGENTS.md.
- STINGER is foreground-only by current product decision; KSI must remain open during a run. A hosted continuous worker is deferred.
- Report completion only with reproducible implementation and test/integration evidence.

## P0 — Critical blockers
1. Fix public.rls_auto_enable() privileges and audit function ownership/search_path.
2. Audit all public-schema grants and RLS policies; add cross-user and anonymous negative tests.
3. Activate durable STINGER task tables through Lovable.
4. Activate per-project technical-memory schema through Lovable.
5. Activate shared per-repository chat schema through Lovable.
6. Enforce owner-only authorization on every backend action.
7. Persist granular checkpoints for planning, reading, generation, validation, commit and PR stages.
8. Resume interrupted work from validated checkpoints without unsafe replay.
9. Make GitHub commits, PRs and KS-C builds idempotent.
10. Implement transactional/versioned chat synchronization.
11. Complete KSI → STINGER → GitHub → KS-C → artifact → evidence loop.
12. [PARTIAL] KS-C now publishes a normalized result artifact on success/failure with source SHA, stage conclusions, run URL and APK hash when available; STINGER ingestion, task binding, log retrieval/redaction and repair/rebuild loop remain open.
13. Test task concurrency, cancellation, timeouts, retries, lease loss and recovery.

## P1 — Intelligence, security and reliability
14. Persistent technical memory per repository, used during planning.
15. Enforce mode routing: Conversar=Gemini, Analisar=ChatGPT, Criar=Gemini review + ChatGPT synthesis.
16. Keep visible active agents consistent with actual backend provider calls.
17. Preserve independent model reviews and provenance.
18. Consolidate disagreements, risks and recommendations before execution approval.
19. Live authenticated validation of every provider and model contract.
20. Live DIABLO validation and repeatable evaluation.
21. Expand Security Guard to static analysis, dependency audits, secrets and configuration checks.
22. Apply explicit severity-based blocking for critical/high security findings.
23. Harden browser SSRF, DNS rebinding, redirects and reserved IP handling.
24. Harden archives against decompression bombs, traversal, symlinks and malformed content.
25. Central capability/permission registry for all tools.
26. Dynamic plugin runtime with signed manifests, lifecycle, sandbox, versioning and permissions.
27. Credential vault audit, scopes, rotation, revocation and zero-secret logging.
28. Central AI Gateway with quotas, budgets, fallback and token/cost telemetry.
29. Propagate cancellation to model, GitHub, browser and build operations.
30. Regression tests for concurrency and duplicate side effects.
31. Host-enforced native bridge permissions.

## P2 — Engineering capabilities
32. Advanced engineering planner with dependencies, risks, tests and rollback.
33. Pre-change impact analysis and dependency mapping.
34. Bounded code-editing engine with patch review and validation.
35. Automatic CI diagnosis, repair and verified rerun.
36. Independent code review before PR readiness.
37. DIABLO benchmark for quality, latency and token use.
38. Grounded visual understanding of interfaces and errors.
39. Persist generated media with hashes, project history and retention.
40. Video generation/processing adapter and artifact lifecycle.
41. Expand file formats and adversarial file tests.
42. Advanced browser workflows with external-effect confirmation.
43. Normalize GitHub, Supabase, Vercel and Render integration contracts.
44. Symbol-aware repository understanding.
45. Searchable technical decision records linked to tasks and PRs.

## P3 — KSI Core
46. Complete KSI Core module boundaries and runtime contracts.
47. Transactional SQLite offline queue with deduplication and crash recovery.
48. Secure local storage and sensitive-data lifecycle.
49. Versioned contracts among KSI, STINGER, KS-C and backend.
50. Central observability: structured logs, metrics, traces and correlation IDs.
51. End-to-end task tracing from request to artifact.
52. Per-provider cost/performance telemetry and budget alerts.
53. Device capability and permission management.
54. Signed application updates and integrity checks.
55. Distribution, version pinning and rollback.

## P4 — KS-C platforms
56. Build a real external Capacitor Android fixture from immutable Git SHA.
57. Android release signing and AAB generation with secrets isolated from untrusted scripts.
58. iOS macOS/Xcode workflow, signing and IPA.
59. Windows reproducible package and installer.
60. Tauri/Electron adapter and desktop lifecycle.
61. Native plugin compatibility matrix.
62. Document and enforce logical vs OS-level isolation boundaries.
63. Install and validate on physical Android/iOS/Windows devices.
64. Interrupted update and rollback recovery tests.

## P5 — Quality and finish
65. Modularize src/routes/index.tsx without behavior regressions.
66. Modularize Command Center actions, providers, orchestration and security.
67. Reduce duplication and standardize shared contracts.
68. Full frontend type-check without hiding unrelated debt.
69. Frozen lockfile-based dependency installation in CI.
70. Expand unit and integration coverage.
71. Full ecosystem end-to-end suite with fault injection.
72. Improve task-panel state, retry, cancellation and evidence UX.
73. Keep architecture, setup and limitations documentation synchronized.
74. Document threat model, capabilities, approvals and residual risks.
75. Final regression, performance and security audit with measured completion per component.

## Current evidence baseline
- GitHub Actions run 47742916264 passed web tests/build, STINGER Edge Function type-check, and KS-C Android template build.
- This does not prove live provider credentials, Supabase task/memory/chat schema, external Capacitor builds, iOS/Windows builds or physical-device installation.
- The connected Supabase project does not yet contain the task, memory or per-repository chat tables; schema activation is blocked on the Lovable-managed workflow.


## Lovable-managed schema handoff

Schema changes are intentionally blocked from STINGER-generated patches. The exact activation plan and owner-only RLS requirements are recorded in docs/LOVABLE-SCHEMA-ACTIVATION.md. Do not edit or apply SQL migrations directly from the engineering agent.


## Status snapshot — commit 2914e49 and subsequent strict-mode change

- **Implemented in code:** fixed mode routing; backend no longer calls Gemini in Analisar; Criar requires a successful non-empty Gemini review before ChatGPT synthesis; owner UUID gate on authenticated actions and internal task execution; high/critical Security Guard blocking; reserved browser hostname blocking; STINGER cannot read, create or edit Lovable-managed migration directories.
- **Automated validation:** commit 2914e494 passed all three CI jobs (web tests/build, Edge Function type-check and Android standalone template build). The strict Gemini requirement in the next commit requires a fresh CI run.
- **Partial:** task checkpoints resume commit/PR publication but not all pre-commit stages; browser hostname checks do not replace network egress isolation; Android template build is not a real external-project build; task/chat memory integration remains blocked on schema.
- **External blockers:** Lovable schema activation and owner-only RLS; KSI_OWNER_USER_ID secret and owner role assignment; live provider credentials/model validation; real Capacitor project and physical devices; Apple signing and Windows packaging.


## Update — KS-C evidence producer

- Added `report-build-result` to `.github/workflows/ks-c-project-build.yml`. For manually dispatched Android builds, it runs with `always()` after source preparation/build and publishes `ks-c-build-result.json`, including failures and skipped stages.
- Added `docs/KS-C-BUILD-RESULT-CONTRACT.md` describing producer guarantees and the authenticated STINGER consumer requirements.
- **Partial only:** no STINGER ingestion endpoint, durable task evidence persistence, log retrieval/redaction, repair proposal or automatic rebuild is implemented yet. Those depend on backend work and Lovable-managed task schema activation.
