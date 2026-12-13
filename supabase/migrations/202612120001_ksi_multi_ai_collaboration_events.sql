-- Metadata-only audit trail for Multi-IA provider participation.
-- Never store prompts, contexts, model responses, API keys, or user file contents.
create table if not exists public.ksi_multi_ai_collaboration_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  task_id text not null check (task_id ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{7,127}$'),
  target_type text not null check (target_type in ('mode','component')),
  target_id text not null check (target_id in (
    'conversar','planejar','analisar','criar','ks-3d',
    'stinger','ks-c','ks-bt','ks-t','ks-s','ks-v','ks-i','ks-n','ks-ts','ks-p','ks-f','ks-db'
  )),
  provider text not null check (provider in ('chatgpt','gemini','claude','nemotron','deepseek')),
  phase text not null check (phase in ('independent','peer-review')),
  status text not null check (status in ('succeeded','failed')),
  duration_ms integer not null check (duration_ms between 0 and 86400000),
  input_tokens bigint check (input_tokens is null or input_tokens >= 0),
  output_tokens bigint check (output_tokens is null or output_tokens >= 0),
  total_tokens bigint check (total_tokens is null or total_tokens >= 0),
  estimated_cost_usd_micros bigint check (estimated_cost_usd_micros is null or estimated_cost_usd_micros >= 0),
  cost_status text not null default 'unavailable' check (cost_status in ('estimated','unconfigured','unavailable')),
  error_code text check (error_code is null or error_code in ('provider_timeout','provider_unavailable','provider_not_configured','provider_model_not_configured','provider_rate_limited','provider_auth_failed','empty_response')),
  occurred_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (user_id,task_id,provider,phase),
  check (
    (target_type='mode' and target_id in ('conversar','planejar','analisar','criar','ks-3d'))
    or
    (target_type='component' and target_id not in ('conversar','planejar','analisar','criar'))
  )
);

create index if not exists ksi_multi_ai_events_user_time_idx
  on public.ksi_multi_ai_collaboration_events(user_id,occurred_at desc);
create index if not exists ksi_multi_ai_events_target_time_idx
  on public.ksi_multi_ai_collaboration_events(user_id,target_type,target_id,occurred_at desc);

alter table public.ksi_multi_ai_collaboration_events enable row level security;
revoke all on table public.ksi_multi_ai_collaboration_events from public,anon,authenticated;
grant select on table public.ksi_multi_ai_collaboration_events to authenticated;
grant all on table public.ksi_multi_ai_collaboration_events to service_role;

drop policy if exists ksi_multi_ai_events_owner_read on public.ksi_multi_ai_collaboration_events;
create policy ksi_multi_ai_events_owner_read on public.ksi_multi_ai_collaboration_events
for select to authenticated
using (user_id=(select auth.uid()) and private.ksi_caller_is_owner());
