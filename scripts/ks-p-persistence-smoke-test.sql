-- KS-P persistence integration smoke test.
-- Runs only against the disposable PostgreSQL service created by CI.
do $test$
declare
  v_tenant uuid;
  v_case uuid;
  v_event jsonb;
  v_first jsonb;
  v_replay jsonb;
  v_bundle jsonb;
  v_second_user uuid := '00000000-0000-4000-8000-000000000002';
begin
  insert into auth.users(id) values
    ('00000000-0000-4000-8000-000000000001'),
    (v_second_user)
  on conflict (id) do nothing;

  perform set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
  perform set_config('request.jwt.claims','{"aal":"aal2"}',true);

  v_tenant := (ksi_api.ks_p_create_tenant(
    'KS-P isolated test','smoke-tenant-key-0001'
  )->>'id')::uuid;

  if not exists (
    select 1 from ksi_private.ks_p_tenant_members
    where tenant_id=v_tenant and user_id='00000000-0000-4000-8000-000000000001'
      and role='owner' and status='active'
  ) then raise exception 'tenant creation did not atomically create owner membership'; end if;

  v_case := (ksi_api.ks_p_create_case(
    v_tenant,'Persistence smoke test','smoke-case-key-000001'
  )->>'id')::uuid;

  v_event := jsonb_build_object(
    'eventId','smoke-event-001',
    'action','collected',
    'evidenceRef','evidence://smoke/evidence-001',
    'evidenceSha256',repeat('a',64),
    'recordedAt',to_char(clock_timestamp() at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
  );

  v_first := ksi_api.ks_p_append_evidence_event(
    v_tenant,v_case,v_event,'smoke-evidence-key-0001'
  );
  if v_first->>'duplicate' <> 'false' then
    raise exception 'first evidence append was not recorded as new';
  end if;

  v_replay := ksi_api.ks_p_append_evidence_event(
    v_tenant,v_case,v_event,'smoke-evidence-key-0001'
  );
  if v_replay->>'duplicate' <> 'true'
    or v_replay->>'event_hash' is distinct from v_first->>'event_hash' then
    raise exception 'idempotent evidence replay did not return the original event';
  end if;

  v_bundle := ksi_api.ks_p_get_case_bundle(v_tenant,v_case);
  if jsonb_array_length(v_bundle->'evidenceEvents') <> 1 then
    raise exception 'case bundle returned an unexpected evidence count';
  end if;

  perform set_config('request.jwt.claim.sub',v_second_user::text,true);
  perform set_config('request.jwt.claims','{"aal":"aal1"}',true);

  begin
    perform ksi_api.ks_p_get_case_bundle(v_tenant,v_case);
    raise exception 'cross-tenant case read unexpectedly succeeded';
  exception when insufficient_privilege then
    null;
  end;

  begin
    perform ksi_api.ks_p_create_case(v_tenant,'Unauthorized case','smoke-cross-tenant-0001');
    raise exception 'cross-tenant case creation unexpectedly succeeded';
  exception when insufficient_privilege then
    null;
  end;
end;
$test$;
