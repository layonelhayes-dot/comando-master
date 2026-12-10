-- Explicitly constrain client privileges for KSI membership, access requests and shared chat.
-- RLS remains the row-level boundary; SQL grants are the table-level boundary.
revoke all on table public.ksi_members from public, anon, authenticated;
revoke all on table public.ksi_access_requests from public, anon, authenticated;
revoke all on table public.ksi_chat_messages from public, anon, authenticated;

grant select on table public.ksi_members to authenticated;
grant select, insert on table public.ksi_chat_messages to authenticated;

-- Keep access-request rows exclusively server-managed through the service role.
-- No client-side update/delete privilege is granted for membership or chat history.
