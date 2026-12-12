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
  idempotency_key text not null check (idempotency_key ~ '^[A-Za-z0-9:_-]{16,128}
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
  verification_status text not null default 'pending' check (verification_status in ('pending','verified','rejected')),
  verified_at timestamptz,
  verification_receipt text,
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
  observed_at timestamptz not null,
  recorded_at timestamptz not null default now(),
  payload_sha256 text not null check (payload_sha256 ~ '^[a-f0-9]{64} text check (previous_event_hash is null or previous_event_hash ~ '^[a-f0-9]{64}$'),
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



-- Narrow RPC layer. Functions run with a fixed empty search_path and explicitly
-- derive the actor from auth.uid(). Do not grant direct table access to clients.
-- The API schema must remain absent from PostgREST's exposed schemas until review.
create or replace function ksi_api.ks_p_create_tenant(
  p_name text,
  p_idempotency_key text
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $
declare
  v_actor uuid := auth.uid();
  v_tenant ksi_private.ks_p_tenants%rowtype;
begin
  if v_actor is null then raise exception 'authentication_required' using errcode = '42501'; end if;
  if p_name is null or char_length(btrim(p_name)) not between 2 and 120 then
    raise exception 'invalid_tenant_name' using errcode = '22023';
  end if;
  if p_idempotency_key is null or p_idempotency_key !~ '^[A-Za-z0-9:_-]{16,128}),
  created_at timestamptz not null default now(),
  unique (id),
  unique (created_by, idempotency_key)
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
),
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
),
  created_at timestamptz not null default now(),
  unique (id),
  unique (created_by, idempotency_key)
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
 then
    raise exception 'invalid_idempotency_key' using errcode = '22023';
  end if;

  insert into ksi_private.ks_p_tenants(name, created_by, idempotency_key)
  values (btrim(p_name), v_actor, p_idempotency_key)
  on conflict (created_by, idempotency_key) do nothing;

  select * into v_tenant
  from ksi_private.ks_p_tenants
  where created_by = v_actor and idempotency_key = p_idempotency_key
  for update;

  if v_tenant.name <> btrim(p_name) then
    raise exception 'idempotency_key_reused_with_different_payload' using errcode = '23505';
  end if;

  insert into ksi_private.ks_p_tenant_members(tenant_id, user_id, role, status)
  values (v_tenant.id, v_actor, 'owner', 'active')
  on conflict (tenant_id, user_id) do nothing;

  return jsonb_build_object(
    'id', v_tenant.id, 'name', v_tenant.name, 'created_by', v_tenant.created_by,
    'status', v_tenant.status, 'created_at', v_tenant.created_at
  );
end;
$;

create or replace function ksi_api.ks_p_register_trusted_signer_key(
  p_tenant_id uuid,
  p_public_jwk jsonb
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $
declare
  v_actor uuid := auth.uid();
  v_fingerprint text;
  v_key ksi_private.ks_p_trusted_signer_keys%rowtype;
begin
  if v_actor is null then raise exception 'authentication_required' using errcode = '42501'; end if;
  if coalesce(auth.jwt()->>'aal', '') <> 'aal2' then
    raise exception 'step_up_authentication_required' using errcode = '42501';
  end if;
  if p_public_jwk is null or jsonb_typeof(p_public_jwk) <> 'object'
    or p_public_jwk ?| array['d','p','q','dp','dq','qi','oth','k'] then
    raise exception 'public_jwk_only' using errcode = '22023';
  end if;
  if not exists (
    select 1 from ksi_private.ks_p_tenants t
    join ksi_private.ks_p_tenant_members m on m.tenant_id = t.id
    where t.id = p_tenant_id and t.status = 'active'
      and m.user_id = v_actor and m.status = 'active' and m.role = 'owner'
  ) then raise exception 'tenant_owner_required' using errcode = '42501'; end if;

  v_fingerprint := encode(extensions.digest(convert_to(p_public_jwk::text, 'UTF8'), 'sha256'), 'hex');
  insert into ksi_private.ks_p_trusted_signer_keys(
    tenant_id, key_fingerprint, public_jwk, status, created_by
  ) values (p_tenant_id, v_fingerprint, p_public_jwk, 'active', v_actor)
  on conflict (tenant_id, key_fingerprint) do nothing;

  select * into v_key from ksi_private.ks_p_trusted_signer_keys
  where tenant_id = p_tenant_id and key_fingerprint = v_fingerprint;
  if v_key.status <> 'active' then raise exception 'signer_key_not_active' using errcode = '42501'; end if;

  return jsonb_build_object(
    'id', v_key.id, 'tenant_id', v_key.tenant_id,
    'key_fingerprint', v_key.key_fingerprint, 'status', v_key.status,
    'created_at', v_key.created_at
  );
end;
$;

create or replace function ksi_api.ks_p_create_case(
  p_tenant_id uuid,
  p_title text,
  p_idempotency_key text
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $
declare
  v_actor uuid := auth.uid();
  v_case ksi_private.ks_p_cases%rowtype;
begin
  if v_actor is null then raise exception 'authentication_required' using errcode = '42501'; end if;
  if p_title is null or char_length(btrim(p_title)) not between 3 and 180 then
    raise exception 'invalid_case_title' using errcode = '22023';
  end if;
  if p_idempotency_key is null or p_idempotency_key !~ '^[A-Za-z0-9:_-]{16,128}),
  created_at timestamptz not null default now(),
  unique (id),
  unique (created_by, idempotency_key)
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
),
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
),
  created_at timestamptz not null default now(),
  unique (id),
  unique (created_by, idempotency_key)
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
 then
    raise exception 'invalid_idempotency_key' using errcode = '22023';
  end if;
  if not exists (
    select 1 from ksi_private.ks_p_tenants t
    join ksi_private.ks_p_tenant_members m on m.tenant_id = t.id
    where t.id = p_tenant_id and t.status = 'active'
      and m.user_id = v_actor and m.status = 'active'
      and m.role in ('owner','admin','analyst')
  ) then raise exception 'tenant_membership_required' using errcode = '42501'; end if;

  insert into ksi_private.ks_p_cases(tenant_id, created_by, title, idempotency_key)
  values (p_tenant_id, v_actor, btrim(p_title), p_idempotency_key)
  on conflict (tenant_id, idempotency_key) do nothing;

  select * into v_case from ksi_private.ks_p_cases
  where tenant_id = p_tenant_id and idempotency_key = p_idempotency_key
  for update;
  if v_case.title <> btrim(p_title) then
    raise exception 'idempotency_key_reused_with_different_payload' using errcode = '23505';
  end if;

  return jsonb_build_object(
    'id', v_case.id, 'tenantId', v_case.tenant_id, 'createdBy', v_case.created_by,
    'title', v_case.title, 'status', v_case.status,
    'createdAt', v_case.created_at, 'updatedAt', v_case.updated_at
  );
end;
$;

create or replace function ksi_api.ks_p_register_authorization(
  p_tenant_id uuid,
  p_case_id uuid,
  p_envelope jsonb,
  p_signer_key_fingerprint text,
  p_signature text,
  p_idempotency_key text
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $
declare
  v_actor uuid := auth.uid();
  v_key ksi_private.ks_p_trusted_signer_keys%rowtype;
  v_auth ksi_private.ks_p_authorizations%rowtype;
  v_auth_id text;
  v_issued timestamptz;
  v_expires timestamptz;
begin
  if v_actor is null then raise exception 'authentication_required' using errcode = '42501'; end if;
  if not exists (
    select 1 from ksi_private.ks_p_tenant_members m
    where m.tenant_id = p_tenant_id and m.user_id = v_actor
      and m.status = 'active' and m.role in ('owner','admin','analyst')
  ) then raise exception 'tenant_membership_required' using errcode = '42501'; end if;
  if not exists (
    select 1 from ksi_private.ks_p_cases c
    where c.id = p_case_id and c.tenant_id = p_tenant_id
  ) then raise exception 'case_not_found' using errcode = '42501'; end if;
  if p_envelope is null or jsonb_typeof(p_envelope) <> 'object'
    or p_signature is null or char_length(p_signature) not between 32 and 2048
    or p_idempotency_key is null or p_idempotency_key !~ '^[A-Za-z0-9:_-]{16,128}),
  created_at timestamptz not null default now(),
  unique (id),
  unique (created_by, idempotency_key)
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
),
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
),
  created_at timestamptz not null default now(),
  unique (id),
  unique (created_by, idempotency_key)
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

    or p_signer_key_fingerprint !~ '^[a-f0-9]{64}),
  created_at timestamptz not null default now(),
  unique (id),
  unique (created_by, idempotency_key)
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
),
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
),
  created_at timestamptz not null default now(),
  unique (id),
  unique (created_by, idempotency_key)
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
 then
    raise exception 'invalid_authorization_envelope' using errcode = '22023';
  end if;
  v_auth_id := p_envelope->>'id';
  v_issued := (p_envelope->>'issuedAt')::timestamptz;
  v_expires := (p_envelope->>'expiresAt')::timestamptz;
  if v_auth_id is null or v_auth_id !~ '^[A-Za-z0-9][A-Za-z0-9._:-]{2,127}$'
    or p_envelope->>'ownerId' is null
    or p_envelope->>'ownerId' !~ '^[A-Za-z0-9][A-Za-z0-9._:-]{2,127}$'
    or p_envelope->>'purpose' is null
    or char_length(btrim(p_envelope->>'purpose')) not between 1 and 500
    or p_envelope->>'targetKind' is null
    or p_envelope->>'targetKind' not in ('generated-lab','client-asset')
    or jsonb_typeof(p_envelope->'targetAssetIds') is distinct from 'array'
    or case when jsonb_typeof(p_envelope->'targetAssetIds') = 'array'
      then jsonb_array_length(p_envelope->'targetAssetIds') not between 1 and 100 else true end
    or jsonb_typeof(p_envelope->'excludedAssetIds') is distinct from 'array'
    or case when jsonb_typeof(p_envelope->'excludedAssetIds') = 'array'
      then jsonb_array_length(p_envelope->'excludedAssetIds') > 100 else true end
    or jsonb_typeof(p_envelope->'allowedTechniques') is distinct from 'array'
    or case when jsonb_typeof(p_envelope->'allowedTechniques') = 'array'
      then jsonb_array_length(p_envelope->'allowedTechniques') not between 1 and 30 else true end
    or p_envelope->>'authorizationEvidenceRef' is null
    or p_envelope->>'authorizationEvidenceRef' !~ '^(evidence|vault)://[A-Za-z0-9._:/-]{3,240}$'
    or p_envelope->>'ownerApprovalId' is null
    or p_envelope->>'ownerApprovalId' !~ '^[A-Za-z0-9][A-Za-z0-9._:-]{2,127}$'
    or p_envelope->>'issuedAt' is null
    or p_envelope->>'issuedAt' !~ '^\\d{4}-\\d{2}-\\d{2}T.*(Z|[+-]\\d{2}:\\d{2})$'
    or p_envelope->>'expiresAt' is null
    or p_envelope->>'expiresAt' !~ '^\\d{4}-\\d{2}-\\d{2}T.*(Z|[+-]\\d{2}:\\d{2})$'
    or v_issued is null or v_expires is null or v_expires <= v_issued
    or p_envelope->>'maxDurationSeconds' is null
    or p_envelope->>'maxDurationSeconds' !~ '^\\d+$'
    or (p_envelope->>'maxDurationSeconds')::integer not between 1 and 86400 then
    raise exception 'invalid_authorization_dates_or_scope' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_array_elements_text(p_envelope->'targetAssetIds') x
    where x !~ '^[A-Za-z0-9][A-Za-z0-9._:-]{2,127}

  select * into v_key from ksi_private.ks_p_trusted_signer_keys
  where tenant_id = p_tenant_id and key_fingerprint = p_signer_key_fingerprint
    and status = 'active' and valid_from <= now()
    and (valid_until is null or valid_until > now());
  if not found then raise exception 'trusted_signer_key_not_found' using errcode = '42501'; end if;

  insert into ksi_private.ks_p_authorizations(
    tenant_id, case_id, signer_key_id, authorization_id, envelope, signature,
    issued_at, expires_at, verification_status, created_by, idempotency_key
  ) values (
    p_tenant_id, p_case_id, v_key.id, v_auth_id, p_envelope, p_signature,
    v_issued, v_expires, 'pending', v_actor, p_idempotency_key
  ) on conflict (tenant_id, idempotency_key) do nothing;

  select * into v_auth from ksi_private.ks_p_authorizations
  where tenant_id = p_tenant_id and idempotency_key = p_idempotency_key;
  if v_auth.case_id <> p_case_id or v_auth.envelope <> p_envelope
    or v_auth.signature <> p_signature or v_auth.signer_key_id <> v_key.id then
    raise exception 'idempotency_key_reused_with_different_payload' using errcode = '23505';
  end if;

  -- Deliberately pending: PostgreSQL does not verify the application's ECDSA
  -- authorization signature here. A separately reviewed trusted verifier must
  -- mark this envelope verified before any lab/assessment worker may consume it.
  return jsonb_build_object(
    'id', v_auth.id, 'caseId', v_auth.case_id, 'tenantId', v_auth.tenant_id,
    'envelope', v_auth.envelope, 'signerKeyFingerprint', v_key.key_fingerprint,
    'issuedAt', v_auth.issued_at, 'expiresAt', v_auth.expires_at,
    'revokedAt', v_auth.revoked_at, 'verificationStatus', v_auth.verification_status
  );
