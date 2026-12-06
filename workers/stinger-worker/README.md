# STINGER Background Worker

## Local validation

```bash
npm install --prefix workers/stinger-worker
npm --prefix workers/stinger-worker run check
```

## Render service configuration

Create a **Background Worker** service only after the Supabase migration and Edge Function changes have been activated through the approved KSI release process.

- Runtime: Node
- Node version: 22
- Root directory: repository root
- Build command: `npm install --prefix workers/stinger-worker --omit=dev`
- Start command: `npm --prefix workers/stinger-worker start`
- No inbound port or public HTTP endpoint is required.

Choose the compute plan in Render after reviewing its current price. Do not provision a paid plan automatically.

## Required environment variables

Set these as encrypted service environment variables:

- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`
- `STINGER_WORKER_SECRET`

Optional:

- `STINGER_WORKER_POLL_INTERVAL_MS` (default: 5000; allowed range: 1000–60000)

Generate a high-entropy random value for `STINGER_WORKER_SECRET` and configure the exact same value as an Edge Function secret for `command-center`. Never put it in frontend variables, source files, GitHub Actions logs, or chat messages.

The service-role key must exist only in the private worker environment. Do not paste it into KSI's browser configuration or commit it to the repository.

## Activation order

1. Apply the existing durable-task migration to the intended Supabase project using the approved migration workflow.
2. Deploy the updated `command-center` Edge Function with `STINGER_WORKER_SECRET`.
3. Create the Render Background Worker and configure its encrypted variables.
4. Start with one worker instance; validate queue claiming, lease renewal, task completion, process restart, and GitHub PR reconciliation.
5. Only increase concurrency after proving idempotency and isolation.

No Render service is created by this repository file. Creating or deploying the service is a separate infrastructure action and may incur charges.
