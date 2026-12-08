-- Keep the legacy global team-chat tables aligned with KSI's owner-only access model.
begin;
drop policy if exists "approved members read chat" on public.ksi_chat_messages;
drop policy if exists "approved members send chat" on public.ksi_chat_messages;
drop policy if exists "ksi owner reads chat" on public.ksi_chat_messages;
drop policy if exists "ksi owner sends chat" on public.ksi_chat_messages;
create policy "ksi owner reads chat" on public.ksi_chat_messages
 for select to authenticated using (private.ksi_caller_is_owner());
create policy "ksi owner sends chat" on public.ksi_chat_messages
 for insert to authenticated
 with check (author_id=(select auth.uid()) and private.ksi_caller_is_owner());
revoke all on table public.ksi_members from public,anon,authenticated;
grant select on table public.ksi_members to authenticated;
grant all on table public.ksi_members to service_role;
revoke all on table public.ksi_chat_messages from public,anon,authenticated;
grant select,insert on table public.ksi_chat_messages to authenticated;
grant all on table public.ksi_chat_messages to service_role;
commit;