end;
$;

create or replace function ksi_api.ks_p_append_evidence_event(
  p_tenant_id uuid,
  p_case_id uuid,
  p_event jsonb,
  p_idempotency_key text
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $
declare
  v_actor uuid := auth.uid();
  v_case ksi_private.ks_p_cases%rowtype;
  v_existing ksi_private.ks_p_evidence_events%rowtype;
  v_sequence bigint;
  v_previous_hash text;
  v_event_id text;
  v_action text;
  v_evidence_ref text;
  v_evidence_sha text;
  v_observed_at timestamptz;
  v_recorded_at timestamptz;
  v_payload jsonb;
  v_payload_hash text;
  v_event_hash text;
begin
  if v_actor is null then raise exception 'authentication_required' using errcode = '42501'; end if;
  if not exists (
    select 1 from ksi_private.ks_p_tenant_members m
    where m.tenant_id = p_tenant_id and m.user_id = v_actor
      and m.status = 'active' and m.role in ('owner','admin','analyst')
  ) then raise exception 'tenant_membership_required' using errcode = '42501'; end if;
  if p_idempotency_key is null or p_idempotency_key !~ '^[A-Za-z0-9:_-]{16,128}),
  created_at timestamptz not null default now(),
  unique (id),
  unique (created_by, idempotency_key)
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
),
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
),
  created_at timestamptz not null default now(),
  unique (id),
  unique (created_by, idempotency_key)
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

    or p_event is null or jsonb_typeof(p_event) <> 'object' then
    raise exception 'invalid_evidence_request' using errcode = '22023';
  end if;
  v_event_id := p_event->>'eventId';
  v_action := p_event->>'action';
  v_evidence_ref := p_event->>'evidenceRef';
  v_evidence_sha := p_event->>'evidenceSha256';
  v_observed_at := (p_event->>'recordedAt')::timestamptz;
  if v_event_id is null or v_event_id !~ '^[A-Za-z0-9][A-Za-z0-9._:-]{2,127}),
  created_at timestamptz not null default now(),
  unique (id),
  unique (created_by, idempotency_key)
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
),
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
),
  created_at timestamptz not null default now(),
  unique (id),
  unique (created_by, idempotency_key)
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

    or v_action is null or v_action not in ('collected','hashed','transferred','analyzed','exported','sealed','accessed')
    or v_evidence_ref is null or char_length(v_evidence_ref) not between 10 and 240
    or v_evidence_sha !~ '^[a-f0-9]{64}),
  created_at timestamptz not null default now(),
  unique (id),
  unique (created_by, idempotency_key)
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
),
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
),
  created_at timestamptz not null default now(),
  unique (id),
  unique (created_by, idempotency_key)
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
 or v_observed_at is null then
    raise exception 'invalid_evidence_event' using errcode = '22023';
  end if;

  select * into v_case from ksi_private.ks_p_cases
  where id = p_case_id and tenant_id = p_tenant_id
  for update;
  if not found then raise exception 'case_not_found' using errcode = '42501'; end if;

  select * into v_existing from ksi_private.ks_p_evidence_events
  where tenant_id = p_tenant_id and idempotency_key = p_idempotency_key;
  if found then
    if v_existing.case_id <> p_case_id or v_existing.event_id <> v_event_id
      or v_existing.action <> v_action or v_existing.evidence_ref <> v_evidence_ref
      or v_existing.evidence_sha256 <> v_evidence_sha or v_existing.observed_at <> v_observed_at then
      raise exception 'idempotency_key_reused_with_different_payload' using errcode = '23505';
    end if;
    return jsonb_build_object('sequence', v_existing.sequence, 'event_hash', v_existing.event_hash, 'duplicate', true);
  end if;

  select coalesce(max(sequence), 0) + 1 into v_sequence
  from ksi_private.ks_p_evidence_events where case_id = p_case_id;
  select event_hash into v_previous_hash
  from ksi_private.ks_p_evidence_events
  where case_id = p_case_id order by sequence desc limit 1;

  v_recorded_at := clock_timestamp();
  v_payload := jsonb_build_object(
    'version', 1, 'tenantId', p_tenant_id, 'caseId', p_case_id,
    'sequence', v_sequence, 'eventId', v_event_id, 'actorId', v_actor,
    'action', v_action, 'evidenceRef', v_evidence_ref,
    'evidenceSha256', v_evidence_sha, 'observedAt', v_observed_at,
    'recordedAt', v_recorded_at, 'previousEventHash', v_previous_hash
  );
  v_payload_hash := encode(extensions.digest(convert_to(v_payload::text, 'UTF8'), 'sha256'), 'hex');
  v_event_hash := v_payload_hash;

  insert into ksi_private.ks_p_evidence_events(
    tenant_id, case_id, sequence, event_id, actor_id, action, evidence_ref,
    evidence_sha256, observed_at, recorded_at, payload_sha256,
    previous_event_hash, event_hash, idempotency_key
  ) values (
    p_tenant_id, p_case_id, v_sequence, v_event_id, v_actor, v_action, v_evidence_ref,
    v_evidence_sha, v_observed_at, v_recorded_at, v_payload_hash,
    v_previous_hash, v_event_hash, p_idempotency_key
  );

  return jsonb_build_object('sequence', v_sequence, 'event_hash', v_event_hash, 'duplicate', false);
