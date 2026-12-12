-- KS-P persistence schema proposal.
-- DESIGN ONLY: not an applied migration. Requires SQL parsing/tests in an isolated
-- development database, RPC review, independent security review and explicit approval.
-- Internal tables stay in ksi_private. Do not expose this schema through PostgREST.

create schema if not exists ksi_private;
revoke all on schema ksi_private from public, anon, authenticated;
grant usage on schema ksi_private to service_role;

create table if not exists ksi_private.ks_p_tenants (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 120),
  created_by uuid not null references auth.users(id),
  status text not null default 'active' check (status in ('active','suspended','closed')),
  idempotency_key text not null check (idempotency_key ~ '^[A-Za-z0-9:_-]{16,128}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (created_by, idempotency_key)
);

create table if not exists ksi_private.ks_p_tenant_members (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references ksi_private.ks_p_tenants(id),
  user_id uuid not null references auth.users(id),
  role text not null default 'analyst' check (role in ('owner','admin','analyst','approver','viewer')),
  status text not null default 'active' check (status in ('active','suspended','revoked')),
  invited_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, user_id),
  unique (tenant_id, user_id, role)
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
  unique (id, tenant_id),
  foreign key (tenant_id, created_by)
    references ksi_private.ks_p_tenant_members(tenant_id, user_id)
);

create table if not exists ksi_private.ks_p_trusted_signer_keys (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references ksi_private.ks_p_tenants(id),
  key_fingerprint text not null check (key_fingerprint ~ '^[a-f0-9]{64}$'),
  public_jwk jsonb not null check (
    jsonb_typeof(public_jwk) = 'object'
    and public_jwk ?& array['kty','crv','x','y']
    and public_jwk->>'kty' = 'EC'
    and public_jwk->>'crv' = 'P-256'
    and public_jwk->>'x' ~ '^[A-Za-z0-9_-]{43}
  ),
  status text not null default 'active' check (status in ('active','revoked','rotated')),
  valid_from timestamptz not null default now(),
  valid_until timestamptz,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  unique (tenant_id, key_fingerprint),
  unique (id, tenant_id, key_fingerprint),
  foreign key (tenant_id, created_by)
    references ksi_private.ks_p_tenant_members(tenant_id, user_id),
  check (valid_until is null or valid_until > valid_from)
);

