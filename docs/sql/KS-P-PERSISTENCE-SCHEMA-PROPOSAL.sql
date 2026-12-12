-- KS-P persistence schema proposal.
-- DESIGN ONLY: not an applied migration. Requires reviewed RPC implementation,
-- local migration tests, staging validation and explicit deployment approval.
--
-- Only ksi_api is intended to be added to Supabase's exposed API schemas.
-- ksi_private remains non-exposed and contains tables only.
create schema if not exists ksi_private;
create schema if not exists ksi_api;
revoke all on schema ksi_private from public, anon, authenticated;
revoke all on schema ksi_api from public, anon, authenticated;
grant usage on schema ksi_private to service_role;
grant usage on schema ksi_api to authenticated;

create table if not exists ksi_private.ks_p_tenants (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 120),
  created_by uuid not null references auth.users(id),
  status text not null default 'active' check (status in ('active','suspended','closed')),
  created_at timestamptz not null default now(),
  unique (id)
);

create table if not exists ksi_private.ks_p_tenant_members (
  tenant_id uuid not null references ksi_private.ks_p_tenants(id),
  user_id uuid not null references auth.users(id),
  role text not null check (role in ('owner','admin','analyst','approver','viewer')),
  status text not null default 'active' check (status in ('active','suspended','revoked')),
  created_at timestamptz not null default now(),
  primary key (tenant_id, user_id)
);

