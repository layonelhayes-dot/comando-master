-- Persistent, isolated memory for native KSI agents.
-- The table is intentionally accessible only to the trusted server-side service role.
create table if not exists public.ksi_agent_memories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  project text not null check (
    project ~ '^[A-Za-z0-9_.-]{1,100}/[A-Za-z0-9_.-]{1,100}$'
    and split_part(project, '/', 1) not in ('.', '..')
    and split_part(project, '/', 2) not in ('.', '..')
  ),
  agent_id text not null check (agent_id in ('ksi-programmer','ksi-test-engineer')),
  -- Defense in depth: keep SQL filtering aligned with native-agent-security.ts.
  memory text not null check (
    char_length(btrim(memory)) between 1 and 2000
    and char_length(memory) <= 2000
    and memory !~* '(api[_-]?key|client[_-]?secret|secret|password|authorization|access[_-]?token|refresh[_-]?token|credential|private[_-]?key|aws_access_key_id|aws_secret_access_key|session_token)[[:space:]]*[:=][[:space:]]*[^[:space:]]+'
    and memory !~* '\m(sk-(proj-)?[A-Za-z0-9_-]{16,}|(sk|rk)_(live|test)_[A-Za-z0-9]{16,}|github_pat_[A-Za-z0-9_]{20,}|gh[pousr]_[A-Za-z0-9]{20,}|nvapi-[A-Za-z0-9_-]{20,}|AIza[0-9A-Za-z_-]{30,}|(AKIA|ASIA)[0-9A-Z]{16}|xox[baprs]-[A-Za-z0-9-]{12,}|(sb_secret_|sbp_|vercel_|rnd_|whsec_)[A-Za-z0-9_-]{16,}|Bearer[[:space:]]+[A-Za-z0-9._~+/-]{20,})\M'
    and memory !~* '\meyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\M'
    and memory !~* '-----BEGIN [A-Z ]*PRIVATE KEY-----'
  ),
  created_at timestamptz not null default now()
);

create index if not exists ksi_agent_memories_scope_time_idx
  on public.ksi_agent_memories(user_id, project, agent_id, created_at desc);

alter table public.ksi_agent_memories enable row level security;
revoke all on table public.ksi_agent_memories from public, anon, authenticated;
grant select, insert, delete on table public.ksi_agent_memories to service_role;

create or replace function public.ksi_save_agent_memory(
  p_user_id uuid,
  p_project text,
  p_agent_id text,
  p_memory text
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  saved_id uuid;
begin
  -- Mirror the table constraint so the RPC cannot bypass credential rejection.
  if p_user_id is null
    or p_project is null
    or p_project !~ '^[A-Za-z0-9_.-]{1,100}/[A-Za-z0-9_.-]{1,100}$'
    or pg_catalog.split_part(p_project, '/', 1) in ('.', '..')
    or pg_catalog.split_part(p_project, '/', 2) in ('.', '..')
    or p_agent_id is null or p_agent_id not in ('ksi-programmer','ksi-test-engineer')
    or p_memory is null or pg_catalog.char_length(pg_catalog.btrim(p_memory)) not between 1 and 2000
    or pg_catalog.char_length(p_memory) > 2000
    or p_memory ~* '(api[_-]?key|client[_-]?secret|secret|password|authorization|access[_-]?token|refresh[_-]?token|credential|private[_-]?key|aws_access_key_id|aws_secret_access_key|session_token)[[:space:]]*[:=][[:space:]]*[^[:space:]]+'
    or p_memory ~* '\m(sk-(proj-)?[A-Za-z0-9_-]{16,}|(sk|rk)_(live|test)_[A-Za-z0-9]{16,}|github_pat_[A-Za-z0-9_]{20,}|gh[pousr]_[A-Za-z0-9]{20,}|nvapi-[A-Za-z0-9_-]{20,}|AIza[0-9A-Za-z_-]{30,}|(AKIA|ASIA)[0-9A-Z]{16}|xox[baprs]-[A-Za-z0-9-]{12,}|(sb_secret_|sbp_|vercel_|rnd_|whsec_)[A-Za-z0-9_-]{16,}|Bearer[[:space:]]+[A-Za-z0-9._~+/-]{20,})\M'
    or p_memory ~* '\meyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\M'
    or p_memory ~* '-----BEGIN [A-Z ]*PRIVATE KEY-----' then
    raise exception 'Invalid or unsafe KSI agent memory';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(p_user_id::text || ':' || p_project || ':' || p_agent_id, 0)
  );

  insert into public.ksi_agent_memories(user_id, project, agent_id, memory)
  values (p_user_id, p_project, p_agent_id, pg_catalog.btrim(p_memory))
  returning id into saved_id;

  delete from public.ksi_agent_memories
  where id in (
    select id
    from public.ksi_agent_memories
    where user_id = p_user_id and project = p_project and agent_id = p_agent_id
    order by created_at desc, id desc
    offset 8
  );

  return saved_id;
end;
$$;

revoke all on function public.ksi_save_agent_memory(uuid,text,text,text) from public, anon, authenticated;
grant execute on function public.ksi_save_agent_memory(uuid,text,text,text) to service_role;

comment on table public.ksi_agent_memories is
  'Short, bounded and credential-filtered memories scoped by immutable user, project and native KSI agent identity.';
comment on function public.ksi_save_agent_memory(uuid,text,text,text) is
  'Stores one bounded agent memory and retains at most eight memories per user/project/agent scope.';
