-- Minimal operational telemetry for KS-I. No prompts, file contents, tokens or user payloads are stored.
create table if not exists public.ksi_operational_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  request_id text not null check(request_id ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{7,127}$'),
  component text not null check(component in ('ksi','stinger','ks-c','ks-bt','ks-3d','ks-t','ks-s','ks-v','ks-i','ks-n','ks-ts','ks-f','ks-db')),
  operation text not null check(operation ~ '^[a-z0-9][a-z0-9._:-]{0,127}$'),
  outcome text not null check(outcome in ('succeeded','failed','rejected','cancelled')),
  duration_ms bigint not null check(duration_ms between 0 and 86400000),
  error_code text check(error_code is null or error_code ~ '^[a-z0-9][a-z0-9._:-]{0,79}$'),
  occurred_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique(user_id,request_id)
);

create index if not exists ksi_operational_events_user_time_idx
  on public.ksi_operational_events(user_id,occurred_at desc);
create index if not exists ksi_operational_events_component_time_idx
  on public.ksi_operational_events(user_id,component,occurred_at desc);

alter table public.ksi_operational_events enable row level security;
revoke all on table public.ksi_operational_events from public,anon,authenticated;
grant select on table public.ksi_operational_events to authenticated;
grant all on table public.ksi_operational_events to service_role;

drop policy if exists ksi_operational_events_owner_read on public.ksi_operational_events;
create policy ksi_operational_events_owner_read on public.ksi_operational_events
for select to authenticated
using(user_id=(select auth.uid()) and private.ksi_caller_is_owner());

create or replace function public.ksi_record_operational_event(
  p_user_id uuid,
  p_request_id text,
  p_component text,
  p_operation text,
  p_outcome text,
  p_duration_ms bigint,
  p_error_code text default null,
  p_occurred_at timestamptz default pg_catalog.now()
)
returns uuid
language plpgsql
security definer
set search_path=''
as $$
declare event_id uuid;
begin
  if p_user_id is null
    or p_request_id is null or p_request_id !~ '^[A-Za-z0-9][A-Za-z0-9._:-]{7,127}$'
    or p_component is null or p_component not in ('ksi','stinger','ks-c','ks-bt','ks-3d','ks-t','ks-s','ks-v','ks-i','ks-n','ks-ts','ks-f','ks-db')
    or p_operation is null or p_operation !~ '^[a-z0-9][a-z0-9._:-]{0,127}$'
    or p_outcome is null or p_outcome not in ('succeeded','failed','rejected','cancelled')
    or p_duration_ms is null or p_duration_ms<0 or p_duration_ms>86400000
    or (p_error_code is not null and p_error_code !~ '^[a-z0-9][a-z0-9._:-]{0,79}$') then
    raise exception 'Invalid KSI operational event';
  end if;

  insert into public.ksi_operational_events(
    user_id,request_id,component,operation,outcome,duration_ms,error_code,occurred_at
  ) values (
    p_user_id,p_request_id,p_component,p_operation,p_outcome,p_duration_ms,p_error_code,coalesce(p_occurred_at,pg_catalog.now())
  )
  on conflict(user_id,request_id) do update set
    component=excluded.component,
    operation=excluded.operation,
    outcome=excluded.outcome,
    duration_ms=excluded.duration_ms,
    error_code=excluded.error_code,
    occurred_at=excluded.occurred_at
  returning id into event_id;

  return event_id;
end;
$$;

revoke all on function public.ksi_record_operational_event(uuid,text,text,text,text,bigint,text,timestamptz) from public,anon,authenticated;
grant execute on function public.ksi_record_operational_event(uuid,text,text,text,text,bigint,text,timestamptz) to service_role;