end;
$;

create or replace function ksi_api.ks_p_get_case_bundle(
  p_tenant_id uuid,
  p_case_id uuid
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $
declare
  v_actor uuid := auth.uid();
  v_case ksi_private.ks_p_cases%rowtype;
  v_result jsonb;
begin
  if v_actor is null then raise exception 'authentication_required' using errcode = '42501'; end if;
  if not exists (
    select 1 from ksi_private.ks_p_tenant_members m
    where m.tenant_id = p_tenant_id and m.user_id = v_actor and m.status = 'active'
  ) then raise exception 'tenant_membership_required' using errcode = '42501'; end if;
  select * into v_case from ksi_private.ks_p_cases
  where id = p_case_id and tenant_id = p_tenant_id;
  if not found then raise exception 'case_not_found' using errcode = '42501'; end if;

  select jsonb_build_object(
    'case', jsonb_build_object(
      'id', v_case.id, 'tenantId', v_case.tenant_id, 'createdBy', v_case.created_by,
      'title', v_case.title, 'status', v_case.status,
      'createdAt', v_case.created_at, 'updatedAt', v_case.updated_at
    ),
    'authorizations', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', a.id, 'authorizationId', a.authorization_id,
        'envelope', a.envelope, 'verificationStatus', a.verification_status,
        'issuedAt', a.issued_at, 'expiresAt', a.expires_at, 'revokedAt', a.revoked_at
      ) order by a.created_at)
      from ksi_private.ks_p_authorizations a
      where a.case_id = p_case_id and a.tenant_id = p_tenant_id
    ), '[]'::jsonb),
    'evidenceEvents', coalesce((
      select jsonb_agg(jsonb_build_object(
        'sequence', e.sequence, 'eventId', e.event_id, 'actorId', e.actor_id,
        'action', e.action, 'evidenceRef', e.evidence_ref,
        'evidenceSha256', e.evidence_sha256, 'observedAt', e.observed_at,
        'recordedAt', e.recorded_at, 'previousEventHash', e.previous_event_hash,
        'eventHash', e.event_hash
      ) order by e.sequence)
      from ksi_private.ks_p_evidence_events e
      where e.case_id = p_case_id and e.tenant_id = p_tenant_id
    ), '[]'::jsonb)
  ) into v_result;
  return v_result;
