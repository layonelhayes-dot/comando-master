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
12. Return build status, source SHA, artifact hash, logs and errors to STINGER.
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

## Owner configuration required before deployment

Set the Edge Function secret KSI_OWNER_USER_ID to the immutable UUID of the owner's Supabase Auth user (not an email address). Obtain the UUID from Supabase Dashboard → Authentication → Users, then configure it through the Lovable-managed secrets workflow. The function intentionally returns HTTP 503 when the secret is missing and HTTP 403 for any other account. The owner must also have an approved ksi_members record. Do not place the UUID in frontend code, commits, or chat.

## Current evidence baseline
- GitHub Actions run 47742916264 passed web tests/build, STINGER Edge Function type-check, and KS-C Android template build.
- This does not prove live provider credentials, Supabase task/memory/chat schema, external Capacitor builds, iOS/Windows builds or physical-device installation.
- The connected Supabase project does not yet contain the task, memory or per-repository chat tables; schema activation is blocked on the Lovable-managed workflow.
