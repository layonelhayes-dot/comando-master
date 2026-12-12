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
5. Run a peer-review round in which each responding participant critiques the shared work and updates its conclusion.
6. Return a synthesis package to STINGER, including all contributions, reviews and participation status.
7. STINGER consolidates the output and preserves material disagreements.

A provider failure does not trigger substitution. The session is marked incomplete and the missing provider is named in the structured attempt record. Successful members may continue, but the result must not be represented as full-team collaboration.

## Current implementation checkpoint

The provider-agnostic fixed-roster contract and two-phase collaboration runner are implemented in `supabase/functions/command-center/multi-ai-collaboration.ts`. Automated tests cover roster integrity, invocation, peer review and incomplete participation.

This is a foundation checkpoint, not a claim that the full product integration is complete.

## Remaining implementation work

- Add server-side adapters and encrypted-vault support for Claude and DeepSeek.
- Connect the runner to authenticated Command Center actions.
- Pass the selected mode from the UI and route planning, analysis, creation and KS-3D tasks to the appropriate fixed team.
- Connect specialist task dispatch to each component's fixed roster.
- Persist redacted collaboration events and usage metadata.
- Display provider participation and disagreements in the interface.
- Run CI and provider integration tests using authorized credentials.
- Keep provider model IDs configurable and validate them against current official API documentation.

## Safety and cost

- Provider API keys remain server-side and are never returned to the client.
- Only the minimum task context needed by a provider is sent.
- No provider response grants permission to execute an operation.
- Existing STINGER approvals, component permissions and deterministic validation gates remain authoritative.
- Cost/quota consent must be enforced before paid external calls.
- Logs must not contain credentials or unredacted sensitive project data.
