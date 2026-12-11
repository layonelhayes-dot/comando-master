# KSI Consolidation Implementation Plan

> **For agentic workers:** Execute task-by-task, test-first for production behavior, and record evidence for every completion claim.

**Goal:** Consolidate KSI, STINGER and KS-C into a secure, verifiable ecosystem in which STINGER can use the tools available inside KSI and KS-C can package compatible projects produced by STINGER.

**Architecture:** Preserve the current React/TanStack frontend, Supabase Edge Functions, GitHub integration and Capacitor/Tauri build paths. Implement incremental improvements behind existing contracts, with explicit authorization, immutable source revisions, auditable operations and independently verifiable outputs. Do not introduce the ten future specialized components in this work.

**Tech Stack:** TypeScript, React, Vitest, Supabase Edge Functions (Deno), GitHub Actions, Capacitor, Tauri, GitHub APIs.

**Spec:** Existing repository architecture plus the user-approved KSI/STINGER/KS-C consolidation direction in the conversation.

## Global Constraints

- KSI is the complete ecosystem; STINGER is the central operator that uses tools and resources available inside KSI.
- KS-C is responsible for packaging and native integration; it is not the central agent.
- Preserve owner-only access; do not reintroduce public signup or email allowlists.
- All repository changes remain on this isolated branch; do not merge into main.
- Do not expose secrets in frontend code, logs, commits, generated files or test fixtures.
- Operations that modify user projects require explicit, server-validated approval scoped to the operation.
- Use immutable commit SHAs for builds; never build from a moving branch reference alone.
- Do not deploy Supabase changes or alter account/repository visibility without the owner's separate action.
- Do not claim device, provider, signed-release or end-to-end validation without evidence.

## Review Focus

- Requests with missing, malformed or replayed approval data must be rejected server-side.
- Provider credentials with uncommon prefixes (including NVIDIA) must be redacted from every log and generated artifact.
- A build request whose branch advances after planning must still build the exact pinned commit.
- Projects with unsupported platforms, missing manifests or untrusted build scripts must fail closed with actionable diagnostics.
- A failure in one provider or optional tool must not falsely mark a task as successful or corrupt its checkpoint.

---

## Execution order

Tasks are intentionally ordered from lower to higher priority. Owner-only external actions and device-dependent validation are last.

### Task 1: Correct KSI architecture language and operator/tool visibility

**Files:**
- Modify: `src/routes/index.tsx`
- Test: relevant route/component tests under `src/test/`

**Interfaces:**
- Consumes existing provider and plugin registry.
- Produces accurate UI labels: KSI ecosystem, STINGER operator, KS-C packaging/native integration.

- [ ] Add tests that assert the UI no longer presents KSI as merely a multi-agent orchestrator and does not present providers as independent top-level agents.
- [ ] Run the targeted test and confirm the expected failure.
- [ ] Update only labels, descriptions and visual hierarchy; do not redesign unrelated UI.
- [ ] Run targeted and full frontend tests.

### Task 2: Make automated audit report coverage honestly

**Files:**
- Modify: audit workflow and audit scripts identified in the repository.
- Test: audit script tests.

**Interfaces:**
- Produces explicit states for completed, partial, skipped and failed audits.
- Zero examined files or provider quota exhaustion must never produce a successful/clean audit.

- [ ] Add tests for zero files, API quota failure, partial scan and complete scan.
- [ ] Observe expected failures.
- [ ] Implement deterministic preflight and explicit coverage metadata.
- [ ] Run tests and workflow validation.

### Task 3: Add missing NVIDIA secret redaction

**Files:**
- Modify: `supabase/functions/command-center/http-guards.ts`
- Modify: `supabase/functions/command-center/generated-files.ts`
- Test: corresponding Deno tests.

**Interfaces:**
- Existing redaction APIs remain backward compatible.
- NVIDIA `nvapi-` credentials are redacted in logs and generated output.

- [ ] Add failing tests for NVIDIA keys in logs, exceptions and generated files.
- [ ] Run tests to observe failure.
- [ ] Add the prefix to the central secret detector/redactor.
- [ ] Run Deno tests and security scan.

### Task 4: Update canonical technical documentation

