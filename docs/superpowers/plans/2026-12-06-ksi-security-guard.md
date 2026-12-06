# KSI Security Guard — Implementation Plan

## Checkpoint 0 — Scope and baseline

- [x] User authorization received.
- [x] Create isolated feature branch from the current Multi-IA branch.
- [x] Inspect current secret vault and Supabase secret synchronization.
- [x] Confirm existing critical-action gate protects integration configuration.
- [ ] Record exact current CI baseline for the Multi-IA parent.
- [ ] Implement deterministic security rules and tests.
- [ ] Integrate checks into STINGER and KS-C.
- [ ] Harden secret replacement confirmation.
- [ ] Run full CI and report evidence.

## Guard implementation tasks

1. Add `security-guard.ts` with typed findings, deterministic scanning, ignore-file validation, and RLS migration heuristics.
2. Add unit tests for secret detection, false-positive handling, .env/.gitignore checks, frontend secret-key exposure, and RLS migration findings.
3. Call the guard from generated-file validation before any Git blob is created.
4. Add a release/package audit entry point that KS-C can invoke before creating an APK.
5. Extend the integration-configure flow to return a redacted preview plan and require explicit confirmation for changed existing values.
6. Add regression tests proving that credential values never appear in responses or logs and unrelated secrets are never deleted.

## Safety constraints

- No merge, no deployment, no changes to production secrets.
- Never use actual user credentials in tests or commits.
- Never auto-apply RLS migrations or permission changes.
- Keep the feature isolated in `feature/ksi-security-guard`.
