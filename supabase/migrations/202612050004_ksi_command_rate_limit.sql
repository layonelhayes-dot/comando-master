-- Atomic per-user throttling for expensive and state-changing Command Center actions.
create table if not exists public.ksi_command_rate_limits (
  user_id uuid not null,
  action text not null check (action ~ '^[a-z][a-z0-9-]{0,63}$'),
  window_started_at timestamptz not null,
  attempts integer not null check (attempts > 0),
  primary key (user_id, action)
);
create index if not exists ksi_command_rate_limits_window_idx
  on public.ksi_command_rate_limits(window_started_at);

revoke all on table public.ksi_command_rate_limits from public, anon, authenticated;
grant all on table public.ksi_command_rate_limits to service_role;

create or replace function public.ksi_consume_command_limit(
  p_user_id uuid,
  p_action text,
  p_max_attempts integer,
  p_window_seconds integer
)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  current_attempts integer;
begin
  if p_user_id is null
     or p_action is null or p_action !~ '^[a-z][a-z0-9-]{0,63}$'
     or p_max_attempts < 1 or p_max_attempts > 1000
     or p_window_seconds < 1 or p_window_seconds > 86400 then
    raise exception 'Invalid Command Center rate-limit parameters';
  end if;

  insert into public.ksi_command_rate_limits as current_limit
    (user_id, action, window_started_at, attempts)
  values (p_user_id, p_action, now(), 1)
  on conflict (user_id, action) do update
    set attempts = case
      when current_limit.window_started_at <= now() - make_interval(secs => p_window_seconds) then 1
      else current_limit.attempts + 1
    end,
    window_started_at = case
      when current_limit.window_started_at <= now() - make_interval(secs => p_window_seconds) then now()
      else current_limit.window_started_at
    end
  returning attempts into current_attempts;

  return current_attempts <= p_max_attempts;
end;
$$;

revoke all on function public.ksi_consume_command_limit(uuid, text, integer, integer) from public, anon, authenticated;
grant execute on function public.ksi_consume_command_limit(uuid, text, integer, integer) to service_role;
