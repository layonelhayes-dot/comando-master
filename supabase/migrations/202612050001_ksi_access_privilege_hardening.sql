-- Explicitly constrain client privileges for KSI membership, access requests and shared chat.
-- RLS remains the row-level boundary; SQL grants are the table-level boundary.
revoke all on table public.ksi_members from public, anon, authenticated;
revoke all on table public.ksi_access_requests from public, anon, authenticated;
revoke all on table public.ksi_chat_messages from public, anon, authenticated;

grant select on table public.ksi_members to authenticated;
grant select, insert on table public.ksi_chat_messages to authenticated;

-- Keep access-request rows exclusively server-managed through the service role.
-- No client-side update/delete privilege is granted for membership or chat history.

-- Public signup uses the service role, so enforce atomic server-side throttling.
create table if not exists public.ksi_signup_rate_limits (
  bucket_key text primary key,
  window_started_at timestamptz not null,
  attempts integer not null check (attempts > 0)
);
create index if not exists ksi_signup_rate_limits_window_idx
  on public.ksi_signup_rate_limits(window_started_at);

revoke all on table public.ksi_signup_rate_limits from public, anon, authenticated;
grant all on table public.ksi_signup_rate_limits to service_role;

create or replace function public.ksi_consume_signup_limit(
  p_bucket_key text,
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
  if p_bucket_key is null or length(p_bucket_key) < 32
     or p_max_attempts < 1 or p_window_seconds < 1 then
    raise exception 'Invalid signup rate-limit parameters';
  end if;

  insert into public.ksi_signup_rate_limits as current_limit
    (bucket_key, window_started_at, attempts)
  values (p_bucket_key, now(), 1)
  on conflict (bucket_key) do update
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

revoke all on function public.ksi_consume_signup_limit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.ksi_consume_signup_limit(text, integer, integer) to service_role;
