# STINGER Phase 7.4 — Command Center candidate runtime manifest

**Source branch:** `ksi/stinger-phase-7-worker-activation`  
**Source tree checkpoint:** `7bb9f61dba444736fc5cb6e3b19fdb571c2c42ed`  
**Target:** Supabase Edge Function `command-center`  
**Purpose:** Candidate source inventory for the Phase 6 KNIA-integrated release. This is not deployment authorization.

## Candidate runtime files

The candidate inventory contains all 30 non-test TypeScript files in the function directory and the three shared source files imported from `src/lib/`.

| Path | Git blob SHA |
|---|---|
| `supabase/functions/command-center/agent-memory.ts` | `c3bc66b532be19f76f3c9848bd527682458d9dd6` |
| `supabase/functions/command-center/authorization.ts` | `888f0fbaed64a07bdcb12e36a1882a096813f6f1` |
| `supabase/functions/command-center/browser-automation.ts` | `2a9917f5a3ded6a09e42327c033d026135260333` |
| `supabase/functions/command-center/file-processing.ts` | `eff49acfe2605b5ab0f24c9325a46e44ff2b47ba` |
| `supabase/functions/command-center/generated-files.ts` | `4e8b269f4aeb3bbdbf14a37bf863bf2dc954f622` |
| `supabase/functions/command-center/github-ref.ts` | `a66ff29e1427daa5f9f40385aa74b013964d419f` |
| `supabase/functions/command-center/http-guards.ts` | `d6b9158c6c11d2a49446194d228dcf32f43e4296` |
| `supabase/functions/command-center/index.ts` | `a57f12ec8350df924c0ee38a4b82ff2860da9f98` |
| `supabase/functions/command-center/integration-config.ts` | `933eacb8ae821dc783e810f6287cf24fda87ae0c` |
| `supabase/functions/command-center/integration-project.ts` | `26e9d90b43e6c3e9c9273397c164cfa3fa545fc4` |
| `supabase/functions/command-center/ks-c-spec.ts` | `11d34d931e7596579ed85d8bd3eda04f40739013` |
| `supabase/functions/command-center/model-output.ts` | `866bd8ee0d22288de73c2c1e62997762e98f9914` |
| `supabase/functions/command-center/multi-ai-collaboration.ts` | `a2ae8d82d2b517f9e95040a81a6c196776655bd5` |
| `supabase/functions/command-center/native-agent-orchestration.ts` | `65ea7f047f273d8a4acf8cdcc9c52f52dac52b1b` |
| `supabase/functions/command-center/native-agent-security.ts` | `698f408b555fd0c0b8e5a99f3504ad5805b2750e` |
| `supabase/functions/command-center/native-intelligence-engines.ts` | `3f3c100399e6f1ec30f68c062985268dfdc14386` |
| `supabase/functions/command-center/native-intelligence.ts` | `6b865d8faf355e0dee8c7259f3cfb203cae47d91` |
| `supabase/functions/command-center/nemotron-provider.ts` | `bcb69de6909e182d5ac867c1cffc2dd8f2a97676` |
| `supabase/functions/command-center/operation-policy.ts` | `cf7f7dcbd20ed1636ce5fe5917d6cf1e4c1d274b` |
| `supabase/functions/command-center/pr-checks.ts` | `bebb63ce460f9b1e6220e979262f7c41f5c7df9c` |
| `supabase/functions/command-center/programmer-tools.ts` | `ca528ec377e439493c772130139c35b5169c821a` |
| `supabase/functions/command-center/provider-health.ts` | `cc961722bc0c4da365a545275542492aaeacda0c` |
| `supabase/functions/command-center/provider-http.ts` | `7f1e148bc8cacfb495abae21f9325902bd16fb28` |
| `supabase/functions/command-center/provider-routing.ts` | `18f490395bd3729e279153054a79e8459d17edda` |
| `supabase/functions/command-center/stinger-task-utils.ts` | `d280e50f40a98840f8db58558b8c551c17b409fa` |
| `supabase/functions/command-center/storage-errors.ts` | `7e532ca63926729d7c465845d842c0d35b5bbbaa` |
| `supabase/functions/command-center/supabase-project-url.ts` | `bf1b71e6c7624e175519ed467598642a468df07a` |
| `supabase/functions/command-center/task-orchestration.ts` | `b5e376738abfca6691c52f98ca5a5408b9a28b07` |
| `supabase/functions/command-center/test-engineer-tools.ts` | `8ab551f82028ffa0bd7c2bbd49c86a903e2322e6` |
| `supabase/functions/command-center/worker-auth.ts` | `07cdbc68bcc0ac3b1acdb745df44531b50a668f9` |
| `src/lib/secret-redaction.ts` | `cd4539cd9c4a278d899b8638962c572230b7a515` |
| `src/lib/specialists/ks-s.ts` | `6b2123f0b6971b62f12c768abe4dac810784b602` |
| `src/lib/specialists/multi-ai-teams.ts` | `3dc563bfdafa4b37e14fa68ef397455b1db29802` |

