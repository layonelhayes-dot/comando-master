# STINGER 90% Readiness — Design

## Intent
Raise STINGER from the previous estimated 78% to a defensible 90% software-readiness target. The remaining 10% is reserved for user-run validation with real credentials, the actual KSI Android device, and live provider/repository accounts.

## Goals
- Preserve STINGER as the master development agent inside KSI.
- Make its plan → inspect → edit → isolated branch/PR → CI → diagnose → repair cycle reliable.
- Let CI-driven repairs edit the tests that actually failed, without weakening or deleting tests.
- Handle structured model output robustly and reject malformed or unsafe generated changes.
- Keep provider credentials encrypted server-side and isolated by user/project.
- Provision saved provider credentials into Supabase Edge Function secrets, selected Vercel projects, and selected Render services through provider APIs, with explicit confirmation and no automatic deployment.
- Require explicit confirmation for critical production/destructive actions.
- Keep changes on android/local-native-app; never merge PR #5 or change main.

## Non-goals
- Do not replace the established Supabase Edge Function / TanStack stack with a new agent framework.
- Do not merge PRs, deploy production services, change permissions, or revoke credentials.
- Do not place secrets in the APK, browser bundle, repository, or chat history.
- Do not count physical-device/provider-account tests as completed by CI.

## Constraints
- OpenAI remains STINGER's primary reasoning/code-generation provider; Gemini remains optional fallback/reviewer.
- GitHub changes are written to isolated branches and proposed through Pull Requests.
- Only selected existing files may be edited; new files remain limited to approved source paths.
- Generated output must pass path, size, secret, and content validation.
- Keep KSI app identity and KS-C native plugin compatibility unchanged.

## Approaches
1. Migrate STINGER to a new agent framework: rejected because it adds migration risk and does not address current CI/repair gaps.
2. Expand the current Supabase Edge Function into a broad free-form tool executor: rejected because it weakens deterministic action boundaries.
3. Strengthen the existing bounded execution pipeline: selected because it preserves working integrations, branch isolation, confirmation gates, and the current product architecture.

## Completion evidence
- Full automated test suite and production build pass on the active branch.
- STINGER-specific tests cover model-output parsing, generated-file safety, provider fallback, credential intake, GitHub branch/path handling, and CI repair candidate selection.
- GitHub Actions confirm the code-level path; no claim of physical Android or live third-party credential validation without the user.

## API credential provisioning
- The KSI vault remains the source of truth for supported provider credentials.
- Supabase secrets are reconciled by reading existing names/values, skipping unchanged values, and replacing only changed entries. The management token must have both secrets read and write permissions. If a write fails after replacement, the previous values are restored when possible.
- Vercel and Render deployments receive only application runtime keys (OpenAI, Gemini, Tavily). GitHub, Vercel, and Render control-plane tokens are never copied into application runtime variables.
- Render receives application runtime keys through per-variable updates; the existing service variable set is not replaced wholesale.
- Provisioning is a critical external side effect and requires a user confirmation. It does not trigger deployment.
- Live validation still requires the user's connected provider accounts and selected project/service IDs.
- Read-only health checks validate OpenAI, Gemini, GitHub, Vercel, and Render credentials through provider GET endpoints; keys are sent only in authentication headers and response bodies are not returned. Supabase Auth has a separate connectivity check. Tavily is intentionally excluded from the no-cost health-check set because its search check would consume query usage.