**Files:**
- Modify: README and architecture/security/build documentation.
- Create: `docs/KSI-CONSOLIDATION-STATUS.md`

**Interfaces:**
- Distinguish implemented, partially implemented, planned, externally blocked and validated-on-hardware.
- Preserve current roadmap and do not describe future specialized components as implemented.

- [ ] Reconcile owner-only behavior, current provider status, native build status and known operational blockers.
- [ ] Add reproducible verification commands and evidence references.
- [ ] Check documentation against code and current workflows.

### Task 5: Strengthen STINGER observability and task progress

**Files:**
- Modify: task/execution contracts and UI progress components.
- Test: progress-state and error-state tests.

**Interfaces:**
- Every operation has a stable ID, stage, status, timestamps and structured diagnostics.
- Provider/tool failure cannot be represented as successful completion.

- [ ] Add failing tests for partial failure and interrupted operations.
- [ ] Implement consistent status mapping and user-visible progress.
- [ ] Run targeted tests and full suite.

### Task 6: Introduce extensible tool capability contracts

**Files:**
- Modify: `src/lib/stinger-plugin-registry.ts` and related backend routing.
- Create: focused capability-contract module and tests.

**Interfaces:**
- Tool metadata declares capability, availability, required permissions, input schema/version and health status.
- Existing integrations remain compatible.
- Do not create or implement future specialized components.

- [ ] Add contract tests for malformed metadata, unavailable tools and permission mismatch.
- [ ] Implement registry validation and capability-based selection.
- [ ] Run frontend, Deno and CI checks.

### Task 7: Improve operational memory and resumability

**Files:**
- Modify: existing persistence/project-session modules and Supabase schema only if required.
- Test: serialization, conflict and resume tests.

**Interfaces:**
- Stable task IDs and checkpoints; existing conversation persistence remains compatible.
- No background execution or schema deployment without a validated migration and owner action.

- [ ] Add failing tests for interrupted task recovery, stale checkpoints and sync conflicts.
- [ ] Implement local checkpoint metadata and safe resume semantics.
- [ ] Validate offline and online paths.

### Task 8: Expand multimodal tool routing

**Files:**
- Modify: provider/tool contracts, routing and UI capability indicators.
- Test: capability routing and missing-credential behavior.

**Interfaces:**
- STINGER selects tools by declared capability, not hardcoded provider assumptions.
- Audio/video capabilities are shown as unavailable until a real provider and end-to-end test exist.
- Never fabricate generation capability based solely on a registry entry.

- [ ] Add tests for image/audio/video/speech capability discovery and provider failure.
- [ ] Integrate only existing, configured provider endpoints.
- [ ] Keep unsupported capabilities explicitly unavailable.
- [ ] Run integration tests where credentials are available.

### Task 9: Add server-enforced execution approval

**Files:**
- Modify: `supabase/functions/command-center/operation-policy.ts`
- Modify: `supabase/functions/command-center/index.ts`
- Test: operation-policy and command-center authorization tests.

**Interfaces:**
- Mutating execute operations require server-validated approval scoped to action, repository, branch and planned revision.
- Read-only analysis remains unaffected.
- Approval cannot be replayed for a different operation.

- [ ] Add failing tests for absent, malformed, expired and mismatched approvals.
- [ ] Implement approval validation and audit metadata.
- [ ] Run Deno tests and CI.
- [ ] Do not deploy Edge Functions without owner approval.

### Task 10: Make provider fallback usable for engineering tasks

**Files:**
- Modify: provider routing and analysis/execute adapters.
- Test: deterministic provider fallback and schema compatibility tests.

**Interfaces:**
- Provider selection is capability-aware.
- OpenAI, Gemini and Nemotron are only enabled for tasks whose request/response contract they pass.
- A fallback failure must be explicit; no silent success.

- [ ] Add tests for primary provider timeout/quota and fallback selection.
- [ ] Implement compatible fallback for planning/code review where validated.
- [ ] Keep actual code generation disabled for providers until output schema and tests pass.
- [ ] Perform real inference only when credentials are configured by the owner.

### Task 11: Implement generic KS-C project intake and immutable builds

