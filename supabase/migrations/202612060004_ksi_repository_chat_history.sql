-- Durable, repository-scoped KSI conversation history.
-- One conversation per authenticated user and GitHub repository; KSI, STINGER
-- and KS-C share this conversation rather than creating component-specific chats.
create table if not exists public.ksi_project_chats (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  repository text not null check (
    repository ~ '^[A-Za-z0-9_.-]{1,100}/[A-Za-z0-9_.-]{1,100}$'
    and repository !~ '(^|/)\.{1,2}(/|$)'
  ),
  title text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_message_at timestamptz,
  unique (user_id, repository),
  unique (id, user_id, repository)
);

create table if not exists public.ksi_project_chat_messages (
  id uuid primary key default gen_random_uuid(),
  chat_id uuid not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  repository text not null,
  ordinal bigint not null check (ordinal >= 0),
  role text not null check (role in ('user','assistant')),
  body text not null check (char_length(body) between 1 and 8000),
  agent text check (agent is null or char_length(agent) <= 100),
  created_at timestamptz not null default now(),
  foreign key (chat_id, user_id, repository)
    references public.ksi_project_chats(id, user_id, repository)
    on delete cascade,
  unique (chat_id, ordinal)
);

create index if not exists ksi_project_chats_user_updated_idx
  on public.ksi_project_chats(user_id, updated_at desc);
create index if not exists ksi_project_chat_messages_history_idx
  on public.ksi_project_chat_messages(chat_id, ordinal asc);

alter table public.ksi_project_chats enable row level security;
alter table public.ksi_project_chat_messages enable row level security;

revoke all on table public.ksi_project_chats from public, anon;
revoke all on table public.ksi_project_chat_messages from public, anon;
grant select, insert, update, delete on public.ksi_project_chats to authenticated;
grant select, insert, update, delete on public.ksi_project_chat_messages to authenticated;

drop policy if exists ksi_project_chats_select_own on public.ksi_project_chats;
create policy ksi_project_chats_select_own on public.ksi_project_chats
  for select to authenticated
  using ((select auth.uid()) = user_id and exists (select 1 from public.ksi_members m where m.user_id = (select auth.uid()) and m.status = 'approved'));

drop policy if exists ksi_project_chats_insert_own on public.ksi_project_chats;
create policy ksi_project_chats_insert_own on public.ksi_project_chats
  for insert to authenticated
  with check ((select auth.uid()) = user_id and exists (select 1 from public.ksi_members m where m.user_id = (select auth.uid()) and m.status = 'approved'));

drop policy if exists ksi_project_chats_update_own on public.ksi_project_chats;
create policy ksi_project_chats_update_own on public.ksi_project_chats
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id and exists (select 1 from public.ksi_members m where m.user_id = (select auth.uid()) and m.status = 'approved'));

drop policy if exists ksi_project_chats_delete_own on public.ksi_project_chats;
create policy ksi_project_chats_delete_own on public.ksi_project_chats
  for delete to authenticated
  using ((select auth.uid()) = user_id and exists (select 1 from public.ksi_members m where m.user_id = (select auth.uid()) and m.status = 'approved'));

drop policy if exists ksi_project_chat_messages_select_own on public.ksi_project_chat_messages;
create policy ksi_project_chat_messages_select_own on public.ksi_project_chat_messages
  for select to authenticated
  using ((select auth.uid()) = user_id and exists (select 1 from public.ksi_members m where m.user_id = (select auth.uid()) and m.status = 'approved'));

drop policy if exists ksi_project_chat_messages_insert_own on public.ksi_project_chat_messages;
create policy ksi_project_chat_messages_insert_own on public.ksi_project_chat_messages
  for insert to authenticated
  with check ((select auth.uid()) = user_id and exists (select 1 from public.ksi_members m where m.user_id = (select auth.uid()) and m.status = 'approved'));

drop policy if exists ksi_project_chat_messages_update_own on public.ksi_project_chat_messages;
create policy ksi_project_chat_messages_update_own on public.ksi_project_chat_messages
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id and exists (select 1 from public.ksi_members m where m.user_id = (select auth.uid()) and m.status = 'approved'));

drop policy if exists ksi_project_chat_messages_delete_own on public.ksi_project_chat_messages;
create policy ksi_project_chat_messages_delete_own on public.ksi_project_chat_messages
  for delete to authenticated
  using ((select auth.uid()) = user_id and exists (select 1 from public.ksi_members m where m.user_id = (select auth.uid()) and m.status = 'approved'));
