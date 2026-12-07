-- Add durable scheduling for transient STINGER execution failures.
alter table public.stinger_tasks
  add column if not exists available_at timestamptz not null default now();

create index if not exists stinger_tasks_available_queue_idx
  on public.stinger_tasks(state, available_at, created_at)
  where state in ('queued','retry_wait','checkpointed');

create or replace function public.ksi_claim_stinger_task(
  p_user_id uuid,
  p_lease_seconds integer default 120
)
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
  set state = 'failed',
      step = 'retry_limit_reached',
      lease_until = null,
      updated_at = now()
  where user_id = p_user_id
    and attempts >= max_attempts
    and (
      state in ('queued','retry_wait','checkpointed')
      or (state = 'running' and lease_until < now())
    );

  select id into claimed_id
  from public.stinger_tasks
  where user_id = p_user_id
    and available_at <= now()
    and (
      state in ('queued','retry_wait','checkpointed')
      or (state = 'running' and lease_until < now())
    )
    and attempts < max_attempts
  order by available_at asc, created_at asc
  limit 1
  for update skip locked;

  if claimed_id is null then
    return;
  end if;

  return query
  update public.stinger_tasks
  set state = 'running',
      step = 'running',
      attempts = attempts + 1,
      lease_until = now() + make_interval(secs => p_lease_seconds),
      updated_at = now()
  where id = claimed_id
    and user_id = p_user_id
  returning *;
end;
$$;

revoke all on function public.ksi_claim_stinger_task(uuid, integer) from public, anon, authenticated;
grant execute on function public.ksi_claim_stinger_task(uuid, integer) to service_role;
