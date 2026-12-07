# KSI owner-only authorization

The Command Center enforces a single-owner installation using the protected `public.ksi_members` row.

## Source of truth

The authenticated Supabase user is looked up by immutable Auth UUID through the service-role client. Access is granted only when that exact row has both:

- `status = 'approved'`
- `role = 'owner'`

The `role` column is not writable by the authenticated client. The single-owner partial unique index prevents a second owner row. No separate `KSI_OWNER_USER_ID` Edge Function secret is required.

The backend fails closed:
- Missing membership: HTTP 403.
- Pending or rejected membership: HTTP 403.
- Approved member without `role = 'owner'`: HTTP 403.
- Database membership lookup failure or missing service-role configuration: HTTP 503.

The STINGER foreground task runner and its worker execution path apply the same database-backed owner check. Keep role changes restricted to trusted database administration; never expose owner assignment through the client.