## External runtime imports observed at the entrypoint

- `npm:@supabase/supabase-js@2`
- `npm:fflate@0.8.2`

## Required checks before this becomes an approved deployment manifest

- [ ] Trace the complete transitive import graph, including any non-TypeScript runtime/configuration files.
- [ ] Confirm every listed file is required by the runtime graph or deliberately retained for compatibility.
- [ ] Compare the exact candidate files against the version-164 production bundle and inspect all changed runtime behavior.
- [ ] Run Deno tests/type-check and the isolated database workflow on the same reviewed source commit.
- [ ] Verify candidate `verify_jwt=false` is protected by handler-level user JWT verification and worker API-key-plus-secret authentication; verify feature/cost gates, CORS, request limits, secret redaction, and lease fencing. Preserve v164 rollback `verify_jwt=true`.
- [ ] Record the exact prior-version recovery method and post-deploy health checks.

**Status:** Candidate inventory recorded; dependency closure and deployment approval remain pending. No production deployment has occurred.


## Static import-closure audit — 2026-12-19

The 30 function-directory TypeScript files and three shared `src/lib/` files were re-fetched from the working branch. Their Git blob SHAs match the entries above.

- Entrypoint direct imports: 27 function-local modules plus all three shared source modules.
- Additional transitive function-local modules: `native-agent-security.ts` and `test-engineer-tools.ts`.
- Important transitive edges: `native-intelligence.ts` imports the security and Test Engineer contracts; `native-agent-orchestration.ts` imports security, intelligence, and Test Engineer contracts; `agent-memory.ts` imports intelligence and security; `native-intelligence-engines.ts` imports intelligence and Nemotron provider; `task-orchestration.ts` imports HTTP guards; `multi-ai-collaboration.ts` imports shared `multi-ai-teams.ts`.
- The entrypoint contains no dynamic `import()` or `import.meta` resource references.
- External runtime packages: `npm:@supabase/supabase-js@2` and `npm:fflate@0.8.2`.

This closes the source-level static import inventory. It does **not** yet prove Supabase CLI 2.67.1 packages the three imports outside `supabase/functions/`. A local, non-production CLI serve/bundle test is still required before this manifest can be approved for release.


## Production v164 path reconciliation — 2026-12-19

The candidate set was compared with the preserved v164 source snapshot by exact path:

- Candidate: 33 files.
- Production v164: 25 files.
- Shared paths: 25.
- Candidate-only paths: 8 (the seven KNIA function modules plus `src/lib/specialists/multi-ai-teams.ts`).
- Production-only paths: 0.

Thus every source path in the v164 snapshot is retained in the candidate, and all eight additions are accounted for by the KNIA integration. This validates path coverage only; it does not replace runtime compatibility or behavior testing.

**Release status:** source manifest reconciled; CLI packaging of the shared `src/lib/` imports and isolated v164 rollback reconstruction remain unverified and are still release blockers.


## v164 rollback snapshot integrity check — 2026-12-19

The preserved v164 JSON snapshot was parsed and statically audited:

- 25 unique source paths and 25 string contents.
- Every path stays inside the allowed function/shared-source roots.
- The entrypoint exists; all 25 files are reachable through captured relative static imports; no unresolved local static import or unreachable file remains.
- Recorded source checksum: `7dd574f08854983ffe42f405d9ae75346a9d780037eef63182d1f2944a40cddf`.
- A limited scan for common literal token/private-key patterns found no match.

This is structural validation of the saved source. It is not a filesystem reconstruction or a Supabase CLI restore/bundle test. Do not describe rollback as end-to-end tested until the isolated reconstruction and pinned CLI validation pass.


## Final CLI candidate and v164 recovery verification — 2026-12-19

This section supersedes the earlier pending local-bundle and rollback-test notes above.

Pinned Supabase CLI 2.67.1 workflow run `50555345360` completed successfully:

- Candidate job `155993409824`: local isolated stack started; the candidate `command-center` function loaded and returned HTTP 200 to CORS preflight; stack shutdown succeeded.
- v164 recovery job `155993409604`: the 25-file snapshot was reconstructed in a temporary workspace; the restored function loaded and returned HTTP 200 to CORS preflight; stack shutdown succeeded.

The same reviewed commit `3b936f04620fa7b045dda902f2e5845a02a0b23d` also passed PR validation run `50555345323` and Security Scan run `50555345322`.

**Manifest preparation status: COMPLETE for non-production technical validation.** The candidate file inventory, import closure, source SHAs, v164 path coverage, candidate local load, and isolated v164 recovery load have all been checked. This does not authorize or perform production deployment, migration, worker activation, secret changes, or PR merge.