end;
$;

revoke all on function ksi_api.ks_p_create_tenant(text, text) from public, anon;
revoke all on function ksi_api.ks_p_register_trusted_signer_key(uuid, jsonb) from public, anon;
revoke all on function ksi_api.ks_p_create_case(uuid, text, text) from public, anon;
revoke all on function ksi_api.ks_p_register_authorization(uuid, uuid, jsonb, text, text, text) from public, anon;
revoke all on function ksi_api.ks_p_append_evidence_event(uuid, uuid, jsonb, text) from public, anon;
revoke all on function ksi_api.ks_p_get_case_bundle(uuid, uuid) from public, anon;
grant execute on function ksi_api.ks_p_create_tenant(text, text) to authenticated;
grant execute on function ksi_api.ks_p_register_trusted_signer_key(uuid, jsonb) to authenticated;
grant execute on function ksi_api.ks_p_create_case(uuid, text, text) to authenticated;
grant execute on function ksi_api.ks_p_register_authorization(uuid, uuid, jsonb, text, text, text) to authenticated;
grant execute on function ksi_api.ks_p_append_evidence_event(uuid, uuid, jsonb, text) to authenticated;
grant execute on function ksi_api.ks_p_get_case_bundle(uuid, uuid) to authenticated;

-- Required before staging: inspect function owners/privileges; confirm auth.uid()
-- is populated for PostgREST JWT calls; run pgTAP tests for cross-tenant denial,
-- role boundaries, replay, concurrency and append-only behavior; verify all
-- SECURITY DEFINER functions have fixed search_path and no PUBLIC EXECUTE.
),
  created_at timestamptz not null default now(),
  unique (id),
  unique (created_by, idempotency_key)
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
),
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
),
  created_at timestamptz not null default now(),
  unique (id),
  unique (created_by, idempotency_key)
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

  ) or exists (
    select 1 from jsonb_array_elements_text(p_envelope->'excludedAssetIds') x
    where x !~ '^[A-Za-z0-9][A-Za-z0-9._:-]{2,127}

  select * into v_key from ksi_private.ks_p_trusted_signer_keys
  where tenant_id = p_tenant_id and key_fingerprint = p_signer_key_fingerprint
    and status = 'active' and valid_from <= now()
    and (valid_until is null or valid_until > now());
  if not found then raise exception 'trusted_signer_key_not_found' using errcode = '42501'; end if;

  insert into ksi_private.ks_p_authorizations(
    tenant_id, case_id, signer_key_id, authorization_id, envelope, signature,
    issued_at, expires_at, verification_status, created_by, idempotency_key
  ) values (
    p_tenant_id, p_case_id, v_key.id, v_auth_id, p_envelope, p_signature,
    v_issued, v_expires, 'pending', v_actor, p_idempotency_key
  ) on conflict (tenant_id, idempotency_key) do nothing;

  select * into v_auth from ksi_private.ks_p_authorizations
  where tenant_id = p_tenant_id and idempotency_key = p_idempotency_key;
  if v_auth.case_id <> p_case_id or v_auth.envelope <> p_envelope
    or v_auth.signature <> p_signature or v_auth.signer_key_id <> v_key.id then
    raise exception 'idempotency_key_reused_with_different_payload' using errcode = '23505';
  end if;

  -- Deliberately pending: PostgreSQL does not verify the application's ECDSA
  -- authorization signature here. A separately reviewed trusted verifier must
  -- mark this envelope verified before any lab/assessment worker may consume it.
  return jsonb_build_object(
    'id', v_auth.id, 'caseId', v_auth.case_id, 'tenantId', v_auth.tenant_id,
    'envelope', v_auth.envelope, 'signerKeyFingerprint', v_key.key_fingerprint,
    'issuedAt', v_auth.issued_at, 'expiresAt', v_auth.expires_at,
    'revokedAt', v_auth.revoked_at, 'verificationStatus', v_auth.verification_status
  );
end;
$;

create or replace function ksi_api.ks_p_append_evidence_event(
  p_tenant_id uuid,
  p_case_id uuid,
  p_event jsonb,
  p_idempotency_key text
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $
declare
  v_actor uuid := auth.uid();
  v_case ksi_private.ks_p_cases%rowtype;
  v_existing ksi_private.ks_p_evidence_events%rowtype;
  v_sequence bigint;
  v_previous_hash text;
  v_event_id text;
  v_action text;
  v_evidence_ref text;
  v_evidence_sha text;
  v_observed_at timestamptz;
  v_recorded_at timestamptz;
  v_payload jsonb;
  v_payload_hash text;
  v_event_hash text;
begin
  if v_actor is null then raise exception 'authentication_required' using errcode = '42501'; end if;
  if not exists (
    select 1 from ksi_private.ks_p_tenant_members m
    where m.tenant_id = p_tenant_id and m.user_id = v_actor
      and m.status = 'active' and m.role in ('owner','admin','analyst')
  ) then raise exception 'tenant_membership_required' using errcode = '42501'; end if;
  if p_idempotency_key is null or p_idempotency_key !~ '^[A-Za-z0-9:_-]{16,128}),
  created_at timestamptz not null default now(),
  unique (id),
  unique (created_by, idempotency_key)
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
),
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
),
  created_at timestamptz not null default now(),
  unique (id),
  unique (created_by, idempotency_key)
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

    or p_event is null or jsonb_typeof(p_event) <> 'object' then
    raise exception 'invalid_evidence_request' using errcode = '22023';
  end if;
  v_event_id := p_event->>'eventId';
  v_action := p_event->>'action';
  v_evidence_ref := p_event->>'evidenceRef';
  v_evidence_sha := p_event->>'evidenceSha256';
  v_observed_at := (p_event->>'recordedAt')::timestamptz;
  if v_event_id is null or v_event_id !~ '^[A-Za-z0-9][A-Za-z0-9._:-]{2,127}),
  created_at timestamptz not null default now(),
  unique (id),
  unique (created_by, idempotency_key)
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
),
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
),
  created_at timestamptz not null default now(),
  unique (id),
  unique (created_by, idempotency_key)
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

    or v_action not in ('collected','hashed','transferred','analyzed','exported','sealed','accessed')
    or v_evidence_ref is null or char_length(v_evidence_ref) not between 10 and 240
    or v_evidence_sha !~ '^[a-f0-9]{64}),
  created_at timestamptz not null default now(),
  unique (id),
  unique (created_by, idempotency_key)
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
),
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
),
  created_at timestamptz not null default now(),
  unique (id),
  unique (created_by, idempotency_key)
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
 or v_observed_at is null then
    raise exception 'invalid_evidence_event' using errcode = '22023';
  end if;

  select * into v_case from ksi_private.ks_p_cases
  where id = p_case_id and tenant_id = p_tenant_id
  for update;
  if not found then raise exception 'case_not_found' using errcode = '42501'; end if;

  select * into v_existing from ksi_private.ks_p_evidence_events
  where tenant_id = p_tenant_id and idempotency_key = p_idempotency_key;
  if found then
    if v_existing.case_id <> p_case_id or v_existing.event_id <> v_event_id
      or v_existing.action <> v_action or v_existing.evidence_ref <> v_evidence_ref
      or v_existing.evidence_sha256 <> v_evidence_sha or v_existing.observed_at <> v_observed_at then
      raise exception 'idempotency_key_reused_with_different_payload' using errcode = '23505';
    end if;
    return jsonb_build_object('sequence', v_existing.sequence, 'event_hash', v_existing.event_hash, 'duplicate', true);
  end if;

  select coalesce(max(sequence), 0) + 1 into v_sequence
  from ksi_private.ks_p_evidence_events where case_id = p_case_id;
  select event_hash into v_previous_hash
  from ksi_private.ks_p_evidence_events
  where case_id = p_case_id order by sequence desc limit 1;

  v_recorded_at := clock_timestamp();
  v_payload := jsonb_build_object(
    'version', 1, 'tenantId', p_tenant_id, 'caseId', p_case_id,
    'sequence', v_sequence, 'eventId', v_event_id, 'actorId', v_actor,
    'action', v_action, 'evidenceRef', v_evidence_ref,
    'evidenceSha256', v_evidence_sha, 'observedAt', v_observed_at,
    'recordedAt', v_recorded_at, 'previousEventHash', v_previous_hash
  );
  v_payload_hash := encode(extensions.digest(convert_to(v_payload::text, 'UTF8'), 'sha256'), 'hex');
  v_event_hash := v_payload_hash;

  insert into ksi_private.ks_p_evidence_events(
    tenant_id, case_id, sequence, event_id, actor_id, action, evidence_ref,
    evidence_sha256, observed_at, recorded_at, payload_sha256,
    previous_event_hash, event_hash, idempotency_key
  ) values (
    p_tenant_id, p_case_id, v_sequence, v_event_id, v_actor, v_action, v_evidence_ref,
    v_evidence_sha, v_observed_at, v_recorded_at, v_payload_hash,
    v_previous_hash, v_event_hash, p_idempotency_key
  );

  return jsonb_build_object('sequence', v_sequence, 'event_hash', v_event_hash, 'duplicate', false);
