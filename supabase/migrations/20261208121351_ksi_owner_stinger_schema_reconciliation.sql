-- Reconcile live owner-only KSI schema and STINGER persistence with versioned migrations.
-- Idempotent: these objects were provisioned directly before the migration ledger was synchronized.
begin;
alter table public.ksi_members add column if not exists role text not null default 'member';
alter table public.ksi_members drop constraint if exists ksi_members_role_check;
alter table public.ksi_members add constraint ksi_members_role_check check (role in ('owner','member'));
create unique index if not exists ksi_members_single_owner on public.ksi_members(role) where role='owner';
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
create or replace function private.ksi_caller_is_owner()
returns boolean language sql stable security definer set search_path=''
as $$ select exists(select 1 from public.ksi_members m where m.user_id=(select auth.uid()) and m.role='owner' and m.status='approved'); $$;
revoke all on function private.ksi_caller_is_owner() from public, anon;
grant execute on function private.ksi_caller_is_owner() to authenticated, service_role;

create table if not exists public.ksi_project_chats (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 repository text not null check(repository ~ '^[A-Za-z0-9_.-]{1,100}/[A-Za-z0-9_.-]{1,100}$' and repository !~ '(^|/)\.{1,2}(/|$)'),
 title text not null default '', created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(), last_message_at timestamptz,
 unique(user_id,repository), unique(id,user_id,repository)
);
create table if not exists public.ksi_project_chat_messages (
 id uuid primary key default gen_random_uuid(), chat_id uuid not null,
 user_id uuid not null references auth.users(id) on delete cascade, repository text not null,
 ordinal bigint not null check(ordinal>=0), role text not null check(role in ('user','assistant')),
 body text not null check(char_length(body) between 1 and 8000),
 agent text check(agent is null or char_length(agent)<=100), created_at timestamptz not null default now(),
 unique(chat_id,ordinal),
 foreign key(chat_id,user_id,repository) references public.ksi_project_chats(id,user_id,repository) on delete cascade
);
create index if not exists ksi_project_chats_user_updated_idx on public.ksi_project_chats(user_id,updated_at desc);
create index if not exists ksi_project_chat_messages_history_idx on public.ksi_project_chat_messages(chat_id,ordinal);
create index if not exists ksi_project_chat_messages_user_idx on public.ksi_project_chat_messages(user_id);
create index if not exists ksi_project_chat_messages_chat_owner_repo_idx on public.ksi_project_chat_messages(chat_id,user_id,repository);

create table if not exists public.stinger_tasks (
 id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade,
 project text not null check(project ~ '^[A-Za-z0-9_.-]{1,100}/[A-Za-z0-9_.-]{1,100}$' and project !~ '(^|/)\.{1,2}(/|$)'),
 title text not null check(char_length(title) between 1 and 160),
 request text not null check(char_length(request) between 3 and 8000),
 state text not null default 'queued' check(state in ('queued','planning','awaiting_confirmation','running','checkpointed','retry_wait','completed','failed','cancelled')),
 step text not null default 'queued' check(char_length(step)<=160),
 checkpoint jsonb not null default '{}'::jsonb check(pg_column_size(checkpoint)<=32768),
 evidence jsonb not null default '{}'::jsonb check(pg_column_size(evidence)<=32768),
 attempts integer not null default 0 check(attempts between 0 and 20),
 max_attempts integer not null default 3 check(max_attempts between 1 and 20),
 idempotency_key text not null check(idempotency_key ~ '^[A-Za-z0-9:_-]{16,128}$'),
 lease_until timestamptz, available_at timestamptz not null default now(),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 unique(user_id,project,idempotency_key)
);
create index if not exists stinger_tasks_user_project_updated_idx on public.stinger_tasks(user_id,project,updated_at desc);
create index if not exists stinger_tasks_available_queue_idx on public.stinger_tasks(state,available_at,created_at) where state in ('queued','retry_wait','checkpointed');

create table if not exists public.stinger_project_memory (
 id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade,
 project text not null check(project ~ '^[A-Za-z0-9_.-]{1,100}/[A-Za-z0-9_.-]{1,100}$' and project !~ '(^|/)\.{1,2}(/|$)'),
 memory_key text not null check(memory_key ~ '^[a-z0-9][a-z0-9._:-]{0,79}$'),
 content text not null check(char_length(content) between 3 and 8000),
 source_task_id uuid references public.stinger_tasks(id) on delete set null,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 unique(user_id,project,memory_key)
);
create index if not exists stinger_project_memory_lookup_idx on public.stinger_project_memory(user_id,project,updated_at desc);
create index if not exists stinger_project_memory_source_task_idx on public.stinger_project_memory(source_task_id);

