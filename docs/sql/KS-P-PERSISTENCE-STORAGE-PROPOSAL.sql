-- KS-P private evidence bucket configuration.
-- Design/migration input only. Do not apply to production without explicit approval.
-- Supabase Storage owns storage.buckets; this statement creates or hardens only
-- the named bucket. Objects are accessed through the authenticated Edge Function.
insert into storage.buckets (id, name, public, file_size_limit)
values ('ks-p-evidence', 'ks-p-evidence', false, 52428800)
on conflict (id) do update
set name = excluded.name,
    public = false,
    file_size_limit = excluded.file_size_limit;

-- No broad storage.objects policies are created. Browser/mobile clients receive
-- signed URLs only after tenant membership and case authorization.
-- The service-role key remains server-side and is never returned to clients.
-- Object SHA-256 and content signature are verified by the finalize-upload action.
-- Retention, malware scanning, legal hold and orphan cleanup remain future work.