end;
$;

create or replace function ksi_api.ks_p_get_case_bundle(
  p_tenant_id uuid,
  p_case_id uuid
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $
declare
  v_actor uuid := auth.uid();
  v_case ksi_private.ks_p_cases%rowtype;
  v_result jsonb;
begin
  if v_actor is null then raise exception 'authentication_required' using errcode = '42501'; end if;
  if not exists (
    select 1 from ksi_private.ks_p_tenant_members m
    where m.tenant_id = p_tenant_id and m.user_id = v_actor and m.status = 'active'
  ) then raise exception 'tenant_membership_required' using errcode = '42501'; end if;
  select * into v_case from ksi_private.ks_p_cases
  where id = p_case_id and tenant_id = p_tenant_id;
  if not found then raise exception 'case_not_found' using errcode = '42501'; end if;

  select jsonb_build_object(
    'case', jsonb_build_object(
      'id', v_case.id, 'tenantId', v_case.tenant_id, 'createdBy', v_case.created_by,
      'title', v_case.title, 'status', v_case.status,
      'createdAt', v_case.created_at, 'updatedAt', v_case.updated_at
    ),
    'authorizations', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', a.id, 'authorizationId', a.authorization_id,
        'envelope', a.envelope, 'verificationStatus', a.verification_status,
        'issuedAt', a.issued_at, 'expiresAt', a.expires_at, 'revokedAt', a.revoked_at
      ) order by a.created_at)
      from ksi_private.ks_p_authorizations a
      where a.case_id = p_case_id and a.tenant_id = p_tenant_id
    ), '[]'::jsonb),
    'evidenceEvents', coalesce((
      select jsonb_agg(jsonb_build_object(
        'sequence', e.sequence, 'eventId', e.event_id, 'actorId', e.actor_id,
        'action', e.action, 'evidenceRef', e.evidence_ref,
        'evidenceSha256', e.evidence_sha256, 'observedAt', e.observed_at,
        'recordedAt', e.recorded_at, 'previousEventHash', e.previous_event_hash,
        'eventHash', e.event_hash
      ) order by e.sequence)
      from ksi_private.ks_p_evidence_events e
      where e.case_id = p_case_id and e.tenant_id = p_tenant_id
    ), '[]'::jsonb)
  ) into v_result;
  return v_result;
