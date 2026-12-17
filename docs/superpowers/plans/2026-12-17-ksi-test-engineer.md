# KSI Test Engineer Implementation Plan

> **For agentic workers:** Follow this plan task-by-task. Use TDD and verify each task before proceeding.

**Goal:** Build the KNIA Test Engineer so it can produce bounded, structured test plans and accept execution results only from a trusted KS-BT evidence verifier.

**Architecture:** Keep the agent identity and model reasoning in `native-intelligence.ts`. Put deterministic plan parsing and evidence validation in `test-engineer-tools.ts`. The agent may request an isolated run through an injected server-side KS-BT adapter; it cannot provide shell commands, select arbitrary images, or claim success from model text.

**Tech Stack:** Deno TypeScript, existing KNIA engines and memory, existing KS-BT isolated runner contracts.

**Spec:** Approved STINGER Phase 6 plan, substep 6.5; `docs/KS-BT-ISOLATED-RUNNER-CONTRACT-2026-12-11.md`.

## Global Constraints

- Work only on `ksi/master-reconstruction-2026-12-13`; never modify `main`.
- No deploy, merge, secrets, paid model calls, production migration or worker provisioning.
- Model output is untrusted and may describe tests, never execute shell commands.
- Execution requires a trusted injected KS-BT adapter and successful attestation verification.
- No console-derived summary (`attested: false`) may be promoted to trusted evidence.
- No arbitrary command, image, network access or host path may come from model output.
- The agent must not modify repositories or approve its own results.

## Review Focus

- Malformed or oversized model JSON must fail closed.
- Duplicate IDs, unsupported categories, extra fields and credential-shaped values must be rejected.
- A test run against another repository or SHA must be rejected.
- Zero-test or inconsistent success summaries must be rejected.
- Missing, malformed or invalid evidence signatures must never be treated as passed.
- Runner errors must not trigger silent retries or paid model replays.

## Tasks

### Task 1: Deterministic test-plan and evidence contracts

**Files:**
- Create: `supabase/functions/command-center/test-engineer-tools.ts`
- Test: `supabase/functions/command-center/test-engineer-tools.deno.test.ts`

- [x] Define bounded test-plan schema.
- [x] Reject arbitrary commands and unsafe fields.
- [x] Require immutable repository/SHA identity and signed evidence metadata.
- [x] Run the deterministic test-plan and evidence validation in CI.

### Task 2: Activate the native Test Engineer safely

**Files:**
- Modify: `supabase/functions/command-center/native-intelligence.ts`
- Test: `supabase/functions/command-center/native-intelligence.deno.test.ts`

- [x] Enable the agent's read/test tool contract.
- [x] Add structured test-plan prompting and parsing.
- [x] Add optional repository file reading at an immutable ref.
- [x] Add explicit execution request path through trusted KS-BT adapter.
- [x] Require the injected attestation verifier before returning trusted execution results.
- [x] Ensure planning remains possible without an executor but never claims tests ran.

### Task 3: CI, documentation and full audit

**Files:**
- Modify: `.github/workflows/ksi-pr-validation.yml`
- Modify: `docs/KS-BT-ISOLATED-RUNNER-CONTRACT-2026-12-11.md`

- [x] Type-check and run all new Deno tests.
- [x] Run existing KS-BT sandbox and specialist tests.
- [x] Audit related sandbox and runner contracts for trust boundaries.
- [x] Record infrastructure gaps: no provisioned isolated worker, evidence store or production signing-key verifier.
- [x] Keep operational end-to-end execution blocked until those dependencies are actually available.


## Verified state at 2026-12-17

- Native agent planning and result validation are implemented and covered by automated tests.
- Test Engineer can inspect selected repository files read-only at a supplied ref.
- Test execution is gated by an explicit orchestrator flag, exact commit SHA and injected KS-BT runner plus attestation verifier.
- Invalid plans, unsafe paths, credentials, mismatched SHA, inconsistent/zero-test results, unsafe evidence references and invalid signatures fail closed.
- KS-BT sandbox no longer labels a zero-exit or console-only test run as `passed`; it reports `completed_unattested` unless an actual command/test failure is detected.
- The sandbox binds each command's phase to its fixed allowlisted command profile.
- CI evidence: run `49956153752` (details recorded in the stage 6.5 handoff). Deno KNIA/test-tool tests and the existing KS-BT sandbox suite passed.
- **Not operational end-to-end:** no live KS-BT worker, artifact store or production signing-key verifier is provisioned. The injected adapter contract is ready for integration, but no real isolated execution is claimed. Wiring to the STINGER orchestration path belongs to 6.6; provisioning and trust infrastructure require their separately authorized work.
