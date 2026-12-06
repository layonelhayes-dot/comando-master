# STINGER DIABLO Mode — Design

## Intent
Add a distinct DIABLO mode to the STINGER chat. It must use a supported high-capability OpenAI reasoning model with the highest documented reasoning effort available to that model, plus explicit solution review and verification instructions. It must also improve perceived and measured responsiveness through efficient request construction and bounded context, without claiming that deeper reasoning is inherently faster.

## Goals
- Persist DIABLO as a selectable chat mode.
- Display the user-provided demon emblem in the mode selector and active state.
- Route DIABLO requests through OpenAI Responses API with an explicitly configured reasoning effort of `max`.
- Keep normal STINGER mode behavior unchanged.
- Do not silently downgrade a DIABLO request to Gemini's ordinary chat mode.
- Add measurable telemetry for model, reasoning effort, latency, token usage and request outcome where the API returns them.
- Ask the model to perform critical review and consistency checks before returning its answer, without exposing private chain-of-thought.

## Non-goals
- No Planning/OpenAI+Gemini collaboration mode.
- No redesign of repository selector, suggestion chips, or attachment menu.
- No background task worker, autonomous tool execution, or code-writing permission changes.
- No production deployment, Supabase migration, or secrets changes in this work.

## Approaches considered
1. **Keep Chat Completions and append a "think harder" prompt:** rejected because prompt wording alone does not activate a provider reasoning-effort control.
2. **Responses API with reasoning effort max (selected):** directly configures the reasoning control and supports the currently documented GPT-6.2 Astra model. It requires parsing the Responses output format but changes only DIABLO routing.
3. **Multiple parallel model calls and a synthesis call:** deferred because it multiplies API cost and can increase end-to-end latency; parallel execution should be added only for independent subtasks with benchmark evidence.

## Architecture
- Frontend mode type and snapshot validation accept `DIABLO`.
- The existing authenticated `chat` Edge Function validates `reasoningMode`.
- Standard requests keep the existing GPT-4.1 Chat Completions primary and Gemini fallback.
- DIABLO requests use the OpenAI Responses API with model `gpt-6.2-astra`, reasoning effort `max`, Fast service tier, and a bounded output-token budget. If OpenAI is unavailable or the request fails, return an explicit error instead of silently using a weaker fallback.
- The model receives instructions to decompose complex work, consider alternatives, identify risks, review its proposed answer, and return only conclusions/evidence rather than private reasoning traces.
- The DIABLO emblem is stored as an SVG asset. Its fill is black and its negative-space cutouts remain transparent.

## Constraints and safety
- Never promise exponential speedup. Reasoning effort max can increase latency and token usage; performance gains must be benchmarked.
- Speed improvements are pursued through the more capable model, bounded context, avoiding redundant calls, and future measured parallelism for independent work.
- Keep API keys server-side and retain the existing authenticated provider-key lookup.
- No changes to main, no PR merge, no production deploy.

## Acceptance criteria
- DIABLO appears in the mode picker and survives snapshot save/load.
- Selecting DIABLO routes requests with the explicit DIABLO flag.
- The Edge Function validates the flag and uses Responses API with the configured high-effort model.
- A missing OpenAI key or provider error is reported clearly; no silent Gemini downgrade occurs in DIABLO.
- Standard chat behavior remains unchanged.
- Automated tests cover mode persistence/validation and DIABLO request configuration.
- CI passes on the feature branch.
