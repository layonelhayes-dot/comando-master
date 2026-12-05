-- Restore the original KSI owner account and remove the unintended owner designation.
-- The existing account/password remain untouched; only its KSI membership is corrected.
update public.ksi_members
set status = 'pending', approved_at = null
where lower(email) = lower('Layo.hayes@gmail.com');

insert into public.ksi_members (user_id, email, status, approved_at)
select id, email, 'approved', now()
from auth.users
where lower(email) = lower('layonelff10@gmail.com')
on conflict (user_id) do update
set email = excluded.email,
    status = 'approved',
    approved_at = coalesce(public.ksi_members.approved_at, now());
