-- KSI access approval and shared team chat.
create table if not exists public.ksi_members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  created_at timestamptz not null default now(),
  approved_at timestamptz
);
create index if not exists ksi_members_status_idx on public.ksi_members(status);

-- Preserve existing accounts when migrating from the former single-owner gate.
insert into public.ksi_members (user_id, email, status, approved_at)
select id, email, 'approved', now()
from auth.users
where lower(email) = lower('layonelff10@gmail.com')
on conflict (user_id) do nothing;

create table if not exists public.ksi_access_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  token_hash text not null unique,
  decision text not null default 'pending' check (decision in ('pending','approved','rejected')),
  expires_at timestamptz not null default (now() + interval '48 hours'),
  created_at timestamptz not null default now(),
  decided_at timestamptz
);
create index if not exists ksi_access_requests_user_idx on public.ksi_access_requests(user_id);

create table if not exists public.ksi_chat_messages (
  id uuid primary key default gen_random_uuid(),
  author_id uuid not null references auth.users(id) on delete cascade,
  body text not null check (char_length(body) between 1 and 4000),
  created_at timestamptz not null default now()
);
create index if not exists ksi_chat_messages_created_idx on public.ksi_chat_messages(created_at desc);

alter table public.ksi_members enable row level security;
alter table public.ksi_access_requests enable row level security;
alter table public.ksi_chat_messages enable row level security;

drop policy if exists "members read own membership" on public.ksi_members;
create policy "members read own membership" on public.ksi_members
for select to authenticated using (user_id = auth.uid());

drop policy if exists "approved members read chat" on public.ksi_chat_messages;
create policy "approved members read chat" on public.ksi_chat_messages
for select to authenticated using (
  exists (select 1 from public.ksi_members m where m.user_id = auth.uid() and m.status = 'approved')
);
drop policy if exists "approved members send chat" on public.ksi_chat_messages;
create policy "approved members send chat" on public.ksi_chat_messages
for insert to authenticated with check (
  author_id = auth.uid()
  and exists (select 1 from public.ksi_members m where m.user_id = auth.uid() and m.status = 'approved')
);

grant select on public.ksi_members to authenticated;
grant select, insert on public.ksi_chat_messages to authenticated;
alter publication supabase_realtime add table public.ksi_chat_messages;
