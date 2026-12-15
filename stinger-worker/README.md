# STINGER background worker

This package is a queue poller for the durable task protocol in the Supabase `command-center` Edge Function. It does not contain provider keys or GitHub credentials and never writes to GitHub directly. The Edge Function validates the task lease, consumed approval, project/branch/SHA digest, then performs the approved STINGER operation.

## Required server environment

Configure these values only in the server-side environments:

- `SUPABASE_URL`: HTTPS URL of the KSI Supabase project.
- `SUPABASE_SERVICE_ROLE_KEY`: service-role key. Never expose it to the browser, APK, repository, or logs.
- `STINGER_WORKER_SECRET`: random shared secret with at least 32 characters. Set the exact same value in the worker and the Supabase Edge Function secrets.

The internal Edge Function route requires **both** the Supabase service-role credential (`Authorization: Bearer` and `apikey`) and the independent `STINGER_WORKER_SECRET` header. The service-role key is not replaced by the worker secret; both remain server-only.
- `STINGER_ASYNC_WORKER_ENABLED=true` in the Edge Function environment. Keep this disabled until the migration, worker service and secret are all configured.

Optional:
- `STINGER_WORKER_POLL_MS`: 1000–60000 ms (default 5000).
- `STINGER_WORKER_LEASE_SECONDS`: 60–900 seconds (default 300).

Generate a secret outside the repository (for example, a password manager or a cryptographically secure local generator). Do not commit it.

## Run locally

Node.js 22 or later:

```sh
node --check stinger-worker/worker.mjs
node stinger-worker/worker.mjs
```

Tests:

```sh
node --test stinger-worker/worker.test.mjs
```

## Render background worker settings

Create a **Background Worker** from this repository, using the selected branch:

- Runtime: Node
- Build command: `node --check stinger-worker/worker.mjs`
- Start command: `node stinger-worker/worker.mjs`
- Root directory: repository root
- Environment variables: the three required values above, plus optional poll/lease values if needed.

Do not sync or deploy this service until the Supabase migrations have been approved and applied and both secrets have been configured. The worker service may incur recurring compute charges.

## Failure and recovery policy

- Queue claims are atomic through `ksi_claim_stinger_task` and fenced by a UUID lease token.
- The worker processes one claimed task at a time.
- The Edge Function renews the lease while processing and finalizes through the lease-aware RPC.
- A lost response is not replayed automatically. Expired running tasks become `failed` with `outcome=uncertain` and `reviewRequired=true`.
- A task with uncertain external effects must be reviewed before a new approval is issued.
- SIGTERM/SIGINT stop new polling and prevent additional task claims within an already loaded batch; the in-flight Edge Function request is allowed to finish.

This worker is not operational until the migration is applied and the external service is provisioned with the server secrets.


## Activation order — do not enable async early

1. Confirm the target Supabase project's migration ledger already contains `20261215183038`, `20261215183055` and `20261215183108`. These three migrations were applied and verified for project `yhesbpspjprmeuehxwyp` on 2026-12-15. **Do not reapply them.**
2. Review and validate the `command-center` Edge Function changes in CI and in a non-production test before deployment.
3. Deploy the reviewed `command-center` Edge Function through the controlled Supabase deployment workflow.
4. Set `STINGER_WORKER_SECRET` in Supabase Edge Function secrets. Use a cryptographically random value of at least 32 characters.
5. Create the Render Background Worker from the repository. Use Node runtime, repository root as the root directory, build command `node --check stinger-worker/worker.mjs`, and start command `node stinger-worker/worker.mjs`.
6. Configure Render with `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` and the exact same `STINGER_WORKER_SECRET`. Never put the service-role key or shared secret in Git, browser code, APK, logs or a PR.
7. Confirm the worker is healthy and polling. Only then set `STINGER_ASYNC_WORKER_ENABLED=true` in the Edge Function.
8. Submit one low-risk task with explicit owner approval and verify the persisted task reaches `completed` in the KSI task history.

Keep the async flag unset/false until all preceding steps succeed. The worker service can incur recurring compute charges; no service has been provisioned by this code change. The synchronous path remains available and now uses the same lease-fenced executor; this does not mean the background worker has been activated.