create table if not exists ksi_private.ks_p_authorizations (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  case_id uuid not null,
  authorization_id text not null check (authorization_id ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{2,127}$'),
  envelope jsonb not null check (jsonb_typeof(envelope) = 'object'),
  signer_key_fingerprint text not null check (signer_key_fingerprint ~ '^[a-f0-9]{64}$'),
  signature text not null check (signature ~ '^[A-Za-z0-9+/]{86}==$'),
  signature_sha256 text not null check (signature_sha256 ~ '^[a-f0-9]{64}
  verification_status text not null default 'pending' check (verification_status in ('pending','verified','rejected','revoked')),
  verification_receipt jsonb,
  verified_at timestamptz,
  issued_at timestamptz not null,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_by uuid not null references auth.users(id),
  idempotency_key text not null check (idempotency_key ~ '^[A-Za-z0-9:_-]{16,128}$'),
  created_at timestamptz not null default now(),
  foreign key (case_id, tenant_id) references ksi_private.ks_p_cases(id, tenant_id),
  foreign key (tenant_id, created_by)
    references ksi_private.ks_p_tenant_members(tenant_id, user_id),
  foreign key (tenant_id, signer_key_fingerprint)
    references ksi_private.ks_p_trusted_signer_keys(tenant_id, key_fingerprint),
  unique (tenant_id, idempotency_key),
  unique (id, tenant_id, case_id),
  check (expires_at > issued_at),
  check (
    (verification_status = 'verified' and verification_receipt is not null and verified_at is not null)
    or verification_status <> 'verified'
  )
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
  observed_at timestamptz not null,
  payload_sha256 text not null check (payload_sha256 ~ '^[a-f0-9]{64} check (previous_event_hash is null or previous_event_hash ~ '^[a-f0-9]{64}$'),
  event_hash text not null check (event_hash ~ '^[a-f0-9]{64}$'),
  idempotency_key text not null check (idempotency_key ~ '^[A-Za-z0-9:_-]{16,128}$'),
  created_at timestamptz not null default now(),
  foreign key (case_id, tenant_id) references ksi_private.ks_p_cases(id, tenant_id),
  foreign key (tenant_id, actor_id)
    references ksi_private.ks_p_tenant_members(tenant_id, user_id),
  unique (case_id, sequence),
  unique (case_id, event_id),
  unique (tenant_id, idempotency_key)
);

create table if not exists ksi_private.ks_p_lab_runs (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  case_id uuid not null,
  authorization_id uuid not null,
  requested_by uuid not null references auth.users(id),
  profile text not null check (profile in ('static-analysis','web-app-lab','api-lab','mobile-app-lab','network-lab')),
  asset_id text not null check (asset_id ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{2,127}$'),
  image_digest text not null check (image_digest ~ '^sha256:[a-f0-9]{64}$'),
  network_policy jsonb not null check (
    jsonb_typeof(network_policy) = 'object'
    and network_policy->>'egress' = 'deny-all'
    and network_policy->>'internetAccess' = 'false'
    and network_policy->>'publicDns' = 'false'
    and network_policy->>'hostNetwork' = 'false'
    and jsonb_typeof(network_policy->'allowedDestinations') = 'array'
    and jsonb_array_length(network_policy->'allowedDestinations') = 0
  ),
  resource_limits jsonb not null check (jsonb_typeof(resource_limits) = 'object'),
  status text not null default 'queued' check (status in ('queued','leased','running','cancel_requested','cleanup_pending','retry_wait','completed','failed','cancelled','quarantined')),
  lease_owner text,
  lease_until timestamptz,
  attempts integer not null default 0 check (attempts between 0 and 3),
  max_attempts integer not null default 2 check (max_attempts between 1 and 3),
  cleanup_verified_at timestamptz,
  isolation_verified_at timestamptz,
  idempotency_key text not null check (idempotency_key ~ '^[A-Za-z0-9:_-]{16,128}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (case_id, tenant_id) references ksi_private.ks_p_cases(id, tenant_id),
  foreign key (authorization_id, tenant_id, case_id)
    references ksi_private.ks_p_authorizations(id, tenant_id, case_id),
  foreign key (tenant_id, requested_by)
    references ksi_private.ks_p_tenant_members(tenant_id, user_id),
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
  scope_snapshot jsonb not null check (jsonb_typeof(scope_snapshot) = 'object'),
  expires_at timestamptz not null,
  idempotency_key text not null check (idempotency_key ~ '^[A-Za-z0-9:_-]{16,128}$'),
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  foreign key (case_id, tenant_id) references ksi_private.ks_p_cases(id, tenant_id),
  foreign key (tenant_id, requested_by)
    references ksi_private.ks_p_tenant_members(tenant_id, user_id),
  foreign key (tenant_id, decided_by)
    references ksi_private.ks_p_tenant_members(tenant_id, user_id),
  unique (tenant_id, idempotency_key),
  check (decided_by is null or decided_by <> requested_by),
  check (
    (decision = 'pending' and decided_by is null and decided_at is null)
    or (decision <> 'pending' and decided_by is not null and decided_at is not null)
  )
);

create table if not exists ksi_private.ks_p_detection_events (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  case_id uuid not null,
  rule_id text not null check (char_length(rule_id) between 1 and 128),
  rule_version text not null check (char_length(rule_version) between 1 and 64),
  signal_digest text not null check (signal_digest ~ '^[a-f0-9]{64}$'),
  severity text not null check (severity in ('critical','high','medium','low','informational')),
  confidence numeric(5,4) not null check (confidence between 0 and 1),
  detected_at timestamptz not null,
  created_at timestamptz not null default now(),
  foreign key (case_id, tenant_id) references ksi_private.ks_p_cases(id, tenant_id)
);

create index if not exists ks_p_members_user_status_idx
  on ksi_private.ks_p_tenant_members(user_id, status);
create index if not exists ks_p_cases_tenant_status_idx
  on ksi_private.ks_p_cases(tenant_id, status, updated_at desc);
create index if not exists ks_p_authorizations_case_status_idx
  on ksi_private.ks_p_authorizations(tenant_id, case_id, verification_status, expires_at);
create index if not exists ks_p_evidence_case_sequence_idx
  on ksi_private.ks_p_evidence_events(case_id, sequence);
create index if not exists ks_p_lab_queue_idx
  on ksi_private.ks_p_lab_runs(status, created_at)
  where status in ('queued','cleanup_pending','retry_wait');
create index if not exists ks_p_detection_case_time_idx
  on ksi_private.ks_p_detection_events(case_id, detected_at desc);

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
grant select, insert, update on
  ksi_private.ks_p_tenants,
  ksi_private.ks_p_tenant_members,
  ksi_private.ks_p_cases,
  ksi_private.ks_p_trusted_signer_keys,
  ksi_private.ks_p_authorizations,
  ksi_private.ks_p_lab_runs,
  ksi_private.ks_p_response_approvals,
  ksi_private.ks_p_detection_events
to service_role;

-- Evidence events are append-only even for the service role through ordinary table grants.
revoke all on ksi_private.ks_p_evidence_events from public, anon, authenticated, service_role;
grant select, insert on ksi_private.ks_p_evidence_events to service_role;

alter default privileges in schema ksi_private
  revoke all on tables from public, anon, authenticated;
alter default privileges in schema ksi_private
  grant select, insert, update on tables to service_role;

-- No RPCs are defined in this schema proposal. The reviewed API contract must be
-- implemented separately in ksi_api, which stays unexposed until each function,
-- EXECUTE grant, auth.uid() check, tenant-role check and SECURITY DEFINER boundary
-- has passed independent review and isolated-database tests.

    and public_jwk->>'y' ~ '^[A-Za-z0-9_-]{43}
  ),
  status text not null default 'active' check (status in ('active','revoked','rotated')),
  valid_from timestamptz not null default now(),
  valid_until timestamptz,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  unique (tenant_id, key_fingerprint),
  unique (id, tenant_id, key_fingerprint),
  foreign key (tenant_id, created_by)
    references ksi_private.ks_p_tenant_members(tenant_id, user_id),
  check (valid_until is null or valid_until > valid_from)
);

create table if not exists ksi_private.ks_p_authorizations (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  case_id uuid not null,
  authorization_id text not null check (authorization_id ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{2,127}$'),
  envelope jsonb not null check (jsonb_typeof(envelope) = 'object'),
  signer_key_fingerprint text not null check (signer_key_fingerprint ~ '^[a-f0-9]{64}$'),
  signature text not null check (signature ~ '^[A-Za-z0-9+/]{86}==$'),
  signature_sha256 text not null check (signature_sha256 ~ '^[a-f0-9]{64}$'),
  envelope_sha256 text not null check (envelope_sha256 ~ '^[a-f0-9]{64}$'),
  verification_status text not null default 'pending' check (verification_status in ('pending','verified','rejected','revoked')),
  verification_receipt jsonb,
  verified_at timestamptz,
  issued_at timestamptz not null,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_by uuid not null references auth.users(id),
  idempotency_key text not null check (idempotency_key ~ '^[A-Za-z0-9:_-]{16,128}$'),
  created_at timestamptz not null default now(),
  foreign key (case_id, tenant_id) references ksi_private.ks_p_cases(id, tenant_id),
  foreign key (tenant_id, created_by)
    references ksi_private.ks_p_tenant_members(tenant_id, user_id),
  foreign key (tenant_id, signer_key_fingerprint)
    references ksi_private.ks_p_trusted_signer_keys(tenant_id, key_fingerprint),
  unique (tenant_id, idempotency_key),
  unique (id, tenant_id, case_id),
  check (expires_at > issued_at),
  check (
    (verification_status = 'verified' and verification_receipt is not null and verified_at is not null)
    or verification_status <> 'verified'
  )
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
  foreign key (tenant_id, actor_id)
    references ksi_private.ks_p_tenant_members(tenant_id, user_id),
  unique (case_id, sequence),
  unique (case_id, event_id),
  unique (tenant_id, idempotency_key)
);

create table if not exists ksi_private.ks_p_lab_runs (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  case_id uuid not null,
  authorization_id uuid not null,
  requested_by uuid not null references auth.users(id),
  profile text not null check (profile in ('static-analysis','web-app-lab','api-lab','mobile-app-lab','network-lab')),
  asset_id text not null check (asset_id ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{2,127}$'),
  image_digest text not null check (image_digest ~ '^sha256:[a-f0-9]{64}$'),
  network_policy jsonb not null check (
    jsonb_typeof(network_policy) = 'object'
    and network_policy->>'egress' = 'deny-all'
    and network_policy->>'internetAccess' = 'false'
    and network_policy->>'publicDns' = 'false'
    and network_policy->>'hostNetwork' = 'false'
    and jsonb_typeof(network_policy->'allowedDestinations') = 'array'
    and jsonb_array_length(network_policy->'allowedDestinations') = 0
  ),
  resource_limits jsonb not null check (jsonb_typeof(resource_limits) = 'object'),
  status text not null default 'queued' check (status in ('queued','leased','running','cancel_requested','cleanup_pending','retry_wait','completed','failed','cancelled','quarantined')),
  lease_owner text,
  lease_until timestamptz,
  attempts integer not null default 0 check (attempts between 0 and 3),
  max_attempts integer not null default 2 check (max_attempts between 1 and 3),
  cleanup_verified_at timestamptz,
  isolation_verified_at timestamptz,
  idempotency_key text not null check (idempotency_key ~ '^[A-Za-z0-9:_-]{16,128}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (case_id, tenant_id) references ksi_private.ks_p_cases(id, tenant_id),
  foreign key (authorization_id, tenant_id, case_id)
    references ksi_private.ks_p_authorizations(id, tenant_id, case_id),
  foreign key (tenant_id, requested_by)
    references ksi_private.ks_p_tenant_members(tenant_id, user_id),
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
  scope_snapshot jsonb not null check (jsonb_typeof(scope_snapshot) = 'object'),
  expires_at timestamptz not null,
  idempotency_key text not null check (idempotency_key ~ '^[A-Za-z0-9:_-]{16,128}$'),
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  foreign key (case_id, tenant_id) references ksi_private.ks_p_cases(id, tenant_id),
  foreign key (tenant_id, requested_by)
    references ksi_private.ks_p_tenant_members(tenant_id, user_id),
  foreign key (tenant_id, decided_by)
    references ksi_private.ks_p_tenant_members(tenant_id, user_id),
  unique (tenant_id, idempotency_key),
  check (decided_by is null or decided_by <> requested_by),
  check (
    (decision = 'pending' and decided_by is null and decided_at is null)
    or (decision <> 'pending' and decided_by is not null and decided_at is not null)
  )
);

create table if not exists ksi_private.ks_p_detection_events (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  case_id uuid not null,
  rule_id text not null check (char_length(rule_id) between 1 and 128),
  rule_version text not null check (char_length(rule_version) between 1 and 64),
  signal_digest text not null check (signal_digest ~ '^[a-f0-9]{64}$'),
  severity text not null check (severity in ('critical','high','medium','low','informational')),
  confidence numeric(5,4) not null check (confidence between 0 and 1),
  detected_at timestamptz not null,
  created_at timestamptz not null default now(),
  foreign key (case_id, tenant_id) references ksi_private.ks_p_cases(id, tenant_id)
);

create index if not exists ks_p_members_user_status_idx
  on ksi_private.ks_p_tenant_members(user_id, status);
create index if not exists ks_p_cases_tenant_status_idx
  on ksi_private.ks_p_cases(tenant_id, status, updated_at desc);
create index if not exists ks_p_authorizations_case_status_idx
  on ksi_private.ks_p_authorizations(tenant_id, case_id, verification_status, expires_at);
create index if not exists ks_p_evidence_case_sequence_idx
  on ksi_private.ks_p_evidence_events(case_id, sequence);
create index if not exists ks_p_lab_queue_idx
  on ksi_private.ks_p_lab_runs(status, created_at)
  where status in ('queued','cleanup_pending','retry_wait');
create index if not exists ks_p_detection_case_time_idx
  on ksi_private.ks_p_detection_events(case_id, detected_at desc);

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
grant select, insert, update on
  ksi_private.ks_p_tenants,
  ksi_private.ks_p_tenant_members,
  ksi_private.ks_p_cases,
  ksi_private.ks_p_trusted_signer_keys,
  ksi_private.ks_p_authorizations,
  ksi_private.ks_p_lab_runs,
  ksi_private.ks_p_response_approvals,
  ksi_private.ks_p_detection_events
to service_role;

-- Evidence events are append-only even for the service role through ordinary table grants.
revoke all on ksi_private.ks_p_evidence_events from public, anon, authenticated, service_role;
grant select, insert on ksi_private.ks_p_evidence_events to service_role;

alter default privileges in schema ksi_private
  revoke all on tables from public, anon, authenticated;
alter default privileges in schema ksi_private
  grant select, insert, update on tables to service_role;

-- No RPCs are defined in this schema proposal. The reviewed API contract must be
-- implemented separately in ksi_api, which stays unexposed until each function,
-- EXECUTE grant, auth.uid() check, tenant-role check and SECURITY DEFINER boundary
-- has passed independent review and isolated-database tests.

    and not (public_jwk ? 'd')
  ),
  status text not null default 'active' check (status in ('active','revoked','rotated')),
  valid_from timestamptz not null default now(),
  valid_until timestamptz,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  unique (tenant_id, key_fingerprint),
  unique (id, tenant_id, key_fingerprint),
  foreign key (tenant_id, created_by)
    references ksi_private.ks_p_tenant_members(tenant_id, user_id),
  check (valid_until is null or valid_until > valid_from)
);

create table if not exists ksi_private.ks_p_authorizations (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  case_id uuid not null,
  authorization_id text not null check (authorization_id ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{2,127}$'),
  envelope jsonb not null check (jsonb_typeof(envelope) = 'object'),
  signer_key_fingerprint text not null check (signer_key_fingerprint ~ '^[a-f0-9]{64}$'),
  signature text not null check (signature ~ '^[A-Za-z0-9+/]{86}==$'),
  signature_sha256 text not null check (signature_sha256 ~ '^[a-f0-9]{64}$'),
  envelope_sha256 text not null check (envelope_sha256 ~ '^[a-f0-9]{64}$'),
  verification_status text not null default 'pending' check (verification_status in ('pending','verified','rejected','revoked')),
  verification_receipt jsonb,
  verified_at timestamptz,
  issued_at timestamptz not null,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_by uuid not null references auth.users(id),
  idempotency_key text not null check (idempotency_key ~ '^[A-Za-z0-9:_-]{16,128}$'),
  created_at timestamptz not null default now(),
  foreign key (case_id, tenant_id) references ksi_private.ks_p_cases(id, tenant_id),
  foreign key (tenant_id, created_by)
    references ksi_private.ks_p_tenant_members(tenant_id, user_id),
  foreign key (tenant_id, signer_key_fingerprint)
    references ksi_private.ks_p_trusted_signer_keys(tenant_id, key_fingerprint),
  unique (tenant_id, idempotency_key),
  unique (id, tenant_id, case_id),
  check (expires_at > issued_at),
  check (
    (verification_status = 'verified' and verification_receipt is not null and verified_at is not null)
    or verification_status <> 'verified'
  )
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
  foreign key (tenant_id, actor_id)
    references ksi_private.ks_p_tenant_members(tenant_id, user_id),
  unique (case_id, sequence),
  unique (case_id, event_id),
  unique (tenant_id, idempotency_key)
);

create table if not exists ksi_private.ks_p_lab_runs (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  case_id uuid not null,
  authorization_id uuid not null,
  requested_by uuid not null references auth.users(id),
  profile text not null check (profile in ('static-analysis','web-app-lab','api-lab','mobile-app-lab','network-lab')),
  asset_id text not null check (asset_id ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{2,127}$'),
  image_digest text not null check (image_digest ~ '^sha256:[a-f0-9]{64}$'),
  network_policy jsonb not null check (
    jsonb_typeof(network_policy) = 'object'
    and network_policy->>'egress' = 'deny-all'
    and network_policy->>'internetAccess' = 'false'
    and network_policy->>'publicDns' = 'false'
    and network_policy->>'hostNetwork' = 'false'
    and jsonb_typeof(network_policy->'allowedDestinations') = 'array'
    and jsonb_array_length(network_policy->'allowedDestinations') = 0
  ),
  resource_limits jsonb not null check (jsonb_typeof(resource_limits) = 'object'),
  status text not null default 'queued' check (status in ('queued','leased','running','cancel_requested','cleanup_pending','retry_wait','completed','failed','cancelled','quarantined')),
  lease_owner text,
  lease_until timestamptz,
  attempts integer not null default 0 check (attempts between 0 and 3),
  max_attempts integer not null default 2 check (max_attempts between 1 and 3),
  cleanup_verified_at timestamptz,
  isolation_verified_at timestamptz,
  idempotency_key text not null check (idempotency_key ~ '^[A-Za-z0-9:_-]{16,128}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (case_id, tenant_id) references ksi_private.ks_p_cases(id, tenant_id),
  foreign key (authorization_id, tenant_id, case_id)
    references ksi_private.ks_p_authorizations(id, tenant_id, case_id),
  foreign key (tenant_id, requested_by)
    references ksi_private.ks_p_tenant_members(tenant_id, user_id),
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
  scope_snapshot jsonb not null check (jsonb_typeof(scope_snapshot) = 'object'),
  expires_at timestamptz not null,
  idempotency_key text not null check (idempotency_key ~ '^[A-Za-z0-9:_-]{16,128}$'),
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  foreign key (case_id, tenant_id) references ksi_private.ks_p_cases(id, tenant_id),
  foreign key (tenant_id, requested_by)
    references ksi_private.ks_p_tenant_members(tenant_id, user_id),
  foreign key (tenant_id, decided_by)
    references ksi_private.ks_p_tenant_members(tenant_id, user_id),
  unique (tenant_id, idempotency_key),
  check (decided_by is null or decided_by <> requested_by),
  check (
    (decision = 'pending' and decided_by is null and decided_at is null)
    or (decision <> 'pending' and decided_by is not null and decided_at is not null)
  )
);

create table if not exists ksi_private.ks_p_detection_events (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  case_id uuid not null,
  rule_id text not null check (char_length(rule_id) between 1 and 128),
  rule_version text not null check (char_length(rule_version) between 1 and 64),
  signal_digest text not null check (signal_digest ~ '^[a-f0-9]{64}$'),
  severity text not null check (severity in ('critical','high','medium','low','informational')),
  confidence numeric(5,4) not null check (confidence between 0 and 1),
  detected_at timestamptz not null,
  created_at timestamptz not null default now(),
  foreign key (case_id, tenant_id) references ksi_private.ks_p_cases(id, tenant_id)
);

create index if not exists ks_p_members_user_status_idx
  on ksi_private.ks_p_tenant_members(user_id, status);
create index if not exists ks_p_cases_tenant_status_idx
  on ksi_private.ks_p_cases(tenant_id, status, updated_at desc);
create index if not exists ks_p_authorizations_case_status_idx
  on ksi_private.ks_p_authorizations(tenant_id, case_id, verification_status, expires_at);
create index if not exists ks_p_evidence_case_sequence_idx
  on ksi_private.ks_p_evidence_events(case_id, sequence);
create index if not exists ks_p_lab_queue_idx
  on ksi_private.ks_p_lab_runs(status, created_at)
  where status in ('queued','cleanup_pending','retry_wait');
create index if not exists ks_p_detection_case_time_idx
  on ksi_private.ks_p_detection_events(case_id, detected_at desc);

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
grant select, insert, update on
  ksi_private.ks_p_tenants,
  ksi_private.ks_p_tenant_members,
  ksi_private.ks_p_cases,
  ksi_private.ks_p_trusted_signer_keys,
  ksi_private.ks_p_authorizations,
  ksi_private.ks_p_lab_runs,
  ksi_private.ks_p_response_approvals,
  ksi_private.ks_p_detection_events
to service_role;

-- Evidence events are append-only even for the service role through ordinary table grants.
revoke all on ksi_private.ks_p_evidence_events from public, anon, authenticated, service_role;
grant select, insert on ksi_private.ks_p_evidence_events to service_role;

alter default privileges in schema ksi_private
  revoke all on tables from public, anon, authenticated;
alter default privileges in schema ksi_private
  grant select, insert, update on tables to service_role;

-- No RPCs are defined in this schema proposal. The reviewed API contract must be
-- implemented separately in ksi_api, which stays unexposed until each function,
-- EXECUTE grant, auth.uid() check, tenant-role check and SECURITY DEFINER boundary
-- has passed independent review and isolated-database tests.
),
  envelope_sha256 text not null check (envelope_sha256 ~ '^[a-f0-9]{64}
  verification_status text not null default 'pending' check (verification_status in ('pending','verified','rejected','revoked')),
  verification_receipt jsonb,
  verified_at timestamptz,
  issued_at timestamptz not null,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_by uuid not null references auth.users(id),
  idempotency_key text not null check (idempotency_key ~ '^[A-Za-z0-9:_-]{16,128}$'),
  created_at timestamptz not null default now(),
  foreign key (case_id, tenant_id) references ksi_private.ks_p_cases(id, tenant_id),
  foreign key (tenant_id, created_by)
    references ksi_private.ks_p_tenant_members(tenant_id, user_id),
  foreign key (tenant_id, signer_key_fingerprint)
    references ksi_private.ks_p_trusted_signer_keys(tenant_id, key_fingerprint),
  unique (tenant_id, idempotency_key),
  unique (id, tenant_id, case_id),
  check (expires_at > issued_at),
  check (
    (verification_status = 'verified' and verification_receipt is not null and verified_at is not null)
    or verification_status <> 'verified'
  )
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
  foreign key (tenant_id, actor_id)
    references ksi_private.ks_p_tenant_members(tenant_id, user_id),
  unique (case_id, sequence),
  unique (case_id, event_id),
  unique (tenant_id, idempotency_key)
);

create table if not exists ksi_private.ks_p_lab_runs (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  case_id uuid not null,
  authorization_id uuid not null,
  requested_by uuid not null references auth.users(id),
  profile text not null check (profile in ('static-analysis','web-app-lab','api-lab','mobile-app-lab','network-lab')),
  asset_id text not null check (asset_id ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{2,127}$'),
  image_digest text not null check (image_digest ~ '^sha256:[a-f0-9]{64}$'),
  network_policy jsonb not null check (
    jsonb_typeof(network_policy) = 'object'
    and network_policy->>'egress' = 'deny-all'
    and network_policy->>'internetAccess' = 'false'
    and network_policy->>'publicDns' = 'false'
    and network_policy->>'hostNetwork' = 'false'
    and jsonb_typeof(network_policy->'allowedDestinations') = 'array'
    and jsonb_array_length(network_policy->'allowedDestinations') = 0
  ),
  resource_limits jsonb not null check (jsonb_typeof(resource_limits) = 'object'),
  status text not null default 'queued' check (status in ('queued','leased','running','cancel_requested','cleanup_pending','retry_wait','completed','failed','cancelled','quarantined')),
  lease_owner text,
  lease_until timestamptz,
  attempts integer not null default 0 check (attempts between 0 and 3),
  max_attempts integer not null default 2 check (max_attempts between 1 and 3),
  cleanup_verified_at timestamptz,
  isolation_verified_at timestamptz,
  idempotency_key text not null check (idempotency_key ~ '^[A-Za-z0-9:_-]{16,128}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (case_id, tenant_id) references ksi_private.ks_p_cases(id, tenant_id),
  foreign key (authorization_id, tenant_id, case_id)
    references ksi_private.ks_p_authorizations(id, tenant_id, case_id),
  foreign key (tenant_id, requested_by)
    references ksi_private.ks_p_tenant_members(tenant_id, user_id),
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
  scope_snapshot jsonb not null check (jsonb_typeof(scope_snapshot) = 'object'),
  expires_at timestamptz not null,
  idempotency_key text not null check (idempotency_key ~ '^[A-Za-z0-9:_-]{16,128}$'),
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  foreign key (case_id, tenant_id) references ksi_private.ks_p_cases(id, tenant_id),
  foreign key (tenant_id, requested_by)
    references ksi_private.ks_p_tenant_members(tenant_id, user_id),
  foreign key (tenant_id, decided_by)
    references ksi_private.ks_p_tenant_members(tenant_id, user_id),
  unique (tenant_id, idempotency_key),
  check (decided_by is null or decided_by <> requested_by),
  check (
    (decision = 'pending' and decided_by is null and decided_at is null)
    or (decision <> 'pending' and decided_by is not null and decided_at is not null)
  )
);

create table if not exists ksi_private.ks_p_detection_events (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  case_id uuid not null,
  rule_id text not null check (char_length(rule_id) between 1 and 128),
  rule_version text not null check (char_length(rule_version) between 1 and 64),
  signal_digest text not null check (signal_digest ~ '^[a-f0-9]{64}$'),
  severity text not null check (severity in ('critical','high','medium','low','informational')),
  confidence numeric(5,4) not null check (confidence between 0 and 1),
  detected_at timestamptz not null,
  created_at timestamptz not null default now(),
  foreign key (case_id, tenant_id) references ksi_private.ks_p_cases(id, tenant_id)
);

create index if not exists ks_p_members_user_status_idx
  on ksi_private.ks_p_tenant_members(user_id, status);
create index if not exists ks_p_cases_tenant_status_idx
  on ksi_private.ks_p_cases(tenant_id, status, updated_at desc);
create index if not exists ks_p_authorizations_case_status_idx
  on ksi_private.ks_p_authorizations(tenant_id, case_id, verification_status, expires_at);
create index if not exists ks_p_evidence_case_sequence_idx
  on ksi_private.ks_p_evidence_events(case_id, sequence);
create index if not exists ks_p_lab_queue_idx
  on ksi_private.ks_p_lab_runs(status, created_at)
  where status in ('queued','cleanup_pending','retry_wait');
create index if not exists ks_p_detection_case_time_idx
  on ksi_private.ks_p_detection_events(case_id, detected_at desc);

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
grant select, insert, update on
  ksi_private.ks_p_tenants,
  ksi_private.ks_p_tenant_members,
  ksi_private.ks_p_cases,
  ksi_private.ks_p_trusted_signer_keys,
  ksi_private.ks_p_authorizations,
  ksi_private.ks_p_lab_runs,
  ksi_private.ks_p_response_approvals,
  ksi_private.ks_p_detection_events
to service_role;

-- Evidence events are append-only even for the service role through ordinary table grants.
revoke all on ksi_private.ks_p_evidence_events from public, anon, authenticated, service_role;
grant select, insert on ksi_private.ks_p_evidence_events to service_role;

alter default privileges in schema ksi_private
  revoke all on tables from public, anon, authenticated;
alter default privileges in schema ksi_private
  grant select, insert, update on tables to service_role;

-- No RPCs are defined in this schema proposal. The reviewed API contract must be
-- implemented separately in ksi_api, which stays unexposed until each function,
-- EXECUTE grant, auth.uid() check, tenant-role check and SECURITY DEFINER boundary
-- has passed independent review and isolated-database tests.

    and public_jwk->>'y' ~ '^[A-Za-z0-9_-]{43}
  ),
  status text not null default 'active' check (status in ('active','revoked','rotated')),
  valid_from timestamptz not null default now(),
  valid_until timestamptz,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  unique (tenant_id, key_fingerprint),
  unique (id, tenant_id, key_fingerprint),
  foreign key (tenant_id, created_by)
    references ksi_private.ks_p_tenant_members(tenant_id, user_id),
  check (valid_until is null or valid_until > valid_from)
);

create table if not exists ksi_private.ks_p_authorizations (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  case_id uuid not null,
  authorization_id text not null check (authorization_id ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{2,127}$'),
  envelope jsonb not null check (jsonb_typeof(envelope) = 'object'),
  signer_key_fingerprint text not null check (signer_key_fingerprint ~ '^[a-f0-9]{64}$'),
  signature text not null check (signature ~ '^[A-Za-z0-9+/]{86}==$'),
  signature_sha256 text not null check (signature_sha256 ~ '^[a-f0-9]{64}$'),
  envelope_sha256 text not null check (envelope_sha256 ~ '^[a-f0-9]{64}$'),
  verification_status text not null default 'pending' check (verification_status in ('pending','verified','rejected','revoked')),
  verification_receipt jsonb,
  verified_at timestamptz,
  issued_at timestamptz not null,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_by uuid not null references auth.users(id),
  idempotency_key text not null check (idempotency_key ~ '^[A-Za-z0-9:_-]{16,128}$'),
  created_at timestamptz not null default now(),
  foreign key (case_id, tenant_id) references ksi_private.ks_p_cases(id, tenant_id),
  foreign key (tenant_id, created_by)
    references ksi_private.ks_p_tenant_members(tenant_id, user_id),
  foreign key (tenant_id, signer_key_fingerprint)
    references ksi_private.ks_p_trusted_signer_keys(tenant_id, key_fingerprint),
  unique (tenant_id, idempotency_key),
  unique (id, tenant_id, case_id),
  check (expires_at > issued_at),
  check (
    (verification_status = 'verified' and verification_receipt is not null and verified_at is not null)
    or verification_status <> 'verified'
  )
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
  foreign key (tenant_id, actor_id)
    references ksi_private.ks_p_tenant_members(tenant_id, user_id),
  unique (case_id, sequence),
  unique (case_id, event_id),
  unique (tenant_id, idempotency_key)
);

create table if not exists ksi_private.ks_p_lab_runs (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  case_id uuid not null,
  authorization_id uuid not null,
  requested_by uuid not null references auth.users(id),
  profile text not null check (profile in ('static-analysis','web-app-lab','api-lab','mobile-app-lab','network-lab')),
  asset_id text not null check (asset_id ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{2,127}$'),
  image_digest text not null check (image_digest ~ '^sha256:[a-f0-9]{64}$'),
  network_policy jsonb not null check (
    jsonb_typeof(network_policy) = 'object'
    and network_policy->>'egress' = 'deny-all'
    and network_policy->>'internetAccess' = 'false'
    and network_policy->>'publicDns' = 'false'
    and network_policy->>'hostNetwork' = 'false'
    and jsonb_typeof(network_policy->'allowedDestinations') = 'array'
    and jsonb_array_length(network_policy->'allowedDestinations') = 0
  ),
  resource_limits jsonb not null check (jsonb_typeof(resource_limits) = 'object'),
  status text not null default 'queued' check (status in ('queued','leased','running','cancel_requested','cleanup_pending','retry_wait','completed','failed','cancelled','quarantined')),
  lease_owner text,
  lease_until timestamptz,
  attempts integer not null default 0 check (attempts between 0 and 3),
  max_attempts integer not null default 2 check (max_attempts between 1 and 3),
  cleanup_verified_at timestamptz,
  isolation_verified_at timestamptz,
  idempotency_key text not null check (idempotency_key ~ '^[A-Za-z0-9:_-]{16,128}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (case_id, tenant_id) references ksi_private.ks_p_cases(id, tenant_id),
  foreign key (authorization_id, tenant_id, case_id)
    references ksi_private.ks_p_authorizations(id, tenant_id, case_id),
  foreign key (tenant_id, requested_by)
    references ksi_private.ks_p_tenant_members(tenant_id, user_id),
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
  scope_snapshot jsonb not null check (jsonb_typeof(scope_snapshot) = 'object'),
  expires_at timestamptz not null,
  idempotency_key text not null check (idempotency_key ~ '^[A-Za-z0-9:_-]{16,128}$'),
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  foreign key (case_id, tenant_id) references ksi_private.ks_p_cases(id, tenant_id),
  foreign key (tenant_id, requested_by)
    references ksi_private.ks_p_tenant_members(tenant_id, user_id),
  foreign key (tenant_id, decided_by)
    references ksi_private.ks_p_tenant_members(tenant_id, user_id),
  unique (tenant_id, idempotency_key),
  check (decided_by is null or decided_by <> requested_by),
  check (
    (decision = 'pending' and decided_by is null and decided_at is null)
    or (decision <> 'pending' and decided_by is not null and decided_at is not null)
  )
);

create table if not exists ksi_private.ks_p_detection_events (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  case_id uuid not null,
  rule_id text not null check (char_length(rule_id) between 1 and 128),
  rule_version text not null check (char_length(rule_version) between 1 and 64),
  signal_digest text not null check (signal_digest ~ '^[a-f0-9]{64}$'),
  severity text not null check (severity in ('critical','high','medium','low','informational')),
  confidence numeric(5,4) not null check (confidence between 0 and 1),
  detected_at timestamptz not null,
  created_at timestamptz not null default now(),
  foreign key (case_id, tenant_id) references ksi_private.ks_p_cases(id, tenant_id)
);

create index if not exists ks_p_members_user_status_idx
  on ksi_private.ks_p_tenant_members(user_id, status);
create index if not exists ks_p_cases_tenant_status_idx
  on ksi_private.ks_p_cases(tenant_id, status, updated_at desc);
create index if not exists ks_p_authorizations_case_status_idx
  on ksi_private.ks_p_authorizations(tenant_id, case_id, verification_status, expires_at);
create index if not exists ks_p_evidence_case_sequence_idx
  on ksi_private.ks_p_evidence_events(case_id, sequence);
create index if not exists ks_p_lab_queue_idx
  on ksi_private.ks_p_lab_runs(status, created_at)
  where status in ('queued','cleanup_pending','retry_wait');
create index if not exists ks_p_detection_case_time_idx
  on ksi_private.ks_p_detection_events(case_id, detected_at desc);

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
grant select, insert, update on
  ksi_private.ks_p_tenants,
  ksi_private.ks_p_tenant_members,
  ksi_private.ks_p_cases,
  ksi_private.ks_p_trusted_signer_keys,
  ksi_private.ks_p_authorizations,
  ksi_private.ks_p_lab_runs,
  ksi_private.ks_p_response_approvals,
  ksi_private.ks_p_detection_events
to service_role;

-- Evidence events are append-only even for the service role through ordinary table grants.
revoke all on ksi_private.ks_p_evidence_events from public, anon, authenticated, service_role;
grant select, insert on ksi_private.ks_p_evidence_events to service_role;

alter default privileges in schema ksi_private
  revoke all on tables from public, anon, authenticated;
alter default privileges in schema ksi_private
  grant select, insert, update on tables to service_role;

-- No RPCs are defined in this schema proposal. The reviewed API contract must be
-- implemented separately in ksi_api, which stays unexposed until each function,
-- EXECUTE grant, auth.uid() check, tenant-role check and SECURITY DEFINER boundary
-- has passed independent review and isolated-database tests.

    and not (public_jwk ? 'd')
  ),
  status text not null default 'active' check (status in ('active','revoked','rotated')),
  valid_from timestamptz not null default now(),
  valid_until timestamptz,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  unique (tenant_id, key_fingerprint),
  unique (id, tenant_id, key_fingerprint),
  foreign key (tenant_id, created_by)
    references ksi_private.ks_p_tenant_members(tenant_id, user_id),
  check (valid_until is null or valid_until > valid_from)
);

create table if not exists ksi_private.ks_p_authorizations (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  case_id uuid not null,
  authorization_id text not null check (authorization_id ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{2,127}$'),
  envelope jsonb not null check (jsonb_typeof(envelope) = 'object'),
  signer_key_fingerprint text not null check (signer_key_fingerprint ~ '^[a-f0-9]{64}$'),
  signature text not null check (signature ~ '^[A-Za-z0-9+/]{86}==$'),
  signature_sha256 text not null check (signature_sha256 ~ '^[a-f0-9]{64}$'),
  envelope_sha256 text not null check (envelope_sha256 ~ '^[a-f0-9]{64}$'),
  verification_status text not null default 'pending' check (verification_status in ('pending','verified','rejected','revoked')),
  verification_receipt jsonb,
  verified_at timestamptz,
  issued_at timestamptz not null,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_by uuid not null references auth.users(id),
  idempotency_key text not null check (idempotency_key ~ '^[A-Za-z0-9:_-]{16,128}$'),
  created_at timestamptz not null default now(),
  foreign key (case_id, tenant_id) references ksi_private.ks_p_cases(id, tenant_id),
  foreign key (tenant_id, created_by)
    references ksi_private.ks_p_tenant_members(tenant_id, user_id),
  foreign key (tenant_id, signer_key_fingerprint)
    references ksi_private.ks_p_trusted_signer_keys(tenant_id, key_fingerprint),
  unique (tenant_id, idempotency_key),
  unique (id, tenant_id, case_id),
  check (expires_at > issued_at),
  check (
    (verification_status = 'verified' and verification_receipt is not null and verified_at is not null)
    or verification_status <> 'verified'
  )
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
  foreign key (tenant_id, actor_id)
    references ksi_private.ks_p_tenant_members(tenant_id, user_id),
  unique (case_id, sequence),
  unique (case_id, event_id),
  unique (tenant_id, idempotency_key)
);

create table if not exists ksi_private.ks_p_lab_runs (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  case_id uuid not null,
  authorization_id uuid not null,
  requested_by uuid not null references auth.users(id),
  profile text not null check (profile in ('static-analysis','web-app-lab','api-lab','mobile-app-lab','network-lab')),
  asset_id text not null check (asset_id ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{2,127}$'),
  image_digest text not null check (image_digest ~ '^sha256:[a-f0-9]{64}$'),
  network_policy jsonb not null check (
    jsonb_typeof(network_policy) = 'object'
    and network_policy->>'egress' = 'deny-all'
    and network_policy->>'internetAccess' = 'false'
    and network_policy->>'publicDns' = 'false'
    and network_policy->>'hostNetwork' = 'false'
    and jsonb_typeof(network_policy->'allowedDestinations') = 'array'
    and jsonb_array_length(network_policy->'allowedDestinations') = 0
  ),
  resource_limits jsonb not null check (jsonb_typeof(resource_limits) = 'object'),
  status text not null default 'queued' check (status in ('queued','leased','running','cancel_requested','cleanup_pending','retry_wait','completed','failed','cancelled','quarantined')),
  lease_owner text,
  lease_until timestamptz,
  attempts integer not null default 0 check (attempts between 0 and 3),
  max_attempts integer not null default 2 check (max_attempts between 1 and 3),
  cleanup_verified_at timestamptz,
  isolation_verified_at timestamptz,
  idempotency_key text not null check (idempotency_key ~ '^[A-Za-z0-9:_-]{16,128}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (case_id, tenant_id) references ksi_private.ks_p_cases(id, tenant_id),
  foreign key (authorization_id, tenant_id, case_id)
    references ksi_private.ks_p_authorizations(id, tenant_id, case_id),
  foreign key (tenant_id, requested_by)
    references ksi_private.ks_p_tenant_members(tenant_id, user_id),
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
  scope_snapshot jsonb not null check (jsonb_typeof(scope_snapshot) = 'object'),
  expires_at timestamptz not null,
  idempotency_key text not null check (idempotency_key ~ '^[A-Za-z0-9:_-]{16,128}$'),
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  foreign key (case_id, tenant_id) references ksi_private.ks_p_cases(id, tenant_id),
  foreign key (tenant_id, requested_by)
    references ksi_private.ks_p_tenant_members(tenant_id, user_id),
  foreign key (tenant_id, decided_by)
    references ksi_private.ks_p_tenant_members(tenant_id, user_id),
  unique (tenant_id, idempotency_key),
  check (decided_by is null or decided_by <> requested_by),
  check (
    (decision = 'pending' and decided_by is null and decided_at is null)
    or (decision <> 'pending' and decided_by is not null and decided_at is not null)
  )
);

create table if not exists ksi_private.ks_p_detection_events (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  case_id uuid not null,
  rule_id text not null check (char_length(rule_id) between 1 and 128),
  rule_version text not null check (char_length(rule_version) between 1 and 64),
  signal_digest text not null check (signal_digest ~ '^[a-f0-9]{64}$'),
  severity text not null check (severity in ('critical','high','medium','low','informational')),
  confidence numeric(5,4) not null check (confidence between 0 and 1),
  detected_at timestamptz not null,
  created_at timestamptz not null default now(),
  foreign key (case_id, tenant_id) references ksi_private.ks_p_cases(id, tenant_id)
);

create index if not exists ks_p_members_user_status_idx
  on ksi_private.ks_p_tenant_members(user_id, status);
create index if not exists ks_p_cases_tenant_status_idx
  on ksi_private.ks_p_cases(tenant_id, status, updated_at desc);
create index if not exists ks_p_authorizations_case_status_idx
  on ksi_private.ks_p_authorizations(tenant_id, case_id, verification_status, expires_at);
create index if not exists ks_p_evidence_case_sequence_idx
  on ksi_private.ks_p_evidence_events(case_id, sequence);
create index if not exists ks_p_lab_queue_idx
  on ksi_private.ks_p_lab_runs(status, created_at)
  where status in ('queued','cleanup_pending','retry_wait');
create index if not exists ks_p_detection_case_time_idx
  on ksi_private.ks_p_detection_events(case_id, detected_at desc);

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
grant select, insert, update on
  ksi_private.ks_p_tenants,
  ksi_private.ks_p_tenant_members,
  ksi_private.ks_p_cases,
  ksi_private.ks_p_trusted_signer_keys,
  ksi_private.ks_p_authorizations,
  ksi_private.ks_p_lab_runs,
  ksi_private.ks_p_response_approvals,
  ksi_private.ks_p_detection_events
to service_role;

-- Evidence events are append-only even for the service role through ordinary table grants.
revoke all on ksi_private.ks_p_evidence_events from public, anon, authenticated, service_role;
grant select, insert on ksi_private.ks_p_evidence_events to service_role;

alter default privileges in schema ksi_private
  revoke all on tables from public, anon, authenticated;
alter default privileges in schema ksi_private
  grant select, insert, update on tables to service_role;

-- No RPCs are defined in this schema proposal. The reviewed API contract must be
-- implemented separately in ksi_api, which stays unexposed until each function,
-- EXECUTE grant, auth.uid() check, tenant-role check and SECURITY DEFINER boundary
-- has passed independent review and isolated-database tests.
),
  verification_status text not null default 'pending' check (verification_status in ('pending','verified','rejected','revoked')),
  verification_receipt jsonb,
  verified_at timestamptz,
  issued_at timestamptz not null,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_by uuid not null references auth.users(id),
  idempotency_key text not null check (idempotency_key ~ '^[A-Za-z0-9:_-]{16,128}$'),
  created_at timestamptz not null default now(),
  foreign key (case_id, tenant_id) references ksi_private.ks_p_cases(id, tenant_id),
  foreign key (tenant_id, created_by)
    references ksi_private.ks_p_tenant_members(tenant_id, user_id),
  foreign key (tenant_id, signer_key_fingerprint)
    references ksi_private.ks_p_trusted_signer_keys(tenant_id, key_fingerprint),
  unique (tenant_id, idempotency_key),
  unique (id, tenant_id, case_id),
  check (expires_at > issued_at),
  check (
    (verification_status = 'verified' and verification_receipt is not null and verified_at is not null)
    or verification_status <> 'verified'
  )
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
  foreign key (tenant_id, actor_id)
    references ksi_private.ks_p_tenant_members(tenant_id, user_id),
  unique (case_id, sequence),
  unique (case_id, event_id),
  unique (tenant_id, idempotency_key)
);

create table if not exists ksi_private.ks_p_lab_runs (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  case_id uuid not null,
  authorization_id uuid not null,
  requested_by uuid not null references auth.users(id),
  profile text not null check (profile in ('static-analysis','web-app-lab','api-lab','mobile-app-lab','network-lab')),
  asset_id text not null check (asset_id ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{2,127}$'),
  image_digest text not null check (image_digest ~ '^sha256:[a-f0-9]{64}$'),
  network_policy jsonb not null check (
    jsonb_typeof(network_policy) = 'object'
    and network_policy->>'egress' = 'deny-all'
    and network_policy->>'internetAccess' = 'false'
    and network_policy->>'publicDns' = 'false'
    and network_policy->>'hostNetwork' = 'false'
    and jsonb_typeof(network_policy->'allowedDestinations') = 'array'
    and jsonb_array_length(network_policy->'allowedDestinations') = 0
  ),
  resource_limits jsonb not null check (jsonb_typeof(resource_limits) = 'object'),
  status text not null default 'queued' check (status in ('queued','leased','running','cancel_requested','cleanup_pending','retry_wait','completed','failed','cancelled','quarantined')),
  lease_owner text,
  lease_until timestamptz,
  attempts integer not null default 0 check (attempts between 0 and 3),
  max_attempts integer not null default 2 check (max_attempts between 1 and 3),
  cleanup_verified_at timestamptz,
  isolation_verified_at timestamptz,
  idempotency_key text not null check (idempotency_key ~ '^[A-Za-z0-9:_-]{16,128}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (case_id, tenant_id) references ksi_private.ks_p_cases(id, tenant_id),
  foreign key (authorization_id, tenant_id, case_id)
    references ksi_private.ks_p_authorizations(id, tenant_id, case_id),
  foreign key (tenant_id, requested_by)
    references ksi_private.ks_p_tenant_members(tenant_id, user_id),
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
  scope_snapshot jsonb not null check (jsonb_typeof(scope_snapshot) = 'object'),
  expires_at timestamptz not null,
  idempotency_key text not null check (idempotency_key ~ '^[A-Za-z0-9:_-]{16,128}$'),
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  foreign key (case_id, tenant_id) references ksi_private.ks_p_cases(id, tenant_id),
  foreign key (tenant_id, requested_by)
    references ksi_private.ks_p_tenant_members(tenant_id, user_id),
  foreign key (tenant_id, decided_by)
    references ksi_private.ks_p_tenant_members(tenant_id, user_id),
  unique (tenant_id, idempotency_key),
  check (decided_by is null or decided_by <> requested_by),
  check (
    (decision = 'pending' and decided_by is null and decided_at is null)
    or (decision <> 'pending' and decided_by is not null and decided_at is not null)
  )
);

create table if not exists ksi_private.ks_p_detection_events (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  case_id uuid not null,
  rule_id text not null check (char_length(rule_id) between 1 and 128),
  rule_version text not null check (char_length(rule_version) between 1 and 64),
  signal_digest text not null check (signal_digest ~ '^[a-f0-9]{64}$'),
  severity text not null check (severity in ('critical','high','medium','low','informational')),
  confidence numeric(5,4) not null check (confidence between 0 and 1),
  detected_at timestamptz not null,
  created_at timestamptz not null default now(),
  foreign key (case_id, tenant_id) references ksi_private.ks_p_cases(id, tenant_id)
);

create index if not exists ks_p_members_user_status_idx
  on ksi_private.ks_p_tenant_members(user_id, status);
create index if not exists ks_p_cases_tenant_status_idx
  on ksi_private.ks_p_cases(tenant_id, status, updated_at desc);
create index if not exists ks_p_authorizations_case_status_idx
  on ksi_private.ks_p_authorizations(tenant_id, case_id, verification_status, expires_at);
create index if not exists ks_p_evidence_case_sequence_idx
  on ksi_private.ks_p_evidence_events(case_id, sequence);
create index if not exists ks_p_lab_queue_idx
  on ksi_private.ks_p_lab_runs(status, created_at)
  where status in ('queued','cleanup_pending','retry_wait');
create index if not exists ks_p_detection_case_time_idx
  on ksi_private.ks_p_detection_events(case_id, detected_at desc);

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
grant select, insert, update on
  ksi_private.ks_p_tenants,
  ksi_private.ks_p_tenant_members,
  ksi_private.ks_p_cases,
  ksi_private.ks_p_trusted_signer_keys,
  ksi_private.ks_p_authorizations,
  ksi_private.ks_p_lab_runs,
  ksi_private.ks_p_response_approvals,
  ksi_private.ks_p_detection_events
to service_role;

-- Evidence events are append-only even for the service role through ordinary table grants.
revoke all on ksi_private.ks_p_evidence_events from public, anon, authenticated, service_role;
grant select, insert on ksi_private.ks_p_evidence_events to service_role;

alter default privileges in schema ksi_private
  revoke all on tables from public, anon, authenticated;
alter default privileges in schema ksi_private
  grant select, insert, update on tables to service_role;

-- No RPCs are defined in this schema proposal. The reviewed API contract must be
-- implemented separately in ksi_api, which stays unexposed until each function,
-- EXECUTE grant, auth.uid() check, tenant-role check and SECURITY DEFINER boundary
-- has passed independent review and isolated-database tests.

    and public_jwk->>'y' ~ '^[A-Za-z0-9_-]{43}
  ),
  status text not null default 'active' check (status in ('active','revoked','rotated')),
  valid_from timestamptz not null default now(),
  valid_until timestamptz,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  unique (tenant_id, key_fingerprint),
  unique (id, tenant_id, key_fingerprint),
  foreign key (tenant_id, created_by)
    references ksi_private.ks_p_tenant_members(tenant_id, user_id),
  check (valid_until is null or valid_until > valid_from)
);

create table if not exists ksi_private.ks_p_authorizations (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  case_id uuid not null,
  authorization_id text not null check (authorization_id ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{2,127}$'),
  envelope jsonb not null check (jsonb_typeof(envelope) = 'object'),
  signer_key_fingerprint text not null check (signer_key_fingerprint ~ '^[a-f0-9]{64}$'),
  signature text not null check (signature ~ '^[A-Za-z0-9+/]{86}==$'),
  signature_sha256 text not null check (signature_sha256 ~ '^[a-f0-9]{64}$'),
  envelope_sha256 text not null check (envelope_sha256 ~ '^[a-f0-9]{64}$'),
  verification_status text not null default 'pending' check (verification_status in ('pending','verified','rejected','revoked')),
  verification_receipt jsonb,
  verified_at timestamptz,
  issued_at timestamptz not null,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_by uuid not null references auth.users(id),
  idempotency_key text not null check (idempotency_key ~ '^[A-Za-z0-9:_-]{16,128}$'),
  created_at timestamptz not null default now(),
  foreign key (case_id, tenant_id) references ksi_private.ks_p_cases(id, tenant_id),
  foreign key (tenant_id, created_by)
    references ksi_private.ks_p_tenant_members(tenant_id, user_id),
  foreign key (tenant_id, signer_key_fingerprint)
    references ksi_private.ks_p_trusted_signer_keys(tenant_id, key_fingerprint),
  unique (tenant_id, idempotency_key),
  unique (id, tenant_id, case_id),
  check (expires_at > issued_at),
  check (
    (verification_status = 'verified' and verification_receipt is not null and verified_at is not null)
    or verification_status <> 'verified'
  )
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
  foreign key (tenant_id, actor_id)
    references ksi_private.ks_p_tenant_members(tenant_id, user_id),
  unique (case_id, sequence),
  unique (case_id, event_id),
  unique (tenant_id, idempotency_key)
);

create table if not exists ksi_private.ks_p_lab_runs (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  case_id uuid not null,
  authorization_id uuid not null,
  requested_by uuid not null references auth.users(id),
  profile text not null check (profile in ('static-analysis','web-app-lab','api-lab','mobile-app-lab','network-lab')),
  asset_id text not null check (asset_id ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{2,127}$'),
  image_digest text not null check (image_digest ~ '^sha256:[a-f0-9]{64}$'),
  network_policy jsonb not null check (
    jsonb_typeof(network_policy) = 'object'
    and network_policy->>'egress' = 'deny-all'
    and network_policy->>'internetAccess' = 'false'
    and network_policy->>'publicDns' = 'false'
    and network_policy->>'hostNetwork' = 'false'
    and jsonb_typeof(network_policy->'allowedDestinations') = 'array'
    and jsonb_array_length(network_policy->'allowedDestinations') = 0
  ),
  resource_limits jsonb not null check (jsonb_typeof(resource_limits) = 'object'),
  status text not null default 'queued' check (status in ('queued','leased','running','cancel_requested','cleanup_pending','retry_wait','completed','failed','cancelled','quarantined')),
  lease_owner text,
  lease_until timestamptz,
  attempts integer not null default 0 check (attempts between 0 and 3),
  max_attempts integer not null default 2 check (max_attempts between 1 and 3),
  cleanup_verified_at timestamptz,
  isolation_verified_at timestamptz,
  idempotency_key text not null check (idempotency_key ~ '^[A-Za-z0-9:_-]{16,128}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (case_id, tenant_id) references ksi_private.ks_p_cases(id, tenant_id),
  foreign key (authorization_id, tenant_id, case_id)
    references ksi_private.ks_p_authorizations(id, tenant_id, case_id),
  foreign key (tenant_id, requested_by)
    references ksi_private.ks_p_tenant_members(tenant_id, user_id),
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
  scope_snapshot jsonb not null check (jsonb_typeof(scope_snapshot) = 'object'),
  expires_at timestamptz not null,
  idempotency_key text not null check (idempotency_key ~ '^[A-Za-z0-9:_-]{16,128}$'),
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  foreign key (case_id, tenant_id) references ksi_private.ks_p_cases(id, tenant_id),
  foreign key (tenant_id, requested_by)
    references ksi_private.ks_p_tenant_members(tenant_id, user_id),
  foreign key (tenant_id, decided_by)
    references ksi_private.ks_p_tenant_members(tenant_id, user_id),
  unique (tenant_id, idempotency_key),
  check (decided_by is null or decided_by <> requested_by),
  check (
    (decision = 'pending' and decided_by is null and decided_at is null)
    or (decision <> 'pending' and decided_by is not null and decided_at is not null)
  )
);

create table if not exists ksi_private.ks_p_detection_events (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  case_id uuid not null,
  rule_id text not null check (char_length(rule_id) between 1 and 128),
  rule_version text not null check (char_length(rule_version) between 1 and 64),
  signal_digest text not null check (signal_digest ~ '^[a-f0-9]{64}$'),
  severity text not null check (severity in ('critical','high','medium','low','informational')),
  confidence numeric(5,4) not null check (confidence between 0 and 1),
  detected_at timestamptz not null,
  created_at timestamptz not null default now(),
  foreign key (case_id, tenant_id) references ksi_private.ks_p_cases(id, tenant_id)
);

create index if not exists ks_p_members_user_status_idx
  on ksi_private.ks_p_tenant_members(user_id, status);
create index if not exists ks_p_cases_tenant_status_idx
  on ksi_private.ks_p_cases(tenant_id, status, updated_at desc);
create index if not exists ks_p_authorizations_case_status_idx
  on ksi_private.ks_p_authorizations(tenant_id, case_id, verification_status, expires_at);
create index if not exists ks_p_evidence_case_sequence_idx
  on ksi_private.ks_p_evidence_events(case_id, sequence);
create index if not exists ks_p_lab_queue_idx
  on ksi_private.ks_p_lab_runs(status, created_at)
  where status in ('queued','cleanup_pending','retry_wait');
create index if not exists ks_p_detection_case_time_idx
  on ksi_private.ks_p_detection_events(case_id, detected_at desc);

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
grant select, insert, update on
  ksi_private.ks_p_tenants,
  ksi_private.ks_p_tenant_members,
  ksi_private.ks_p_cases,
  ksi_private.ks_p_trusted_signer_keys,
  ksi_private.ks_p_authorizations,
  ksi_private.ks_p_lab_runs,
  ksi_private.ks_p_response_approvals,
  ksi_private.ks_p_detection_events
to service_role;

-- Evidence events are append-only even for the service role through ordinary table grants.
revoke all on ksi_private.ks_p_evidence_events from public, anon, authenticated, service_role;
grant select, insert on ksi_private.ks_p_evidence_events to service_role;

alter default privileges in schema ksi_private
  revoke all on tables from public, anon, authenticated;
alter default privileges in schema ksi_private
  grant select, insert, update on tables to service_role;

-- No RPCs are defined in this schema proposal. The reviewed API contract must be
-- implemented separately in ksi_api, which stays unexposed until each function,
-- EXECUTE grant, auth.uid() check, tenant-role check and SECURITY DEFINER boundary
-- has passed independent review and isolated-database tests.

    and not (public_jwk ? 'd')
  ),
  status text not null default 'active' check (status in ('active','revoked','rotated')),
  valid_from timestamptz not null default now(),
  valid_until timestamptz,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  unique (tenant_id, key_fingerprint),
  unique (id, tenant_id, key_fingerprint),
  foreign key (tenant_id, created_by)
    references ksi_private.ks_p_tenant_members(tenant_id, user_id),
  check (valid_until is null or valid_until > valid_from)
);

create table if not exists ksi_private.ks_p_authorizations (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  case_id uuid not null,
  authorization_id text not null check (authorization_id ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{2,127}$'),
  envelope jsonb not null check (jsonb_typeof(envelope) = 'object'),
  signer_key_fingerprint text not null check (signer_key_fingerprint ~ '^[a-f0-9]{64}$'),
  signature text not null check (signature ~ '^[A-Za-z0-9+/]{86}==$'),
  signature_sha256 text not null check (signature_sha256 ~ '^[a-f0-9]{64}$'),
  envelope_sha256 text not null check (envelope_sha256 ~ '^[a-f0-9]{64}$'),
  verification_status text not null default 'pending' check (verification_status in ('pending','verified','rejected','revoked')),
  verification_receipt jsonb,
  verified_at timestamptz,
  issued_at timestamptz not null,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_by uuid not null references auth.users(id),
  idempotency_key text not null check (idempotency_key ~ '^[A-Za-z0-9:_-]{16,128}$'),
  created_at timestamptz not null default now(),
  foreign key (case_id, tenant_id) references ksi_private.ks_p_cases(id, tenant_id),
  foreign key (tenant_id, created_by)
    references ksi_private.ks_p_tenant_members(tenant_id, user_id),
  foreign key (tenant_id, signer_key_fingerprint)
    references ksi_private.ks_p_trusted_signer_keys(tenant_id, key_fingerprint),
  unique (tenant_id, idempotency_key),
  unique (id, tenant_id, case_id),
  check (expires_at > issued_at),
  check (
    (verification_status = 'verified' and verification_receipt is not null and verified_at is not null)
    or verification_status <> 'verified'
  )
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
  foreign key (tenant_id, actor_id)
    references ksi_private.ks_p_tenant_members(tenant_id, user_id),
  unique (case_id, sequence),
  unique (case_id, event_id),
  unique (tenant_id, idempotency_key)
);

create table if not exists ksi_private.ks_p_lab_runs (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  case_id uuid not null,
  authorization_id uuid not null,
  requested_by uuid not null references auth.users(id),
  profile text not null check (profile in ('static-analysis','web-app-lab','api-lab','mobile-app-lab','network-lab')),
  asset_id text not null check (asset_id ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{2,127}$'),
  image_digest text not null check (image_digest ~ '^sha256:[a-f0-9]{64}$'),
  network_policy jsonb not null check (
    jsonb_typeof(network_policy) = 'object'
    and network_policy->>'egress' = 'deny-all'
    and network_policy->>'internetAccess' = 'false'
    and network_policy->>'publicDns' = 'false'
    and network_policy->>'hostNetwork' = 'false'
    and jsonb_typeof(network_policy->'allowedDestinations') = 'array'
    and jsonb_array_length(network_policy->'allowedDestinations') = 0
  ),
  resource_limits jsonb not null check (jsonb_typeof(resource_limits) = 'object'),
  status text not null default 'queued' check (status in ('queued','leased','running','cancel_requested','cleanup_pending','retry_wait','completed','failed','cancelled','quarantined')),
  lease_owner text,
  lease_until timestamptz,
  attempts integer not null default 0 check (attempts between 0 and 3),
  max_attempts integer not null default 2 check (max_attempts between 1 and 3),
  cleanup_verified_at timestamptz,
  isolation_verified_at timestamptz,
  idempotency_key text not null check (idempotency_key ~ '^[A-Za-z0-9:_-]{16,128}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (case_id, tenant_id) references ksi_private.ks_p_cases(id, tenant_id),
  foreign key (authorization_id, tenant_id, case_id)
    references ksi_private.ks_p_authorizations(id, tenant_id, case_id),
  foreign key (tenant_id, requested_by)
    references ksi_private.ks_p_tenant_members(tenant_id, user_id),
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
  scope_snapshot jsonb not null check (jsonb_typeof(scope_snapshot) = 'object'),
  expires_at timestamptz not null,
  idempotency_key text not null check (idempotency_key ~ '^[A-Za-z0-9:_-]{16,128}$'),
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  foreign key (case_id, tenant_id) references ksi_private.ks_p_cases(id, tenant_id),
  foreign key (tenant_id, requested_by)
    references ksi_private.ks_p_tenant_members(tenant_id, user_id),
  foreign key (tenant_id, decided_by)
    references ksi_private.ks_p_tenant_members(tenant_id, user_id),
  unique (tenant_id, idempotency_key),
  check (decided_by is null or decided_by <> requested_by),
  check (
    (decision = 'pending' and decided_by is null and decided_at is null)
    or (decision <> 'pending' and decided_by is not null and decided_at is not null)
  )
);

create table if not exists ksi_private.ks_p_detection_events (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  case_id uuid not null,
  rule_id text not null check (char_length(rule_id) between 1 and 128),
  rule_version text not null check (char_length(rule_version) between 1 and 64),
  signal_digest text not null check (signal_digest ~ '^[a-f0-9]{64}$'),
  severity text not null check (severity in ('critical','high','medium','low','informational')),
  confidence numeric(5,4) not null check (confidence between 0 and 1),
  detected_at timestamptz not null,
  created_at timestamptz not null default now(),
  foreign key (case_id, tenant_id) references ksi_private.ks_p_cases(id, tenant_id)
);

create index if not exists ks_p_members_user_status_idx
  on ksi_private.ks_p_tenant_members(user_id, status);
create index if not exists ks_p_cases_tenant_status_idx
  on ksi_private.ks_p_cases(tenant_id, status, updated_at desc);
create index if not exists ks_p_authorizations_case_status_idx
  on ksi_private.ks_p_authorizations(tenant_id, case_id, verification_status, expires_at);
create index if not exists ks_p_evidence_case_sequence_idx
  on ksi_private.ks_p_evidence_events(case_id, sequence);
create index if not exists ks_p_lab_queue_idx
  on ksi_private.ks_p_lab_runs(status, created_at)
  where status in ('queued','cleanup_pending','retry_wait');
create index if not exists ks_p_detection_case_time_idx
  on ksi_private.ks_p_detection_events(case_id, detected_at desc);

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
grant select, insert, update on
  ksi_private.ks_p_tenants,
  ksi_private.ks_p_tenant_members,
  ksi_private.ks_p_cases,
  ksi_private.ks_p_trusted_signer_keys,
  ksi_private.ks_p_authorizations,
  ksi_private.ks_p_lab_runs,
  ksi_private.ks_p_response_approvals,
  ksi_private.ks_p_detection_events
to service_role;

-- Evidence events are append-only even for the service role through ordinary table grants.
revoke all on ksi_private.ks_p_evidence_events from public, anon, authenticated, service_role;
grant select, insert on ksi_private.ks_p_evidence_events to service_role;

alter default privileges in schema ksi_private
  revoke all on tables from public, anon, authenticated;
alter default privileges in schema ksi_private
  grant select, insert, update on tables to service_role;

-- No RPCs are defined in this schema proposal. The reviewed API contract must be
-- implemented separately in ksi_api, which stays unexposed until each function,
-- EXECUTE grant, auth.uid() check, tenant-role check and SECURITY DEFINER boundary
-- has passed independent review and isolated-database tests.
),
  previous_event_hash text check (previous_event_hash is null or previous_event_hash ~ '^[a-f0-9]{64}$'),
  event_hash text not null check (event_hash ~ '^[a-f0-9]{64}$'),
  idempotency_key text not null check (idempotency_key ~ '^[A-Za-z0-9:_-]{16,128}$'),
  created_at timestamptz not null default now(),
  foreign key (case_id, tenant_id) references ksi_private.ks_p_cases(id, tenant_id),
  foreign key (tenant_id, actor_id)
    references ksi_private.ks_p_tenant_members(tenant_id, user_id),
  unique (case_id, sequence),
  unique (case_id, event_id),
  unique (tenant_id, idempotency_key)
);

create table if not exists ksi_private.ks_p_lab_runs (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  case_id uuid not null,
  authorization_id uuid not null,
  requested_by uuid not null references auth.users(id),
  profile text not null check (profile in ('static-analysis','web-app-lab','api-lab','mobile-app-lab','network-lab')),
  asset_id text not null check (asset_id ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{2,127}$'),
  image_digest text not null check (image_digest ~ '^sha256:[a-f0-9]{64}$'),
  network_policy jsonb not null check (
    jsonb_typeof(network_policy) = 'object'
    and network_policy->>'egress' = 'deny-all'
    and network_policy->>'internetAccess' = 'false'
    and network_policy->>'publicDns' = 'false'
    and network_policy->>'hostNetwork' = 'false'
    and jsonb_typeof(network_policy->'allowedDestinations') = 'array'
    and jsonb_array_length(network_policy->'allowedDestinations') = 0
  ),
  resource_limits jsonb not null check (jsonb_typeof(resource_limits) = 'object'),
  status text not null default 'queued' check (status in ('queued','leased','running','cancel_requested','cleanup_pending','retry_wait','completed','failed','cancelled','quarantined')),
  lease_owner text,
  lease_until timestamptz,
  attempts integer not null default 0 check (attempts between 0 and 3),
  max_attempts integer not null default 2 check (max_attempts between 1 and 3),
  cleanup_verified_at timestamptz,
  isolation_verified_at timestamptz,
  idempotency_key text not null check (idempotency_key ~ '^[A-Za-z0-9:_-]{16,128}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (case_id, tenant_id) references ksi_private.ks_p_cases(id, tenant_id),
  foreign key (authorization_id, tenant_id, case_id)
    references ksi_private.ks_p_authorizations(id, tenant_id, case_id),
  foreign key (tenant_id, requested_by)
    references ksi_private.ks_p_tenant_members(tenant_id, user_id),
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
  scope_snapshot jsonb not null check (jsonb_typeof(scope_snapshot) = 'object'),
  expires_at timestamptz not null,
  idempotency_key text not null check (idempotency_key ~ '^[A-Za-z0-9:_-]{16,128}$'),
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  foreign key (case_id, tenant_id) references ksi_private.ks_p_cases(id, tenant_id),
  foreign key (tenant_id, requested_by)
    references ksi_private.ks_p_tenant_members(tenant_id, user_id),
  foreign key (tenant_id, decided_by)
    references ksi_private.ks_p_tenant_members(tenant_id, user_id),
  unique (tenant_id, idempotency_key),
  check (decided_by is null or decided_by <> requested_by),
  check (
    (decision = 'pending' and decided_by is null and decided_at is null)
    or (decision <> 'pending' and decided_by is not null and decided_at is not null)
  )
);

create table if not exists ksi_private.ks_p_detection_events (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  case_id uuid not null,
  rule_id text not null check (char_length(rule_id) between 1 and 128),
  rule_version text not null check (char_length(rule_version) between 1 and 64),
  signal_digest text not null check (signal_digest ~ '^[a-f0-9]{64}$'),
  severity text not null check (severity in ('critical','high','medium','low','informational')),
  confidence numeric(5,4) not null check (confidence between 0 and 1),
  detected_at timestamptz not null,
  created_at timestamptz not null default now(),
  foreign key (case_id, tenant_id) references ksi_private.ks_p_cases(id, tenant_id)
);

create index if not exists ks_p_members_user_status_idx
  on ksi_private.ks_p_tenant_members(user_id, status);
create index if not exists ks_p_cases_tenant_status_idx
  on ksi_private.ks_p_cases(tenant_id, status, updated_at desc);
create index if not exists ks_p_authorizations_case_status_idx
  on ksi_private.ks_p_authorizations(tenant_id, case_id, verification_status, expires_at);
create index if not exists ks_p_evidence_case_sequence_idx
  on ksi_private.ks_p_evidence_events(case_id, sequence);
create index if not exists ks_p_lab_queue_idx
  on ksi_private.ks_p_lab_runs(status, created_at)
  where status in ('queued','cleanup_pending','retry_wait');
create index if not exists ks_p_detection_case_time_idx
  on ksi_private.ks_p_detection_events(case_id, detected_at desc);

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
grant select, insert, update on
  ksi_private.ks_p_tenants,
  ksi_private.ks_p_tenant_members,
  ksi_private.ks_p_cases,
  ksi_private.ks_p_trusted_signer_keys,
  ksi_private.ks_p_authorizations,
  ksi_private.ks_p_lab_runs,
  ksi_private.ks_p_response_approvals,
  ksi_private.ks_p_detection_events
to service_role;

-- Evidence events are append-only even for the service role through ordinary table grants.
revoke all on ksi_private.ks_p_evidence_events from public, anon, authenticated, service_role;
grant select, insert on ksi_private.ks_p_evidence_events to service_role;

alter default privileges in schema ksi_private
  revoke all on tables from public, anon, authenticated;
alter default privileges in schema ksi_private
  grant select, insert, update on tables to service_role;

-- No RPCs are defined in this schema proposal. The reviewed API contract must be
-- implemented separately in ksi_api, which stays unexposed until each function,
-- EXECUTE grant, auth.uid() check, tenant-role check and SECURITY DEFINER boundary
-- has passed independent review and isolated-database tests.

    and public_jwk->>'y' ~ '^[A-Za-z0-9_-]{43}
  ),
  status text not null default 'active' check (status in ('active','revoked','rotated')),
  valid_from timestamptz not null default now(),
  valid_until timestamptz,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  unique (tenant_id, key_fingerprint),
  unique (id, tenant_id, key_fingerprint),
  foreign key (tenant_id, created_by)
    references ksi_private.ks_p_tenant_members(tenant_id, user_id),
  check (valid_until is null or valid_until > valid_from)
);

create table if not exists ksi_private.ks_p_authorizations (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  case_id uuid not null,
  authorization_id text not null check (authorization_id ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{2,127}$'),
  envelope jsonb not null check (jsonb_typeof(envelope) = 'object'),
  signer_key_fingerprint text not null check (signer_key_fingerprint ~ '^[a-f0-9]{64}$'),
  signature text not null check (signature ~ '^[A-Za-z0-9+/]{86}==$'),
  signature_sha256 text not null check (signature_sha256 ~ '^[a-f0-9]{64}$'),
  envelope_sha256 text not null check (envelope_sha256 ~ '^[a-f0-9]{64}$'),
  verification_status text not null default 'pending' check (verification_status in ('pending','verified','rejected','revoked')),
  verification_receipt jsonb,
  verified_at timestamptz,
  issued_at timestamptz not null,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_by uuid not null references auth.users(id),
  idempotency_key text not null check (idempotency_key ~ '^[A-Za-z0-9:_-]{16,128}$'),
  created_at timestamptz not null default now(),
  foreign key (case_id, tenant_id) references ksi_private.ks_p_cases(id, tenant_id),
  foreign key (tenant_id, created_by)
    references ksi_private.ks_p_tenant_members(tenant_id, user_id),
  foreign key (tenant_id, signer_key_fingerprint)
    references ksi_private.ks_p_trusted_signer_keys(tenant_id, key_fingerprint),
  unique (tenant_id, idempotency_key),
  unique (id, tenant_id, case_id),
  check (expires_at > issued_at),
  check (
    (verification_status = 'verified' and verification_receipt is not null and verified_at is not null)
    or verification_status <> 'verified'
  )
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
  foreign key (tenant_id, actor_id)
    references ksi_private.ks_p_tenant_members(tenant_id, user_id),
  unique (case_id, sequence),
  unique (case_id, event_id),
  unique (tenant_id, idempotency_key)
);

create table if not exists ksi_private.ks_p_lab_runs (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  case_id uuid not null,
  authorization_id uuid not null,
  requested_by uuid not null references auth.users(id),
  profile text not null check (profile in ('static-analysis','web-app-lab','api-lab','mobile-app-lab','network-lab')),
  asset_id text not null check (asset_id ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{2,127}$'),
  image_digest text not null check (image_digest ~ '^sha256:[a-f0-9]{64}$'),
  network_policy jsonb not null check (
    jsonb_typeof(network_policy) = 'object'
    and network_policy->>'egress' = 'deny-all'
    and network_policy->>'internetAccess' = 'false'
    and network_policy->>'publicDns' = 'false'
    and network_policy->>'hostNetwork' = 'false'
    and jsonb_typeof(network_policy->'allowedDestinations') = 'array'
    and jsonb_array_length(network_policy->'allowedDestinations') = 0
  ),
  resource_limits jsonb not null check (jsonb_typeof(resource_limits) = 'object'),
  status text not null default 'queued' check (status in ('queued','leased','running','cancel_requested','cleanup_pending','retry_wait','completed','failed','cancelled','quarantined')),
  lease_owner text,
  lease_until timestamptz,
  attempts integer not null default 0 check (attempts between 0 and 3),
  max_attempts integer not null default 2 check (max_attempts between 1 and 3),
  cleanup_verified_at timestamptz,
  isolation_verified_at timestamptz,
  idempotency_key text not null check (idempotency_key ~ '^[A-Za-z0-9:_-]{16,128}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (case_id, tenant_id) references ksi_private.ks_p_cases(id, tenant_id),
  foreign key (authorization_id, tenant_id, case_id)
    references ksi_private.ks_p_authorizations(id, tenant_id, case_id),
  foreign key (tenant_id, requested_by)
    references ksi_private.ks_p_tenant_members(tenant_id, user_id),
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
  scope_snapshot jsonb not null check (jsonb_typeof(scope_snapshot) = 'object'),
  expires_at timestamptz not null,
  idempotency_key text not null check (idempotency_key ~ '^[A-Za-z0-9:_-]{16,128}$'),
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  foreign key (case_id, tenant_id) references ksi_private.ks_p_cases(id, tenant_id),
  foreign key (tenant_id, requested_by)
    references ksi_private.ks_p_tenant_members(tenant_id, user_id),
  foreign key (tenant_id, decided_by)
    references ksi_private.ks_p_tenant_members(tenant_id, user_id),
  unique (tenant_id, idempotency_key),
  check (decided_by is null or decided_by <> requested_by),
  check (
    (decision = 'pending' and decided_by is null and decided_at is null)
    or (decision <> 'pending' and decided_by is not null and decided_at is not null)
  )
);

create table if not exists ksi_private.ks_p_detection_events (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  case_id uuid not null,
  rule_id text not null check (char_length(rule_id) between 1 and 128),
  rule_version text not null check (char_length(rule_version) between 1 and 64),
  signal_digest text not null check (signal_digest ~ '^[a-f0-9]{64}$'),
  severity text not null check (severity in ('critical','high','medium','low','informational')),
  confidence numeric(5,4) not null check (confidence between 0 and 1),
  detected_at timestamptz not null,
  created_at timestamptz not null default now(),
  foreign key (case_id, tenant_id) references ksi_private.ks_p_cases(id, tenant_id)
);

create index if not exists ks_p_members_user_status_idx
  on ksi_private.ks_p_tenant_members(user_id, status);
create index if not exists ks_p_cases_tenant_status_idx
  on ksi_private.ks_p_cases(tenant_id, status, updated_at desc);
create index if not exists ks_p_authorizations_case_status_idx
  on ksi_private.ks_p_authorizations(tenant_id, case_id, verification_status, expires_at);
create index if not exists ks_p_evidence_case_sequence_idx
  on ksi_private.ks_p_evidence_events(case_id, sequence);
create index if not exists ks_p_lab_queue_idx
  on ksi_private.ks_p_lab_runs(status, created_at)
  where status in ('queued','cleanup_pending','retry_wait');
create index if not exists ks_p_detection_case_time_idx
  on ksi_private.ks_p_detection_events(case_id, detected_at desc);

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
grant select, insert, update on
  ksi_private.ks_p_tenants,
  ksi_private.ks_p_tenant_members,
  ksi_private.ks_p_cases,
  ksi_private.ks_p_trusted_signer_keys,
  ksi_private.ks_p_authorizations,
  ksi_private.ks_p_lab_runs,
  ksi_private.ks_p_response_approvals,
  ksi_private.ks_p_detection_events
to service_role;

-- Evidence events are append-only even for the service role through ordinary table grants.
revoke all on ksi_private.ks_p_evidence_events from public, anon, authenticated, service_role;
grant select, insert on ksi_private.ks_p_evidence_events to service_role;

alter default privileges in schema ksi_private
  revoke all on tables from public, anon, authenticated;
alter default privileges in schema ksi_private
  grant select, insert, update on tables to service_role;

-- No RPCs are defined in this schema proposal. The reviewed API contract must be
-- implemented separately in ksi_api, which stays unexposed until each function,
-- EXECUTE grant, auth.uid() check, tenant-role check and SECURITY DEFINER boundary
-- has passed independent review and isolated-database tests.

    and not (public_jwk ? 'd')
  ),
  status text not null default 'active' check (status in ('active','revoked','rotated')),
  valid_from timestamptz not null default now(),
  valid_until timestamptz,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  unique (tenant_id, key_fingerprint),
  unique (id, tenant_id, key_fingerprint),
  foreign key (tenant_id, created_by)
    references ksi_private.ks_p_tenant_members(tenant_id, user_id),
  check (valid_until is null or valid_until > valid_from)
);

create table if not exists ksi_private.ks_p_authorizations (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  case_id uuid not null,
  authorization_id text not null check (authorization_id ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{2,127}$'),
  envelope jsonb not null check (jsonb_typeof(envelope) = 'object'),
  signer_key_fingerprint text not null check (signer_key_fingerprint ~ '^[a-f0-9]{64}$'),
  signature text not null check (signature ~ '^[A-Za-z0-9+/]{86}==$'),
  signature_sha256 text not null check (signature_sha256 ~ '^[a-f0-9]{64}$'),
  envelope_sha256 text not null check (envelope_sha256 ~ '^[a-f0-9]{64}$'),
  verification_status text not null default 'pending' check (verification_status in ('pending','verified','rejected','revoked')),
  verification_receipt jsonb,
  verified_at timestamptz,
  issued_at timestamptz not null,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_by uuid not null references auth.users(id),
  idempotency_key text not null check (idempotency_key ~ '^[A-Za-z0-9:_-]{16,128}$'),
  created_at timestamptz not null default now(),
  foreign key (case_id, tenant_id) references ksi_private.ks_p_cases(id, tenant_id),
  foreign key (tenant_id, created_by)
    references ksi_private.ks_p_tenant_members(tenant_id, user_id),
  foreign key (tenant_id, signer_key_fingerprint)
    references ksi_private.ks_p_trusted_signer_keys(tenant_id, key_fingerprint),
  unique (tenant_id, idempotency_key),
  unique (id, tenant_id, case_id),
  check (expires_at > issued_at),
  check (
    (verification_status = 'verified' and verification_receipt is not null and verified_at is not null)
    or verification_status <> 'verified'
  )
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
  foreign key (tenant_id, actor_id)
    references ksi_private.ks_p_tenant_members(tenant_id, user_id),
  unique (case_id, sequence),
  unique (case_id, event_id),
  unique (tenant_id, idempotency_key)
);

create table if not exists ksi_private.ks_p_lab_runs (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  case_id uuid not null,
  authorization_id uuid not null,
  requested_by uuid not null references auth.users(id),
  profile text not null check (profile in ('static-analysis','web-app-lab','api-lab','mobile-app-lab','network-lab')),
  asset_id text not null check (asset_id ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{2,127}$'),
  image_digest text not null check (image_digest ~ '^sha256:[a-f0-9]{64}$'),
  network_policy jsonb not null check (
    jsonb_typeof(network_policy) = 'object'
    and network_policy->>'egress' = 'deny-all'
    and network_policy->>'internetAccess' = 'false'
    and network_policy->>'publicDns' = 'false'
    and network_policy->>'hostNetwork' = 'false'
    and jsonb_typeof(network_policy->'allowedDestinations') = 'array'
    and jsonb_array_length(network_policy->'allowedDestinations') = 0
  ),
  resource_limits jsonb not null check (jsonb_typeof(resource_limits) = 'object'),
  status text not null default 'queued' check (status in ('queued','leased','running','cancel_requested','cleanup_pending','retry_wait','completed','failed','cancelled','quarantined')),
  lease_owner text,
  lease_until timestamptz,
  attempts integer not null default 0 check (attempts between 0 and 3),
  max_attempts integer not null default 2 check (max_attempts between 1 and 3),
  cleanup_verified_at timestamptz,
  isolation_verified_at timestamptz,
  idempotency_key text not null check (idempotency_key ~ '^[A-Za-z0-9:_-]{16,128}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (case_id, tenant_id) references ksi_private.ks_p_cases(id, tenant_id),
  foreign key (authorization_id, tenant_id, case_id)
    references ksi_private.ks_p_authorizations(id, tenant_id, case_id),
  foreign key (tenant_id, requested_by)
    references ksi_private.ks_p_tenant_members(tenant_id, user_id),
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
  scope_snapshot jsonb not null check (jsonb_typeof(scope_snapshot) = 'object'),
  expires_at timestamptz not null,
  idempotency_key text not null check (idempotency_key ~ '^[A-Za-z0-9:_-]{16,128}$'),
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  foreign key (case_id, tenant_id) references ksi_private.ks_p_cases(id, tenant_id),
  foreign key (tenant_id, requested_by)
    references ksi_private.ks_p_tenant_members(tenant_id, user_id),
  foreign key (tenant_id, decided_by)
    references ksi_private.ks_p_tenant_members(tenant_id, user_id),
  unique (tenant_id, idempotency_key),
  check (decided_by is null or decided_by <> requested_by),
  check (
    (decision = 'pending' and decided_by is null and decided_at is null)
    or (decision <> 'pending' and decided_by is not null and decided_at is not null)
  )
);

create table if not exists ksi_private.ks_p_detection_events (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  case_id uuid not null,
  rule_id text not null check (char_length(rule_id) between 1 and 128),
  rule_version text not null check (char_length(rule_version) between 1 and 64),
  signal_digest text not null check (signal_digest ~ '^[a-f0-9]{64}$'),
  severity text not null check (severity in ('critical','high','medium','low','informational')),
  confidence numeric(5,4) not null check (confidence between 0 and 1),
  detected_at timestamptz not null,
  created_at timestamptz not null default now(),
  foreign key (case_id, tenant_id) references ksi_private.ks_p_cases(id, tenant_id)
);

create index if not exists ks_p_members_user_status_idx
  on ksi_private.ks_p_tenant_members(user_id, status);
create index if not exists ks_p_cases_tenant_status_idx
  on ksi_private.ks_p_cases(tenant_id, status, updated_at desc);
create index if not exists ks_p_authorizations_case_status_idx
  on ksi_private.ks_p_authorizations(tenant_id, case_id, verification_status, expires_at);
create index if not exists ks_p_evidence_case_sequence_idx
  on ksi_private.ks_p_evidence_events(case_id, sequence);
create index if not exists ks_p_lab_queue_idx
  on ksi_private.ks_p_lab_runs(status, created_at)
  where status in ('queued','cleanup_pending','retry_wait');
create index if not exists ks_p_detection_case_time_idx
  on ksi_private.ks_p_detection_events(case_id, detected_at desc);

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
grant select, insert, update on
  ksi_private.ks_p_tenants,
  ksi_private.ks_p_tenant_members,
  ksi_private.ks_p_cases,
  ksi_private.ks_p_trusted_signer_keys,
  ksi_private.ks_p_authorizations,
  ksi_private.ks_p_lab_runs,
  ksi_private.ks_p_response_approvals,
  ksi_private.ks_p_detection_events
to service_role;

-- Evidence events are append-only even for the service role through ordinary table grants.
revoke all on ksi_private.ks_p_evidence_events from public, anon, authenticated, service_role;
grant select, insert on ksi_private.ks_p_evidence_events to service_role;

alter default privileges in schema ksi_private
  revoke all on tables from public, anon, authenticated;
alter default privileges in schema ksi_private
  grant select, insert, update on tables to service_role;

-- No RPCs are defined in this schema proposal. The reviewed API contract must be
-- implemented separately in ksi_api, which stays unexposed until each function,
-- EXECUTE grant, auth.uid() check, tenant-role check and SECURITY DEFINER boundary
-- has passed independent review and isolated-database tests.
),
  envelope_sha256 text not null check (envelope_sha256 ~ '^[a-f0-9]{64}
  verification_status text not null default 'pending' check (verification_status in ('pending','verified','rejected','revoked')),
  verification_receipt jsonb,
  verified_at timestamptz,
  issued_at timestamptz not null,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_by uuid not null references auth.users(id),
  idempotency_key text not null check (idempotency_key ~ '^[A-Za-z0-9:_-]{16,128}$'),
  created_at timestamptz not null default now(),
  foreign key (case_id, tenant_id) references ksi_private.ks_p_cases(id, tenant_id),
  foreign key (tenant_id, created_by)
    references ksi_private.ks_p_tenant_members(tenant_id, user_id),
  foreign key (tenant_id, signer_key_fingerprint)
    references ksi_private.ks_p_trusted_signer_keys(tenant_id, key_fingerprint),
  unique (tenant_id, idempotency_key),
  unique (id, tenant_id, case_id),
  check (expires_at > issued_at),
  check (
    (verification_status = 'verified' and verification_receipt is not null and verified_at is not null)
    or verification_status <> 'verified'
  )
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
  foreign key (tenant_id, actor_id)
    references ksi_private.ks_p_tenant_members(tenant_id, user_id),
  unique (case_id, sequence),
  unique (case_id, event_id),
  unique (tenant_id, idempotency_key)
);

create table if not exists ksi_private.ks_p_lab_runs (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  case_id uuid not null,
  authorization_id uuid not null,
  requested_by uuid not null references auth.users(id),
  profile text not null check (profile in ('static-analysis','web-app-lab','api-lab','mobile-app-lab','network-lab')),
  asset_id text not null check (asset_id ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{2,127}$'),
  image_digest text not null check (image_digest ~ '^sha256:[a-f0-9]{64}$'),
  network_policy jsonb not null check (
    jsonb_typeof(network_policy) = 'object'
    and network_policy->>'egress' = 'deny-all'
    and network_policy->>'internetAccess' = 'false'
    and network_policy->>'publicDns' = 'false'
    and network_policy->>'hostNetwork' = 'false'
    and jsonb_typeof(network_policy->'allowedDestinations') = 'array'
    and jsonb_array_length(network_policy->'allowedDestinations') = 0
  ),
  resource_limits jsonb not null check (jsonb_typeof(resource_limits) = 'object'),
  status text not null default 'queued' check (status in ('queued','leased','running','cancel_requested','cleanup_pending','retry_wait','completed','failed','cancelled','quarantined')),
  lease_owner text,
  lease_until timestamptz,
  attempts integer not null default 0 check (attempts between 0 and 3),
  max_attempts integer not null default 2 check (max_attempts between 1 and 3),
  cleanup_verified_at timestamptz,
  isolation_verified_at timestamptz,
  idempotency_key text not null check (idempotency_key ~ '^[A-Za-z0-9:_-]{16,128}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (case_id, tenant_id) references ksi_private.ks_p_cases(id, tenant_id),
  foreign key (authorization_id, tenant_id, case_id)
    references ksi_private.ks_p_authorizations(id, tenant_id, case_id),
  foreign key (tenant_id, requested_by)
    references ksi_private.ks_p_tenant_members(tenant_id, user_id),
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
  scope_snapshot jsonb not null check (jsonb_typeof(scope_snapshot) = 'object'),
  expires_at timestamptz not null,
  idempotency_key text not null check (idempotency_key ~ '^[A-Za-z0-9:_-]{16,128}$'),
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  foreign key (case_id, tenant_id) references ksi_private.ks_p_cases(id, tenant_id),
  foreign key (tenant_id, requested_by)
    references ksi_private.ks_p_tenant_members(tenant_id, user_id),
  foreign key (tenant_id, decided_by)
    references ksi_private.ks_p_tenant_members(tenant_id, user_id),
  unique (tenant_id, idempotency_key),
  check (decided_by is null or decided_by <> requested_by),
  check (
    (decision = 'pending' and decided_by is null and decided_at is null)
    or (decision <> 'pending' and decided_by is not null and decided_at is not null)
  )
);

create table if not exists ksi_private.ks_p_detection_events (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  case_id uuid not null,
  rule_id text not null check (char_length(rule_id) between 1 and 128),
  rule_version text not null check (char_length(rule_version) between 1 and 64),
  signal_digest text not null check (signal_digest ~ '^[a-f0-9]{64}$'),
  severity text not null check (severity in ('critical','high','medium','low','informational')),
  confidence numeric(5,4) not null check (confidence between 0 and 1),
  detected_at timestamptz not null,
  created_at timestamptz not null default now(),
  foreign key (case_id, tenant_id) references ksi_private.ks_p_cases(id, tenant_id)
);

create index if not exists ks_p_members_user_status_idx
  on ksi_private.ks_p_tenant_members(user_id, status);
create index if not exists ks_p_cases_tenant_status_idx
  on ksi_private.ks_p_cases(tenant_id, status, updated_at desc);
create index if not exists ks_p_authorizations_case_status_idx
  on ksi_private.ks_p_authorizations(tenant_id, case_id, verification_status, expires_at);
create index if not exists ks_p_evidence_case_sequence_idx
  on ksi_private.ks_p_evidence_events(case_id, sequence);
create index if not exists ks_p_lab_queue_idx
  on ksi_private.ks_p_lab_runs(status, created_at)
  where status in ('queued','cleanup_pending','retry_wait');
create index if not exists ks_p_detection_case_time_idx
  on ksi_private.ks_p_detection_events(case_id, detected_at desc);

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
grant select, insert, update on
  ksi_private.ks_p_tenants,
  ksi_private.ks_p_tenant_members,
  ksi_private.ks_p_cases,
  ksi_private.ks_p_trusted_signer_keys,
  ksi_private.ks_p_authorizations,
  ksi_private.ks_p_lab_runs,
  ksi_private.ks_p_response_approvals,
  ksi_private.ks_p_detection_events
to service_role;

-- Evidence events are append-only even for the service role through ordinary table grants.
revoke all on ksi_private.ks_p_evidence_events from public, anon, authenticated, service_role;
grant select, insert on ksi_private.ks_p_evidence_events to service_role;

alter default privileges in schema ksi_private
  revoke all on tables from public, anon, authenticated;
alter default privileges in schema ksi_private
  grant select, insert, update on tables to service_role;

-- No RPCs are defined in this schema proposal. The reviewed API contract must be
-- implemented separately in ksi_api, which stays unexposed until each function,
-- EXECUTE grant, auth.uid() check, tenant-role check and SECURITY DEFINER boundary
-- has passed independent review and isolated-database tests.

    and public_jwk->>'y' ~ '^[A-Za-z0-9_-]{43}
  ),
  status text not null default 'active' check (status in ('active','revoked','rotated')),
  valid_from timestamptz not null default now(),
  valid_until timestamptz,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  unique (tenant_id, key_fingerprint),
  unique (id, tenant_id, key_fingerprint),
  foreign key (tenant_id, created_by)
    references ksi_private.ks_p_tenant_members(tenant_id, user_id),
  check (valid_until is null or valid_until > valid_from)
);

create table if not exists ksi_private.ks_p_authorizations (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  case_id uuid not null,
  authorization_id text not null check (authorization_id ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{2,127}$'),
  envelope jsonb not null check (jsonb_typeof(envelope) = 'object'),
  signer_key_fingerprint text not null check (signer_key_fingerprint ~ '^[a-f0-9]{64}$'),
  signature text not null check (signature ~ '^[A-Za-z0-9+/]{86}==$'),
  signature_sha256 text not null check (signature_sha256 ~ '^[a-f0-9]{64}$'),
  envelope_sha256 text not null check (envelope_sha256 ~ '^[a-f0-9]{64}$'),
  verification_status text not null default 'pending' check (verification_status in ('pending','verified','rejected','revoked')),
  verification_receipt jsonb,
  verified_at timestamptz,
  issued_at timestamptz not null,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_by uuid not null references auth.users(id),
  idempotency_key text not null check (idempotency_key ~ '^[A-Za-z0-9:_-]{16,128}$'),
  created_at timestamptz not null default now(),
  foreign key (case_id, tenant_id) references ksi_private.ks_p_cases(id, tenant_id),
  foreign key (tenant_id, created_by)
    references ksi_private.ks_p_tenant_members(tenant_id, user_id),
  foreign key (tenant_id, signer_key_fingerprint)
    references ksi_private.ks_p_trusted_signer_keys(tenant_id, key_fingerprint),
  unique (tenant_id, idempotency_key),
  unique (id, tenant_id, case_id),
  check (expires_at > issued_at),
  check (
    (verification_status = 'verified' and verification_receipt is not null and verified_at is not null)
    or verification_status <> 'verified'
  )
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
  foreign key (tenant_id, actor_id)
    references ksi_private.ks_p_tenant_members(tenant_id, user_id),
  unique (case_id, sequence),
  unique (case_id, event_id),
  unique (tenant_id, idempotency_key)
);

create table if not exists ksi_private.ks_p_lab_runs (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  case_id uuid not null,
  authorization_id uuid not null,
  requested_by uuid not null references auth.users(id),
  profile text not null check (profile in ('static-analysis','web-app-lab','api-lab','mobile-app-lab','network-lab')),
  asset_id text not null check (asset_id ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{2,127}$'),
  image_digest text not null check (image_digest ~ '^sha256:[a-f0-9]{64}$'),
  network_policy jsonb not null check (
    jsonb_typeof(network_policy) = 'object'
    and network_policy->>'egress' = 'deny-all'
    and network_policy->>'internetAccess' = 'false'
    and network_policy->>'publicDns' = 'false'
    and network_policy->>'hostNetwork' = 'false'
    and jsonb_typeof(network_policy->'allowedDestinations') = 'array'
    and jsonb_array_length(network_policy->'allowedDestinations') = 0
  ),
  resource_limits jsonb not null check (jsonb_typeof(resource_limits) = 'object'),
  status text not null default 'queued' check (status in ('queued','leased','running','cancel_requested','cleanup_pending','retry_wait','completed','failed','cancelled','quarantined')),
  lease_owner text,
  lease_until timestamptz,
  attempts integer not null default 0 check (attempts between 0 and 3),
  max_attempts integer not null default 2 check (max_attempts between 1 and 3),
  cleanup_verified_at timestamptz,
  isolation_verified_at timestamptz,
  idempotency_key text not null check (idempotency_key ~ '^[A-Za-z0-9:_-]{16,128}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (case_id, tenant_id) references ksi_private.ks_p_cases(id, tenant_id),
  foreign key (authorization_id, tenant_id, case_id)
    references ksi_private.ks_p_authorizations(id, tenant_id, case_id),
  foreign key (tenant_id, requested_by)
    references ksi_private.ks_p_tenant_members(tenant_id, user_id),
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
  scope_snapshot jsonb not null check (jsonb_typeof(scope_snapshot) = 'object'),
  expires_at timestamptz not null,
  idempotency_key text not null check (idempotency_key ~ '^[A-Za-z0-9:_-]{16,128}$'),
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  foreign key (case_id, tenant_id) references ksi_private.ks_p_cases(id, tenant_id),
  foreign key (tenant_id, requested_by)
    references ksi_private.ks_p_tenant_members(tenant_id, user_id),
  foreign key (tenant_id, decided_by)
    references ksi_private.ks_p_tenant_members(tenant_id, user_id),
  unique (tenant_id, idempotency_key),
  check (decided_by is null or decided_by <> requested_by),
  check (
    (decision = 'pending' and decided_by is null and decided_at is null)
    or (decision <> 'pending' and decided_by is not null and decided_at is not null)
  )
);

create table if not exists ksi_private.ks_p_detection_events (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  case_id uuid not null,
  rule_id text not null check (char_length(rule_id) between 1 and 128),
  rule_version text not null check (char_length(rule_version) between 1 and 64),
  signal_digest text not null check (signal_digest ~ '^[a-f0-9]{64}$'),
  severity text not null check (severity in ('critical','high','medium','low','informational')),
  confidence numeric(5,4) not null check (confidence between 0 and 1),
  detected_at timestamptz not null,
  created_at timestamptz not null default now(),
  foreign key (case_id, tenant_id) references ksi_private.ks_p_cases(id, tenant_id)
);

create index if not exists ks_p_members_user_status_idx
  on ksi_private.ks_p_tenant_members(user_id, status);
create index if not exists ks_p_cases_tenant_status_idx
  on ksi_private.ks_p_cases(tenant_id, status, updated_at desc);
create index if not exists ks_p_authorizations_case_status_idx
  on ksi_private.ks_p_authorizations(tenant_id, case_id, verification_status, expires_at);
create index if not exists ks_p_evidence_case_sequence_idx
  on ksi_private.ks_p_evidence_events(case_id, sequence);
create index if not exists ks_p_lab_queue_idx
  on ksi_private.ks_p_lab_runs(status, created_at)
  where status in ('queued','cleanup_pending','retry_wait');
create index if not exists ks_p_detection_case_time_idx
  on ksi_private.ks_p_detection_events(case_id, detected_at desc);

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
grant select, insert, update on
  ksi_private.ks_p_tenants,
  ksi_private.ks_p_tenant_members,
  ksi_private.ks_p_cases,
  ksi_private.ks_p_trusted_signer_keys,
  ksi_private.ks_p_authorizations,
  ksi_private.ks_p_lab_runs,
  ksi_private.ks_p_response_approvals,
  ksi_private.ks_p_detection_events
to service_role;

-- Evidence events are append-only even for the service role through ordinary table grants.
revoke all on ksi_private.ks_p_evidence_events from public, anon, authenticated, service_role;
grant select, insert on ksi_private.ks_p_evidence_events to service_role;

alter default privileges in schema ksi_private
  revoke all on tables from public, anon, authenticated;
alter default privileges in schema ksi_private
  grant select, insert, update on tables to service_role;

-- No RPCs are defined in this schema proposal. The reviewed API contract must be
-- implemented separately in ksi_api, which stays unexposed until each function,
-- EXECUTE grant, auth.uid() check, tenant-role check and SECURITY DEFINER boundary
-- has passed independent review and isolated-database tests.

    and not (public_jwk ? 'd')
  ),
  status text not null default 'active' check (status in ('active','revoked','rotated')),
  valid_from timestamptz not null default now(),
  valid_until timestamptz,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  unique (tenant_id, key_fingerprint),
  unique (id, tenant_id, key_fingerprint),
  foreign key (tenant_id, created_by)
    references ksi_private.ks_p_tenant_members(tenant_id, user_id),
  check (valid_until is null or valid_until > valid_from)
);

create table if not exists ksi_private.ks_p_authorizations (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  case_id uuid not null,
  authorization_id text not null check (authorization_id ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{2,127}$'),
  envelope jsonb not null check (jsonb_typeof(envelope) = 'object'),
  signer_key_fingerprint text not null check (signer_key_fingerprint ~ '^[a-f0-9]{64}$'),
  signature text not null check (signature ~ '^[A-Za-z0-9+/]{86}==$'),
  signature_sha256 text not null check (signature_sha256 ~ '^[a-f0-9]{64}$'),
  envelope_sha256 text not null check (envelope_sha256 ~ '^[a-f0-9]{64}$'),
  verification_status text not null default 'pending' check (verification_status in ('pending','verified','rejected','revoked')),
  verification_receipt jsonb,
  verified_at timestamptz,
  issued_at timestamptz not null,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_by uuid not null references auth.users(id),
  idempotency_key text not null check (idempotency_key ~ '^[A-Za-z0-9:_-]{16,128}$'),
  created_at timestamptz not null default now(),
  foreign key (case_id, tenant_id) references ksi_private.ks_p_cases(id, tenant_id),
  foreign key (tenant_id, created_by)
    references ksi_private.ks_p_tenant_members(tenant_id, user_id),
  foreign key (tenant_id, signer_key_fingerprint)
    references ksi_private.ks_p_trusted_signer_keys(tenant_id, key_fingerprint),
  unique (tenant_id, idempotency_key),
  unique (id, tenant_id, case_id),
  check (expires_at > issued_at),
  check (
    (verification_status = 'verified' and verification_receipt is not null and verified_at is not null)
    or verification_status <> 'verified'
  )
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
  foreign key (tenant_id, actor_id)
    references ksi_private.ks_p_tenant_members(tenant_id, user_id),
  unique (case_id, sequence),
  unique (case_id, event_id),
  unique (tenant_id, idempotency_key)
);

create table if not exists ksi_private.ks_p_lab_runs (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  case_id uuid not null,
  authorization_id uuid not null,
  requested_by uuid not null references auth.users(id),
  profile text not null check (profile in ('static-analysis','web-app-lab','api-lab','mobile-app-lab','network-lab')),
  asset_id text not null check (asset_id ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{2,127}$'),
  image_digest text not null check (image_digest ~ '^sha256:[a-f0-9]{64}$'),
  network_policy jsonb not null check (
    jsonb_typeof(network_policy) = 'object'
    and network_policy->>'egress' = 'deny-all'
    and network_policy->>'internetAccess' = 'false'
    and network_policy->>'publicDns' = 'false'
    and network_policy->>'hostNetwork' = 'false'
    and jsonb_typeof(network_policy->'allowedDestinations') = 'array'
    and jsonb_array_length(network_policy->'allowedDestinations') = 0
  ),
  resource_limits jsonb not null check (jsonb_typeof(resource_limits) = 'object'),
  status text not null default 'queued' check (status in ('queued','leased','running','cancel_requested','cleanup_pending','retry_wait','completed','failed','cancelled','quarantined')),
  lease_owner text,
  lease_until timestamptz,
  attempts integer not null default 0 check (attempts between 0 and 3),
  max_attempts integer not null default 2 check (max_attempts between 1 and 3),
  cleanup_verified_at timestamptz,
  isolation_verified_at timestamptz,
  idempotency_key text not null check (idempotency_key ~ '^[A-Za-z0-9:_-]{16,128}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (case_id, tenant_id) references ksi_private.ks_p_cases(id, tenant_id),
  foreign key (authorization_id, tenant_id, case_id)
    references ksi_private.ks_p_authorizations(id, tenant_id, case_id),
  foreign key (tenant_id, requested_by)
    references ksi_private.ks_p_tenant_members(tenant_id, user_id),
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
  scope_snapshot jsonb not null check (jsonb_typeof(scope_snapshot) = 'object'),
  expires_at timestamptz not null,
  idempotency_key text not null check (idempotency_key ~ '^[A-Za-z0-9:_-]{16,128}$'),
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  foreign key (case_id, tenant_id) references ksi_private.ks_p_cases(id, tenant_id),
  foreign key (tenant_id, requested_by)
    references ksi_private.ks_p_tenant_members(tenant_id, user_id),
  foreign key (tenant_id, decided_by)
    references ksi_private.ks_p_tenant_members(tenant_id, user_id),
  unique (tenant_id, idempotency_key),
  check (decided_by is null or decided_by <> requested_by),
  check (
    (decision = 'pending' and decided_by is null and decided_at is null)
    or (decision <> 'pending' and decided_by is not null and decided_at is not null)
  )
);

create table if not exists ksi_private.ks_p_detection_events (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  case_id uuid not null,
  rule_id text not null check (char_length(rule_id) between 1 and 128),
  rule_version text not null check (char_length(rule_version) between 1 and 64),
  signal_digest text not null check (signal_digest ~ '^[a-f0-9]{64}$'),
  severity text not null check (severity in ('critical','high','medium','low','informational')),
  confidence numeric(5,4) not null check (confidence between 0 and 1),
  detected_at timestamptz not null,
  created_at timestamptz not null default now(),
  foreign key (case_id, tenant_id) references ksi_private.ks_p_cases(id, tenant_id)
);

create index if not exists ks_p_members_user_status_idx
  on ksi_private.ks_p_tenant_members(user_id, status);
create index if not exists ks_p_cases_tenant_status_idx
  on ksi_private.ks_p_cases(tenant_id, status, updated_at desc);
create index if not exists ks_p_authorizations_case_status_idx
  on ksi_private.ks_p_authorizations(tenant_id, case_id, verification_status, expires_at);
create index if not exists ks_p_evidence_case_sequence_idx
  on ksi_private.ks_p_evidence_events(case_id, sequence);
create index if not exists ks_p_lab_queue_idx
  on ksi_private.ks_p_lab_runs(status, created_at)
  where status in ('queued','cleanup_pending','retry_wait');
create index if not exists ks_p_detection_case_time_idx
  on ksi_private.ks_p_detection_events(case_id, detected_at desc);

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
grant select, insert, update on
  ksi_private.ks_p_tenants,
  ksi_private.ks_p_tenant_members,
  ksi_private.ks_p_cases,
  ksi_private.ks_p_trusted_signer_keys,
  ksi_private.ks_p_authorizations,
  ksi_private.ks_p_lab_runs,
  ksi_private.ks_p_response_approvals,
  ksi_private.ks_p_detection_events
to service_role;

-- Evidence events are append-only even for the service role through ordinary table grants.
revoke all on ksi_private.ks_p_evidence_events from public, anon, authenticated, service_role;
grant select, insert on ksi_private.ks_p_evidence_events to service_role;

alter default privileges in schema ksi_private
  revoke all on tables from public, anon, authenticated;
alter default privileges in schema ksi_private
  grant select, insert, update on tables to service_role;

-- No RPCs are defined in this schema proposal. The reviewed API contract must be
-- implemented separately in ksi_api, which stays unexposed until each function,
-- EXECUTE grant, auth.uid() check, tenant-role check and SECURITY DEFINER boundary
-- has passed independent review and isolated-database tests.
),
  verification_status text not null default 'pending' check (verification_status in ('pending','verified','rejected','revoked')),
  verification_receipt jsonb,
  verified_at timestamptz,
  issued_at timestamptz not null,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_by uuid not null references auth.users(id),
  idempotency_key text not null check (idempotency_key ~ '^[A-Za-z0-9:_-]{16,128}$'),
  created_at timestamptz not null default now(),
  foreign key (case_id, tenant_id) references ksi_private.ks_p_cases(id, tenant_id),
  foreign key (tenant_id, created_by)
    references ksi_private.ks_p_tenant_members(tenant_id, user_id),
  foreign key (tenant_id, signer_key_fingerprint)
    references ksi_private.ks_p_trusted_signer_keys(tenant_id, key_fingerprint),
  unique (tenant_id, idempotency_key),
  unique (id, tenant_id, case_id),
  check (expires_at > issued_at),
  check (
    (verification_status = 'verified' and verification_receipt is not null and verified_at is not null)
    or verification_status <> 'verified'
  )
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
  foreign key (tenant_id, actor_id)
    references ksi_private.ks_p_tenant_members(tenant_id, user_id),
  unique (case_id, sequence),
  unique (case_id, event_id),
  unique (tenant_id, idempotency_key)
);

create table if not exists ksi_private.ks_p_lab_runs (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  case_id uuid not null,
  authorization_id uuid not null,
  requested_by uuid not null references auth.users(id),
  profile text not null check (profile in ('static-analysis','web-app-lab','api-lab','mobile-app-lab','network-lab')),
  asset_id text not null check (asset_id ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{2,127}$'),
  image_digest text not null check (image_digest ~ '^sha256:[a-f0-9]{64}$'),
  network_policy jsonb not null check (
    jsonb_typeof(network_policy) = 'object'
    and network_policy->>'egress' = 'deny-all'
    and network_policy->>'internetAccess' = 'false'
    and network_policy->>'publicDns' = 'false'
    and network_policy->>'hostNetwork' = 'false'
    and jsonb_typeof(network_policy->'allowedDestinations') = 'array'
    and jsonb_array_length(network_policy->'allowedDestinations') = 0
  ),
  resource_limits jsonb not null check (jsonb_typeof(resource_limits) = 'object'),
  status text not null default 'queued' check (status in ('queued','leased','running','cancel_requested','cleanup_pending','retry_wait','completed','failed','cancelled','quarantined')),
  lease_owner text,
  lease_until timestamptz,
  attempts integer not null default 0 check (attempts between 0 and 3),
  max_attempts integer not null default 2 check (max_attempts between 1 and 3),
  cleanup_verified_at timestamptz,
  isolation_verified_at timestamptz,
  idempotency_key text not null check (idempotency_key ~ '^[A-Za-z0-9:_-]{16,128}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (case_id, tenant_id) references ksi_private.ks_p_cases(id, tenant_id),
  foreign key (authorization_id, tenant_id, case_id)
    references ksi_private.ks_p_authorizations(id, tenant_id, case_id),
  foreign key (tenant_id, requested_by)
    references ksi_private.ks_p_tenant_members(tenant_id, user_id),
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
  scope_snapshot jsonb not null check (jsonb_typeof(scope_snapshot) = 'object'),
  expires_at timestamptz not null,
  idempotency_key text not null check (idempotency_key ~ '^[A-Za-z0-9:_-]{16,128}$'),
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  foreign key (case_id, tenant_id) references ksi_private.ks_p_cases(id, tenant_id),
  foreign key (tenant_id, requested_by)
    references ksi_private.ks_p_tenant_members(tenant_id, user_id),
  foreign key (tenant_id, decided_by)
    references ksi_private.ks_p_tenant_members(tenant_id, user_id),
  unique (tenant_id, idempotency_key),
  check (decided_by is null or decided_by <> requested_by),
  check (
    (decision = 'pending' and decided_by is null and decided_at is null)
    or (decision <> 'pending' and decided_by is not null and decided_at is not null)
  )
);

create table if not exists ksi_private.ks_p_detection_events (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  case_id uuid not null,
  rule_id text not null check (char_length(rule_id) between 1 and 128),
  rule_version text not null check (char_length(rule_version) between 1 and 64),
  signal_digest text not null check (signal_digest ~ '^[a-f0-9]{64}$'),
  severity text not null check (severity in ('critical','high','medium','low','informational')),
  confidence numeric(5,4) not null check (confidence between 0 and 1),
  detected_at timestamptz not null,
  created_at timestamptz not null default now(),
  foreign key (case_id, tenant_id) references ksi_private.ks_p_cases(id, tenant_id)
);

create index if not exists ks_p_members_user_status_idx
  on ksi_private.ks_p_tenant_members(user_id, status);
create index if not exists ks_p_cases_tenant_status_idx
  on ksi_private.ks_p_cases(tenant_id, status, updated_at desc);
create index if not exists ks_p_authorizations_case_status_idx
  on ksi_private.ks_p_authorizations(tenant_id, case_id, verification_status, expires_at);
create index if not exists ks_p_evidence_case_sequence_idx
  on ksi_private.ks_p_evidence_events(case_id, sequence);
create index if not exists ks_p_lab_queue_idx
  on ksi_private.ks_p_lab_runs(status, created_at)
  where status in ('queued','cleanup_pending','retry_wait');
create index if not exists ks_p_detection_case_time_idx
  on ksi_private.ks_p_detection_events(case_id, detected_at desc);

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
grant select, insert, update on
  ksi_private.ks_p_tenants,
  ksi_private.ks_p_tenant_members,
  ksi_private.ks_p_cases,
  ksi_private.ks_p_trusted_signer_keys,
  ksi_private.ks_p_authorizations,
  ksi_private.ks_p_lab_runs,
  ksi_private.ks_p_response_approvals,
  ksi_private.ks_p_detection_events
to service_role;

-- Evidence events are append-only even for the service role through ordinary table grants.
revoke all on ksi_private.ks_p_evidence_events from public, anon, authenticated, service_role;
grant select, insert on ksi_private.ks_p_evidence_events to service_role;

alter default privileges in schema ksi_private
  revoke all on tables from public, anon, authenticated;
alter default privileges in schema ksi_private
  grant select, insert, update on tables to service_role;

-- No RPCs are defined in this schema proposal. The reviewed API contract must be
-- implemented separately in ksi_api, which stays unexposed until each function,
-- EXECUTE grant, auth.uid() check, tenant-role check and SECURITY DEFINER boundary
-- has passed independent review and isolated-database tests.

    and public_jwk->>'y' ~ '^[A-Za-z0-9_-]{43}
  ),
  status text not null default 'active' check (status in ('active','revoked','rotated')),
  valid_from timestamptz not null default now(),
  valid_until timestamptz,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  unique (tenant_id, key_fingerprint),
  unique (id, tenant_id, key_fingerprint),
  foreign key (tenant_id, created_by)
    references ksi_private.ks_p_tenant_members(tenant_id, user_id),
  check (valid_until is null or valid_until > valid_from)
);

create table if not exists ksi_private.ks_p_authorizations (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  case_id uuid not null,
  authorization_id text not null check (authorization_id ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{2,127}$'),
  envelope jsonb not null check (jsonb_typeof(envelope) = 'object'),
  signer_key_fingerprint text not null check (signer_key_fingerprint ~ '^[a-f0-9]{64}$'),
  signature text not null check (signature ~ '^[A-Za-z0-9+/]{86}==$'),
  signature_sha256 text not null check (signature_sha256 ~ '^[a-f0-9]{64}$'),
  envelope_sha256 text not null check (envelope_sha256 ~ '^[a-f0-9]{64}$'),
  verification_status text not null default 'pending' check (verification_status in ('pending','verified','rejected','revoked')),
  verification_receipt jsonb,
  verified_at timestamptz,
  issued_at timestamptz not null,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_by uuid not null references auth.users(id),
  idempotency_key text not null check (idempotency_key ~ '^[A-Za-z0-9:_-]{16,128}$'),
  created_at timestamptz not null default now(),
  foreign key (case_id, tenant_id) references ksi_private.ks_p_cases(id, tenant_id),
  foreign key (tenant_id, created_by)
    references ksi_private.ks_p_tenant_members(tenant_id, user_id),
  foreign key (tenant_id, signer_key_fingerprint)
    references ksi_private.ks_p_trusted_signer_keys(tenant_id, key_fingerprint),
  unique (tenant_id, idempotency_key),
  unique (id, tenant_id, case_id),
  check (expires_at > issued_at),
  check (
    (verification_status = 'verified' and verification_receipt is not null and verified_at is not null)
    or verification_status <> 'verified'
  )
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
  foreign key (tenant_id, actor_id)
    references ksi_private.ks_p_tenant_members(tenant_id, user_id),
  unique (case_id, sequence),
  unique (case_id, event_id),
  unique (tenant_id, idempotency_key)
);

create table if not exists ksi_private.ks_p_lab_runs (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  case_id uuid not null,
  authorization_id uuid not null,
  requested_by uuid not null references auth.users(id),
  profile text not null check (profile in ('static-analysis','web-app-lab','api-lab','mobile-app-lab','network-lab')),
  asset_id text not null check (asset_id ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{2,127}$'),
  image_digest text not null check (image_digest ~ '^sha256:[a-f0-9]{64}$'),
  network_policy jsonb not null check (
    jsonb_typeof(network_policy) = 'object'
    and network_policy->>'egress' = 'deny-all'
    and network_policy->>'internetAccess' = 'false'
    and network_policy->>'publicDns' = 'false'
    and network_policy->>'hostNetwork' = 'false'
    and jsonb_typeof(network_policy->'allowedDestinations') = 'array'
    and jsonb_array_length(network_policy->'allowedDestinations') = 0
  ),
  resource_limits jsonb not null check (jsonb_typeof(resource_limits) = 'object'),
  status text not null default 'queued' check (status in ('queued','leased','running','cancel_requested','cleanup_pending','retry_wait','completed','failed','cancelled','quarantined')),
  lease_owner text,
  lease_until timestamptz,
  attempts integer not null default 0 check (attempts between 0 and 3),
  max_attempts integer not null default 2 check (max_attempts between 1 and 3),
  cleanup_verified_at timestamptz,
  isolation_verified_at timestamptz,
  idempotency_key text not null check (idempotency_key ~ '^[A-Za-z0-9:_-]{16,128}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (case_id, tenant_id) references ksi_private.ks_p_cases(id, tenant_id),
  foreign key (authorization_id, tenant_id, case_id)
    references ksi_private.ks_p_authorizations(id, tenant_id, case_id),
  foreign key (tenant_id, requested_by)
    references ksi_private.ks_p_tenant_members(tenant_id, user_id),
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
  scope_snapshot jsonb not null check (jsonb_typeof(scope_snapshot) = 'object'),
  expires_at timestamptz not null,
  idempotency_key text not null check (idempotency_key ~ '^[A-Za-z0-9:_-]{16,128}$'),
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  foreign key (case_id, tenant_id) references ksi_private.ks_p_cases(id, tenant_id),
  foreign key (tenant_id, requested_by)
    references ksi_private.ks_p_tenant_members(tenant_id, user_id),
  foreign key (tenant_id, decided_by)
    references ksi_private.ks_p_tenant_members(tenant_id, user_id),
  unique (tenant_id, idempotency_key),
  check (decided_by is null or decided_by <> requested_by),
  check (
    (decision = 'pending' and decided_by is null and decided_at is null)
    or (decision <> 'pending' and decided_by is not null and decided_at is not null)
  )
);

create table if not exists ksi_private.ks_p_detection_events (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  case_id uuid not null,
  rule_id text not null check (char_length(rule_id) between 1 and 128),
  rule_version text not null check (char_length(rule_version) between 1 and 64),
  signal_digest text not null check (signal_digest ~ '^[a-f0-9]{64}$'),
  severity text not null check (severity in ('critical','high','medium','low','informational')),
  confidence numeric(5,4) not null check (confidence between 0 and 1),
  detected_at timestamptz not null,
  created_at timestamptz not null default now(),
  foreign key (case_id, tenant_id) references ksi_private.ks_p_cases(id, tenant_id)
);

create index if not exists ks_p_members_user_status_idx
  on ksi_private.ks_p_tenant_members(user_id, status);
create index if not exists ks_p_cases_tenant_status_idx
  on ksi_private.ks_p_cases(tenant_id, status, updated_at desc);
create index if not exists ks_p_authorizations_case_status_idx
  on ksi_private.ks_p_authorizations(tenant_id, case_id, verification_status, expires_at);
create index if not exists ks_p_evidence_case_sequence_idx
  on ksi_private.ks_p_evidence_events(case_id, sequence);
create index if not exists ks_p_lab_queue_idx
  on ksi_private.ks_p_lab_runs(status, created_at)
  where status in ('queued','cleanup_pending','retry_wait');
create index if not exists ks_p_detection_case_time_idx
  on ksi_private.ks_p_detection_events(case_id, detected_at desc);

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
grant select, insert, update on
  ksi_private.ks_p_tenants,
  ksi_private.ks_p_tenant_members,
  ksi_private.ks_p_cases,
  ksi_private.ks_p_trusted_signer_keys,
  ksi_private.ks_p_authorizations,
  ksi_private.ks_p_lab_runs,
  ksi_private.ks_p_response_approvals,
  ksi_private.ks_p_detection_events
to service_role;

-- Evidence events are append-only even for the service role through ordinary table grants.
revoke all on ksi_private.ks_p_evidence_events from public, anon, authenticated, service_role;
grant select, insert on ksi_private.ks_p_evidence_events to service_role;

alter default privileges in schema ksi_private
  revoke all on tables from public, anon, authenticated;
alter default privileges in schema ksi_private
  grant select, insert, update on tables to service_role;

-- No RPCs are defined in this schema proposal. The reviewed API contract must be
-- implemented separately in ksi_api, which stays unexposed until each function,
-- EXECUTE grant, auth.uid() check, tenant-role check and SECURITY DEFINER boundary
-- has passed independent review and isolated-database tests.

    and not (public_jwk ? 'd')
  ),
  status text not null default 'active' check (status in ('active','revoked','rotated')),
  valid_from timestamptz not null default now(),
  valid_until timestamptz,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  unique (tenant_id, key_fingerprint),
  unique (id, tenant_id, key_fingerprint),
  foreign key (tenant_id, created_by)
    references ksi_private.ks_p_tenant_members(tenant_id, user_id),
  check (valid_until is null or valid_until > valid_from)
);

create table if not exists ksi_private.ks_p_authorizations (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  case_id uuid not null,
  authorization_id text not null check (authorization_id ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{2,127}$'),
  envelope jsonb not null check (jsonb_typeof(envelope) = 'object'),
  signer_key_fingerprint text not null check (signer_key_fingerprint ~ '^[a-f0-9]{64}$'),
  signature text not null check (signature ~ '^[A-Za-z0-9+/]{86}==$'),
  signature_sha256 text not null check (signature_sha256 ~ '^[a-f0-9]{64}$'),
  envelope_sha256 text not null check (envelope_sha256 ~ '^[a-f0-9]{64}$'),
  verification_status text not null default 'pending' check (verification_status in ('pending','verified','rejected','revoked')),
  verification_receipt jsonb,
  verified_at timestamptz,
  issued_at timestamptz not null,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_by uuid not null references auth.users(id),
  idempotency_key text not null check (idempotency_key ~ '^[A-Za-z0-9:_-]{16,128}$'),
  created_at timestamptz not null default now(),
  foreign key (case_id, tenant_id) references ksi_private.ks_p_cases(id, tenant_id),
  foreign key (tenant_id, created_by)
    references ksi_private.ks_p_tenant_members(tenant_id, user_id),
  foreign key (tenant_id, signer_key_fingerprint)
    references ksi_private.ks_p_trusted_signer_keys(tenant_id, key_fingerprint),
  unique (tenant_id, idempotency_key),
  unique (id, tenant_id, case_id),
  check (expires_at > issued_at),
  check (
    (verification_status = 'verified' and verification_receipt is not null and verified_at is not null)
    or verification_status <> 'verified'
  )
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
  foreign key (tenant_id, actor_id)
    references ksi_private.ks_p_tenant_members(tenant_id, user_id),
  unique (case_id, sequence),
  unique (case_id, event_id),
  unique (tenant_id, idempotency_key)
);

create table if not exists ksi_private.ks_p_lab_runs (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  case_id uuid not null,
  authorization_id uuid not null,
  requested_by uuid not null references auth.users(id),
  profile text not null check (profile in ('static-analysis','web-app-lab','api-lab','mobile-app-lab','network-lab')),
  asset_id text not null check (asset_id ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{2,127}$'),
  image_digest text not null check (image_digest ~ '^sha256:[a-f0-9]{64}$'),
  network_policy jsonb not null check (
    jsonb_typeof(network_policy) = 'object'
    and network_policy->>'egress' = 'deny-all'
    and network_policy->>'internetAccess' = 'false'
    and network_policy->>'publicDns' = 'false'
    and network_policy->>'hostNetwork' = 'false'
    and jsonb_typeof(network_policy->'allowedDestinations') = 'array'
    and jsonb_array_length(network_policy->'allowedDestinations') = 0
  ),
  resource_limits jsonb not null check (jsonb_typeof(resource_limits) = 'object'),
  status text not null default 'queued' check (status in ('queued','leased','running','cancel_requested','cleanup_pending','retry_wait','completed','failed','cancelled','quarantined')),
  lease_owner text,
  lease_until timestamptz,
  attempts integer not null default 0 check (attempts between 0 and 3),
  max_attempts integer not null default 2 check (max_attempts between 1 and 3),
  cleanup_verified_at timestamptz,
  isolation_verified_at timestamptz,
  idempotency_key text not null check (idempotency_key ~ '^[A-Za-z0-9:_-]{16,128}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (case_id, tenant_id) references ksi_private.ks_p_cases(id, tenant_id),
  foreign key (authorization_id, tenant_id, case_id)
    references ksi_private.ks_p_authorizations(id, tenant_id, case_id),
  foreign key (tenant_id, requested_by)
    references ksi_private.ks_p_tenant_members(tenant_id, user_id),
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
  scope_snapshot jsonb not null check (jsonb_typeof(scope_snapshot) = 'object'),
  expires_at timestamptz not null,
  idempotency_key text not null check (idempotency_key ~ '^[A-Za-z0-9:_-]{16,128}$'),
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  foreign key (case_id, tenant_id) references ksi_private.ks_p_cases(id, tenant_id),
  foreign key (tenant_id, requested_by)
    references ksi_private.ks_p_tenant_members(tenant_id, user_id),
  foreign key (tenant_id, decided_by)
    references ksi_private.ks_p_tenant_members(tenant_id, user_id),
  unique (tenant_id, idempotency_key),
  check (decided_by is null or decided_by <> requested_by),
  check (
    (decision = 'pending' and decided_by is null and decided_at is null)
    or (decision <> 'pending' and decided_by is not null and decided_at is not null)
  )
);

create table if not exists ksi_private.ks_p_detection_events (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  case_id uuid not null,
  rule_id text not null check (char_length(rule_id) between 1 and 128),
  rule_version text not null check (char_length(rule_version) between 1 and 64),
  signal_digest text not null check (signal_digest ~ '^[a-f0-9]{64}$'),
  severity text not null check (severity in ('critical','high','medium','low','informational')),
  confidence numeric(5,4) not null check (confidence between 0 and 1),
  detected_at timestamptz not null,
  created_at timestamptz not null default now(),
  foreign key (case_id, tenant_id) references ksi_private.ks_p_cases(id, tenant_id)
);

create index if not exists ks_p_members_user_status_idx
  on ksi_private.ks_p_tenant_members(user_id, status);
create index if not exists ks_p_cases_tenant_status_idx
  on ksi_private.ks_p_cases(tenant_id, status, updated_at desc);
create index if not exists ks_p_authorizations_case_status_idx
  on ksi_private.ks_p_authorizations(tenant_id, case_id, verification_status, expires_at);
create index if not exists ks_p_evidence_case_sequence_idx
  on ksi_private.ks_p_evidence_events(case_id, sequence);
create index if not exists ks_p_lab_queue_idx
  on ksi_private.ks_p_lab_runs(status, created_at)
  where status in ('queued','cleanup_pending','retry_wait');
create index if not exists ks_p_detection_case_time_idx
  on ksi_private.ks_p_detection_events(case_id, detected_at desc);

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
grant select, insert, update on
  ksi_private.ks_p_tenants,
  ksi_private.ks_p_tenant_members,
  ksi_private.ks_p_cases,
  ksi_private.ks_p_trusted_signer_keys,
  ksi_private.ks_p_authorizations,
  ksi_private.ks_p_lab_runs,
  ksi_private.ks_p_response_approvals,
  ksi_private.ks_p_detection_events
to service_role;

-- Evidence events are append-only even for the service role through ordinary table grants.
revoke all on ksi_private.ks_p_evidence_events from public, anon, authenticated, service_role;
grant select, insert on ksi_private.ks_p_evidence_events to service_role;

alter default privileges in schema ksi_private
  revoke all on tables from public, anon, authenticated;
alter default privileges in schema ksi_private
  grant select, insert, update on tables to service_role;

-- No RPCs are defined in this schema proposal. The reviewed API contract must be
-- implemented separately in ksi_api, which stays unexposed until each function,
-- EXECUTE grant, auth.uid() check, tenant-role check and SECURITY DEFINER boundary
-- has passed independent review and isolated-database tests.
