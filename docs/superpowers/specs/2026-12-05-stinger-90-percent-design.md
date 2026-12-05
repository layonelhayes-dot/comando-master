# STINGER 90% Readiness — Design

## Intent
Raise STINGER from the previous estimated 78% to a defensible 90% software-readiness target. The remaining 10% is reserved for user-run validation with real credentials, the actual KSI Android device, and live provider/repository accounts.

## Goals
- Preserve STINGER as the master development agent inside KSI.
- Make its plan → inspect → edit → isolated branch/PR → CI → diagnose → repair cycle reliable.
- Let CI-driven repairs edit the tests that actually failed, without weakening or deleting tests.
- Handle structured model output robustly and reject malformed or unsafe generated changes.
- Keep provider credentials encrypted server-side and isolated by user/project.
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