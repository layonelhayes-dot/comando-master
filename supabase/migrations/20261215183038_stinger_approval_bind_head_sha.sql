-- Bind each STINGER execution approval to the exact Git commit reviewed by the owner.
alter table public.ksi_operation_approvals
  add column if not exists head_sha text not null default '0000000000000000000000000000000000000000';

alter table public.ksi_operation_approvals
  drop constraint if exists ksi_operation_approvals_head_sha_check;

alter table public.ksi_operation_approvals
  add constraint ksi_operation_approvals_head_sha_check
  check (head_sha ~ '^[0-9a-f]{40}$');

create index if not exists ksi_operation_approvals_commit_scope_idx
  on public.ksi_operation_approvals (user_id, project, branch, head_sha, expires_at desc);

comment on column public.ksi_operation_approvals.head_sha is
  'Exact Git commit SHA inspected and approved by the KSI owner; execution must reject any branch head mismatch.';