end;
$;

revoke all on function ksi_api.ks_p_create_tenant(text, text) from public, anon;
revoke all on function ksi_api.ks_p_register_trusted_signer_key(uuid, jsonb) from public, anon;
revoke all on function ksi_api.ks_p_create_case(uuid, text, text) from public, anon;
revoke all on function ksi_api.ks_p_register_authorization(uuid, uuid, jsonb, text, text, text) from public, anon;
revoke all on function ksi_api.ks_p_append_evidence_event(uuid, uuid, jsonb, text) from public, anon;
revoke all on function ksi_api.ks_p_get_case_bundle(uuid, uuid) from public, anon;
grant execute on function ksi_api.ks_p_create_tenant(text, text) to authenticated;
grant execute on function ksi_api.ks_p_register_trusted_signer_key(uuid, jsonb) to authenticated;
grant execute on function ksi_api.ks_p_create_case(uuid, text, text) to authenticated;
grant execute on function ksi_api.ks_p_register_authorization(uuid, uuid, jsonb, text, text, text) to authenticated;
grant execute on function ksi_api.ks_p_append_evidence_event(uuid, uuid, jsonb, text) to authenticated;
grant execute on function ksi_api.ks_p_get_case_bundle(uuid, uuid) to authenticated;

-- Required before staging: inspect function owners/privileges; confirm auth.uid()
-- is populated for PostgREST JWT calls; run pgTAP tests for cross-tenant denial,
-- role boundaries, replay, concurrency and append-only behavior; verify all
-- SECURITY DEFINER functions have fixed search_path and no PUBLIC EXECUTE.
),
  created_at timestamptz not null default now(),
  unique (id),
  unique (created_by, idempotency_key)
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
),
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
),
  created_at timestamptz not null default now(),
  unique (id),
  unique (created_by, idempotency_key)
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

  ) or exists (
    select 1 from jsonb_array_elements_text(p_envelope->'allowedTechniques') as technique(value)
    where technique.value not in ('asset-inventory','configuration-review','vulnerability-assessment',
      'web-security-review','api-security-review','mobile-security-review',
      'network-security-review','detection-validation','incident-tabletop')
  ) then
    raise exception 'invalid_authorization_scope_values' using errcode = '22023';
  end if;
  if exists (
    select 1
    from jsonb_array_elements_text(p_envelope->'targetAssetIds') as target(value)
    join jsonb_array_elements_text(p_envelope->'excludedAssetIds') as excluded(value)
      on target.value = excluded.value
  ) then raise exception 'authorization_asset_overlap' using errcode = '22023'; end if;

  select * into v_key from ksi_private.ks_p_trusted_signer_keys
  where tenant_id = p_tenant_id and key_fingerprint = p_signer_key_fingerprint
    and status = 'active' and valid_from <= now()
    and (valid_until is null or valid_until > now());
  if not found then raise exception 'trusted_signer_key_not_found' using errcode = '42501'; end if;

  insert into ksi_private.ks_p_authorizations(
    tenant_id, case_id, signer_key_id, authorization_id, envelope, signature,
    issued_at, expires_at, verification_status, created_by, idempotency_key
  ) values (
    p_tenant_id, p_case_id, v_key.id, v_auth_id, p_envelope, p_signature,
    v_issued, v_expires, 'pending', v_actor, p_idempotency_key
  ) on conflict (tenant_id, idempotency_key) do nothing;

  select * into v_auth from ksi_private.ks_p_authorizations
  where tenant_id = p_tenant_id and idempotency_key = p_idempotency_key;
  if v_auth.case_id <> p_case_id or v_auth.envelope <> p_envelope
    or v_auth.signature <> p_signature or v_auth.signer_key_id <> v_key.id then
    raise exception 'idempotency_key_reused_with_different_payload' using errcode = '23505';
  end if;

  -- Deliberately pending: PostgreSQL does not verify the application's ECDSA
  -- authorization signature here. A separately reviewed trusted verifier must
  -- mark this envelope verified before any lab/assessment worker may consume it.
  return jsonb_build_object(
    'id', v_auth.id, 'caseId', v_auth.case_id, 'tenantId', v_auth.tenant_id,
    'envelope', v_auth.envelope, 'signerKeyFingerprint', v_key.key_fingerprint,
    'issuedAt', v_auth.issued_at, 'expiresAt', v_auth.expires_at,
    'revokedAt', v_auth.revoked_at, 'verificationStatus', v_auth.verification_status
  );
