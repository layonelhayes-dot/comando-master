# STINGER Phase 6.6 — Native Agent Integration Plan

**Goal:** Integrate KSI Programmer and KSI Test Engineer into the STINGER execution lifecycle, with explicit sequencing, durable task context, permission boundaries, and verifiable outputs.

**Baseline:** KSI PR #62, branch `ksi/master-reconstruction-2026-12-13`, starting point `b256039800f83a42df8cd2fb3bf443f807c01661`.

## Scope
- STINGER is the orchestrator and remains the only component allowed to advance an operation.
- KSI Programmer analyzes repository context and returns bounded patch proposals tied to exact file SHAs. It never writes directly.
- KSI Test Engineer receives the implementation intent/proposals, builds a bounded validation plan, and distinguishes planned from executed tests.
- KS-BT is the testing component that supplies execution infrastructure. This phase integrates against its existing contract only; it does not expand the KS-BT product or provision its worker/evidence infrastructure.
- The coordinator records which agent ran, engine/model, task ID, repository, immutable HEAD SHA, proposal/plan status, and errors in the STINGER task result/checkpoint.
- No automatic merge, deployment, production migration, secret mutation, worker provisioning, or unapproved external write.

## Cost and activation gate
- New KNIA model calls can add provider cost. Integration code must fail closed unless both `STINGER_NATIVE_AGENTS_ENABLED=true` and `STINGER_NATIVE_AGENTS_COST_APPROVED=true` are explicitly configured by the owner.
- No live paid calls are made during implementation or CI.
- Neither activation variable is created or changed by this work.

## Tasks
1. **Audit and contracts:** map STINGER's synchronous/worker execution path, agent contracts, memory adapter, GitHub tools, KS-BT trust boundary, and checkpoint constraints.
2. **Coordinator:** implement deterministic Programmer → Test Engineer sequencing with strict task/repository/SHA binding and bounded outputs.
3. **STINGER integration:** add an opt-in integration point inside the lease-fenced execution path. Default remains disabled; when enabled, the native-agent result is persisted as bounded checkpoint/evidence and fed into the existing STINGER workflow.
4. **Safety and failure handling:** reject missing agents, mismatched task/repository/SHA, invalid proposals/plans, unavailable memory/tools, and any attempt to treat planned tests as executed.
5. **Tests and CI:** TDD tests for ordering, fail-closed behavior, approval boundaries, idempotent task binding, no-write behavior, and no execution without trusted KS-BT attestation.
6. **Whole-scope audit:** inspect every changed file and related call path; run Deno tests/typecheck, web tests/build, security scan and disposable database validation as relevant.

## Acceptance criteria
- Both agents are invoked by STINGER through one coordinator, in a deterministic order.
- Each result is bound to the same persisted STINGER task, authenticated owner, repository, and immutable SHA.
- Programmer outputs proposals only; no GitHub write is performed by the agent.
- Test Engineer returns a plan; execution results are accepted only after the KS-BT verifier validates signed evidence.
- The integration is disabled by default and cannot trigger extra model calls without explicit activation.
- Failure or timeout does not silently replay a paid model call or repeat external side effects.
- Existing STINGER lease, heartbeat, approval, idempotency, checkpoint, and finalization contracts remain intact.

## Explicitly out of scope
- Building KS-BT itself, provisioning its worker, artifact store or signing-key service.
- Deploying the Edge Function or activating STINGER Worker.
- Creating/changing secrets, calling paid APIs, merging PR #62 or changing `main`.
- UI redesign or unrelated component work.

## Initial audit findings
- PR #62 HEAD was `b256039800f83a42df8cd2fb3bf443f807c01661`; PR remains open, draft, unmerged.
- All six workflow runs associated with this HEAD completed successfully: KSI PR validation, security scan, isolated database validation, APK build, native Android builder, and cross-platform packaging.
- `native-intelligence.ts` exports `runNativeAgent` and the two agent definitions.
- `index.ts` does not import or call the KNIA modules; STINGER's current `execute()` pipeline still performs its own model-driven implementation.
- `processStingerTask()` is the lease-fenced entry point and calls `execute()`; this is the safe integration seam.
- Test Engineer execution requires an injected KS-BT adapter and attestation verifier. No production verifier/worker/artifact store is provisioned, so phase 6.6 must not claim live test execution.


## Implementation progress (2026-12-17)

