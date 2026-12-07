# KSI owner-only authorization

The Command Center enforces a single-owner installation using the immutable Supabase Auth user UUID.

## Required server secret

Configure KSI_OWNER_USER_ID in the Lovable-managed Edge Function secrets. Its value must be the UUID of the owner's row in Supabase Dashboard → Authentication → Users. Do not use an email address and do not place the UUID in frontend variables, repository files, logs or chat.

The backend fails closed:
- Missing or malformed owner UUID: HTTP 503.
- Authenticated user UUID differs from the configured owner: HTTP 403.
- Matching owner still needs a valid Supabase session and an approved ksi_members record.
- After Lovable activates the owner role column/policies, the owner's ksi_members row must have both status=approved and role=owner. Other approved accounts must not receive owner role. The Edge Function UUID secret and database owner role must identify the same Auth user.

Configure this secret before deploying the branch's Edge Function. No production secret was changed by this code update.