-- Global, fairer task claiming for the STINGER worker.

create index if not exists stinger_tasks_expired_lease_idx
  on public.stinger_tasks(lease_until, available_at, created_at)
  where state = 'running';
-- The worker must not enumerate a bounded list of user IDs: doing so can starve
-- tasks owned by users outside the first page of the queue.
create or replace function public.ksi_claim_next_stinger_task(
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
  if p_lease_seconds is null or p_lease_seconds < 15 or p_lease_seconds > 900 then
    raise exception 'Invalid STINGER task lease duration';
  end if;

  update public.stinger_tasks
  set state = 'failed',
      step = 'retry_limit_reached',
      lease_until = null,
      updated_at = now()
  where attempts >= max_attempts
    and (
      state in ('queued','retry_wait','checkpointed')
      or (state = 'running' and (lease_until is null or lease_until < now()))
    );

  select id into claimed_id
  from public.stinger_tasks
  where attempts < max_attempts
    and (
      (state in ('queued','checkpointed') and available_at <= now())
      or (state = 'retry_wait' and available_at <= now())
      or (state = 'running' and lease_until < now())
    )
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
  returning *;
end;
$$;

revoke all on function public.ksi_claim_next_stinger_task(integer) from public, anon, authenticated;
grant execute on function public.ksi_claim_next_stinger_task(integer) to service_role;
