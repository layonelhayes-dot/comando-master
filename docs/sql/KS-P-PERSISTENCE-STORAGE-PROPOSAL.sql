-- KS-P evidence object storage proposal.
-- DESIGN ONLY. Do not execute in production. Generate a CLI migration and validate
-- in an isolated development database after the RPC and authorization reviews.
-- The bucket is private. Clients never receive service-role credentials.
--
-- Upload/download flow:
-- 1. Authenticated Edge Function checks auth.uid(), tenant membership, case access,
--    evidence policy, size/type limits and a one-time idempotency token.
-- 2. Function allocates an unguessable immutable object path:
--    <tenant UUID>/<case UUID>/<object UUID>.
-- 3. Function returns a short-lived signed upload URL (no upsert).
-- 4. After upload, trusted server downloads/streams the object, calculates SHA-256,
--    checks size and declared media type, then inserts metadata.
-- 5. Download URLs are issued only after a fresh membership/case authorization check.
-- 6. Retention/deletion is a separate audited workflow; no client delete permission.
--
-- Private bucket proposal. This SQL belongs in a reviewed migration, not an ad-hoc
-- production query. The storage bucket is not created by this design document.
insert into storage.buckets (id, name, public, file_size_limit)
values ('ks-p-evidence', 'ks-p-evidence', false, 52428800)
on conflict (id) do update
set public = false, file_size_limit = excluded.file_size_limit;

create table if not exists ksi_private.ks_p_evidence_objects (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  case_id uuid not null,
  object_path text not null unique,
  sha256 text not null check (sha256 ~ '^[a-f0-9]{64}$'),
  byte_size bigint not null check (byte_size between 1 and 52428800),
  media_type text not null check (char_length(media_type) between 1 and 160),
  original_filename text,
  source_digest text,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  foreign key (case_id, tenant_id) references ksi_private.ks_p_cases(id, tenant_id),
  check (object_path ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(pdf|png|jpg|webp|txt|json)$')
);

create index if not exists ks_p_evidence_objects_case_time_idx
  on ksi_private.ks_p_evidence_objects(tenant_id, case_id, created_at desc);

alter table ksi_private.ks_p_evidence_objects enable row level security;
revoke all on ksi_private.ks_p_evidence_objects from public, anon, authenticated;
revoke update, delete on ksi_private.ks_p_evidence_objects from service_role;
grant select, insert on ksi_private.ks_p_evidence_objects to service_role;

-- Do not create broad storage.objects policies for authenticated or anon.
-- The bucket remains private. A trusted server function uses the service role
-- only after checking the caller's JWT, auth.uid(), tenant membership and case.
-- Service-role credentials must never be shipped to web, Android or iOS clients.
--
-- Before staging: test path traversal rejection, cross-tenant upload/download,
-- signed URL expiry, overwrite prevention, MIME spoofing, size enforcement,
-- hash verification, orphan cleanup, retention and audit logging.
)
);

create index if not exists ks_p_evidence_objects_case_time_idx
  on ksi_private.ks_p_evidence_objects(tenant_id, case_id, created_at desc);

alter table ksi_private.ks_p_evidence_objects enable row level security;
revoke all on ksi_private.ks_p_evidence_objects from public, anon, authenticated;
revoke update, delete on ksi_private.ks_p_evidence_objects from service_role;
grant select, insert on ksi_private.ks_p_evidence_objects to service_role;

-- Do not create broad storage.objects policies for authenticated or anon.
-- The bucket remains private. A trusted server function uses the service role
-- only after checking the caller's JWT, auth.uid(), tenant membership and case.
-- Service-role credentials must never be shipped to web, Android or iOS clients.
--
-- Before staging: test path traversal rejection, cross-tenant upload/download,
-- signed URL expiry, overwrite prevention, MIME spoofing, size enforcement,
-- hash verification, orphan cleanup, retention and audit logging.
