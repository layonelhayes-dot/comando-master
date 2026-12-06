-- Durable, user/project-scoped STINGER task orchestration and project memory.
create table if not exists public.stinger_tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  project text not null check (project ~ '^[A-Za-z0-9_.-]{1,100}/[A-Za-z0-9_.-]{1,100}$' and project !~ '(^|/)\\.{1,2}(/|$)'),
  title text not null check (char_length(title) between 1 and 160),
  request text not null check (char_length(request) between 3 and 8000),
  state text not null default 'queued' check (state in ('queued','planning','awaiting_confirmation','running','checkpointed','retry_wait','completed','failed','cancelled')),
  step text not null default 'queued' check (char_length(step) <= 160),
  checkpoint jsonb not null default '{}'::jsonb check (pg_column_size(checkpoint) <= 32768),
  evidence jsonb not null default '{}'::jsonb check (pg_column_size(evidence) <= 32768),
  attempts integer not null default 0 check (attempts between 0 and 20),
  max_attempts integer not null default 3 check (max_attempts between 1 and 20),
  idempotency_key text not null check (idempotency_key ~ '^[A-Za-z0-9:_-]{16,128}$'),
  lease_until timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, project, idempotency_key)
);
create index if not exists stinger_tasks_user_project_updated_idx
  on public.stinger_tasks(user_id, project, updated_at desc);
create index if not exists stinger_tasks_queue_idx
  on public.stinger_tasks(state, created_at)
  where state in ('queued','retry_wait','checkpointed');

create table if not exists public.stinger_project_memory (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  project text not null check (project ~ '^[A-Za-z0-9_.-]{1,100}/[A-Za-z0-9_.-]{1,100}$' and project !~ '(^|/)\\.{1,2}(/|$)'),
  memory_key text not null check (memory_key ~ '^[a-z0-9][a-z0-9._:-]{0,79}$'),
  content text not null check (char_length(content) between 3 and 8000),
  source_task_id uuid references public.stinger_tasks(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, project, memory_key)
);
create index if not exists stinger_project_memory_lookup_idx
  on public.stinger_project_memory(user_id, project, updated_at desc);

alter table public.stinger_tasks enable row level security;
alter table public.stinger_project_memory enable row level security;
revoke all on table public.stinger_tasks from public, anon, authenticated;
revoke all on table public.stinger_project_memory from public, anon, authenticated;
grant all on table public.stinger_tasks to service_role;
grant all on table public.stinger_project_memory to service_role;

-- Atomic lease acquisition; stale running leases can be reclaimed after expiry.
create or replace function public.ksi_claim_stinger_task(p_user_id uuid, p_lease_seconds integer default 120)
returns setof public.stinger_tasks
language plpgsql
security invoker
set search_path = ''
as $$
declare
  claimed_id uuid;
begin
  if p_user_id is null or p_lease_seconds < 15 or p_lease_seconds > 900 then
    raise exception 'Invalid STINGER task lease duration';
  end if;

  update public.stinger_tasks
  set state = 'failed', step = 'retry_limit_reached', lease_until = null, updated_at = now()
  where user_id = p_user_id
    and attempts >= max_attempts
    and (state in ('queued','retry_wait','checkpointed')
      or (state = 'running' and lease_until < now()));

  select id into claimed_id
  from public.stinger_tasks
  where user_id = p_user_id
    and (state in ('queued','retry_wait','checkpointed')
      or (state = 'running' and lease_until < now()))
    and attempts < max_attempts
  order by created_at asc
  for update skip locked
  limit 1;

  if claimed_id is null then return; end if;

  return query
  update public.stinger_tasks
  set state = 'running',
      attempts = attempts + 1,
      lease_until = now() + make_interval(secs => p_lease_seconds),
      updated_at = now()
  where id = claimed_id
  returning *;
end;
$$;

revoke all on function public.ksi_claim_stinger_task(uuid, integer) from public, anon, authenticated;
grant execute on function public.ksi_claim_stinger_task(uuid, integer) to service_role;
 and project !~ '(^|/)\\.{1,2}(/|$)'),
  title text not null check (char_length(title) between 1 and 160),
  request text not null check (char_length(request) between 3 and 8000),
  state text not null default 'queued' check (state in ('queued','planning','awaiting_confirmation','running','checkpointed','retry_wait','completed','failed','cancelled')),
  step text not null default 'queued' check (char_length(step) <= 160),
  checkpoint jsonb not null default '{}'::jsonb check (pg_column_size(checkpoint) <= 32768),
  evidence jsonb not null default '{}'::jsonb check (pg_column_size(evidence) <= 32768),
  attempts integer not null default 0 check (attempts between 0 and 20),
  max_attempts integer not null default 3 check (max_attempts between 1 and 20),
  idempotency_key text not null check (idempotency_key ~ '^[A-Za-z0-9:_-]{16,128}$'),
  lease_until timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, project, idempotency_key)
);
create index if not exists stinger_tasks_user_project_updated_idx
  on public.stinger_tasks(user_id, project, updated_at desc);
