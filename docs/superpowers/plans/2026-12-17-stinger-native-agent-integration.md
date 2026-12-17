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

## Decision log
- Ruling: require separate capability activation and cost-approval flags — prevents a deployment/configuration toggle from silently adding provider charges; cost if wrong is delayed live activation.
- Ruling: integrate Test Engineer with the KS-BT contract without implementing KS-BT infrastructure — preserves the user's component boundary; cost if wrong is that real test execution remains unavailable until KS-BT's own infrastructure work.
