-- Durable STINGER worker primitives. This migration is code-only until explicitly applied.
-- Expired running tasks are marked uncertain and require review; they are never auto-replayed.
-- A fresh lease token fences off stale workers from later attempts of the same task.
alter table public.stinger_tasks add column if not exists lease_token uuid;
create or replace function public.ksi_claim_stinger_task(p_user_id uuid,p_lease_seconds integer default 120)
returns setof public.stinger_tasks
language plpgsql
set search_path=''
as $$
declare
  claimed_id uuid;
  now_at timestamptz := pg_catalog.now();
begin
  if p_user_id is null or p_lease_seconds is null or p_lease_seconds < 15 or p_lease_seconds > 900 then
    raise exception 'Invalid STINGER task lease duration';
  end if;

  update public.stinger_tasks
  set state='failed',
      step='lease-expired-needs-review',
      lease_until=null,
      lease_token=null,
      updated_at=now_at,
      checkpoint=coalesce(checkpoint,'{}'::jsonb) || pg_catalog.jsonb_build_object(
        'stage','lease-expired',
        'leaseExpired',true,
        'detectedAt',now_at
      ),
      evidence=coalesce(evidence,'{}'::jsonb) || pg_catalog.jsonb_build_object(
        'failureCode','execution_lease_expired',
        'outcome','uncertain',
        'reviewRequired',true,
        'note','A execução foi interrompida. Verifique os efeitos externos antes de solicitar nova tentativa.',
        'detectedAt',now_at
      )
  where user_id=p_user_id
    and state='running'
    and (lease_until is null or lease_until <= now_at);

  update public.stinger_tasks
  set state='failed',step='retry-limit-reached',lease_until=null,updated_at=now_at
  where user_id=p_user_id
    and attempts>=max_attempts
    and state in ('queued','retry_wait','checkpointed');

  select id into claimed_id
  from public.stinger_tasks
  where user_id=p_user_id
    and available_at<=now_at
    and attempts<max_attempts
    and (
      state in ('queued','retry_wait')
      or (state='checkpointed' and checkpoint->>'resumeSafe'='true')
    )
  order by available_at,created_at
  limit 1
  for update skip locked;

  if claimed_id is null then return; end if;

  return query
  update public.stinger_tasks
  set state='running',
      step='running',
      attempts=attempts+1,
      lease_until=now_at+pg_catalog.make_interval(secs=>p_lease_seconds),
      lease_token=pg_catalog.gen_random_uuid(),
      updated_at=now_at
  where id=claimed_id and user_id=p_user_id
  returning *;
end;
$$;

create or replace function public.ksi_heartbeat_stinger_task(
  p_task_id uuid,
  p_user_id uuid,
  p_lease_token uuid,
  p_lease_seconds integer default 120
)
returns timestamptz
language plpgsql
set search_path=''
as $$
declare new_lease timestamptz;
begin
  if p_task_id is null or p_user_id is null or p_lease_token is null or p_lease_seconds is null or p_lease_seconds < 15 or p_lease_seconds > 900 then
    raise exception 'Invalid STINGER heartbeat parameters';
  end if;

  update public.stinger_tasks
  set lease_until=pg_catalog.now()+pg_catalog.make_interval(secs=>p_lease_seconds),
      updated_at=pg_catalog.now()
  where id=p_task_id and user_id=p_user_id
    and state='running' and lease_until>pg_catalog.now()
    and lease_token=p_lease_token
  returning lease_until into new_lease;

  if new_lease is null then raise exception 'STINGER task lease is not active'; end if;
  return new_lease;
end;
$$;