create index if not exists stinger_tasks_queue_idx
  on public.stinger_tasks(state, created_at)
  where state in ('queued','retry_wait','checkpointed');

create table if not exists public.stinger_project_memory (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  project text not null check (project ~ '^[A-Za-z0-9_.-]{1,100}/[A-Za-z0-9_.-]{1,100}$' and project !~ '(^|/)\\.{1,2}(/|$)'),
  memory_key text not null check (memory_key ~ '^[a-z0-9][a-z0-9._:-]{0,79}$'),
  content text not null check (char_length(content) between 3 and 8000),
  source_task_id uuid references public.stinger_tasks(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, project, memory_key)
);
create index if not exists stinger_project_memory_lookup_idx
  on public.stinger_project_memory(user_id, project, updated_at desc);

alter table public.stinger_tasks enable row level security;
alter table public.stinger_project_memory enable row level security;
revoke all on table public.stinger_tasks from public, anon, authenticated;
revoke all on table public.stinger_project_memory from public, anon, authenticated;
grant all on table public.stinger_tasks to service_role;
grant all on table public.stinger_project_memory to service_role;

-- Atomic lease acquisition; stale running leases can be reclaimed after expiry.
create or replace function public.ksi_claim_stinger_task(p_user_id uuid, p_lease_seconds integer default 120)
returns setof public.stinger_tasks
language plpgsql
security invoker
set search_path = ''
as $$
declare
  claimed_id uuid;
begin
  if p_user_id is null or p_lease_seconds < 15 or p_lease_seconds > 900 then
    raise exception 'Invalid STINGER task lease duration';
  end if;

  update public.stinger_tasks
  set state = 'failed', step = 'retry_limit_reached', lease_until = null, updated_at = now()
  where user_id = p_user_id
    and attempts >= max_attempts
    and (state in ('queued','retry_wait','checkpointed')
      or (state = 'running' and lease_until < now()));

  select id into claimed_id
  from public.stinger_tasks
  where user_id = p_user_id
    and (state in ('queued','retry_wait','checkpointed')
      or (state = 'running' and lease_until < now()))
    and attempts < max_attempts
  order by created_at asc
  for update skip locked
  limit 1;

  if claimed_id is null then return; end if;

  return query
  update public.stinger_tasks
  set state = 'running',
      attempts = attempts + 1,
      lease_until = now() + make_interval(secs => p_lease_seconds),
      updated_at = now()
  where id = claimed_id
  returning *;
end;
$$;

revoke all on function public.ksi_claim_stinger_task(uuid, integer) from public, anon, authenticated;
grant execute on function public.ksi_claim_stinger_task(uuid, integer) to service_role;
 and project !~ '(^|/)\\.{1,2}(/|$)'),
  memory_key text not null check (memory_key ~ '^[a-z0-9][a-z0-9._:-]{0,79}$'),
  content text not null check (char_length(content) between 3 and 8000),
  source_task_id uuid references public.stinger_tasks(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, project, memory_key)
);
create index if not exists stinger_project_memory_lookup_idx
  on public.stinger_project_memory(user_id, project, updated_at desc);

alter table public.stinger_tasks enable row level security;
alter table public.stinger_project_memory enable row level security;
revoke all on table public.stinger_tasks from public, anon, authenticated;
revoke all on table public.stinger_project_memory from public, anon, authenticated;
grant all on table public.stinger_tasks to service_role;
grant all on table public.stinger_project_memory to service_role;

-- Atomic lease acquisition; stale running leases can be reclaimed after expiry.
create or replace function public.ksi_claim_stinger_task(p_user_id uuid, p_lease_seconds integer default 120)
returns setof public.stinger_tasks
language plpgsql
security invoker
set search_path = ''
as $$
declare
  claimed_id uuid;
begin
  if p_user_id is null or p_lease_seconds < 15 or p_lease_seconds > 900 then
    raise exception 'Invalid STINGER task lease duration';
  end if;

  update public.stinger_tasks
  set state = 'failed', step = 'retry_limit_reached', lease_until = null, updated_at = now()
  where user_id = p_user_id
    and attempts >= max_attempts
    and (state in ('queued','retry_wait','checkpointed')
      or (state = 'running' and lease_until < now()));

  select id into claimed_id
  from public.stinger_tasks
  where user_id = p_user_id
    and (state in ('queued','retry_wait','checkpointed')
      or (state = 'running' and lease_until < now()))
    and attempts < max_attempts
  order by created_at asc
  for update skip locked
  limit 1;

  if claimed_id is null then return; end if;

  return query
  update public.stinger_tasks
  set state = 'running',
      attempts = attempts + 1,
      lease_until = now() + make_interval(secs => p_lease_seconds),
      updated_at = now()
  where id = claimed_id
  returning *;
end;
$$;

revoke all on function public.ksi_claim_stinger_task(uuid, integer) from public, anon, authenticated;
grant execute on function public.ksi_claim_stinger_task(uuid, integer) to service_role;
