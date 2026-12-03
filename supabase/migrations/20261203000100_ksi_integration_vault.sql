-- KSI per-customer integration vault.
-- Secret material is encrypted by the Edge Function before it reaches this table.
create table if not exists public.ksi_integrations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  project_slug text not null check (project_slug ~ '^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$'),
  provider text not null check (provider in ('supabase')),
  encrypted_payload text not null,
  encryption_iv text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, project_slug, provider)
);

alter table public.ksi_integrations enable row level security;
revoke all on table public.ksi_integrations from anon, authenticated;
grant all on table public.ksi_integrations to service_role;

create index if not exists ksi_integrations_user_project_idx
  on public.ksi_integrations (user_id, project_slug);
