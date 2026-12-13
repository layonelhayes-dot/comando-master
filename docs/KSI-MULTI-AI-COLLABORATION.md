# KSI — Multi-IA Collaborative Architecture

## Architectural ownership

- **KSI** is the ecosystem that houses and connects the platform. It has no AI team of its own.
- **STINGER** is the central executor and coordinates AI collaboration and authorized operations.
- **Specialist components** own their domain instructions, tools, permissions and fixed AI team.
- **Multi-IA** is shared infrastructure for calling third-party model providers and conducting structured collaboration.

## Fixed mode teams

| Mode | Required team |
|---|---|
| Conversar | Gemini |
| Planejar | ChatGPT, Gemini, Claude |
| Analisar | Gemini, ChatGPT |
| Criar | ChatGPT, Gemini, Claude, Nemotron |
| KS-3D | Nemotron, ChatGPT, Gemini |

## Fixed component teams

| Component | Required team |
|---|---|
| STINGER | ChatGPT, Gemini, Claude, Nemotron, DeepSeek |
| KS-C | ChatGPT, Gemini, Claude |
| KS-BT | ChatGPT, Gemini, Claude, Nemotron |
| KS-3D | Nemotron, ChatGPT, Gemini |
| KS-T | Gemini, ChatGPT, Claude |
| KS-S | Claude, ChatGPT, Gemini, Nemotron |
| KS-V | Claude, ChatGPT, Gemini |
| KS-I | ChatGPT, Gemini, Claude |
| KS-N | ChatGPT, Gemini, Claude |
| KS-Ts | ChatGPT, Gemini, Claude |
| KS-F | Claude, ChatGPT, Gemini, DeepSeek |
| KS-DB | ChatGPT, Claude, DeepSeek, Gemini |
| KS-P | Claude, ChatGPT, Gemini, Nemotron |

KSI intentionally does not appear in the component table.

## Collaboration protocol

1. Resolve exactly one target: a component or a mode.
2. Convocate every provider in the fixed roster. Never shrink or silently replace the roster.
3. Run independent first-round contributions concurrently.
4. Share successful first-round contributions with every responding participant.
5. When at least two members respond, run a peer-review round in which each responding participant critiques only the other successful members' contributions and updates its conclusion. The review context is capped per provider. A one-member team such as Conversar/Gemini skips self-review and completes after its single independent response.
6. Return a synthesis package to STINGER, including all contributions, reviews and participation status.
7. STINGER consolidates the output and preserves material disagreements.

Each provider also receives a distinct contribution lens (engineering/planning for ChatGPT, broad analysis/research for Gemini, critical architecture/review for Claude, technical systems/agents for Nemotron, and algorithms/software engineering for DeepSeek). These lenses diversify attention; they do not alter the fixed roster or assign authority to any provider.\n\nA provider failure does not trigger substitution. The session is marked incomplete and the missing provider is named in the structured attempt record. Successful members may continue, but the result must not be represented as full-team collaboration.

## Current implementation checkpoint

The provider-agnostic fixed-roster contract and two-phase collaboration runner are implemented in `supabase/functions/command-center/multi-ai-collaboration.ts`. The authenticated Command Center action `multi-ai-collaborate` invokes the selected fixed team, records every provider attempt, and returns contributions, peer reviews and participation state. The review prompt excludes each model's own initial contribution and is bounded per reviewer. Conversar, Planejar, Analisar and Criar use their configured mode teams. For technical Planejar/Analisar/Criar requests, the client first retrieves a bounded GitHub repository snapshot and recent CI metadata, redacts detected credentials, then supplies that context to the selected fixed team. This avoids the previous second analysis call that could invoke models outside the mode's roster. Conversational Analisar requests do not fetch repository files. The web-research response path also uses the selected mode team. Planejar, Analisar and Criar then invoke the fixed STINGER team for a separate final synthesis only after the mode team completes; Criar's execution approval remains disabled unless both collaborations are complete. Conversar remains Gemini-only and returns Gemini's answer without an unnecessary STINGER round. Web research follows the same rule: multi-provider modes receive STINGER synthesis, while Conversar remains Gemini-only. A shared specialist dispatch helper (`invokeSpecialistTaskWithCollaboration`) exists and enforces the deterministic operation-level permission gate before external collaboration. The new `SpecialistCollaborationPanel` is wired into the KSI sidebar for STINGER, KS-C, KS-BT, KS-3D, KS-T, KS-S, KS-V, KS-I, KS-N, KS-Ts and KS-P. It displays the fixed roster, first-round contributions, peer reviews, provider latency, individual participation/failures and the structured package for STINGER consolidation. The panel is advisory-only and cannot execute operations. KS-F and KS-DB remain blocked server-side while development-only. The specialist panel now exposes a shared deterministic-operation path for runtime-backed components (KS-C, KS-BT, KS-T, KS-3D, KS-S, KS-V, KS-N, KS-Ts and KS-P): it lists only centrally registered operations, requires the caller to explicitly grant the operation-level permissions, runs the local operation first, and only then invokes that component's fixed AI team. KS-F and KS-DB remain blocked. KS-C now exposes deterministic build-request validation, app-manifest validation and immutable-source intake planning through its own existing contracts; these operations validate and plan only, and do not launch builds or publish artifacts. A separate STINGER consolidation stage can be explicitly invoked after a complete component collaboration; it calls the fixed STINGER roster and preserves incomplete participation as incomplete. KS-BT and KS-C now expose explicit review actions in the GitHub workflow explorer: KS-BT reviews recent CI run metadata and KS-C reviews runs identified as packaging/build evidence; neither action dispatches workflows or publishes artifacts. KS-S exposes an explicit review action directly from its Sentinel alert panel: it sends only a bounded, redacted selection of alert metadata (number, state, title, short body excerpt and update time) to the fixed KS-S team; no remediation is executed. KS-V has an explicit post-backup review action inside its real backup workspace: after a successful encrypted backup, the owner may separately approve a fixed-team review of project/branch/SHA, file count, total size and paths. The encrypted payload, file contents and passphrase are not sent; the provider-cost confirmation remains enforced by the shared command executor.

