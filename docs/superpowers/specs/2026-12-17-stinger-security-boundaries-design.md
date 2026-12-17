# STINGER 6.7 — Security, permissions, limits and recovery design

**Status:** approved scope under the previously approved STINGER Phase 6 plan; implementation is authorized on the existing PR #62 feature branch only.

## Intent

Harden the native-agent boundary before the 6.8 full validation round. STINGER remains the sole orchestrator. Native agents may only exercise capabilities explicitly declared for their identity, sensitive material must be rejected before it reaches model prompts or persistent memory, and uncertain external outcomes must remain non-replayable.

## Baseline findings

- The two KNIA agents declare permissions in INTELLIGENCE_AGENTS, but runNativeAgent currently relies primarily on agent identity and tool availability; the permission declarations are not centrally enforced at each capability boundary.
- The Programmer has read_repository and propose_patch; the Test Engineer has read_repository and run_tests. These distinctions must become executable policy, not descriptive metadata.
- Memory and prompt filters already block common API keys, GitHub classic tokens, JWTs and private-key markers, but their pattern coverage is not fully aligned with the server log redactor and misses some common provider/cloud token forms.
- The native-agent path already has two explicit activation/cost gates, bounded prompts/context, bounded output tokens, and an uncertain-outcome exception that blocks automatic fallback. These protections must be preserved and regression-tested, not replaced.
- STINGER checkpoints after agent invocation are deliberately non-resumable; external operations with uncertain outcomes require reconciliation and must not be replayed automatically.

## Goals

1. Enforce each agent's declared permissions before repository reads, patch proposals, or test execution.
2. Keep the Programmer incapable of running tests and the Test Engineer incapable of proposing repository patches.
3. Expand and unify detection of likely credentials across prompts, repository content, proposals, memory writes and memory reads.
4. Preserve bounded model input/output, dual activation/cost consent, and no automatic retry after uncertain provider outcomes.
5. Add regression tests for permission denial, sensitive-token rejection, bounded behavior and safe failure/recovery.
6. Produce an audit report with exact changed files, CI evidence, known limitations and unperformed external operations.

## Non-goals

- Do not build KS-BT, provision its queue/worker/artifact store or production attestation service.
- Do not activate native-agent feature gates, make paid model calls, or create/change secrets.
- Do not deploy Edge Functions, provision STINGER Worker, apply production migrations, merge PR #62 or modify main.
- Do not add new model providers, widen agent permissions, or redesign the KSI UI.

## Approaches considered

1. Rely on agent identity and system prompts. Smallest change, but declared permissions remain unenforced and future tools can accidentally bypass the intended boundary.
2. Central runtime capability enforcement plus shared credential detection. Enforces the existing permission map at the point each capability is used, and aligns secret screening without changing agent roles. **Selected** because it closes the observed gap while preserving architecture and existing contracts.
3. Introduce a general-purpose policy engine and budget service. More extensible, but adds a new subsystem and operational dependencies before KS-BT/worker are provisioned. Rejected for this phase as unnecessary scope.

## Design

- Add a small, pure native-agent security policy module that resolves an agent's declared permissions and rejects any attempted capability not granted.
- Call the policy at every capability boundary in runNativeAgent: repository reads, patch proposal creation, and test execution.
- Centralize sensitive-value detection for known provider/cloud tokens, bearer credentials, JWTs and private-key blocks. Reuse it for native-agent input/output, persistent memory, Programmer repository tools, Test Engineer plans/evidence, and the STINGER coordinator. Preserve safe rejection behavior; never silently redact and then forward an ambiguous secret-bearing prompt.
- Keep the current limits: 16,000-character prompt, 24,000-character context, 24,000-character aggregate repository content, 40,000-character combined engine input, 2,400 default output tokens per engine request (hard ceiling 4,000), at most two configured engines per agent, one attempt per engine, and the dual opt-in gates.
- Preserve the no-replay boundary: ProviderOutcomeUncertainError must stop fallback; agent-invocation checkpoints remain resumeSafe=false; KS-BT handoff remains prepared_not_enqueued.
- Add focused unit tests first, prove RED in CI, then implement and prove GREEN in CI.

## Cost limitation

The native-agent path has no automatic USD-denominated spending ceiling in this phase. Consumption is bounded by the dual owner-controlled activation/cost gates, two agents per workflow, at most two configured engines per agent, one attempt per engine, the 2,400-token default output limit (4,000 hard maximum), and bounded input. A monetary budget requires provider-price/usage accounting and is explicitly deferred; no paid calls are made during this phase.

## Acceptance criteria

- Every sensitive tool call is preceded by a runtime permission check.
- Unauthorized capability attempts fail before the tool is invoked.
- Credential-like values in the expanded supported formats are rejected from memory and agent input/output paths.
- Existing dual activation gates, bounded input/output, provider fallback uncertainty and non-replay semantics remain unchanged.
- All focused Deno tests, Edge Function type-check, web tests/build, lint, dependency audit and security scan pass on the final implementation commit.
- No external production action is performed.