end;
$;

create or replace function ksi_api.ks_p_append_evidence_event(
  p_tenant_id uuid,
  p_case_id uuid,
  p_event jsonb,
  p_idempotency_key text
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $
declare
  v_actor uuid := auth.uid();
  v_case ksi_private.ks_p_cases%rowtype;
  v_existing ksi_private.ks_p_evidence_events%rowtype;
  v_sequence bigint;
  v_previous_hash text;
  v_event_id text;
  v_action text;
  v_evidence_ref text;
  v_evidence_sha text;
  v_observed_at timestamptz;
  v_recorded_at timestamptz;
  v_payload jsonb;
  v_payload_hash text;
  v_event_hash text;
begin
  if v_actor is null then raise exception 'authentication_required' using errcode = '42501'; end if;
  if not exists (
    select 1 from ksi_private.ks_p_tenant_members m
    where m.tenant_id = p_tenant_id and m.user_id = v_actor
      and m.status = 'active' and m.role in ('owner','admin','analyst')
  ) then raise exception 'tenant_membership_required' using errcode = '42501'; end if;
  if p_idempotency_key is null or p_idempotency_key !~ '^[A-Za-z0-9:_-]{16,128}),
  created_at timestamptz not null default now(),
  unique (id),
  unique (created_by, idempotency_key)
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
),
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
),
  created_at timestamptz not null default now(),
  unique (id),
  unique (created_by, idempotency_key)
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

    or p_event is null or jsonb_typeof(p_event) <> 'object' then
    raise exception 'invalid_evidence_request' using errcode = '22023';
  end if;
  v_event_id := p_event->>'eventId';
  v_action := p_event->>'action';
  v_evidence_ref := p_event->>'evidenceRef';
  v_evidence_sha := p_event->>'evidenceSha256';
  v_observed_at := (p_event->>'recordedAt')::timestamptz;
  if v_event_id is null or v_event_id !~ '^[A-Za-z0-9][A-Za-z0-9._:-]{2,127}),
  created_at timestamptz not null default now(),
  unique (id),
  unique (created_by, idempotency_key)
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
),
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
),
  created_at timestamptz not null default now(),
  unique (id),
  unique (created_by, idempotency_key)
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

    or v_action not in ('collected','hashed','transferred','analyzed','exported','sealed','accessed')
    or v_evidence_ref is null or char_length(v_evidence_ref) not between 10 and 240
    or v_evidence_sha !~ '^[a-f0-9]{64}),
  created_at timestamptz not null default now(),
  unique (id),
  unique (created_by, idempotency_key)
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
),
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
),
  created_at timestamptz not null default now(),
  unique (id),
  unique (created_by, idempotency_key)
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
 or v_observed_at is null then
    raise exception 'invalid_evidence_event' using errcode = '22023';
  end if;

  select * into v_case from ksi_private.ks_p_cases
  where id = p_case_id and tenant_id = p_tenant_id
  for update;
  if not found then raise exception 'case_not_found' using errcode = '42501'; end if;

  select * into v_existing from ksi_private.ks_p_evidence_events
  where tenant_id = p_tenant_id and idempotency_key = p_idempotency_key;
  if found then
    if v_existing.case_id <> p_case_id or v_existing.event_id <> v_event_id
      or v_existing.action <> v_action or v_existing.evidence_ref <> v_evidence_ref
      or v_existing.evidence_sha256 <> v_evidence_sha or v_existing.observed_at <> v_observed_at then
      raise exception 'idempotency_key_reused_with_different_payload' using errcode = '23505';
    end if;
    return jsonb_build_object('sequence', v_existing.sequence, 'event_hash', v_existing.event_hash, 'duplicate', true);
  end if;

  select coalesce(max(sequence), 0) + 1 into v_sequence
  from ksi_private.ks_p_evidence_events where case_id = p_case_id;
  select event_hash into v_previous_hash
  from ksi_private.ks_p_evidence_events
  where case_id = p_case_id order by sequence desc limit 1;

  v_recorded_at := clock_timestamp();
  v_payload := jsonb_build_object(
    'version', 1, 'tenantId', p_tenant_id, 'caseId', p_case_id,
    'sequence', v_sequence, 'eventId', v_event_id, 'actorId', v_actor,
    'action', v_action, 'evidenceRef', v_evidence_ref,
    'evidenceSha256', v_evidence_sha, 'observedAt', v_observed_at,
    'recordedAt', v_recorded_at, 'previousEventHash', v_previous_hash
  );
  v_payload_hash := encode(extensions.digest(convert_to(v_payload::text, 'UTF8'), 'sha256'), 'hex');
  v_event_hash := v_payload_hash;

  insert into ksi_private.ks_p_evidence_events(
    tenant_id, case_id, sequence, event_id, actor_id, action, evidence_ref,
    evidence_sha256, observed_at, recorded_at, payload_sha256,
    previous_event_hash, event_hash, idempotency_key
  ) values (
    p_tenant_id, p_case_id, v_sequence, v_event_id, v_actor, v_action, v_evidence_ref,
    v_evidence_sha, v_observed_at, v_recorded_at, v_payload_hash,
    v_previous_hash, v_event_hash, p_idempotency_key
  );

  return jsonb_build_object('sequence', v_sequence, 'event_hash', v_event_hash, 'duplicate', false);
