# STINGER Phase 6.8 — Integrated Verification and Recovery

**Date:** 2026-12-17  
**Branch:** `ksi/stinger-phase-6-8-integration-validation`  
**Baseline:** `f19669689dade818213d8704e916165550ec481e` (PR #62 HEAD at phase start)  
**Scope:** Software integration tests and recovery-contract verification only.

## Goal

Prove that the existing STINGER/KNIA components cooperate correctly under deterministic test conditions, that memory and task identity remain isolated, and that uncertain outcomes are not replayed. This phase does not claim production operation.

## Constraints

- Preserve `main` and PR #62's existing branch.
- Do not merge, deploy, provision workers, alter secrets, apply production migrations, or enable provider calls.
- Do not make live OpenAI/Nemotron requests. Use deterministic fake engines.
- Do not claim KS-BT execution: its durable queue, worker, artifact store and production attestation verifier remain unprovisioned.
- Preserve both KNIA activation and cost-consent gates.
- Treat a timeout or lost provider/worker response as uncertain; never replay automatically.
- All tests must be deterministic and must not write to a real repository or production database.

## Pre-flight findings

- PR #62 is open, draft and unmerged. The phase branch was created from its exact HEAD.
- Existing 6.6/6.7 tests already cover agent order, task/repository/SHA binding, permission boundaries, credential filtering, provider uncertainty, memory adapter filtering, checkpoint validation, worker authentication and lease recovery contracts.
- The existing test suite lacked one explicit integration test that composes the real `runNativeAgent` implementation with the STINGER coordinator and verifies per-agent memory separation.
- The integration audit found that the production coordinator loaded agent memory but never called `save`; persistence was available in the adapter but not wired into the actual Programmer → Test Engineer lifecycle. The coordinator now persists bounded, credential-screened summaries in each agent's own namespace and fails closed before model invocation if the writer is unavailable.
- The worker's non-2xx response path throws immediately and does not loop within the same cycle, but this no-replay property lacked a direct regression test for an uncertain execution response.
- `.github/workflows/stinger-queue-worker.yml` is a scheduled five-minute, bounded GitHub Actions poller, not a continuous worker. It is safe-by-default behind `vars.STINGER_WORKER_ENABLED == 'true'`; it checks server secrets at runtime. It is not active merely because it exists in this branch.
- The production Edge Function and database remain outside this phase's execution environment.

## Tasks

### Task 1 — Compose real KNIA modules under deterministic engines
- [x] Add an integration test that calls the actual `runNativeAgent` implementation through `runStingerNativeAgentWorkflow`.
- [x] Persist each validated agent summary under its own agent/user/project namespace; preflight the memory writer before any provider call and fail closed on persistence failure.
- [x] Exercise Programmer → Test Engineer sequencing, repository reads at one immutable SHA, patch proposal without write, and bounded structured test-plan output.
- [x] Exercise per-agent memory isolation and explicit memory updates without a live database.
- [x] Assert the KS-BT envelope remains `prepared_not_enqueued`, `not_started`; assert the test runner and attestation verifier are never invoked.
- [x] Exercise uncertain Programmer provider outcome and prove Nemotron fallback and Test Engineer progression are both blocked.

### Task 2 — Verify worker no-replay behavior
- [x] Add a worker contract test where task claim succeeds but the Command Center response is HTTP 503.
- [x] Assert the worker dispatches exactly once and exits the cycle with an uncertain failure instead of claiming or dispatching the task again.
- [x] Keep secrets synthetic and fetch mocked.

### Task 3 — CI and integration coverage
- [x] Include the new Deno integration test in the authoritative Edge Function validation workflow.
- [x] Keep the existing web, worker, KS-BT sandbox, KS-C, type-check and security checks intact.
- [ ] Verify the branch commit's CI before acceptance. If CI cannot be triggered without publishing a PR, stop and request approval rather than creating a public PR without consent.

### Task 4 — Whole-scope audit and report
- Review every changed file and its direct callers/contracts.
- Reconcile 6.1–6.7 accepted software scope against the current integration boundary.
- Review feature gates, memory preflight, task/checkpoint identity, provider outcome uncertainty, worker authentication, worker bounded execution and KS-BT trust boundary.
- Record automated evidence, limitations, risks, deferred items and any findings.
- Do not declare 6.8 complete unless the new tests and all required CI jobs have actually passed.

## Acceptance criteria

1. The actual Programmer and Test Engineer implementations are invoked sequentially through the actual STINGER coordinator using deterministic engines.
2. Both agents retain distinct user/project/agent memory scopes.
3. Programmer proposals remain non-writing and SHA-bound.
4. Test Engineer returns a plan only; no test execution is claimed without KS-BT attestation.
5. An uncertain provider outcome prevents fallback and prevents the next agent from running.
6. Worker HTTP failure after claim does not trigger an automatic duplicate dispatch.
7. Existing lease, checkpoint, approval, idempotency and credential controls remain green.
8. All changed files and related flows are reviewed, and CI evidence is attached to the audit report.

## Progress ledger

- [x] Create isolated branch from PR #62 HEAD.
- [x] Add deterministic cross-module KNIA integration test.
- [x] Wire production coordinator to persist bounded summaries separately for each native agent.
- [x] Preflight the memory writer before provider invocation and fail closed on persistence errors.
- [x] Add worker uncertain-response no-replay regression test.
- [x] Add integration test to the Deno CI command.
- [ ] Execute new and existing CI suites on the phase branch.
- [ ] Complete whole-scope code review and audit report.
- [ ] Obtain independent review or explicitly record its absence.

## Rulings

- **Ruling:** Use deterministic fake model engines and mocked repository/memory/worker adapters — avoids API charges and production side effects while testing the real orchestration and agent code; cost if wrong: provider transport behavior remains dependent on existing adapter contract tests and is not live-certified.
- **Ruling:** Keep KS-BT execution disabled in this phase — the durable queue and attestation infrastructure do not exist; cost if wrong: end-to-end test execution remains a later infrastructure dependency.
- **Ruling:** Use a separate branch rather than modifying PR #62 directly — preserves the reviewed baseline and makes the phase independently reversible; cost if wrong: CI may require a separately approved draft PR to run on the branch.
