# STINGER 6.7 Security Boundaries Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox syntax for tracking.

**Goal:** Enforce native-agent permissions and strengthen credential boundaries without widening the STINGER execution surface.

**Architecture:** Add a pure security policy module and apply it at each native-agent capability boundary. Consolidate credential detection for the agent and memory paths, retaining existing STINGER orchestration, feature gates, provider behavior and KS-BT boundary.

**Tech Stack:** TypeScript, Deno tests, Vitest, Supabase Edge Function, GitHub Actions.

**Spec:** docs/superpowers/specs/2026-12-17-stinger-security-boundaries-design.md

## Global Constraints

- Work only on ksi/master-reconstruction-2026-12-13; never modify main.
- No merge, deploy, production migration, worker provisioning, secret mutation or paid model call.
- Preserve both native-agent activation/cost gates.
- Preserve the immutable task/user/repository/SHA scope and resumeSafe=false after agent calls.
- Do not build KS-BT infrastructure in this stage.

## Review Focus

- An agent attempts a capability not declared in its permission list: reject before tool invocation.
- Repository content contains a credential format not covered by the prior filter: reject before model invocation.
- Memory storage returns credential-bearing content: filter it before prompt construction.
- Provider transport outcome is uncertain: stop fallback and do not replay the call.
- The KS-BT service is absent: keep dispatch at prepared_not_enqueued and never claim tests executed.

## Task 1: Runtime capability enforcement

**Files:**
- Create: supabase/functions/command-center/native-agent-security.ts
- Test: supabase/functions/command-center/native-agent-security.deno.test.ts
- Modify: supabase/functions/command-center/native-intelligence.ts

**Interfaces:**
- Export hasAgentPermission(agent: Pick<IntelligenceAgentDefinition, "id" | "permissions"> | null | undefined, permission: IntelligencePermission): boolean.
- Export assertAgentPermission(agent: Pick<IntelligenceAgentDefinition, "id" | "permissions"> | null | undefined, permission: IntelligencePermission): void.
- Unknown agents and ungranted permissions fail closed.
- The runtime must enforce read_repository before reads, propose_patch before proposals, and run_tests before KS-BT execution.

- [ ] Write tests for allowed permissions, denied Programmer test execution, denied Test Engineer patch proposals, and unknown agent IDs.
- [ ] Run the focused Deno test and observe the expected failure before implementation.
- [ ] Implement the pure permission policy using INTELLIGENCE_AGENTS as the single source of truth.
- [ ] Apply checks at all three capability boundaries in runNativeAgent.
- [ ] Run focused Deno tests and Edge Function type-check.

## Task 2: Unified credential screening

**Files:**
- Modify: supabase/functions/command-center/native-agent-security.ts
- Test: supabase/functions/command-center/native-agent-security.deno.test.ts
- Modify: supabase/functions/command-center/agent-memory.ts
- Modify: supabase/functions/command-center/native-intelligence.ts
- Modify: supabase/functions/command-center/programmer-tools.ts
- Modify: supabase/functions/command-center/test-engineer-tools.ts
- Modify: supabase/functions/command-center/native-agent-orchestration.ts

- [ ] Add tests for OpenAI, GitHub fine-grained/classic, NVIDIA, Google, AWS access-key, bearer/JWT and PEM private-key patterns.
- [ ] Verify the new tests fail against the current filters.
- [ ] Implement one shared detector and use it for agent prompt/context/output, repository content, patch output, persistent memory load/save, Programmer tools, Test Engineer plans/evidence, and STINGER coordinator inputs/results.
- [ ] Verify credential-bearing memory is excluded and credential-bearing input, model output, repository content, patch proposals, test plans, and coordinator results are rejected before persistence or downstream handoff.
- [ ] Run focused Deno tests and Edge Function type-check.

## Task 3: Preserve bounded execution and recovery contracts

**Cost baseline:** production engine construction defaults to 2,400 output tokens per call, with a hard engine ceiling of 4,000; combined engine input is capped at 40,000 characters. The workflow is two agents, each with at most two configured engines and one attempt per engine. No automatic USD spending ceiling exists in this phase; dual owner-controlled activation/cost gates remain mandatory.

**Files:**
- Test: supabase/functions/command-center/native-intelligence.deno.test.ts
- Test: supabase/functions/command-center/native-intelligence-engines.deno.test.ts
- Test: supabase/functions/command-center/native-agent-orchestration.deno.test.ts
- Test: src/test/stinger-task-orchestration.test.ts
- Modify only if a regression is demonstrated: native-intelligence.ts, native-intelligence-engines.ts, native-agent-orchestration.ts, task-orchestration.ts

- [ ] Add/confirm tests for prompt/context/repository bounds, one invocation per agent, no fallback after uncertain provider outcome, and non-resumable agent checkpoints.
- [ ] Run focused tests and verify any new regression test fails for the intended reason before changing production code.
- [ ] Make only evidence-backed corrections; do not loosen gates or enable live execution.
- [ ] Run all focused tests again.

## Task 4: Whole-scope audit and evidence

**Files:**
- Create: docs/STINGER-PHASE-6.7-AUDIT-REPORT-2026-12-17.md
- Modify: this plan.

- [ ] Review every changed file and all direct callers/dependencies.
- [ ] Run Deno tests and Edge Function type-check, full Vitest suite, lint, dependency audit, production build, isolated database validation where relevant, and security scan.
- [ ] Inspect failed/cancelled workflow jobs and count only completed successful jobs as passing evidence.
- [ ] Verify PR #62 remains open/draft/unmerged and main is unchanged.
- [ ] Record reviewer limitations and all operational actions not performed.
- [ ] Close 6.7 only if all software acceptance criteria have fresh evidence; otherwise report exact blockers and keep it open.

## Commit sequence

1. test(stinger): enforce native agent capability permissions
2. fix(stinger): unify native agent credential screening
3. test(stinger): preserve bounded recovery contracts (only if a test-only regression task is needed)
4. docs(stinger): record phase 6.7 security audit