end;
$;

create or replace function ksi_api.ks_p_get_case_bundle(
  p_tenant_id uuid,
  p_case_id uuid
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $
declare
  v_actor uuid := auth.uid();
  v_case ksi_private.ks_p_cases%rowtype;
  v_result jsonb;
begin
  if v_actor is null then raise exception 'authentication_required' using errcode = '42501'; end if;
  if not exists (
    select 1 from ksi_private.ks_p_tenant_members m
    where m.tenant_id = p_tenant_id and m.user_id = v_actor and m.status = 'active'
  ) then raise exception 'tenant_membership_required' using errcode = '42501'; end if;
  select * into v_case from ksi_private.ks_p_cases
  where id = p_case_id and tenant_id = p_tenant_id;
  if not found then raise exception 'case_not_found' using errcode = '42501'; end if;

  select jsonb_build_object(
    'case', jsonb_build_object(
      'id', v_case.id, 'tenantId', v_case.tenant_id, 'createdBy', v_case.created_by,
      'title', v_case.title, 'status', v_case.status,
      'createdAt', v_case.created_at, 'updatedAt', v_case.updated_at
    ),
    'authorizations', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', a.id, 'authorizationId', a.authorization_id,
        'envelope', a.envelope, 'verificationStatus', a.verification_status,
        'issuedAt', a.issued_at, 'expiresAt', a.expires_at, 'revokedAt', a.revoked_at
      ) order by a.created_at)
      from ksi_private.ks_p_authorizations a
      where a.case_id = p_case_id and a.tenant_id = p_tenant_id
    ), '[]'::jsonb),
    'evidenceEvents', coalesce((
      select jsonb_agg(jsonb_build_object(
        'sequence', e.sequence, 'eventId', e.event_id, 'actorId', e.actor_id,
        'action', e.action, 'evidenceRef', e.evidence_ref,
        'evidenceSha256', e.evidence_sha256, 'observedAt', e.observed_at,
        'recordedAt', e.recorded_at, 'previousEventHash', e.previous_event_hash,
        'eventHash', e.event_hash
      ) order by e.sequence)
      from ksi_private.ks_p_evidence_events e
      where e.case_id = p_case_id and e.tenant_id = p_tenant_id
    ), '[]'::jsonb)
  ) into v_result;
  return v_result;
end;
$;

revoke all on function ksi_api.ks_p_create_tenant(text, text) from public, anon;
revoke all on function ksi_api.ks_p_register_trusted_signer_key(uuid, jsonb) from public, anon;
revoke all on function ksi_api.ks_p_create_case(uuid, text, text) from public, anon;
revoke all on function ksi_api.ks_p_register_authorization(uuid, uuid, jsonb, text, text, text) from public, anon;
revoke all on function ksi_api.ks_p_append_evidence_event(uuid, uuid, jsonb, text) from public, anon;
revoke all on function ksi_api.ks_p_get_case_bundle(uuid, uuid) from public, anon;
grant execute on function ksi_api.ks_p_create_tenant(text, text) to authenticated;
grant execute on function ksi_api.ks_p_register_trusted_signer_key(uuid, jsonb) to authenticated;
grant execute on function ksi_api.ks_p_create_case(uuid, text, text) to authenticated;
grant execute on function ksi_api.ks_p_register_authorization(uuid, uuid, jsonb, text, text, text) to authenticated;
grant execute on function ksi_api.ks_p_append_evidence_event(uuid, uuid, jsonb, text) to authenticated;
grant execute on function ksi_api.ks_p_get_case_bundle(uuid, uuid) to authenticated;

-- Required before staging: inspect function owners/privileges; confirm auth.uid()
-- is populated for PostgREST JWT calls; run pgTAP tests for cross-tenant denial,
-- role boundaries, replay, concurrency and append-only behavior; verify all
-- SECURITY DEFINER functions have fixed search_path and no PUBLIC EXECUTE.
),
  created_at timestamptz not null default now(),
  unique (id),
  unique (created_by, idempotency_key)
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
),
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
),
  created_at timestamptz not null default now(),
  unique (id),
  unique (created_by, idempotency_key)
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