Claude and DeepSeek now have encrypted-vault credential intake, read-only health probes, server-side API adapters and server secret mappings. Their credentials are explicitly excluded from deployment secrets forwarded to generated application runtimes. Claude model selection is configured through `CLAUDE_MODEL_ID`; DeepSeek model selection is configured through `DEEPSEEK_MODEL_ID`. The backend intentionally fails that provider's attempt when its model ID is missing instead of silently selecting another model.

The UI integration selector exposes both providers. Multi-IA calls require explicit provider-cost confirmation in the client and are also rejected by the backend unless `confirmedCritical` is true. Provider keys remain server-side.

This is a materially expanded integration checkpoint, not a claim that every external dependency is active. The panel now supports deterministic operation dispatch for runtime-backed components: it lists only registered operations, requires explicit operation-level permission selection, runs the local operation first and calls the component's fixed team only after local success. KS-C has central deterministic registrations for build-request validation, app-manifest validation and immutable-source intake planning; actual platform build dispatch remains separately gated by the KS-C packaging pipeline. KS-M is not an existing component and is not part of this scope. KS-F and KS-DB remain development-only and blocked. A separate STINGER stage can be explicitly invoked after a complete component collaboration and calls the exact fixed STINGER roster.

The metadata-only audit migration (`202612120001_ksi_multi_ai_collaboration_events.sql`) and backend history path store participation, latency, provider-reported input/output/total tokens, and optional cost estimates. Token counts are captured from provider response usage fields where returned. Cost estimates are only calculated when both input and output rates are configured per provider using `KSI_CHATGPT_INPUT_USD_PER_MILLION`, `KSI_CHATGPT_OUTPUT_USD_PER_MILLION`, and the corresponding `KSI_GEMINI_*`, `KSI_CLAUDE_*`, `KSI_NEMOTRON_*`, or `KSI_DEEPSEEK_*` variables. Without those rates, cost is explicitly marked `unconfigured`; no price is guessed. Prompts, contexts, model responses and secrets are excluded from persistence. The migration has not been applied to the remote Supabase project, so persistent history remains unavailable until an authorized migration rollout.

## Remaining implementation work

- Apply and validate the metadata-only migration in the intended Supabase project after explicit rollout approval.
- Configure and verify provider model IDs, API credentials, and per-million-token input/output rates; then run real provider health/integration tests with explicit cost consent.
- Keep KS-C validation/intake operations distinct from actual platform build execution; the latter must retain immutable-SHA and artifact-provenance gates. KS-M is not an existing component and is outside this implementation scope.
- Add retention policy and monitoring for the metadata-only history after migration rollout.
- Continue validating the APK and KS-C packaging workflows on each new head; CI results apply only to the exact commit tested.

## Safety and cost

- Provider API keys remain server-side and are never returned to the client.
- Only the minimum task context needed by a provider is sent.
- No provider response grants permission to execute an operation.
- Existing STINGER approvals, component permissions and deterministic validation gates remain authoritative.
- Cost/quota consent must be enforced before paid external calls.
- Logs must not contain credentials or unredacted sensitive project data.
