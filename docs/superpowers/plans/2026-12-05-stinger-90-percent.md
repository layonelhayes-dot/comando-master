# STINGER 90% Readiness Implementation Plan

> For agentic workers: REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox syntax for tracking.

**Goal:** Raise STINGER to 90% software readiness while reserving real-account and physical-device validation for the final 10%.

**Architecture:** Keep the existing TanStack UI and Supabase Command Center Edge Function. Harden its bounded GitHub execution pipeline, model-output validation, CI repair selection, and credential safety without changing providers or app identity.

**Tech Stack:** TypeScript, React, Vitest, Supabase Edge Functions (Deno), GitHub REST API, OpenAI primary / Gemini optional fallback.

**Spec:** docs/superpowers/specs/2026-12-05-stinger-90-percent-design.md

## Global Constraints
- Work only on android/local-native-app; never push to main.
- Never merge PR #5 or any other PR.
- Keep production/destructive actions behind explicit critical confirmation.
- Never expose provider credentials to browser code, APK, model prompts, or chat history.
- Preserve KSI identity and existing Supabase/TanStack architecture.

## Review Focus
- Malformed or fenced JSON model responses must fail with a clear bounded error.
- CI failures inside test files must be eligible for repair, but tests must never be deleted or silently weakened.
- Path traversal, unselected files, oversized output, and credential-like content must be rejected.
- A concurrent branch update must cancel a generated write rather than overwrite newer work.
- Missing optional providers must not disable the primary STINGER path.

---

### Task 1: Restore the post-KS-C migration baseline
Files: src/routes/__root.tsx; src/lib/ks-c/api.ts; src/lib/ks-c/native-bridge.ts; src/lib/ks-c/bootstrap.ts; src/lib/ks-c/runtime.ts
- [x] Correct old KS-C import paths and renamed runtime symbols.
- [x] Preserve the Capacitor plugin registration string KSINative while exposing the KS-C TypeScript alias.
- [ ] Verify the full CI suite and Android builds.

### Task 2: Make model JSON parsing tolerant but strict
Files: create supabase/functions/command-center/model-output.ts; create src/test/stinger-model-output.test.ts; modify supabase/functions/command-center/index.ts
- [ ] Test plain JSON, fenced JSON, malformed JSON, arrays/primitives, and empty model output.
- [ ] Parse all STINGER planner, code-generation, repair, and KS-C specification responses through the shared helper.
- [ ] Keep schema-specific validation at each call site.

### Task 3: Allow evidence-based CI repair of tests
Files: modify supabase/functions/command-center/pr-checks.ts; modify src/test/command-center-pr-checks.test.ts; modify supabase/functions/command-center/index.ts
- [ ] Add tested candidate-path policy that includes source and test files but excludes generated/dependency/secret/lock files.
- [ ] Permit edits to supplied test files only when they directly correspond to CI evidence.
- [ ] Keep the existing prohibition on deleting tests, changing workflows, and editing unselected files.

### Task 4: Harden generated file validation
Files: create supabase/functions/command-center/generated-files.ts; create src/test/stinger-generated-files.test.ts; modify supabase/functions/command-center/index.ts
- [ ] Test allowed roots, path traversal, duplicate paths, unselected edits, size limits, empty files, and credential/private-key rejection.
- [ ] Reuse the validator in both initial execution and PR repair.
- [ ] Preserve the current eight-file limit and existing isolated-branch / compare-before-write flow.

### Task 5: End-to-end code verification
Files: review .github/workflows/ksi-pr-validation.yml; review .github/workflows/build-android-apk.yml; review STINGER tests and command-center modules.
- [ ] Run the full Vitest suite, lint, production build, and applicable Android workflows.
- [ ] Inspect failed job logs and repair only evidence-backed failures.
- [ ] Confirm PR #5 remains open and main is unchanged.
- [ ] Record user-run tests separately: live provider credentials, real GitHub permissions/PR lifecycle, real KSI Android device, offline/online behavior, and long-running timeout/retry behavior.