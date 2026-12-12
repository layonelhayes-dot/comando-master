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
| KS-M | Gemini, ChatGPT, Claude |
| KS-P | Claude, ChatGPT, Gemini, Nemotron |

KSI intentionally does not appear in the component table.

## Collaboration protocol

1. Resolve exactly one target: a component or a mode.
2. Convocate every provider in the fixed roster. Never shrink or silently replace the roster.
3. Run independent first-round contributions concurrently.
4. Share successful first-round contributions with every responding participant.
5. Run a peer-review round in which each responding participant critiques only the other successful members' contributions and updates its conclusion. The review context is capped per provider.
6. Return a synthesis package to STINGER, including all contributions, reviews and participation status.
7. STINGER consolidates the output and preserves material disagreements.

A provider failure does not trigger substitution. The session is marked incomplete and the missing provider is named in the structured attempt record. Successful members may continue, but the result must not be represented as full-team collaboration.

## Current implementation checkpoint

The provider-agnostic fixed-roster contract and two-phase collaboration runner are implemented in `supabase/functions/command-center/multi-ai-collaboration.ts`. The authenticated Command Center action `multi-ai-collaborate` invokes the selected fixed team, records every provider attempt, and returns contributions, peer reviews and participation state. The review prompt excludes each model's own initial contribution and is bounded per reviewer. Conversar, Planejar, Analisar and Criar use their configured mode teams. For technical Planejar/Analisar/Criar requests, the client first retrieves a bounded GitHub repository snapshot and recent CI metadata, redacts detected credentials, then supplies that context to the selected fixed team. This avoids the previous second analysis call that could invoke models outside the mode's roster. Conversational Analisar requests do not fetch repository files. The web-research response path also uses the selected mode team. A shared specialist dispatch helper (`invokeSpecialistTaskWithCollaboration`) exists and enforces the deterministic operation-level permission gate before external collaboration, but most component workspaces have not yet been migrated to it. KS-I has a dedicated `buildKsiIntelligenceReportWithCollaboration` path that runs the local report first and then invokes the fixed ChatGPT/Gemini/Claude team.

Claude and DeepSeek now have encrypted-vault credential intake, read-only health probes, server-side API adapters and server secret mappings. Their credentials are explicitly excluded from deployment secrets forwarded to generated application runtimes. Claude model selection is configured through `CLAUDE_MODEL_ID`; DeepSeek model selection is configured through `DEEPSEEK_MODEL_ID`. The backend intentionally fails that provider's attempt when its model ID is missing instead of silently selecting another model.

The UI integration selector exposes both providers. Multi-IA calls require explicit provider-cost confirmation in the client and are also rejected by the backend unless `confirmedCritical` is true. Provider keys remain server-side.

This is a materially expanded integration checkpoint, not a claim that the full product integration is complete. The current UI displays peer reviews and a repository-snapshot coverage note. A dedicated collaboration transcript/participation panel and durable event persistence remain outstanding.

## Remaining implementation work

- Wire `invokeSpecialistTaskWithCollaboration` into the remaining eligible specialist workspace/task entry points; KS-I has a dedicated collaborative report path, but the other UI/workspace call sites have not all been migrated.
- Add explicit KS-3D component routing from the 3D workspace.
- Add a dedicated collaboration transcript and participation/divergence panel in the UI.
- Persist redacted collaboration events, provider latency, token usage and cost metadata with retention controls.
- Add configurable provider model IDs and validate configured model availability before enabling a provider.
- Connect specialist task dispatch to each component's fixed roster.
- Persist redacted collaboration events and usage metadata.
- Display provider participation and disagreements in the interface.
- Run the newly added GitHub Actions unit-test workflow and provider integration tests using authorized credentials.
- Keep provider model IDs configurable and validate them against current official API documentation.

## Safety and cost

- Provider API keys remain server-side and are never returned to the client.
- Only the minimum task context needed by a provider is sent.
- No provider response grants permission to execute an operation.
- Existing STINGER approvals, component permissions and deterministic validation gates remain authoritative.
- Cost/quota consent must be enforced before paid external calls.
- Logs must not contain credentials or unredacted sensitive project data.
