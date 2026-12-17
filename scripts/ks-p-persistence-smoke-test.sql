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
  v_signer jsonb;
  v_fingerprint text;
  v_envelope jsonb;
  v_signature text;
  v_auth jsonb;
  v_receipt jsonb;
  v_verified jsonb;
  v_detection_event jsonb;
  v_detection_first jsonb;
  v_detection_replay jsonb;
  v_approval jsonb;
  v_expiring_approval jsonb;
  v_decision jsonb;
  v_expiry_result jsonb;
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

  -- Database state-machine test only: the synthetic signature is not cryptographically
  -- verified here. The production Edge Function performs ECDSA verification first.
  v_signer := ksi_api.ks_p_register_trusted_signer_key(
    v_tenant,
    jsonb_build_object(
      'kty','EC','crv','P-256',
      'x','axfR8uEsQkf4vOblY6RA8ncDfYEt6zOg9KE5RdiYwpY',
      'y','T-NC4v4af5uO5-tKfA-eFivOM1drMV7Oy7ZAaDe_UfU',
      'key_ops',jsonb_build_array('verify'),'ext',true
    )
  );
  v_fingerprint := v_signer->>'key_fingerprint';
  if v_fingerprint is null or v_fingerprint !~ '^[a-f0-9]{64}$' then
    raise exception 'trusted signer registration returned an invalid fingerprint';
  end if;

  v_envelope := jsonb_build_object(
    'id','authz-smoke-001',
    'ownerId','owner-001',
    'purpose','Isolated synthetic detection validation',
    'targetKind','generated-lab',
    'targetAssetIds',jsonb_build_array('lab-app-001'),
    'excludedAssetIds','[]'::jsonb,
    'allowedTechniques',jsonb_build_array('detection-validation'),
    'authorizationEvidenceRef','evidence://smoke/authorization',
    'ownerApprovalId','approval-smoke-001',
    'issuedAt',to_char((clock_timestamp()-interval '1 minute') at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'expiresAt',to_char((clock_timestamp()+interval '1 hour') at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'maxDurationSeconds',1800
  );
  v_signature := replace(encode(decode(repeat('aa',64),'hex'),'base64'), E'\n', '');
  v_auth := ksi_api.ks_p_register_authorization(
    v_tenant,v_case,v_envelope,v_fingerprint,v_signature,'smoke-authz-key-0001'
  );
  if v_auth->>'verificationStatus' <> 'pending' then
    raise exception 'new authorization must remain pending before trusted verification';
  end if;

  v_detection_event := jsonb_build_object(
    'ruleId','sim-auth-anomaly',
    'ruleVersion','1.0.0',
    'assetId','lab-app-001',
    'severity','high',
    'confidence',0.98,
    'detectedAt',to_char(clock_timestamp() at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
  );
  begin
    perform ksi_api.ks_p_append_detection_event(
      v_tenant,v_case,(v_auth->>'id')::uuid,v_detection_event,'smoke-pending-detection-0001'
    );
    raise exception 'pending authorization unexpectedly allowed detection ingestion';
  exception when insufficient_privilege then
    null;
  end;

  begin
    perform ksi_api.ks_p_request_response_approval(
      v_tenant,v_case,
      jsonb_build_object(
        'operation','revoke-session',
        'assetId','lab-app-001',
        'authorizationId','authz-smoke-001'
      ),
      clock_timestamp()+interval '30 minutes',
      'smoke-pending-approval-0001'
    );
    raise exception 'pending authorization unexpectedly allowed response approval';
  exception when insufficient_privilege then
    null;
  end;

  v_receipt := jsonb_build_object(
    'verifierVersion','ks-p-edge-v1',
    'algorithm','ECDSA-P256-SHA256',
    'keyFingerprint',v_fingerprint,
    'authorizationId',v_envelope->>'id',
    'tenantId',v_tenant,
    'caseId',v_case,
    'authorizationSha256',v_auth->>'envelopeSha256',
    'signatureSha256',v_auth->>'signatureSha256',
    'verified',true
  );
  execute 'set local role service_role';
  v_verified := ksi_api.ks_p_mark_authorization_verified(
    v_tenant,(v_auth->>'id')::uuid,v_fingerprint,v_receipt
  );
  execute 'reset role';
  if v_verified->>'verificationStatus' <> 'verified' then
    raise exception 'trusted verifier receipt did not finalize authorization';
  end if;
  if has_function_privilege(
    'authenticated',
    'ksi_api.ks_p_mark_authorization_verified(uuid,uuid,text,jsonb)',
    'execute'
  ) then
    raise exception 'authenticated client can call privileged authorization finalizer';
  end if;

  v_detection_event := jsonb_build_object(
    'ruleId','sim-auth-anomaly',
    'ruleVersion','1.0.0',
    'assetId','lab-app-001',
    'severity','high',
    'confidence',0.98,
    'detectedAt',to_char(clock_timestamp() at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
  );
  v_detection_first := ksi_api.ks_p_append_detection_event(
    v_tenant,v_case,(v_auth->>'id')::uuid,v_detection_event,'smoke-detection-key-0001'
  );
  if v_detection_first->>'duplicate' <> 'false'
    or v_detection_first->>'signalDigest' !~ '^[a-f0-9]{64}$' then
    raise exception 'first detection event was not persisted correctly';
  end if;
  v_detection_replay := ksi_api.ks_p_append_detection_event(
    v_tenant,v_case,(v_auth->>'id')::uuid,v_detection_event,'smoke-detection-key-0001'
  );
  if v_detection_replay->>'duplicate' <> 'true'
    or v_detection_replay->>'signalDigest' is distinct from v_detection_first->>'signalDigest' then
    raise exception 'detection event idempotency failed';
  end if;

  v_approval := ksi_api.ks_p_request_response_approval(
    v_tenant,v_case,
    jsonb_build_object(
      'operation','revoke-session',
      'assetId','lab-app-001',
      'authorizationId','authz-smoke-001'
    ),
    clock_timestamp()+interval '30 minutes',
    'smoke-approval-key-0001'
  );
  if v_approval->>'decision' <> 'pending'
    or v_approval->>'actionDigest' !~ '^[a-f0-9]{64}$' then
    raise exception 'response approval request was not persisted correctly';
  end if;

  begin
    perform ksi_api.ks_p_decide_response_approval(
      v_tenant,(v_approval->>'id')::uuid,'approved'
    );
    raise exception 'requester unexpectedly approved their own response action';
  exception when insufficient_privilege then
    null;
  end;

  v_expiring_approval := ksi_api.ks_p_request_response_approval(
    v_tenant,v_case,
    jsonb_build_object(
      'operation','rotate-credential',
      'assetId','lab-app-001',
      'authorizationId','authz-smoke-001'
    ),
    clock_timestamp()+interval '30 minutes',
    'smoke-expire-key-000001'
  );
  update ksi_private.ks_p_response_approvals
  set expires_at=clock_timestamp()-interval '1 minute'
  where id=(v_expiring_approval->>'id')::uuid;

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
  begin
    perform ksi_api.ks_p_append_detection_event(
      v_tenant,v_case,(v_auth->>'id')::uuid,v_detection_event,'smoke-cross-tenant-detection-01'
    );
    raise exception 'non-member unexpectedly appended a detection event';
  exception when insufficient_privilege then
    null;
  end;

  insert into ksi_private.ks_p_tenant_members(tenant_id,user_id,role,status)
  values (v_tenant,v_second_user,'approver','active')
  on conflict (tenant_id,user_id) do update set role='approver',status='active';

  v_decision := ksi_api.ks_p_decide_response_approval(
    v_tenant,(v_approval->>'id')::uuid,'approved'
  );
  if v_decision->>'decision' <> 'approved'
    or v_decision->>'decidedBy' is distinct from v_second_user::text then
    raise exception 'second-person approval was not recorded correctly';
  end if;

  execute 'set local role service_role';
  v_expiry_result := ksi_api.ks_p_expire_response_approvals(v_tenant,50);
  execute 'reset role';
  if (v_expiry_result->>'expiredCount')::integer <> 1
    or (select decision from ksi_private.ks_p_response_approvals
        where id=(v_expiring_approval->>'id')::uuid) <> 'expired' then
    raise exception 'service-role expiry worker did not expire pending approval';
  end if;
  v_bundle := ksi_api.ks_p_get_case_bundle(v_tenant,v_case);
  if jsonb_array_length(v_bundle->'detectionEvents') <> 1
    or not exists (
      select 1 from jsonb_array_elements(v_bundle->'detectionEvents') as detection
      where detection->>'signalDigest'=v_detection_first->>'signalDigest'
    ) then
    raise exception 'case bundle did not expose persisted detection event';
  end if;
  if not exists (
    select 1 from jsonb_array_elements(v_bundle->'responseApprovals') as approval
    where approval->>'id'=v_approval->>'id' and approval->>'decision'='approved'
  ) or not exists (
    select 1 from jsonb_array_elements(v_bundle->'responseApprovals') as approval
    where approval->>'id'=v_expiring_approval->>'id' and approval->>'decision'='expired'
  ) then
    raise exception 'case bundle did not expose current response approval states';
  end if;

  if has_function_privilege(
    'authenticated','ksi_api.ks_p_expire_response_approvals(uuid,integer)','execute'
  ) then
    raise exception 'authenticated client can invoke privileged approval expiry worker';
  end if;
  if not has_function_privilege(
    'authenticated','ksi_api.ks_p_request_response_approval(uuid,uuid,jsonb,timestamptz,text)','execute'
  ) or not has_function_privilege(
    'authenticated','ksi_api.ks_p_decide_response_approval(uuid,uuid,text)','execute'
  ) then
    raise exception 'authenticated approval workflow RPC grants are missing';
  end if;
end;
$test$;


-- Persistent Cyber Range queue smoke test. No container or payload is executed.
do $queue$
declare
  v_tenant uuid;
  v_case uuid;
  v_fingerprint text;
  v_signature text;
  v_envelope jsonb;
  v_auth jsonb;
  v_receipt jsonb;
  v_verified jsonb;
  v_job jsonb;
  v_enqueued jsonb;
  v_replay jsonb;
  v_claim jsonb;
  v_heartbeat jsonb;
  v_transition jsonb;
  v_cancel jsonb;
  v_recovery jsonb;
  v_bundle jsonb;
  v_run_id uuid;
  v_second_run_id uuid;
begin
  select id into v_tenant from ksi_private.ks_p_tenants where name='KS-P isolated test';
  select id into v_case from ksi_private.ks_p_cases
  where tenant_id=v_tenant and title='Persistence smoke test';
  select key_fingerprint into v_fingerprint from ksi_private.ks_p_trusted_signer_keys
  where tenant_id=v_tenant and status='active' order by created_at limit 1;
  if v_tenant is null or v_case is null or v_fingerprint is null then
    raise exception 'queue smoke test prerequisites are missing';
  end if;

  perform set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
  perform set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal2"}',true);

  v_signature := replace(encode(decode(repeat('aa',64),'hex'),'base64'), E'\n', '');
  v_envelope := jsonb_build_object(
    'id','authz-queue-smoke-001','ownerId','owner-001',
    'purpose','Persistent queue contract validation','targetKind','generated-lab',
    'targetAssetIds',jsonb_build_array('lab-app-queue-001'),
    'excludedAssetIds','[]'::jsonb,
    'allowedTechniques',jsonb_build_array('vulnerability-assessment'),
    'authorizationEvidenceRef','evidence://smoke/queue-authorization',
    'ownerApprovalId','approval-queue-smoke-001',
    'issuedAt',to_char((clock_timestamp()-interval '1 minute') at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'expiresAt',to_char((clock_timestamp()+interval '1 hour') at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'maxDurationSeconds',1800
  );
  v_auth := ksi_api.ks_p_register_authorization(
    v_tenant,v_case,v_envelope,v_fingerprint,v_signature,'smoke-queue-authz-key-0001'
  );
  v_receipt := jsonb_build_object(
    'verifierVersion','ks-p-edge-v1','algorithm','ECDSA-P256-SHA256',
    'keyFingerprint',v_fingerprint,'authorizationId',v_envelope->>'id',
    'tenantId',v_tenant,'caseId',v_case,
    'authorizationSha256',v_auth->>'envelopeSha256',
    'signatureSha256',v_auth->>'signatureSha256','verified',true
  );
  execute 'set local role service_role';
  perform set_config('request.jwt.claims','{"role":"service_role"}',true);
  v_verified := ksi_api.ks_p_mark_authorization_verified(
    v_tenant,(v_auth->>'id')::uuid,v_fingerprint,v_receipt
  );
  execute 'reset role';
  if v_verified->>'verificationStatus'<>'verified' then
    raise exception 'queue authorization was not verified';
  end if;

  perform set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
  perform set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal2"}',true);
  v_job := jsonb_build_object(
    'profile','static-analysis','assetId','lab-app-queue-001',
    'imageDigest','sha256:'||repeat('b',64),
    'resourceLimits',jsonb_build_object(
      'cpuMillicores',500,'memoryMiB',512,'diskMiB',1024,
      'timeoutSeconds',300,'maxAttempts',2
    ),
    'networkPolicy',jsonb_build_object(
      'egress','deny-all','internetAccess',false,'publicDns',false,
      'hostNetwork',false,'allowedDestinations','[]'::jsonb
    )
  );
  v_enqueued := ksi_api.ks_p_enqueue_lab_run(
    v_tenant,v_case,(v_auth->>'id')::uuid,v_job,'smoke-queue-job-key-0001'
  );
  if v_enqueued->>'duplicate'<>'false' or v_enqueued#>>'{job,status}'<>'queued' then
    raise exception 'new lab job was not persisted as queued';
  end if;
  v_replay := ksi_api.ks_p_enqueue_lab_run(
    v_tenant,v_case,(v_auth->>'id')::uuid,v_job,'smoke-queue-job-key-0001'
  );
  if v_replay->>'duplicate'<>'true'
    or v_replay#>>'{job,id}' is distinct from v_enqueued#>>'{job,id}' then
    raise exception 'lab enqueue idempotency failed';
  end if;
  v_run_id := (v_enqueued#>>'{job,id}')::uuid;

  execute 'set local role authenticated';
  begin
    perform ksi_api.ks_p_claim_lab_run('untrusted-client',60);
    raise exception 'authenticated client unexpectedly executed worker claim';
  exception when insufficient_privilege then
    null;
  end;
  execute 'reset role';

  execute 'set local role service_role';
  perform set_config('request.jwt.claims','{"role":"service_role"}',true);
  v_claim := ksi_api.ks_p_claim_lab_run('phantom-worker-01',120);
  if v_claim->>'claimed'<>'true' or v_claim#>>'{job,id}' is distinct from v_run_id::text
    or v_claim#>>'{job,status}'<>'leased'
    or (v_claim#>>'{job,attempts}')::integer<>1 then
    raise exception 'trusted worker did not claim and lease the queued job';
  end if;
  v_heartbeat := ksi_api.ks_p_heartbeat_lab_run(v_run_id,'phantom-worker-01',120);
  if v_heartbeat->>'status'<>'leased' then raise exception 'worker heartbeat did not renew lease'; end if;
  v_transition := ksi_api.ks_p_transition_lab_run(v_run_id,'phantom-worker-01','running',false,false);
  if v_transition->>'status'<>'running' then raise exception 'leased job did not enter running state'; end if;
  execute 'reset role';

  perform set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
  perform set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal2"}',true);
  v_cancel := ksi_api.ks_p_cancel_lab_run(v_tenant,v_run_id);
  if v_cancel->>'status'<>'cancel_requested' then raise exception 'active job cancellation was not requested'; end if;

  execute 'set local role service_role';
  perform set_config('request.jwt.claims','{"role":"service_role"}',true);
  v_transition := ksi_api.ks_p_transition_lab_run(v_run_id,'phantom-worker-01','cleanup_pending',false,false);
  if v_transition->>'status'<>'cleanup_pending' then raise exception 'cancelled job did not enter cleanup'; end if;
  v_transition := ksi_api.ks_p_transition_lab_run(v_run_id,'phantom-worker-01','completed',true,true);
  if v_transition->>'status'<>'completed'
    or v_transition->>'cleanupVerifiedAt' is null
    or v_transition->>'isolationVerifiedAt' is null then
    raise exception 'job completion did not require cleanup and isolation attestations';
  end if;

  execute 'reset role';
  perform set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
  perform set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal2"}',true);
  v_enqueued := ksi_api.ks_p_enqueue_lab_run(
    v_tenant,v_case,(v_auth->>'id')::uuid,v_job,'smoke-queue-job-key-0002'
  );
  v_second_run_id := (v_enqueued#>>'{job,id}')::uuid;
  execute 'set local role service_role';
  perform set_config('request.jwt.claims','{"role":"service_role"}',true);
  v_claim := ksi_api.ks_p_claim_lab_run('phantom-worker-02',30);
  if v_claim->>'claimed'<>'true' or v_claim#>>'{job,id}' is distinct from v_second_run_id::text then
    raise exception 'second lab job was not claimed';
  end if;
  execute 'reset role';
  update ksi_private.ks_p_lab_runs
  set lease_until=clock_timestamp()-interval '1 second'
  where id=v_second_run_id;
  execute 'set local role service_role';
  v_recovery := ksi_api.ks_p_recover_expired_lab_leases(10);
  execute 'reset role';
  if (v_recovery->>'quarantinedCount')::integer<>1
    or (select status from ksi_private.ks_p_lab_runs where id=v_second_run_id)<>'quarantined'
    or (select lease_owner from ksi_private.ks_p_lab_runs where id=v_second_run_id) is not null then
    raise exception 'expired lease was not quarantined safely';
  end if;
  execute 'set local role service_role';
  v_claim := ksi_api.ks_p_claim_lab_run('phantom-worker-03',30);
  if v_claim->>'claimed'<>'false' then
    raise exception 'quarantined job was automatically requeued';
  end if;
  execute 'reset role';
  perform set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
  perform set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal2"}',true);
  v_bundle := ksi_api.ks_p_get_case_bundle(v_tenant,v_case);
  if jsonb_array_length(v_bundle->'labRuns')<>2
    or jsonb_array_length(v_bundle->'labRunEvents')<>9
    or (select count(*) from ksi_private.ks_p_lab_run_events
        where lab_run_id=v_run_id and event_type in ('enqueued','claimed','cancel_requested'))<>3 then
    raise exception 'lab run audit ledger or case bundle is incomplete';
  end if;
  if has_table_privilege('service_role','ksi_private.ks_p_lab_runs','select')
    or has_table_privilege('service_role','ksi_private.ks_p_lab_runs','insert')
    or has_table_privilege('service_role','ksi_private.ks_p_lab_runs','update')
    or has_table_privilege('service_role','ksi_private.ks_p_lab_runs','delete')
    or has_table_privilege('service_role','ksi_private.ks_p_lab_run_events','select')
    or has_table_privilege('service_role','ksi_private.ks_p_lab_run_events','insert')
    or has_table_privilege('service_role','ksi_private.ks_p_lab_run_events','update')
    or has_table_privilege('service_role','ksi_private.ks_p_lab_run_events','delete') then
    raise exception 'service role has direct queue-table privileges outside the RPC boundary';
  end if;
end;
$queue$;

-- Security regression: every exposed RPC must be SECURITY DEFINER with an empty
-- search_path, owned by the migration role, and unreachable by anon/PUBLIC.
do $security$
declare
  v_function record;
  v_count integer := 0;
begin
  for v_function in
    select p.oid, p.proname, p.prosecdef, p.proowner, p.proconfig
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'ksi_api'
  loop
    v_count := v_count + 1;
    if not v_function.prosecdef then
      raise exception 'KS-P RPC % is not SECURITY DEFINER', v_function.proname;
    end if;
    if v_function.proowner <> (select oid from pg_roles where rolname='postgres') then
      raise exception 'KS-P RPC % is not owned by postgres', v_function.proname;
    end if;
    if not coalesce(v_function.proconfig, array[]::text[]) @> array['search_path=""'] then
      raise exception 'KS-P RPC % does not pin an empty search_path', v_function.proname;
    end if;
    if has_function_privilege('anon', v_function.oid, 'execute') then
      raise exception 'anon/PUBLIC can execute KS-P RPC %', v_function.proname;
    end if;
  end loop;
  if v_count <> 18 then
    raise exception 'Expected 18 KS-P RPCs, found %', v_count;
  end if;
end;
$security$;
