# STINGER DIABLO Mode — Implementation Plan

## Task 1 — Lock the mode contract
- Preserve `DIABLO` in the existing mode union and snapshot parser.
- Add a pure reasoning-mode configuration helper with unit tests.
- Verify legacy snapshots still default safely.

## Task 2 — Implement the backend reasoning route
- Validate `reasoningMode` in the authenticated chat action.
- Route standard requests through the existing provider fallback unchanged.
- Route DIABLO only through the OpenAI Responses API using GPT-6.2 Astra, `reasoning.effort = max`, and the Fast service tier.
- Parse text output defensively and expose safe, bounded provider errors.
- Add latency/model/effort/usage logging without logging prompts, responses, or secrets.
- Ensure DIABLO does not silently fall back to Gemini.

## Task 3 — Complete the UI
- Use the existing DIABLO selector and persistence.
- Fix the emblem SVG fill to black while preserving cutouts.
- Add active-mode visual state and accessible descriptive labels.
- Ensure DIABLO uses the dedicated route for ordinary chat and search-result synthesis.

## Task 4 — Verify
- Add/update tests for DIABLO config and persistence.
- Run unit tests, lint, web build, and Deno type-check/format checks through CI.
- Review the branch diff for accidental changes to unrelated modes.
- Do not deploy or merge.
