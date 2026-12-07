-- Restrict the event-trigger helper from direct API invocation while preserving
-- its automatic execution when PostgreSQL processes matching DDL events.
revoke all on function public.rls_auto_enable() from public, anon, authenticated;

-- Evaluate auth.uid() once per statement rather than once per row.
drop policy if exists "members read own membership" on public.ksi_members;
create policy "members read own membership" on public.ksi_members
for select to authenticated
using (user_id = (select auth.uid()));

drop policy if exists "approved members read chat" on public.ksi_chat_messages;
create policy "approved members read chat" on public.ksi_chat_messages
for select to authenticated
using (
  exists (
    select 1
    from public.ksi_members m
    where m.user_id = (select auth.uid())
      and m.status = 'approved'
  )
);

drop policy if exists "approved members send chat" on public.ksi_chat_messages;
create policy "approved members send chat" on public.ksi_chat_messages
for insert to authenticated
with check (
  author_id = (select auth.uid())
  and exists (
    select 1
    from public.ksi_members m
    where m.user_id = (select auth.uid())
      and m.status = 'approved'
  )
);