**Files:**
- Modify: `src/lib/ks-c/contracts.ts`, `builds.ts`, `api.ts`, `runtime.ts` and build workflows.
- Create: project inspection and source-revision validation modules with tests.

**Interfaces:**
- Build request contains repository, branch, immutable commit SHA, target platform and build profile.
- Build result contains source SHA, artifact metadata, hashes, diagnostics and status.
- Reject unsupported projects safely.

- [ ] Add tests for valid projects, missing manifests, moving branch refs, invalid SHAs and unsupported targets.
- [ ] Implement source checkout contract and immutable revision enforcement.
- [ ] Add project-type detection and platform compatibility checks.
- [ ] Wire supported targets to existing Android/iOS/Windows workflows.
- [ ] Validate artifact metadata and checksums.
- [ ] Do not run arbitrary project scripts outside isolated CI/build environments.

### Task 12: Complete scalable STINGER code execution

**Files:**
- Modify: command executor, file selection, patch application and execution limits.
- Test: multi-batch edits, rollback and path-policy tests.

**Interfaces:**
- Preserve explicit approval and repository/branch scope.
- Add bounded multi-step execution with checkpoints and atomic patch application.
- Never permit arbitrary writes outside explicit allowlisted project roots.

- [ ] Add failing tests for more files than current cap, path traversal and partial patch failure.
- [ ] Implement staged patch batches and validation after each batch.
- [ ] Support required project/configuration files through explicit path policy.
- [ ] Add rollback/checkpoint behavior.
- [ ] Run full tests and security scan.

### Task 13: Complete native adapters and release pipelines

**Files:**
- Modify: Capacitor/Tauri adapters and platform workflows.
- Test: adapter contract tests and build metadata checks.

**Interfaces:**
- KS-C exposes platform capabilities explicitly.
- Android, iOS and Windows outputs must distinguish debug, unsigned release and signed release.
- No claim of release readiness without platform signing and installation tests.

- [ ] Add Tauri adapter capability tests.
- [ ] Add release metadata and checksum verification.
- [ ] Add signing steps only when owner-provided secrets/certificates are available.
- [ ] Run unsigned builds and validate package metadata.

### Task 14: Security hardening and dependency reproducibility

**Files:**
- Modify: dependency lockfiles, workflows, security guards and documentation.
- Test: CI install reproducibility and security regression tests.

**Interfaces:**
- Clean install uses locked dependency graph.
- No temporary vulnerability exception is silently treated as a fix.
- Existing security constraints remain enforced.

- [ ] Resolve dev-only `tar` vulnerability or document a bounded accepted exception with expiry and compensating controls.
- [ ] Add wrapper lockfiles and use deterministic installs.
- [ ] Re-run runtime and development dependency audits.
- [ ] Verify secret scanning, SSRF protections and archive extraction limits.

### Task 15: Final whole-branch review and evidence ledger

**Files:**
- Create/update: `docs/KSI-CONSOLIDATION-STATUS.md`

- [ ] Review all changed files and CI evidence.
- [ ] Re-run all applicable tests and builds.
- [ ] Record unresolved issues without overstating completion.
- [ ] Leave PR open; do not merge into main.

### Task 16: Owner-dependent actions — execute last, only when credentials/device/approval are available

- [ ] Change repository visibility to private after the owner confirms account-level impact and any collaborators/automation implications.
- [ ] Rotate any credential found in historical commits.
- [ ] Configure NVIDIA and other provider keys directly in the private vault.
- [ ] Enable Supabase leaked-password protection when the plan permits and owner authorizes.
- [ ] Deploy validated Supabase migrations/functions.
- [ ] Install and test APK on physical Android hardware.
- [ ] Provide Apple signing credentials/provisioning and validate IPA installation.
- [ ] Provide Windows code-signing certificate if signed MSI is required.
- [ ] Confirm whether/when PR #5 may be merged into main.

## Completion policy

A task is complete only after its tests have been run and their output inspected. CI success is not equivalent to physical-device validation, real provider inference, signed release readiness or production deployment. Stop only for irreversible/security-sensitive/external side effects or missing owner-only credentials/device actions; list those blockers explicitly.
