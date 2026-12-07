# Lovable schema activation — KSI / STINGER

This is a handoff specification for Lovable. It is not permission to apply changes to production. Follow AGENTS.md: database schema is managed by Lovable; do not hand-edit supabase/migrations or drizzle.

## Scope

Use the existing migration files in the feature branch as schema reference, then generate the required changes through Lovable: 202612050006_stinger_durable_tasks_and_memory.sql, 202612060001_harden_ksi_database_privileges_and_rls.sql, 202612060002_stinger_retry_backoff.sql and 202612060004_ksi_repository_chat_history.sql.

Do not activate 202612060003_stinger_global_queue_claim.sql for the current product mode. It is for a continuously hosted worker, which has been deliberately deferred.

## Mandatory single-owner data policy

The application is a private, single-owner KSI installation. The Edge Function checks KSI_OWNER_USER_ID. Direct Supabase access must enforce the same owner boundary; approved membership alone is not sufficient.

1. Add a server-managed role field to ksi_members, constrained to owner/member, with a partial unique index ensuring at most one owner.
2. Assign role=owner only to the Auth user UUID matching KSI_OWNER_USER_ID. Keep that membership status approved. All other accounts remain non-owner.
3. Prevent authenticated users from changing their own role or status. Only service_role/Lovable administrative workflow may assign owner.
4. Update RLS for ksi_chat_messages, ksi_project_chats and ksi_project_chat_messages so SELECT/INSERT/UPDATE/DELETE require auth.uid() to have role=owner and status=approved.
5. Keep stinger_tasks and stinger_project_memory inaccessible to anon/authenticated direct table access; the authenticated Edge Function service role performs those operations after owner validation.
6. Keep ksi_members self-read limited to the caller's own row. Do not expose other members or owner UUID to public clients.
7. Revoke EXECUTE on public.rls_auto_enable() from PUBLIC, anon and authenticated while preserving its event-trigger behavior. Audit all SECURITY DEFINER functions.

## Required schema

- stinger_tasks: user/project-scoped state machine, bounded checkpoint/evidence, attempts, idempotency key, lease_until and available_at.
- stinger_project_memory: unique (user_id, project, memory_key), bounded content and optional source task reference.
- ksi_project_chats: unique (user_id, repository).
- ksi_project_chat_messages: unique (chat_id, ordinal), role constraints and composite foreign key tying chat_id, user_id and repository.
- Add indexes for user/project lookup, queue eligibility, retry availability and chat ordinal ordering.

## Validation requirements

- Confirm all four tables, columns, constraints, foreign keys and indexes exist in the intended Supabase project.
- Confirm RLS is enabled on every user-facing table.
- Negative tests: anon cannot read/write; non-owner authenticated users cannot access KSI chat or membership-protected data; owner accesses only their own repository records.
- Confirm tasks/memory are not directly accessible to authenticated clients and are accessible only through the service-role Edge Function after owner validation.
- Confirm rls_auto_enable() cannot be invoked through /rest/v1/rpc by anon or authenticated.
- Confirm owner role cannot be self-assigned or changed by an authenticated client.
- Run Supabase security/performance issue checks after schema changes.
- Do not deploy Edge Functions or apply changes to production until the user explicitly authorizes that step.

## Required server secret

Configure KSI_OWNER_USER_ID through Lovable-managed Edge Function secrets using the immutable UUID of the owner in Authentication → Users. Never put the UUID in frontend code, repository files, logs or chat. The secret must match the owner role record. Do not ask for the UUID in ordinary chat.

## AI gateway and secrets

Respect AGENTS.md: keep model calls on Lovable AI gateway where required, keep LOVABLE_API_KEY out of browser code, and manage provider secrets only through Lovable Secrets. Do not put secret values in source control.