-- One-time, short-lived approvals for owner-authorized STINGER repository mutations.
create table if not exists public.ksi_operation_approvals (
  approval_id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  action text not null check (action = 'execute'),
  project text not null check (length(project) between 3 and 205),
  branch text not null default '' check (length(branch) <= 255),
  request_digest text not null check (request_digest ~ '^[0-9a-f]{64}$'),
  issued_at timestamptz not null default now(),
  expires_at timestamptz not null,
  consumed_at timestamptz,
  created_at timestamptz not null default now(),
  constraint ksi_operation_approvals_expiry_order check (expires_at > issued_at)
);

create index if not exists ksi_operation_approvals_user_expiry_idx
  on public.ksi_operation_approvals (user_id, expires_at desc);

alter table public.ksi_operation_approvals enable row level security;
revoke all on table public.ksi_operation_approvals from anon, authenticated, public;
grant all on table public.ksi_operation_approvals to service_role;

comment on table public.ksi_operation_approvals is
  'Server-only, one-time, five-minute approval ledger binding an owner confirmation to one STINGER execute request, repository, branch, and exact execution context.';