create or replace function public.ksi_checkpoint_stinger_task(
  p_task_id uuid,
  p_user_id uuid,
  p_lease_token uuid,
  p_step text,
  p_checkpoint jsonb,
  p_lease_seconds integer default 120
)
returns timestamptz
language plpgsql
set search_path=''
as $$
declare new_lease timestamptz;
begin
  if p_task_id is null or p_user_id is null or p_lease_token is null
    or p_step is null or p_step !~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,159}$'
    or p_checkpoint is null or pg_catalog.jsonb_typeof(p_checkpoint)<>'object'
    or pg_catalog.pg_column_size(p_checkpoint)>32768
    or p_checkpoint::text ~* '"(api[_-]?key|secret|password|token|authorization|credential)"[[:space:]]*:'
    or p_checkpoint::text ~* '-----BEGIN [A-Z ]*PRIVATE KEY-----'
    or p_lease_seconds is null or p_lease_seconds<15 or p_lease_seconds>900 then
    raise exception 'Invalid or unsafe STINGER checkpoint';
  end if;

  update public.stinger_tasks
  set checkpoint=p_checkpoint,
      step=p_step,
      lease_until=pg_catalog.now()+pg_catalog.make_interval(secs=>p_lease_seconds),
      updated_at=pg_catalog.now()
  where id=p_task_id and user_id=p_user_id
    and state='running' and lease_until>pg_catalog.now()
    and lease_token=p_lease_token
  returning lease_until into new_lease;

  if new_lease is null then raise exception 'STINGER task lease is not active'; end if;
  return new_lease;
end;
$$;

create or replace function public.ksi_finalize_stinger_task(
  p_task_id uuid,
  p_user_id uuid,
  p_lease_token uuid,
  p_state text,
  p_step text,
  p_evidence jsonb,
  p_retry_delay_seconds integer default 0
)
returns boolean
language plpgsql
set search_path=''
as $$
declare changed_id uuid;
begin
  if p_task_id is null or p_user_id is null or p_lease_token is null
    or p_state not in ('completed','failed','retry_wait','checkpointed','cancelled')
    or p_step is null or p_step !~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,159}$'
    or p_evidence is null or pg_catalog.jsonb_typeof(p_evidence)<>'object'
    or pg_catalog.pg_column_size(p_evidence)>32768
    or p_evidence::text ~* '"(api[_-]?key|secret|password|token|authorization|credential)"[[:space:]]*:'
    or p_evidence::text ~* '-----BEGIN [A-Z ]*PRIVATE KEY-----'
    or p_retry_delay_seconds is null or p_retry_delay_seconds<0 or p_retry_delay_seconds>3600 then
    raise exception 'Invalid or unsafe STINGER task finalization';
  end if;

  update public.stinger_tasks
  set state=p_state,
      step=p_step,
      evidence=p_evidence,
      lease_until=null,
      lease_token=null,
      available_at=case when p_state='retry_wait'
        then pg_catalog.now()+pg_catalog.make_interval(secs=>p_retry_delay_seconds)
        else available_at end,
      updated_at=pg_catalog.now()
  where id=p_task_id and user_id=p_user_id
    and state='running' and lease_until>pg_catalog.now()
    and lease_token=p_lease_token
  returning id into changed_id;

  if changed_id is null then return false; end if;
  return true;
end;
$$;

revoke all on function public.ksi_claim_stinger_task(uuid,integer) from public,anon,authenticated;
revoke all on function public.ksi_heartbeat_stinger_task(uuid,uuid,uuid,integer) from public,anon,authenticated;
revoke all on function public.ksi_checkpoint_stinger_task(uuid,uuid,uuid,text,jsonb,integer) from public,anon,authenticated;
revoke all on function public.ksi_finalize_stinger_task(uuid,uuid,uuid,text,text,jsonb,integer) from public,anon,authenticated;
grant execute on function public.ksi_claim_stinger_task(uuid,integer) to service_role;
grant execute on function public.ksi_heartbeat_stinger_task(uuid,uuid,uuid,integer) to service_role;
grant execute on function public.ksi_checkpoint_stinger_task(uuid,uuid,uuid,text,jsonb,integer) to service_role;
grant execute on function public.ksi_finalize_stinger_task(uuid,uuid,uuid,text,text,jsonb,integer) to service_role;

comment on function public.ksi_claim_stinger_task(uuid,integer) is
  'Atomically claims queued/retryable tasks; expired running tasks are marked uncertain and never replayed automatically.';
comment on function public.ksi_heartbeat_stinger_task(uuid,uuid,uuid,integer) is
  'Renews an active STINGER task lease; expired leases cannot be revived.';
comment on function public.ksi_checkpoint_stinger_task(uuid,uuid,uuid,text,jsonb,integer) is
  'Stores a bounded, credential-free checkpoint only while the caller holds an active task lease.';
comment on function public.ksi_finalize_stinger_task(uuid,uuid,uuid,text,text,jsonb,integer) is
  'Finalizes an active STINGER task lease with bounded evidence and an explicit terminal/retry state.';