- [x] Audit STINGER's lease-fenced execution path and current KNIA/KS-BT contracts.
- [x] Add deterministic Programmer → Test Engineer coordination bound to one task ID, user, repository and immutable HEAD SHA.
- [x] Integrate the coordinator into `processStingerTask() → execute()`; Programmer proposals are passed through STINGER's existing generated-file validators and publication controls.
- [x] Feed bounded proposed-code excerpts to Test Engineer and persist its structured test cases in STINGER checkpoint/final evidence and the generated PR description.
- [x] Require both `STINGER_NATIVE_AGENTS_ENABLED=true` and `STINGER_NATIVE_AGENTS_COST_APPROVED=true`; add preflight checks for OpenAI/Nemotron engines and the persistent memory table before any agent call.
- [x] Keep Test Engineer execution disabled until a real KS-BT runner and trusted evidence verifier are provisioned. The current adapter fails closed.
- [x] Create an immutable KS-BT handoff envelope from the validated Test Engineer plan, bound to task/user/repository/HEAD SHA and SHA-256 plan digest; persist its state and blocker in the STINGER checkpoint/final evidence.
- [x] Add tests for deterministic plan digest, immutable identity, interrupted Test Engineer flow, and non-replayable checkpoint semantics.
- [ ] Provision the independent KS-BT durable queue, isolated worker, artifact store and production attestation verifier in a separately approved infrastructure phase; until then the envelope is prepared but not enqueued.
- [x] Add bounded memory/context handling and tests for task/repository/SHA binding, order, no-write proposals, test-plan-only behavior and explicit cost consent.
- [x] Complete final CI for the 6.6 source scope: Deno tests/type-check, 666 web tests, lint, dependency audit, KS-BT sandbox contracts, KS-C Python specs, production web build, and full-history Gitleaks scan.
- [x] Complete scoped whole-branch self-review and record the operational boundary in `docs/STINGER-PHASE-6.6-AUDIT-REPORT-2026-12-17.md`.
- [x] Confirm standalone KS-C Android template compilation passed in PR validation run `49971837580`.
- [ ] Ancillary KSI APK packaging run `49971837557` and cross-platform packaging run `49971837571` are tracked separately; the latter was cancelled by workflow concurrency. These packaging jobs are not used as evidence for the KNIA/KS-BT handoff implementation.

## Evidence observed so far

- KSI PR validation Deno job on code commit `67b202c0ac4fcb186513cfb82b8d990eb91cdfbb`: success, including Command Center type-check.
- Combined KNIA/Test Engineer/coordinator test step: 33 passed, 0 failed; persistent memory 4/4; Programmer tools 6/6; Test Engineer contracts 8/8; engine adapters 5/5.
- Web job: 81 test files passed; lint, dependency audit and production build passed.
- Security scan: full Git history scan passed.
- Android template compilation, KSI APK build and isolated database validation were still running when this progress note was written.
- Review is being performed by the implementing context because no independent reviewer/subagent is available; this is weaker than a fresh-context review.

## Operational boundary

No live OpenAI/Nemotron calls were made by this implementation. Neither activation flag was configured, no production migration was applied, no worker was provisioned, no Edge Function was deployed, and no PR was merged. The PR remains draft and `main` remains untouched.

## Decision log
- Ruling: require separate capability activation and cost-approval flags — prevents a deployment/configuration toggle from silently adding provider charges; cost if wrong is delayed live activation.
- Ruling: integrate Test Engineer with the KS-BT contract without implementing KS-BT infrastructure — preserves the user's component boundary; cost if wrong is that real test execution remains unavailable until KS-BT's own infrastructure work.


### Audit outcome

See the complete scoped audit, test evidence, limitations and delivery boundary in [`STINGER-PHASE-6.6-AUDIT-REPORT-2026-12-17.md`](../STINGER-PHASE-6.6-AUDIT-REPORT-2026-12-17.md).

## Final integration boundary

The Test Engineer now hands a validated, immutable plan envelope to STINGER's KS-BT integration boundary. STINGER persists the envelope alongside the native-agent checkpoint, including a SHA-256 digest and explicit `prepared_not_enqueued` state. This is a concrete, recoverable handoff contract, not a live KS-BT job: the KS-BT durable queue, worker, artifact store and production signature verifier remain unprovisioned. No test execution is claimed. Native-agent checkpoints remain `resumeSafe=false`, so an interrupted task is not automatically replayed and cannot silently incur duplicate model calls or repeat external writes.