create table if not exists ksi_private.ks_p_cases (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references ksi_private.ks_p_tenants(id),
  created_by uuid not null references auth.users(id),
  title text not null check (char_length(title) between 3 and 180),
  status text not null default 'open' check (status in ('open','investigating','contained','recovering','closed','archived')),
  idempotency_key text not null check (idempotency_key ~ '^[A-Za-z0-9:_-]{16,128}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, idempotency_key),
  unique (id, tenant_id)
);

create table if not exists ksi_private.ks_p_trusted_signer_keys (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references ksi_private.ks_p_tenants(id),
  key_fingerprint text not null check (key_fingerprint ~ '^[a-f0-9]{64}$'),
  public_jwk jsonb not null,
  status text not null default 'active' check (status in ('active','revoked','rotated')),
  valid_from timestamptz not null default now(),
  valid_until timestamptz,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  unique (tenant_id, key_fingerprint),
  unique (id, tenant_id)
);

create table if not exists ksi_private.ks_p_authorizations (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  case_id uuid not null,
  signer_key_id uuid not null,
  authorization_id text not null check (authorization_id ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{2,127}$'),
  envelope jsonb not null,
  signature text not null,
  issued_at timestamptz not null,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_by uuid not null references auth.users(id),
  idempotency_key text not null check (idempotency_key ~ '^[A-Za-z0-9:_-]{16,128}$'),
  created_at timestamptz not null default now(),
  foreign key (case_id, tenant_id) references ksi_private.ks_p_cases(id, tenant_id),
  foreign key (signer_key_id, tenant_id) references ksi_private.ks_p_trusted_signer_keys(id, tenant_id),
  unique (tenant_id, idempotency_key),
  unique (id, tenant_id),
  check (expires_at > issued_at)
);

create table if not exists ksi_private.ks_p_evidence_events (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  case_id uuid not null,
  sequence bigint not null check (sequence > 0),
  event_id text not null check (event_id ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{2,127}$'),
  actor_id uuid not null references auth.users(id),
  action text not null check (action in ('collected','hashed','transferred','analyzed','exported','sealed','accessed')),
  evidence_ref text not null check (char_length(evidence_ref) between 10 and 240),
  evidence_sha256 text not null check (evidence_sha256 ~ '^[a-f0-9]{64}$'),
  recorded_at timestamptz not null,
  previous_event_hash text check (previous_event_hash is null or previous_event_hash ~ '^[a-f0-9]{64}$'),
  event_hash text not null check (event_hash ~ '^[a-f0-9]{64}$'),
  idempotency_key text not null check (idempotency_key ~ '^[A-Za-z0-9:_-]{16,128}$'),
  created_at timestamptz not null default now(),
  foreign key (case_id, tenant_id) references ksi_private.ks_p_cases(id, tenant_id),
  unique (case_id, sequence),
  unique (case_id, event_id),
  unique (tenant_id, idempotency_key)
);

create table if not exists ksi_private.ks_p_lab_runs (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  case_id uuid not null,
  authorization_id uuid not null,
  image_digest text not null check (image_digest ~ '^sha256:[a-f0-9]{64}$'),
  network_policy jsonb not null,
  resource_limits jsonb not null,
  status text not null default 'queued' check (status in ('queued','leased','running','completed','failed','cancelled','cleanup_pending','quarantined')),
  lease_owner text,
  lease_until timestamptz,
  attempts integer not null default 0 check (attempts between 0 and 20),
  idempotency_key text not null check (idempotency_key ~ '^[A-Za-z0-9:_-]{16,128}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (case_id, tenant_id) references ksi_private.ks_p_cases(id, tenant_id),
  foreign key (authorization_id, tenant_id) references ksi_private.ks_p_authorizations(id, tenant_id),
  unique (tenant_id, idempotency_key)
);

create table if not exists ksi_private.ks_p_response_approvals (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  case_id uuid not null,
  action_digest text not null check (action_digest ~ '^[a-f0-9]{64}$'),
  requested_by uuid not null references auth.users(id),
  decided_by uuid references auth.users(id),
  decision text not null default 'pending' check (decision in ('pending','approved','rejected','expired','consumed')),
  scope_snapshot jsonb not null,
  expires_at timestamptz not null,
  idempotency_key text not null check (idempotency_key ~ '^[A-Za-z0-9:_-]{16,128}$'),
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  foreign key (case_id, tenant_id) references ksi_private.ks_p_cases(id, tenant_id),
  unique (tenant_id, idempotency_key),
  check (decided_by is null or decided_by <> requested_by)
);

create table if not exists ksi_private.ks_p_detection_events (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  case_id uuid not null,
  rule_id text not null,
  rule_version text not null,
  signal_digest text not null check (signal_digest ~ '^[a-f0-9]{64}$'),
  severity text not null check (severity in ('critical','high','medium','low','informational')),
  confidence numeric(5,4) not null check (confidence between 0 and 1),
  detected_at timestamptz not null,
  created_at timestamptz not null default now(),
  foreign key (case_id, tenant_id) references ksi_private.ks_p_cases(id, tenant_id)
);

create index if not exists ks_p_cases_tenant_status_idx on ksi_private.ks_p_cases(tenant_id, status, updated_at desc);
create index if not exists ks_p_evidence_case_sequence_idx on ksi_private.ks_p_evidence_events(case_id, sequence);
create index if not exists ks_p_lab_queue_idx on ksi_private.ks_p_lab_runs(status, created_at) where status in ('queued','cleanup_pending');
create index if not exists ks_p_detection_case_time_idx on ksi_private.ks_p_detection_events(case_id, detected_at desc);

alter table ksi_private.ks_p_tenants enable row level security;
alter table ksi_private.ks_p_tenant_members enable row level security;
alter table ksi_private.ks_p_cases enable row level security;
alter table ksi_private.ks_p_trusted_signer_keys enable row level security;
alter table ksi_private.ks_p_authorizations enable row level security;
alter table ksi_private.ks_p_evidence_events enable row level security;
alter table ksi_private.ks_p_lab_runs enable row level security;
alter table ksi_private.ks_p_response_approvals enable row level security;
alter table ksi_private.ks_p_detection_events enable row level security;

revoke all on all tables in schema ksi_private from public, anon, authenticated;
grant select, insert, update, delete on all tables in schema ksi_private to service_role;
revoke update, delete on ksi_private.ks_p_evidence_events from service_role;
grant select, insert on ksi_private.ks_p_evidence_events to service_role;
alter default privileges in schema ksi_private revoke all on tables from public, anon, authenticated;

-- RPCs are intentionally not included yet. Before exposing ksi_api, implement
-- SECURITY DEFINER functions with SET search_path = '', derive actor via auth.uid(),
-- verify active ksi_private.ks_p_tenant_members on every call, and bind every
-- resource through composite (resource_id, tenant_id) foreign keys.
-- Append evidence under a case-row lock; calculate canonical SHA-256 server-side;
-- never accept actor_id, tenant_id membership, approval or role from client claims.
-- Grant EXECUTE only to authenticated; revoke from anon and PUBLIC.
-- Configure ksi_api as an exposed PostgREST schema only after RPC review.
