# KS-I Operational Event Persistence — 2026-12-11

## Implemented in source

- Owner-scoped operational event table with no request body, prompt, file contents or credentials.
- Strict component, operation, outcome, duration and error-code constraints.
- Unique (user_id, request_id) key for idempotent upsert.
- Service-role-only event recording RPC.
- Owner-only read policy.
- STINGER execution success/failure instrumentation.
- Read-only Edge Function action to retrieve bounded events in the KS-I OperationalEvent shape.
- Client helper to retrieve the event stream.

## Limits

- Only STINGER repository execution is instrumented in this change.
- The event table and RPC are not deployed or migrated in production.
- KS-I metrics can only use events after the migration is applied and new executions record events.
- No prompt, context, request payload, code, credentials or raw provider response is stored.
- This is not yet full telemetry for all 13 components, nor a dashboard or predictive analytics engine.
