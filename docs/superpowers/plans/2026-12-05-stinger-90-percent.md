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
- [x] Verify the full CI suite and Android builds.

### Task 2: Make model JSON parsing tolerant but strict
Files: create supabase/functions/command-center/model-output.ts; create src/test/stinger-model-output.test.ts; modify supabase/functions/command-center/index.ts
- [x] Test plain JSON, fenced JSON, malformed JSON, arrays/primitives, and empty model output.
- [x] Parse all STINGER planner, code-generation, repair, and KS-C specification responses through the shared helper.
- [x] Keep schema-specific validation at each call site.

### Task 3: Allow evidence-based CI repair of tests
Files: modify supabase/functions/command-center/pr-checks.ts; modify src/test/command-center-pr-checks.test.ts; modify supabase/functions/command-center/index.ts
- [x] Add tested candidate-path policy that includes source and test files but excludes generated/dependency/secret/lock files.
- [x] Permit edits to supplied test files only when they directly correspond to CI evidence.
- [x] Keep the existing prohibition on deleting tests, changing workflows, and editing unselected files.

### Task 4: Harden generated file validation
Files: create supabase/functions/command-center/generated-files.ts; create src/test/stinger-generated-files.test.ts; modify supabase/functions/command-center/index.ts
- [x] Test allowed roots, path traversal, duplicate paths, unselected edits, size limits, empty files, and credential/private-key rejection.
- [x] Reuse the validator in both initial execution and PR repair.
- [x] Preserve the current eight-file limit and existing isolated-branch / compare-before-write flow.

### Task 5: End-to-end code verification
Files: review .github/workflows/ksi-pr-validation.yml; review .github/workflows/build-android-apk.yml; review STINGER tests and command-center modules.
- [x] Run STINGER lint, full Vitest, Deno type-check, production build, and applicable Android workflows.
- [x] Inspect failed job logs and repair only evidence-backed failures.
- [x] Confirm PR #5 remains open and main is unchanged.
- [x] Record user-run tests separately: live provider credentials, real GitHub permissions/PR lifecycle, real KSI Android device, offline/online behavior, and long-running timeout/retry behavior.

## Verified result

- Validation commit: `8e91286d699c045129bbd86b840de79580fd212e`
- Vitest: 22 test files, 138 tests passed.
- STINGER targeted ESLint: passed.
- Supabase Command Center: `deno check` passed.
- Web production build: passed.
- KS-C standalone Android APK: built and package metadata verified.
- KSI Capacitor debug APK: built and package metadata verified.
- PR #5 remains open; no merge and no push to `main`.

## Final 10% — tests requiring the user's real accounts/device

1. **Provider credentials:** save OpenAI and optional Gemini credentials through KSI's private integration flow; verify chat, provider fallback/reviewer, and credential status without exposing keys in messages or logs.
2. **GitHub permissions:** connect the intended GitHub token; verify repository read, branch/commit creation, and PR creation on a test repository. Confirm the base branch remains untouched.
3. **Autonomous repair:** create a disposable PR with a known failing test; ask STINGER to inspect CI, identify the exact failing test path, repair it, and update the same PR without deleting or weakening tests.
4. **Failure handling:** test an invalid/expired provider key, a revoked GitHub token, provider timeout, and optional Gemini unavailability; verify bounded errors and safe fallback.
5. **KSI Android runtime:** install the generated KSI APK on the physical device; verify login, STINGER chat, reconnect after network loss, and return from background.
6. **Real-world permissions and load:** verify the actual GitHub token scopes and observe a longer-running generation/repair cycle. Confirm no credential is written into source, APK, or chat history.

These are not simulated by CI; they require your real provider accounts, GitHub permissions, and Android device.
### Task 7: Verify saved provider credentials without changing remote resources
Files: create supabase/functions/command-center/provider-health.ts; modify supabase/functions/command-center/index.ts; modify src/lib/ksi-integrations.ts; modify src/routes/index.tsx; modify src/test/ksi-integrations.test.ts; create docs/stinger-provider-health-checks.md
- [x] Add read-only GET health checks for OpenAI, Gemini, GitHub, Vercel, and Render.
- [x] Keep credentials in authentication headers; never place them in URLs or client responses.
- [x] Expose provider test controls in KSI integration settings.
- [x] Cover provider request construction and malformed/duplicate Supabase secrets with automated tests.
- [x] Document why Tavily is excluded from free read-only health checks (a search check consumes query usage).
- [ ] Complete Android workflows for the latest code commit and validate provider credentials with the user's real accounts.




### Task 6: Automate API credential provisioning across connected platforms
Files: supabase/functions/command-center/integration-config.ts; supabase/functions/command-center/index.ts; supabase/functions/command-center/operation-policy.ts; src/lib/ksi-integrations.ts; src/routes/index.tsx; src/test/ksi-integrations.test.ts
- [x] Map OpenAI, Gemini, GitHub, Tavily, Vercel, and Render credentials to server-side environment names.
- [x] After credential intake, offer/perform confirmed provisioning to the connected Supabase Edge Function project.
- [x] Configure selected Vercel projects and Render services through their official APIs; refresh connected targets when new keys are added.
- [x] Keep KSI control-plane GitHub tokens and Vercel/Render administrative tokens out of app runtime deployments.
- [x] Paginate Render service discovery safely and validate selected services by their direct ID endpoint.
- [x] Require explicit critical-operation confirmation; never request a deploy as part of secret provisioning.
- [x] Reconcile existing Supabase secrets safely: skip unchanged values, replace changed values only after read permission, and attempt restoration if a write fails.
- [x] Keep secret values out of client responses and logs; report names/status only.
- [ ] Complete the current CI round and perform live provider-account validation with the user's credentials.

