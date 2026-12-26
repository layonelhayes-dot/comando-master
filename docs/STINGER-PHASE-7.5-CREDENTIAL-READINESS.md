# STINGER Phase 7.5 — Credential readiness

**Status:** preparation implemented; credential presence and ownership verification still pending.
**Scope:** no credential values were read, generated, copied, rotated, or written during this phase preparation.

## 1. Credential inventory

### GitHub Actions repository secrets

These exact names are consumed by `.github/workflows/stinger-queue-worker.yml`:

| Name | Purpose | Required shape |
|---|---|---|
| `SUPABASE_URL` | HTTPS URL for the intended Supabase project | Project URL, HTTPS, no embedded credentials/query |
| `SUPABASE_SECRET_KEY` (preferred) or `SUPABASE_SERVICE_ROLE_KEY` (compatibility name) | Worker server API key | Modern `sb_secret_...` key; a legacy JWT with `role=service_role` remains supported during migration. Never use publishable/anon keys |
| `STINGER_WORKER_SECRET` | Independent worker-to-function shared secret | At least 32 non-whitespace characters; independent from the Supabase API key |

The worker sends the Supabase API key only in the `apikey` header and sends the independent worker secret in `x-stinger-worker-secret`. It does not put an API key in `Authorization: Bearer`, because modern `sb_secret_` keys are not JWTs. The Edge Function resolves `SUPABASE_SECRET_KEYS.default` (with legacy environment fallback) and verifies both independent credentials.

The repository Actions variable `STINGER_WORKER_ENABLED` must remain unset or `false` until a separately approved activation. The Supabase Edge Function gate `STINGER_ASYNC_WORKER_ENABLED` must also remain disabled. A successful credential check does not enable either gate.

### Supabase Edge Function environment

The deployed `command-center` function reads these Supabase-managed variables:

- `SUPABASE_URL`
- `SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`

Supabase reserves the `SUPABASE_` prefix for injected variables; do not attempt to create custom secrets with that prefix.

Custom Edge Function secrets identified in the candidate source:

| Name | Purpose | Handling |
|---|---|---|
| `STINGER_WORKER_SECRET` | Independent worker authentication | Must match the GitHub Actions secret byte-for-byte |
| `KSI_INTEGRATION_ENCRYPTION_KEY` | AES-GCM key derivation for the integration vault | Minimum 32 characters; preserve the existing value |

**Critical:** changing `KSI_INTEGRATION_ENCRYPTION_KEY` can make previously encrypted integration credentials unreadable. Do not generate a replacement or rotate it without a separately planned vault migration and recovery test.

### Optional provider and integration credentials

These are not required to start the queue poller. They are only needed when the corresponding provider/integration is intentionally used:

- Models: `OPENAI_API_KEY`, `GEMINI_API_KEY`, `ANTHROPIC_API_KEY`, `DEEPSEEK_API_KEY`, `KSI_NEMOTRON_API_KEY` (or the supported `NVIDIA_NEMOTRON_API_KEY` fallback), `GROQ_API_KEY`, `OPENROUTER_API_KEY`.
- Repository access: `COMMAND_CENTER_GITHUB_TOKEN` (or `GITHUB_TOKEN`).
- Search/browser: `TAVILY_API_KEY`, `BROWSERLESS_API_KEY`.
- Deployment integrations: `VERCEL_TOKEN`, `RENDER_API_KEY`.

Do not add unused provider credentials just to make a checklist look complete. Keep provider keys in the server-side integration vault/Edge Function secret store, never in the APK, browser bundle, repository, issue, or workflow logs.

## 2. Implemented safeguards

- Updated `.github/workflows/stinger-queue-worker.yml` to validate URL shape, service-role JWT claim, worker-secret minimum length, and credential separation before a queue cycle. The values are never printed.
- Added `.github/workflows/stinger-credential-readiness.yml`, a manual-only workflow that checks the three GitHub Actions secrets without starting the worker or calling Supabase.
- Added `persist-credentials: false` to the worker checkout.
- Kept the worker activation condition `vars.STINGER_WORKER_ENABLED == 'true'`; no gate was enabled.
- No production secret was read or changed.

## 3. Verification limitations

The connected GitHub integration does not expose repository Actions secret APIs. The connected Supabase integration does not expose the Edge Function secrets list/set operations. Therefore the actual presence, equality, and validity of the existing secret values cannot be asserted from this session.

The Supabase project remains healthy, and the deployed `command-center` remains version 164 with `verify_jwt=true`. This confirms deployment metadata only, not the presence of custom Edge Function secrets.

The candidate worker authentication contract supports the modern `sb_secret_` API key and the legacy `service_role` JWT. Modern keys are sent only through `apikey`; the candidate Command Center uses `verify_jwt=false` and performs explicit handler-level authentication for both worker requests and user JWTs. The preserved v164 rollback configuration keeps `verify_jwt=true`. This is a branch-only change and is not production deployment approval.

## 4. Remaining 7.5 gates

- [x] Inventory the exact GitHub Actions worker secrets.
- [x] Inventory the custom Edge Function secrets and Supabase-injected environment variables.
- [x] Separate mandatory worker credentials from optional model/integration credentials.
- [x] Add non-disclosing GitHub credential-shape validation.
- [x] Add a manual credential-readiness workflow that cannot execute a worker cycle.
- [ ] Confirm the three GitHub Actions secrets exist and pass the manual readiness workflow.
- [ ] Confirm `STINGER_WORKER_SECRET` exists in Supabase Edge Function secrets and matches the GitHub Actions value, without displaying either value.
- [ ] Confirm `KSI_INTEGRATION_ENCRYPTION_KEY` exists and preserve its current value; do not rotate.
- [ ] Confirm both worker gates remain disabled after the checks.
- [ ] Obtain separate approval before any secret write, key rotation, gate activation, migration, deployment, or worker execution.

**Phase 7.5 cannot be marked complete until the presence and cross-platform consistency checks above pass.** No credential values should be sent in chat. Use the provider secret fields directly in their respective dashboards.

## 5. Safe manual verification

When the repository secrets have been configured, run GitHub Actions workflow **STINGER credential readiness (no worker execution)** using `workflow_dispatch`. It only validates the GitHub-side values and does not call the queue, Supabase API, model providers, or any paid service.

The Supabase-side check must be performed in the project's Edge Function Secrets page by confirming names only. Never reveal or copy the values into chat. Compare the worker secret through a secure secret manager or regenerate both copies together only after explicit approval; do not paste it into a workflow log.

## 6. Current non-production boundary

- Production Edge Function: version 164, `verify_jwt=true`.
- Worker workflow: disabled unless `STINGER_WORKER_ENABLED=true`.
- Supabase async worker gate: must remain disabled.
- No production migration, deployment, secret write, worker provisioning, queue claim, paid provider call, PR merge, or `main` change was performed by this preparation.