alter table public.ksi_project_chats enable row level security;
alter table public.ksi_project_chat_messages enable row level security;
alter table public.stinger_tasks enable row level security;
alter table public.stinger_project_memory enable row level security;
drop policy if exists ksi_project_chats_select_own on public.ksi_project_chats;
drop policy if exists ksi_project_chats_insert_own on public.ksi_project_chats;
drop policy if exists ksi_project_chats_update_own on public.ksi_project_chats;
drop policy if exists ksi_project_chats_delete_own on public.ksi_project_chats;
create policy ksi_project_chats_select_own on public.ksi_project_chats for select to authenticated using((select auth.uid())=user_id and private.ksi_caller_is_owner());
create policy ksi_project_chats_insert_own on public.ksi_project_chats for insert to authenticated with check((select auth.uid())=user_id and private.ksi_caller_is_owner());
create policy ksi_project_chats_update_own on public.ksi_project_chats for update to authenticated using((select auth.uid())=user_id and private.ksi_caller_is_owner()) with check((select auth.uid())=user_id and private.ksi_caller_is_owner());
create policy ksi_project_chats_delete_own on public.ksi_project_chats for delete to authenticated using((select auth.uid())=user_id and private.ksi_caller_is_owner());
drop policy if exists ksi_project_chat_messages_select_own on public.ksi_project_chat_messages;
drop policy if exists ksi_project_chat_messages_insert_own on public.ksi_project_chat_messages;
drop policy if exists ksi_project_chat_messages_update_own on public.ksi_project_chat_messages;
drop policy if exists ksi_project_chat_messages_delete_own on public.ksi_project_chat_messages;
create policy ksi_project_chat_messages_select_own on public.ksi_project_chat_messages for select to authenticated using((select auth.uid())=user_id and private.ksi_caller_is_owner());
create policy ksi_project_chat_messages_insert_own on public.ksi_project_chat_messages for insert to authenticated with check((select auth.uid())=user_id and private.ksi_caller_is_owner());
create policy ksi_project_chat_messages_update_own on public.ksi_project_chat_messages for update to authenticated using((select auth.uid())=user_id and private.ksi_caller_is_owner()) with check((select auth.uid())=user_id and private.ksi_caller_is_owner());
create policy ksi_project_chat_messages_delete_own on public.ksi_project_chat_messages for delete to authenticated using((select auth.uid())=user_id and private.ksi_caller_is_owner());
revoke all on table public.stinger_tasks,public.stinger_project_memory from public,anon,authenticated;
grant all on table public.stinger_tasks,public.stinger_project_memory to service_role;
revoke all on table public.ksi_project_chats,public.ksi_project_chat_messages from public,anon,authenticated;
grant select,insert,update,delete on table public.ksi_project_chats,public.ksi_project_chat_messages to authenticated;
grant all on table public.ksi_project_chats,public.ksi_project_chat_messages to service_role;

create or replace function public.ksi_claim_stinger_task(p_user_id uuid,p_lease_seconds integer default 120)
returns setof public.stinger_tasks language plpgsql set search_path=''
as $$
declare claimed_id uuid;
begin
 if p_user_id is null or p_lease_seconds<15 or p_lease_seconds>900 then raise exception 'Invalid STINGER task lease duration'; end if;
 update public.stinger_tasks set state='failed',step='retry_limit_reached',lease_until=null,updated_at=pg_catalog.now()
 where user_id=p_user_id and attempts>=max_attempts and (state in ('queued','retry_wait','checkpointed') or (state='running' and lease_until<pg_catalog.now()));
 select id into claimed_id from public.stinger_tasks where user_id=p_user_id and available_at<=pg_catalog.now()
 and (state in ('queued','retry_wait','checkpointed') or (state='running' and lease_until<pg_catalog.now()))
 and attempts<max_attempts order by available_at,created_at limit 1 for update skip locked;
 if claimed_id is null then return; end if;
 return query update public.stinger_tasks set state='running',step='running',attempts=attempts+1,
 lease_until=pg_catalog.now()+pg_catalog.make_interval(secs=>p_lease_seconds),updated_at=pg_catalog.now()
 where id=claimed_id and user_id=p_user_id returning *;
end; $$;
revoke all on function public.ksi_claim_stinger_task(uuid,integer) from public,anon,authenticated;
grant execute on function public.ksi_claim_stinger_task(uuid,integer) to service_role;
commit;
