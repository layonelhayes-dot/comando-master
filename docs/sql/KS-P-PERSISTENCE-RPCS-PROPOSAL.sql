-- KS-P narrow RPC proposal.
-- DESIGN ONLY. Apply only after generating a CLI migration, local/staging tests,
-- independent security review and explicit deployment approval.
-- Run after KS-P-PERSISTENCE-SCHEMA-PROPOSAL.sql.
--
-- ksi_private remains non-exposed. Only ksi_api is a candidate for PostgREST
-- exposure after review. No direct table grants are given to authenticated.
create schema if not exists ksi_api;
revoke all on schema ksi_api from public, anon, authenticated;
grant usage on schema ksi_api to authenticated, service_role;

-- All ksi_private tables and grants are defined by the companion
-- KS-P-PERSISTENCE-SCHEMA-PROPOSAL.sql. Do not duplicate or alter them here.
create or replace function ksi_api.ks_p_create_tenant(p_name text, p_idempotency_key text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := auth.uid();
  v_tenant ksi_private.ks_p_tenants%rowtype;
begin
  if v_actor is null then raise exception 'authentication_required' using errcode = '42501'; end if;
  if p_name is null or char_length(btrim(p_name)) not between 2 and 120
    or p_idempotency_key is null or p_idempotency_key !~ '^[A-Za-z0-9:_-]{16,128}$' then
    raise exception 'invalid_tenant_request' using errcode = '22023';
  end if;

  insert into ksi_private.ks_p_tenants(name, created_by, idempotency_key)
  values (btrim(p_name), v_actor, p_idempotency_key)
  on conflict (created_by, idempotency_key) do nothing;

  select * into v_tenant from ksi_private.ks_p_tenants
  where created_by = v_actor and idempotency_key = p_idempotency_key for update;
  if v_tenant.name <> btrim(p_name) then
    raise exception 'idempotency_key_reused_with_different_payload' using errcode = '23505';
  end if;

  insert into ksi_private.ks_p_tenant_members(tenant_id, user_id, role, status)
  values (v_tenant.id, v_actor, 'owner', 'active')
  on conflict (tenant_id, user_id) do nothing;

  return jsonb_build_object('id',v_tenant.id,'name',v_tenant.name,'created_by',v_tenant.created_by,
    'status',v_tenant.status,'created_at',v_tenant.created_at);
end;
$function$;

create or replace function ksi_api.ks_p_register_trusted_signer_key(p_tenant_id uuid, p_public_jwk jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := auth.uid();
  v_fingerprint text;
  v_key ksi_private.ks_p_trusted_signer_keys%rowtype;
begin
  if v_actor is null then raise exception 'authentication_required' using errcode = '42501'; end if;
  if coalesce(auth.jwt()->>'aal','') <> 'aal2' then
    raise exception 'step_up_authentication_required' using errcode = '42501';
  end if;
  if p_public_jwk is null or jsonb_typeof(p_public_jwk) <> 'object'
    or jsonb_typeof(p_public_jwk->'kty') is distinct from 'string'
    or p_public_jwk->>'kty' <> 'EC'
    or jsonb_typeof(p_public_jwk->'crv') is distinct from 'string'
    or p_public_jwk->>'crv' <> 'P-256'
    or jsonb_typeof(p_public_jwk->'x') is distinct from 'string'
    or coalesce(p_public_jwk->>'x','') !~ '^[A-Za-z0-9_-]{43}$'
    or jsonb_typeof(p_public_jwk->'y') is distinct from 'string'
    or coalesce(p_public_jwk->>'y','') !~ '^[A-Za-z0-9_-]{43}$'
    or (p_public_jwk ? 'alg' and (jsonb_typeof(p_public_jwk->'alg') is distinct from 'string' or p_public_jwk->>'alg' <> 'ES256'))
    or (p_public_jwk ? 'use' and (jsonb_typeof(p_public_jwk->'use') is distinct from 'string' or p_public_jwk->>'use' <> 'sig'))
    or (p_public_jwk ? 'ext' and (jsonb_typeof(p_public_jwk->'ext') is distinct from 'boolean' or p_public_jwk->>'ext' <> 'true'))
    or (p_public_jwk ? 'key_ops' and (jsonb_typeof(p_public_jwk->'key_ops') is distinct from 'array' or p_public_jwk->'key_ops' <> '["verify"]'::jsonb))
    or (p_public_jwk - array['kty','crv','x','y','alg','use','ext','key_ops']) <> '{}'::jsonb then
    raise exception 'public_ecdsa_p256_jwk_required' using errcode = '22023';
  end if;
  if not exists (
    select 1 from ksi_private.ks_p_tenant_members m
    join ksi_private.ks_p_tenants t on t.id = m.tenant_id
    where m.tenant_id = p_tenant_id and m.user_id = v_actor
      and m.role = 'owner' and m.status = 'active' and t.status = 'active'
  ) then raise exception 'tenant_owner_required' using errcode = '42501'; end if;

  -- Match canonicalPublicJwk() in ks-p-authorization.ts byte-for-byte:
  -- JSON.stringify({ crv: "P-256", kty: "EC", x, y }) with no whitespace.
  -- Coordinates are base64url-only, so this exact concatenation needs no escaping.
  v_fingerprint := encode(extensions.digest(convert_to(
    concat('{"crv":"P-256","kty":"EC","x":"',p_public_jwk->>'x',
      '","y":"',p_public_jwk->>'y','"}'),'UTF8'),'sha256'),'hex');
  insert into ksi_private.ks_p_trusted_signer_keys(tenant_id,key_fingerprint,public_jwk,status,created_by)
  values (p_tenant_id,v_fingerprint,p_public_jwk,'active',v_actor)
  on conflict (tenant_id,key_fingerprint) do nothing;
  select * into v_key from ksi_private.ks_p_trusted_signer_keys
  where tenant_id = p_tenant_id and key_fingerprint = v_fingerprint;
  if v_key.status <> 'active' then raise exception 'signer_key_not_active' using errcode = '42501'; end if;
  return jsonb_build_object('id',v_key.id,'tenant_id',v_key.tenant_id,
    'key_fingerprint',v_key.key_fingerprint,'status',v_key.status,'created_at',v_key.created_at);
end;
$function$;

create or replace function ksi_api.ks_p_get_trusted_signer_key(
  p_tenant_id uuid, p_key_fingerprint text
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := auth.uid();
  v_key ksi_private.ks_p_trusted_signer_keys%rowtype;
begin
  if v_actor is null then raise exception 'authentication_required' using errcode = '42501'; end if;
  if p_key_fingerprint is null or p_key_fingerprint !~ '^[a-f0-9]{64}$' then
    raise exception 'invalid_signer_fingerprint' using errcode = '22023';
  end if;
  if not exists (
    select 1 from ksi_private.ks_p_tenant_members m
    join ksi_private.ks_p_tenants t on t.id = m.tenant_id
    where m.tenant_id=p_tenant_id and m.user_id=v_actor
      and m.status='active' and t.status='active'
  ) then raise exception 'tenant_membership_required' using errcode = '42501'; end if;

  select * into v_key from ksi_private.ks_p_trusted_signer_keys k
  where k.tenant_id=p_tenant_id and k.key_fingerprint=p_key_fingerprint
    and k.status='active' and k.valid_from <= now()
    and (k.valid_until is null or k.valid_until > now());
  if not found then raise exception 'trusted_signer_key_not_found' using errcode = '42501'; end if;
  return jsonb_build_object(
    'tenantId',v_key.tenant_id,'keyFingerprint',v_key.key_fingerprint,
    'publicJwk',v_key.public_jwk,'status',v_key.status
  );
end;
$function$;

create or replace function ksi_api.ks_p_create_case(
  p_tenant_id uuid, p_title text, p_idempotency_key text
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := auth.uid();
  v_case ksi_private.ks_p_cases%rowtype;
begin
  if v_actor is null then raise exception 'authentication_required' using errcode = '42501'; end if;
  if p_title is null or char_length(btrim(p_title)) not between 3 and 180
    or p_idempotency_key is null or p_idempotency_key !~ '^[A-Za-z0-9:_-]{16,128}$' then
    raise exception 'invalid_case_request' using errcode = '22023';
  end if;
  if not exists (
    select 1 from ksi_private.ks_p_tenant_members m
    join ksi_private.ks_p_tenants t on t.id = m.tenant_id
    where m.tenant_id = p_tenant_id and m.user_id = v_actor
      and m.status = 'active' and m.role in ('owner','admin','analyst') and t.status = 'active'
  ) then raise exception 'tenant_membership_required' using errcode = '42501'; end if;

  insert into ksi_private.ks_p_cases(tenant_id,created_by,title,idempotency_key)
  values (p_tenant_id,v_actor,btrim(p_title),p_idempotency_key)
  on conflict (tenant_id,idempotency_key) do nothing;
  select * into v_case from ksi_private.ks_p_cases
  where tenant_id = p_tenant_id and idempotency_key = p_idempotency_key for update;
  if v_case.title <> btrim(p_title) then
    raise exception 'idempotency_key_reused_with_different_payload' using errcode = '23505';
  end if;
  return jsonb_build_object('id',v_case.id,'tenantId',v_case.tenant_id,'createdBy',v_case.created_by,
    'title',v_case.title,'status',v_case.status,'createdAt',v_case.created_at,'updatedAt',v_case.updated_at);
end;
$function$;

create or replace function ksi_api.ks_p_register_authorization(
  p_tenant_id uuid, p_case_id uuid, p_envelope jsonb, p_signer_key_fingerprint text,
  p_signature text, p_idempotency_key text
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := auth.uid();
  v_auth ksi_private.ks_p_authorizations%rowtype;
  v_issued timestamptz;
  v_expires timestamptz;
  v_auth_id text;
  v_signature_sha text;
  v_envelope_sha text;
begin
  if v_actor is null then
    raise exception 'authentication_required' using errcode = '42501';
  end if;
  if not exists (
    select 1 from ksi_private.ks_p_tenant_members m
    join ksi_private.ks_p_tenants t on t.id = m.tenant_id
    where m.tenant_id = p_tenant_id and m.user_id = v_actor
      and m.status = 'active' and m.role in ('owner','admin','analyst')
      and t.status = 'active'
  ) then
    raise exception 'tenant_membership_required' using errcode = '42501';
  end if;
  if not exists (
    select 1 from ksi_private.ks_p_cases c
    where c.id = p_case_id and c.tenant_id = p_tenant_id
  ) then
    raise exception 'case_not_found' using errcode = '42501';
  end if;
  if p_envelope is null or jsonb_typeof(p_envelope) <> 'object'
    or p_signature is null or p_signature !~ '^[A-Za-z0-9+/]{86}==$'
    or octet_length(decode(p_signature,'base64')) <> 64
    or p_idempotency_key is null or p_idempotency_key !~ '^[A-Za-z0-9:_-]{16,128}$'
    or p_signer_key_fingerprint is null or p_signer_key_fingerprint !~ '^[a-f0-9]{64}$' then
    raise exception 'invalid_authorization_request' using errcode = '22023';
  end if;

  v_auth_id := p_envelope->>'id';
  if jsonb_typeof(p_envelope->'targetAssetIds') is distinct from 'array'
    or jsonb_typeof(p_envelope->'excludedAssetIds') is distinct from 'array'
    or jsonb_typeof(p_envelope->'allowedTechniques') is distinct from 'array' then
    raise exception 'invalid_authorization_scope_arrays' using errcode = '22023';
  end if;
  if jsonb_array_length(p_envelope->'targetAssetIds') not between 1 and 100
    or jsonb_array_length(p_envelope->'excludedAssetIds') > 100
    or jsonb_array_length(p_envelope->'allowedTechniques') not between 1 and 30 then
    raise exception 'invalid_authorization_scope_size' using errcode = '22023';
  end if;

  if v_auth_id is null or v_auth_id !~ '^[A-Za-z0-9][A-Za-z0-9._:-]{2,127}$'
    or p_envelope->>'ownerId' is null or p_envelope->>'ownerId' !~ '^[A-Za-z0-9][A-Za-z0-9._:-]{2,127}$'
    or p_envelope->>'purpose' is null or char_length(btrim(p_envelope->>'purpose')) not between 1 and 500
    or p_envelope->>'targetKind' is null or p_envelope->>'targetKind' not in ('generated-lab','client-asset')
    or p_envelope->>'authorizationEvidenceRef' is null
    or p_envelope->>'authorizationEvidenceRef' !~ '^(evidence|vault)://(?!\.?(/|$))(?!.*(/)\.?(/|$))[A-Za-z0-9._:/-]{3,240}$'
    or p_envelope->>'ownerApprovalId' is null or p_envelope->>'ownerApprovalId' !~ '^[A-Za-z0-9][A-Za-z0-9._:-]{2,127}$'
    or p_envelope->>'issuedAt' is null
    or p_envelope->>'issuedAt' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(\.[0-9]{1,3})?(Z|[+-][0-9]{2}:[0-9]{2})$'
    or p_envelope->>'expiresAt' is null
    or p_envelope->>'expiresAt' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(\.[0-9]{1,3})?(Z|[+-][0-9]{2}:[0-9]{2})$'
    or p_envelope->>'maxDurationSeconds' is null
    or p_envelope->>'maxDurationSeconds' !~ '^[0-9]{1,5}$' then
    raise exception 'invalid_authorization_envelope' using errcode = '22023';
  end if;

  v_issued := (p_envelope->>'issuedAt')::timestamptz;
  v_expires := (p_envelope->>'expiresAt')::timestamptz;
  if v_issued is null or v_expires is null or v_expires <= v_issued
    or v_issued > now() or v_expires <= now()
    or (p_envelope->>'maxDurationSeconds')::integer not between 1 and 86400 then
    raise exception 'invalid_authorization_validity' using errcode = '22023';
  end if;

  if exists (
    select 1 from jsonb_array_elements_text(p_envelope->'targetAssetIds') as target(value)
    where target.value !~ '^[A-Za-z0-9][A-Za-z0-9._:-]{2,127}$'
  ) or exists (
    select 1 from jsonb_array_elements_text(p_envelope->'excludedAssetIds') as excluded(value)
    where excluded.value !~ '^[A-Za-z0-9][A-Za-z0-9._:-]{2,127}$'
  ) or exists (
    select 1 from jsonb_array_elements_text(p_envelope->'allowedTechniques') as technique(value)
    where technique.value not in ('asset-inventory','configuration-review','vulnerability-assessment',
      'web-security-review','api-security-review','mobile-security-review','network-security-review',
      'detection-validation','incident-tabletop')
  ) then
    raise exception 'invalid_authorization_scope_values' using errcode = '22023';
  end if;

  if (
    select count(*) from jsonb_array_elements_text(p_envelope->'targetAssetIds')
  ) <> (
    select count(distinct value) from jsonb_array_elements_text(p_envelope->'targetAssetIds')
  ) or (
    select count(*) from jsonb_array_elements_text(p_envelope->'excludedAssetIds')
  ) <> (
    select count(distinct value) from jsonb_array_elements_text(p_envelope->'excludedAssetIds')
  ) or (
    select count(*) from jsonb_array_elements_text(p_envelope->'allowedTechniques')
  ) <> (
    select count(distinct value) from jsonb_array_elements_text(p_envelope->'allowedTechniques')
  ) or exists (
    select 1
    from jsonb_array_elements_text(p_envelope->'targetAssetIds') as target(value)
    join jsonb_array_elements_text(p_envelope->'excludedAssetIds') as excluded(value)
      on target.value = excluded.value
  ) then
    raise exception 'invalid_authorization_scope_values' using errcode = '22023';
  end if;

  if not exists (
    select 1 from ksi_private.ks_p_trusted_signer_keys k
    where k.tenant_id=p_tenant_id and k.key_fingerprint=p_signer_key_fingerprint
      and k.status='active' and k.valid_from <= now()
      and (k.valid_until is null or k.valid_until > now())
  ) then
    raise exception 'trusted_signer_key_not_found' using errcode = '42501';
  end if;

  v_signature_sha := encode(extensions.digest(convert_to(p_signature,'UTF8'),'sha256'),'hex');
  v_envelope_sha := encode(extensions.digest(convert_to(p_envelope::text,'UTF8'),'sha256'),'hex');

  insert into ksi_private.ks_p_authorizations(
    tenant_id,case_id,authorization_id,envelope,signer_key_fingerprint,signature,
    signature_sha256,envelope_sha256,issued_at,expires_at,verification_status,created_by,idempotency_key
  ) values (
    p_tenant_id,p_case_id,v_auth_id,p_envelope,p_signer_key_fingerprint,p_signature,
    v_signature_sha,v_envelope_sha,v_issued,v_expires,'pending',v_actor,p_idempotency_key
  ) on conflict (tenant_id,idempotency_key) do nothing;

  select * into v_auth from ksi_private.ks_p_authorizations
  where tenant_id=p_tenant_id and idempotency_key=p_idempotency_key;
  if v_auth.case_id <> p_case_id or v_auth.envelope <> p_envelope
    or v_auth.signature <> p_signature
    or v_auth.signer_key_fingerprint <> p_signer_key_fingerprint
    or v_auth.signature_sha256 <> v_signature_sha
    or v_auth.envelope_sha256 <> v_envelope_sha then
    raise exception 'idempotency_key_reused_with_different_payload' using errcode = '23505';
  end if;

  -- ECDSA is verified by the trusted Edge Function, never by this SQL function.
  -- New records remain pending until the service-role-only receipt RPC finalizes them.
  return jsonb_build_object(
    'id',v_auth.id,'caseId',v_auth.case_id,'tenantId',v_auth.tenant_id,
    'envelope',v_auth.envelope,'signerKeyFingerprint',v_auth.signer_key_fingerprint,
    'envelopeSha256',v_auth.envelope_sha256,'signatureSha256',v_auth.signature_sha256,
    'issuedAt',v_auth.issued_at,'expiresAt',v_auth.expires_at,'revokedAt',v_auth.revoked_at,
    'verificationStatus',v_auth.verification_status
  );
end;
$function$;

create or replace function ksi_api.ks_p_append_evidence_event(
  p_tenant_id uuid, p_case_id uuid, p_event jsonb, p_idempotency_key text
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := auth.uid();
  v_case ksi_private.ks_p_cases%rowtype;
  v_existing ksi_private.ks_p_evidence_events%rowtype;
  v_sequence bigint;
  v_previous_hash text;
  v_event_id text;
  v_action text;
  v_evidence_ref text;
  v_evidence_sha text;
  v_observed_at timestamptz;
  v_recorded_at timestamptz;
  v_payload jsonb;
  v_hash text;
begin
  if v_actor is null then raise exception 'authentication_required' using errcode = '42501'; end if;
  if not exists (
    select 1 from ksi_private.ks_p_tenant_members m
    join ksi_private.ks_p_tenants t on t.id = m.tenant_id
    where m.tenant_id=p_tenant_id and m.user_id=v_actor and m.status='active'
      and m.role in ('owner','admin','analyst') and t.status='active'
  ) then raise exception 'tenant_membership_required' using errcode = '42501'; end if;
  if p_event is null or jsonb_typeof(p_event) <> 'object'
    or p_idempotency_key is null or p_idempotency_key !~ '^[A-Za-z0-9:_-]{16,128}$' then
    raise exception 'invalid_evidence_request' using errcode = '22023';
  end if;

  v_event_id := p_event->>'eventId';
  v_action := p_event->>'action';
  v_evidence_ref := p_event->>'evidenceRef';
  v_evidence_sha := p_event->>'evidenceSha256';
  v_observed_at := (p_event->>'recordedAt')::timestamptz;
  if v_event_id is null or v_event_id !~ '^[A-Za-z0-9][A-Za-z0-9._:-]{2,127}$'
    or v_action is null or v_action not in ('collected','hashed','transferred','analyzed','exported','sealed','accessed')
    or v_evidence_ref is null
    or v_evidence_ref !~ '^(evidence|vault)://(?!\.?(/|$))(?!.*(/)\.?(/|$))[A-Za-z0-9._:/-]{3,240}$'
    or v_evidence_sha is null or v_evidence_sha !~ '^[a-f0-9]{64}$'
    or p_event->>'recordedAt' is null
    or p_event->>'recordedAt' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(\.[0-9]{1,3})?(Z|[+-][0-9]{2}:[0-9]{2})$'
    or v_observed_at is null then
    raise exception 'invalid_evidence_event' using errcode = '22023';
  end if;

  select * into v_case from ksi_private.ks_p_cases
  where id=p_case_id and tenant_id=p_tenant_id for update;
  if not found then raise exception 'case_not_found' using errcode = '42501'; end if;

  select * into v_existing from ksi_private.ks_p_evidence_events
  where tenant_id=p_tenant_id and idempotency_key=p_idempotency_key;
  if found then
    if v_existing.case_id <> p_case_id or v_existing.event_id <> v_event_id
      or v_existing.actor_id <> v_actor
      or v_existing.action <> v_action or v_existing.evidence_ref <> v_evidence_ref
      or v_existing.evidence_sha256 <> v_evidence_sha
      or v_existing.observed_at <> v_observed_at then
      raise exception 'idempotency_key_reused_with_different_payload' using errcode = '23505';
    end if;
    return jsonb_build_object('sequence',v_existing.sequence,'event_hash',v_existing.event_hash,'duplicate',true);
  end if;

  select coalesce(max(sequence),0)+1 into v_sequence
  from ksi_private.ks_p_evidence_events where case_id=p_case_id;
  select event_hash into v_previous_hash from ksi_private.ks_p_evidence_events
  where case_id=p_case_id order by sequence desc limit 1;

  v_recorded_at := clock_timestamp();
  v_payload := jsonb_build_object(
    'version',1,'tenantId',p_tenant_id,'caseId',p_case_id,'sequence',v_sequence,
    'eventId',v_event_id,'actorId',v_actor,'action',v_action,'evidenceRef',v_evidence_ref,
    'evidenceSha256',v_evidence_sha,'observedAt',v_observed_at,
    'recordedAt',v_recorded_at,'previousEventHash',v_previous_hash
  );
  v_hash := encode(extensions.digest(convert_to(v_payload::text,'UTF8'),'sha256'),'hex');

  insert into ksi_private.ks_p_evidence_events(
    tenant_id,case_id,sequence,event_id,actor_id,action,evidence_ref,evidence_sha256,
    recorded_at,previous_event_hash,event_hash,idempotency_key,observed_at,payload_sha256
  ) values (
    p_tenant_id,p_case_id,v_sequence,v_event_id,v_actor,v_action,v_evidence_ref,v_evidence_sha,
    v_recorded_at,v_previous_hash,v_hash,p_idempotency_key,v_observed_at,v_hash
  );

  return jsonb_build_object('sequence',v_sequence,'event_hash',v_hash,'duplicate',false);
end;
$function$;

create or replace function ksi_api.ks_p_append_detection_event(
  p_tenant_id uuid, p_case_id uuid, p_authorization_row_id uuid,
  p_event jsonb, p_idempotency_key text
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := auth.uid();
  v_auth ksi_private.ks_p_authorizations%rowtype;
  v_event ksi_private.ks_p_detection_events%rowtype;
  v_asset_id text;
  v_digest text;
  v_confidence numeric;
  v_detected_at timestamptz;
  v_inserted integer := 0;
begin
  if v_actor is null then
    raise exception 'authentication_required' using errcode = '42501';
  end if;
  if not exists (
    select 1 from ksi_private.ks_p_tenant_members m
    join ksi_private.ks_p_tenants t on t.id=m.tenant_id
    where m.tenant_id=p_tenant_id and m.user_id=v_actor
      and m.status='active' and m.role in ('owner','admin','analyst')
      and t.status='active'
  ) then
    raise exception 'tenant_membership_required' using errcode = '42501';
  end if;
  if not exists (
    select 1 from ksi_private.ks_p_cases c
    where c.id=p_case_id and c.tenant_id=p_tenant_id
  ) then
    raise exception 'case_not_found' using errcode = '42501';
  end if;
  if p_event is null or jsonb_typeof(p_event) <> 'object'
    or (p_event - array['ruleId','ruleVersion','assetId','severity','confidence','detectedAt']) <> '{}'::jsonb
    or jsonb_typeof(p_event->'confidence') is distinct from 'number'
    or coalesce(p_event->>'ruleId','') !~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$'
    or coalesce(p_event->>'ruleVersion','') !~ '^[A-Za-z0-9][A-Za-z0-9._+-]{0,63}$'
    or coalesce(p_event->>'assetId','') !~ '^[A-Za-z0-9][A-Za-z0-9._:-]{2,127}$'
    or coalesce(p_event->>'severity','') not in ('critical','high','medium','low','informational')
    or coalesce(p_event->>'detectedAt','') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(\.[0-9]{1,3})?(Z|[+-][0-9]{2}:[0-9]{2})$'
    or p_idempotency_key is null or p_idempotency_key !~ '^[A-Za-z0-9:_-]{16,128}$' then
    raise exception 'invalid_detection_event' using errcode = '22023';
  end if;

  v_asset_id := p_event->>'assetId';
  v_confidence := (p_event->>'confidence')::numeric;
  v_detected_at := (p_event->>'detectedAt')::timestamptz;
  if v_confidence not between 0 and 1 then
    raise exception 'invalid_detection_confidence' using errcode = '22023';
  end if;

  select * into v_auth
  from ksi_private.ks_p_authorizations a
  where a.id=p_authorization_row_id and a.tenant_id=p_tenant_id
    and a.case_id=p_case_id and a.verification_status='verified'
    and a.revoked_at is null and a.issued_at <= clock_timestamp()
    and a.expires_at > clock_timestamp()
  for share;
  if not found
    or not exists (
      select 1 from jsonb_array_elements_text(v_auth.envelope->'targetAssetIds') as target(value)
      where target.value=v_asset_id
    )
    or exists (
      select 1 from jsonb_array_elements_text(v_auth.envelope->'excludedAssetIds') as excluded(value)
      where excluded.value=v_asset_id
    ) then
    raise exception 'active_verified_authorization_required' using errcode = '42501';
  end if;

  v_digest := encode(extensions.digest(convert_to(p_event::text,'UTF8'),'sha256'),'hex');
  insert into ksi_private.ks_p_detection_events(
    tenant_id,case_id,authorization_id,asset_id,rule_id,rule_version,
    signal_digest,severity,confidence,detected_at,created_by,idempotency_key
  ) values (
    p_tenant_id,p_case_id,p_authorization_row_id,v_asset_id,p_event->>'ruleId',
    p_event->>'ruleVersion',v_digest,p_event->>'severity',v_confidence,
    v_detected_at,v_actor,p_idempotency_key
  ) on conflict (tenant_id,idempotency_key) do nothing;
  get diagnostics v_inserted = row_count;

  select * into v_event from ksi_private.ks_p_detection_events
  where tenant_id=p_tenant_id and idempotency_key=p_idempotency_key;
  if v_event.case_id <> p_case_id or v_event.authorization_id <> p_authorization_row_id
    or v_event.asset_id <> v_asset_id or v_event.rule_id <> p_event->>'ruleId'
    or v_event.rule_version <> p_event->>'ruleVersion'
    or v_event.signal_digest <> v_digest or v_event.severity <> p_event->>'severity'
    or v_event.confidence <> v_confidence or v_event.detected_at <> v_detected_at
    or v_event.created_by <> v_actor then
    raise exception 'idempotency_key_reused_with_different_payload' using errcode = '23505';
  end if;

  return jsonb_build_object(
    'id',v_event.id,'tenantId',v_event.tenant_id,'caseId',v_event.case_id,
    'authorizationRowId',v_event.authorization_id,'assetId',v_event.asset_id,
    'ruleId',v_event.rule_id,'ruleVersion',v_event.rule_version,
    'signalDigest',v_event.signal_digest,'severity',v_event.severity,
    'confidence',v_event.confidence,'detectedAt',v_event.detected_at,
    'duplicate',v_inserted=0
  );
end;
$function$;

create or replace function ksi_api.ks_p_get_case_bundle(p_tenant_id uuid, p_case_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := auth.uid();
  v_case ksi_private.ks_p_cases%rowtype;
begin
  if v_actor is null then raise exception 'authentication_required' using errcode = '42501'; end if;
  if not exists (
    select 1 from ksi_private.ks_p_tenant_members m
    join ksi_private.ks_p_tenants t on t.id = m.tenant_id
    where m.tenant_id=p_tenant_id and m.user_id=v_actor and m.status='active'
      and t.status='active'
  ) then raise exception 'tenant_membership_required' using errcode = '42501'; end if;
  select * into v_case from ksi_private.ks_p_cases where id=p_case_id and tenant_id=p_tenant_id;
  if not found then raise exception 'case_not_found' using errcode = '42501'; end if;

  return jsonb_build_object(
    'case',jsonb_build_object('id',v_case.id,'tenantId',v_case.tenant_id,'createdBy',v_case.created_by,
      'title',v_case.title,'status',v_case.status,'createdAt',v_case.created_at,'updatedAt',v_case.updated_at),
    'authorizations',coalesce((select jsonb_agg(jsonb_build_object(
      'id',a.id,'authorizationId',a.authorization_id,'envelope',a.envelope,
      'verificationStatus',a.verification_status,'issuedAt',a.issued_at,'expiresAt',a.expires_at,
      'revokedAt',a.revoked_at) order by a.created_at)
      from ksi_private.ks_p_authorizations a where a.case_id=p_case_id and a.tenant_id=p_tenant_id),'[]'::jsonb),
    'evidenceEvents',coalesce((select jsonb_agg(jsonb_build_object(
      'sequence',e.sequence,'eventId',e.event_id,'actorId',e.actor_id,'action',e.action,
      'evidenceRef',e.evidence_ref,'evidenceSha256',e.evidence_sha256,'observedAt',e.observed_at,
      'recordedAt',e.recorded_at,'previousEventHash',e.previous_event_hash,'eventHash',e.event_hash)
      order by e.sequence)
      from ksi_private.ks_p_evidence_events e where e.case_id=p_case_id and e.tenant_id=p_tenant_id),'[]'::jsonb),
    'responseApprovals',coalesce((select jsonb_agg(jsonb_build_object(
      'id',r.id,'actionDigest',r.action_digest,'decision',r.decision,
      'scopeSnapshot',r.scope_snapshot,'requestedBy',r.requested_by,'decidedBy',r.decided_by,
      'expiresAt',r.expires_at,'createdAt',r.created_at,'decidedAt',r.decided_at)
      order by r.created_at)
      from ksi_private.ks_p_response_approvals r
      where r.case_id=p_case_id and r.tenant_id=p_tenant_id),'[]'::jsonb),
    'detectionEvents',coalesce((select jsonb_agg(jsonb_build_object(
      'id',d.id,'authorizationRowId',d.authorization_id,'assetId',d.asset_id,
      'ruleId',d.rule_id,'ruleVersion',d.rule_version,'signalDigest',d.signal_digest,
      'severity',d.severity,'confidence',d.confidence,'detectedAt',d.detected_at,
      'createdBy',d.created_by,'createdAt',d.created_at)
      order by d.detected_at)
      from ksi_private.ks_p_detection_events d
      where d.case_id=p_case_id and d.tenant_id=p_tenant_id),'[]'::jsonb),
    'labRuns',coalesce((select jsonb_agg(jsonb_build_object(
      'id',r.id,'authorizationRowId',r.authorization_id,'requestedBy',r.requested_by,
      'profile',r.profile,'assetId',r.asset_id,'imageDigest',r.image_digest,
      'status',r.status,'attempts',r.attempts,'maxAttempts',r.max_attempts,
      'leaseUntil',r.lease_until,'createdAt',r.created_at,'updatedAt',r.updated_at,
      'cleanupVerifiedAt',r.cleanup_verified_at,'isolationVerifiedAt',r.isolation_verified_at)
      order by r.created_at)
      from ksi_private.ks_p_lab_runs r
      where r.case_id=p_case_id and r.tenant_id=p_tenant_id),'[]'::jsonb),
    'labRunEvents',coalesce((select jsonb_agg(jsonb_build_object(
      'id',e.id,'labRunId',e.lab_run_id,'actorId',e.actor_id,'actorKind',e.actor_kind,
      'eventType',e.event_type,'fromStatus',e.from_status,'toStatus',e.to_status,
      'details',e.details,'createdAt',e.created_at)
      order by e.created_at,e.id)
      from ksi_private.ks_p_lab_run_events e
      where e.case_id=p_case_id and e.tenant_id=p_tenant_id),'[]'::jsonb)
  );
end;
$function$;

create or replace function ksi_api.ks_p_mark_authorization_verified(
  p_tenant_id uuid, p_authorization_row_id uuid, p_signer_key_fingerprint text,
  p_verification_receipt jsonb
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_auth ksi_private.ks_p_authorizations%rowtype;
  v_now timestamptz := clock_timestamp();
  v_signature_sha text;
begin
  -- Only the trusted server-side ECDSA verifier may call this RPC.
  if p_verification_receipt is null or jsonb_typeof(p_verification_receipt) <> 'object'
    or p_verification_receipt->>'verifierVersion' is distinct from 'ks-p-edge-v1'
    or p_verification_receipt->>'algorithm' is distinct from 'ECDSA-P256-SHA256'
    or p_verification_receipt->>'keyFingerprint' is distinct from p_signer_key_fingerprint
    or p_verification_receipt->>'authorizationSha256' is null
    or p_verification_receipt->>'authorizationSha256' !~ '^[a-f0-9]{64}$'
    or p_verification_receipt->>'signatureSha256' is null
    or p_verification_receipt->>'signatureSha256' !~ '^[a-f0-9]{64}$'
    or jsonb_typeof(p_verification_receipt->'verified') is distinct from 'boolean'
    or p_verification_receipt->>'verified' <> 'true' then
    raise exception 'invalid_verification_receipt' using errcode = '22023';
  end if;

  select * into v_auth from ksi_private.ks_p_authorizations a
  where a.id=p_authorization_row_id and a.tenant_id=p_tenant_id
  for update;
  if not found or v_auth.verification_status <> 'pending' then
    raise exception 'authorization_not_pending' using errcode = '42501';
  end if;
  if v_auth.signer_key_fingerprint <> p_signer_key_fingerprint
    or p_verification_receipt->>'authorizationSha256' is distinct from v_auth.envelope_sha256
    or p_verification_receipt->>'authorizationId' is distinct from v_auth.authorization_id
    or p_verification_receipt->>'tenantId' is distinct from p_tenant_id::text
    or p_verification_receipt->>'caseId' is distinct from v_auth.case_id::text then
    raise exception 'authorization_verification_binding_mismatch' using errcode = '42501';
  end if;
  if v_auth.issued_at > v_now or v_auth.expires_at <= v_now or v_auth.revoked_at is not null then
    raise exception 'authorization_expired_or_revoked' using errcode = '42501';
  end if;
  if not exists (
    select 1 from ksi_private.ks_p_tenants t
    join ksi_private.ks_p_trusted_signer_keys k on k.tenant_id=t.id
    where t.id=p_tenant_id and t.status='active'
      and k.key_fingerprint=p_signer_key_fingerprint and k.status='active'
      and k.valid_from <= v_now and (k.valid_until is null or k.valid_until > v_now)
  ) then raise exception 'trusted_signer_key_not_active' using errcode = '42501'; end if;

  v_signature_sha := encode(extensions.digest(convert_to(v_auth.signature,'UTF8'),'sha256'),'hex');
  if v_signature_sha <> p_verification_receipt->>'signatureSha256' then
    raise exception 'verification_receipt_signature_mismatch' using errcode = '42501';
  end if;

  update ksi_private.ks_p_authorizations
  set verification_status='verified', verified_at=v_now,
      verification_receipt=p_verification_receipt
  where id=v_auth.id and tenant_id=p_tenant_id and verification_status='pending';
  return jsonb_build_object('id',v_auth.id,'tenantId',p_tenant_id,
    'verificationStatus','verified','verifiedAt',v_now);
end;
$function$;

create or replace function ksi_api.ks_p_request_response_approval(
  p_tenant_id uuid, p_case_id uuid, p_scope_snapshot jsonb,
  p_expires_at timestamptz, p_idempotency_key text
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := auth.uid();
  v_digest text;
  v_approval ksi_private.ks_p_response_approvals%rowtype;
begin
  if v_actor is null then
    raise exception 'authentication_required' using errcode = '42501';
  end if;
  if not exists (
    select 1 from ksi_private.ks_p_tenant_members m
    join ksi_private.ks_p_tenants t on t.id=m.tenant_id
    where m.tenant_id=p_tenant_id and m.user_id=v_actor
      and m.status='active' and m.role in ('owner','admin','analyst')
      and t.status='active'
  ) then
    raise exception 'tenant_membership_required' using errcode = '42501';
  end if;
  if not exists (
    select 1 from ksi_private.ks_p_cases c
    where c.id=p_case_id and c.tenant_id=p_tenant_id
  ) then
    raise exception 'case_not_found' using errcode = '42501';
  end if;
  if p_scope_snapshot is null or jsonb_typeof(p_scope_snapshot) <> 'object'
    or octet_length(convert_to(p_scope_snapshot::text,'UTF8')) > 8192
    or coalesce(p_scope_snapshot->>'operation','') !~ '^[A-Za-z0-9][A-Za-z0-9._:-]{2,127}$'
    or coalesce(p_scope_snapshot->>'assetId','') !~ '^[A-Za-z0-9][A-Za-z0-9._:-]{2,127}$'
    or coalesce(p_scope_snapshot->>'authorizationId','') !~ '^[A-Za-z0-9][A-Za-z0-9._:-]{2,127}$'
    or p_expires_at is null or p_expires_at <= clock_timestamp()
    or p_expires_at > clock_timestamp() + interval '1 hour'
    or p_idempotency_key is null or p_idempotency_key !~ '^[A-Za-z0-9:_-]{16,128}$' then
    raise exception 'invalid_response_approval_request' using errcode = '22023';
  end if;

  if not exists (
    select 1
    from ksi_private.ks_p_authorizations a
    where a.tenant_id=p_tenant_id and a.case_id=p_case_id
      and a.authorization_id=p_scope_snapshot->>'authorizationId'
      and a.verification_status='verified'
      and a.revoked_at is null
      and a.issued_at <= clock_timestamp()
      and a.expires_at > clock_timestamp()
      and exists (
        select 1 from jsonb_array_elements_text(a.envelope->'targetAssetIds') as target(value)
        where target.value=p_scope_snapshot->>'assetId'
      )
      and not exists (
        select 1 from jsonb_array_elements_text(a.envelope->'excludedAssetIds') as excluded(value)
        where excluded.value=p_scope_snapshot->>'assetId'
      )
  ) then
    raise exception 'active_verified_authorization_required' using errcode = '42501';
  end if;

  v_digest := encode(extensions.digest(convert_to(p_scope_snapshot::text,'UTF8'),'sha256'),'hex');
  insert into ksi_private.ks_p_response_approvals(
    tenant_id,case_id,action_digest,requested_by,decision,scope_snapshot,
    expires_at,idempotency_key
  ) values (
    p_tenant_id,p_case_id,v_digest,v_actor,'pending',p_scope_snapshot,
    p_expires_at,p_idempotency_key
  ) on conflict (tenant_id,idempotency_key) do nothing;

  select * into v_approval from ksi_private.ks_p_response_approvals
  where tenant_id=p_tenant_id and idempotency_key=p_idempotency_key for update;
  if v_approval.case_id <> p_case_id or v_approval.action_digest <> v_digest
    or v_approval.scope_snapshot <> p_scope_snapshot
    or v_approval.requested_by <> v_actor
    or v_approval.expires_at <> p_expires_at then
    raise exception 'idempotency_key_reused_with_different_payload' using errcode = '23505';
  end if;

  return jsonb_build_object(
    'id',v_approval.id,'tenantId',v_approval.tenant_id,'caseId',v_approval.case_id,
    'actionDigest',v_approval.action_digest,'decision',v_approval.decision,
    'scopeSnapshot',v_approval.scope_snapshot,'requestedBy',v_approval.requested_by,
    'expiresAt',v_approval.expires_at
  );
end;
$function$;

create or replace function ksi_api.ks_p_decide_response_approval(
  p_tenant_id uuid, p_approval_id uuid, p_decision text
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := auth.uid();
  v_approval ksi_private.ks_p_response_approvals%rowtype;
  v_now timestamptz := clock_timestamp();
begin
  if v_actor is null then
    raise exception 'authentication_required' using errcode = '42501';
  end if;
  if p_decision is null or p_decision not in ('approved','rejected') then
    raise exception 'invalid_approval_decision' using errcode = '22023';
  end if;
  if not exists (
    select 1 from ksi_private.ks_p_tenant_members m
    join ksi_private.ks_p_tenants t on t.id=m.tenant_id
    where m.tenant_id=p_tenant_id and m.user_id=v_actor
      and m.status='active' and m.role in ('owner','admin','approver')
      and t.status='active'
  ) then
    raise exception 'approval_role_required' using errcode = '42501';
  end if;
  select * into v_approval from ksi_private.ks_p_response_approvals a
  where a.id=p_approval_id and a.tenant_id=p_tenant_id for update;
  if not found or v_approval.decision <> 'pending' then
    raise exception 'approval_not_pending' using errcode = '42501';
  end if;
  if v_approval.expires_at <= v_now then
    raise exception 'approval_expired' using errcode = '42501';
  end if;
  if v_approval.requested_by = v_actor then
    raise exception 'separation_of_duties_violation' using errcode = '42501';
  end if;

  update ksi_private.ks_p_response_approvals
  set decision=p_decision, decided_by=v_actor, decided_at=v_now
  where id=v_approval.id and tenant_id=p_tenant_id and decision='pending';
  return jsonb_build_object(
    'id',v_approval.id,'tenantId',p_tenant_id,'decision',p_decision,
    'decidedBy',v_actor,'decidedAt',v_now,'actionDigest',v_approval.action_digest
  );
end;
$function$;

create or replace function ksi_api.ks_p_expire_response_approvals(
  p_tenant_id uuid, p_limit integer default 100
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_count integer := 0;
begin
  if p_limit is null or p_limit not between 1 and 500 then
    raise exception 'invalid_expiry_batch_limit' using errcode = '22023';
  end if;
  with expired_rows as (
    select id
    from ksi_private.ks_p_response_approvals
    where tenant_id=p_tenant_id and decision='pending'
      and expires_at <= clock_timestamp()
    order by expires_at
    limit p_limit
    for update skip locked
  )
  update ksi_private.ks_p_response_approvals a
  set decision='expired', decided_at=clock_timestamp()
  from expired_rows e
  where a.id=e.id and a.decision='pending';
  get diagnostics v_count = row_count;
  return jsonb_build_object('expiredCount',v_count);
end;
$function$;

revoke all on function ksi_api.ks_p_get_trusted_signer_key(uuid,text) from public, anon;
revoke all on function ksi_api.ks_p_mark_authorization_verified(uuid,uuid,text,jsonb) from public, anon, authenticated;
revoke all on function ksi_api.ks_p_append_detection_event(uuid,uuid,uuid,jsonb,text) from public, anon;
revoke all on function ksi_api.ks_p_expire_response_approvals(uuid,integer) from public, anon, authenticated;
grant execute on function ksi_api.ks_p_get_trusted_signer_key(uuid,text) to authenticated;
grant execute on function ksi_api.ks_p_mark_authorization_verified(uuid,uuid,text,jsonb) to service_role;
grant execute on function ksi_api.ks_p_expire_response_approvals(uuid,integer) to service_role;

revoke all on function ksi_api.ks_p_create_tenant(text,text) from public, anon;
revoke all on function ksi_api.ks_p_register_trusted_signer_key(uuid,jsonb) from public, anon;
revoke all on function ksi_api.ks_p_create_case(uuid,text,text) from public, anon;
revoke all on function ksi_api.ks_p_register_authorization(uuid,uuid,jsonb,text,text,text) from public, anon;
revoke all on function ksi_api.ks_p_append_evidence_event(uuid,uuid,jsonb,text) from public, anon;
revoke all on function ksi_api.ks_p_get_case_bundle(uuid,uuid) from public, anon;
revoke all on function ksi_api.ks_p_request_response_approval(uuid,uuid,jsonb,timestamptz,text) from public, anon;
revoke all on function ksi_api.ks_p_decide_response_approval(uuid,uuid,text) from public, anon;
grant execute on function ksi_api.ks_p_create_tenant(text,text) to authenticated;
grant execute on function ksi_api.ks_p_register_trusted_signer_key(uuid,jsonb) to authenticated;
grant execute on function ksi_api.ks_p_create_case(uuid,text,text) to authenticated;
grant execute on function ksi_api.ks_p_register_authorization(uuid,uuid,jsonb,text,text,text) to authenticated;
grant execute on function ksi_api.ks_p_append_evidence_event(uuid,uuid,jsonb,text) to authenticated;
grant execute on function ksi_api.ks_p_get_case_bundle(uuid,uuid) to authenticated;
grant execute on function ksi_api.ks_p_append_detection_event(uuid,uuid,uuid,jsonb,text) to authenticated;
grant execute on function ksi_api.ks_p_request_response_approval(uuid,uuid,jsonb,timestamptz,text) to authenticated;
grant execute on function ksi_api.ks_p_decide_response_approval(uuid,uuid,text) to authenticated;

-- Security-definer review checklist:
-- * Migration owner must be postgres; verify every function owner after creation.
-- * auth.uid()/auth.jwt() must reflect the caller's verified PostgREST JWT.
-- * Do not expose ksi_api until function owner, grants, schema list and tests pass.
-- * Authorization status remains pending until the trusted Edge Function verifier
--   validates ECDSA and the service-role-only finalization RPC records its receipt.
-- * Database JSONB-text hashing is distinct from the in-memory KS-P evidence chain.
-- * Add pgTAP coverage for tenant isolation, role checks, replay, concurrency,
--   membership revocation, append-only behavior and malformed envelopes.
-- * Expired approval requests may be closed by a trusted system process; approvals
--   and rejections require a different active approver from the requester.


-- Persistent Cyber Range queue RPCs.
-- Queue state is persisted here; these functions do not start containers or execute
-- lab payloads. Only a separately trusted service-role worker may claim or mutate leases.

create or replace function ksi_api.ks_p_enqueue_lab_run(
  p_tenant_id uuid, p_case_id uuid, p_authorization_row_id uuid,
  p_job jsonb, p_idempotency_key text
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := auth.uid();
  v_auth ksi_private.ks_p_authorizations%rowtype;
  v_run ksi_private.ks_p_lab_runs%rowtype;
  v_profile text;
  v_asset text;
  v_image text;
  v_resources jsonb;
  v_network jsonb;
  v_technique text;
  v_inserted integer := 0;
begin
  if v_actor is null then raise exception 'authentication_required' using errcode='42501'; end if;
  if not exists (
    select 1 from ksi_private.ks_p_tenant_members m
    join ksi_private.ks_p_tenants t on t.id=m.tenant_id
    where m.tenant_id=p_tenant_id and m.user_id=v_actor
      and m.status='active' and m.role in ('owner','admin','analyst')
      and t.status='active'
  ) then raise exception 'tenant_membership_required' using errcode='42501'; end if;
  if p_job is null or jsonb_typeof(p_job)<>'object'
    or (p_job - array['profile','assetId','imageDigest','resourceLimits','networkPolicy']) <> '{}'::jsonb
    or p_idempotency_key is null or p_idempotency_key !~ '^[A-Za-z0-9:_-]{16,128}$' then
    raise exception 'invalid_lab_job_request' using errcode='22023';
  end if;

  v_profile := p_job->>'profile';
  v_asset := p_job->>'assetId';
  v_image := p_job->>'imageDigest';
  v_resources := p_job->'resourceLimits';
  v_network := p_job->'networkPolicy';
  if v_profile is null or v_profile not in ('static-analysis','web-app-lab','api-lab','mobile-app-lab','network-lab')
    or coalesce(v_asset,'') !~ '^[A-Za-z0-9][A-Za-z0-9._:-]{2,127}$'
    or coalesce(v_image,'') !~ '^sha256:[a-f0-9]{64}$'
    or v_resources is null or jsonb_typeof(v_resources)<>'object'
    or (v_resources - array['cpuMillicores','memoryMiB','diskMiB','timeoutSeconds','maxAttempts']) <> '{}'::jsonb
    or (select count(*) from jsonb_object_keys(v_resources))<>5
    or jsonb_typeof(v_resources->'cpuMillicores') is distinct from 'number'
    or jsonb_typeof(v_resources->'memoryMiB') is distinct from 'number'
    or jsonb_typeof(v_resources->'diskMiB') is distinct from 'number'
    or jsonb_typeof(v_resources->'timeoutSeconds') is distinct from 'number'
    or jsonb_typeof(v_resources->'maxAttempts') is distinct from 'number'
    or (v_resources->>'cpuMillicores')::numeric not between 100 and 4000
    or (v_resources->>'memoryMiB')::numeric not between 128 and 8192
    or (v_resources->>'diskMiB')::numeric not between 128 and 16384
    or (v_resources->>'timeoutSeconds')::numeric not between 1 and 3600
    or (v_resources->>'maxAttempts')::numeric not between 1 and 3
    or (v_resources->>'cpuMillicores')::numeric <> trunc((v_resources->>'cpuMillicores')::numeric)
    or (v_resources->>'memoryMiB')::numeric <> trunc((v_resources->>'memoryMiB')::numeric)
    or (v_resources->>'diskMiB')::numeric <> trunc((v_resources->>'diskMiB')::numeric)
    or (v_resources->>'timeoutSeconds')::numeric <> trunc((v_resources->>'timeoutSeconds')::numeric)
    or (v_resources->>'maxAttempts')::numeric <> trunc((v_resources->>'maxAttempts')::numeric)
    or v_network is null or jsonb_typeof(v_network)<>'object'
    or (v_network - array['egress','internetAccess','publicDns','hostNetwork','allowedDestinations']) <> '{}'::jsonb
    or (select count(*) from jsonb_object_keys(v_network))<>5
    or v_network->>'egress' is distinct from 'deny-all'
    or v_network->>'internetAccess' is distinct from 'false'
    or v_network->>'publicDns' is distinct from 'false'
    or v_network->>'hostNetwork' is distinct from 'false'
    or jsonb_typeof(v_network->'allowedDestinations')<>'array'
    or jsonb_array_length(v_network->'allowedDestinations')<>0 then
    raise exception 'invalid_lab_job_profile_or_limits' using errcode='22023';
  end if;

  v_technique := case v_profile
    when 'static-analysis' then 'vulnerability-assessment'
    when 'web-app-lab' then 'web-security-review'
    when 'api-lab' then 'api-security-review'
    when 'mobile-app-lab' then 'mobile-security-review'
    when 'network-lab' then 'network-security-review'
  end;
  select * into v_auth from ksi_private.ks_p_authorizations a
  where a.id=p_authorization_row_id and a.tenant_id=p_tenant_id and a.case_id=p_case_id
    and a.verification_status='verified' and a.revoked_at is null
    and a.issued_at<=clock_timestamp() and a.expires_at>clock_timestamp()
  for share;
  if not found
    or v_auth.envelope->>'targetKind'<>'generated-lab'
    or not coalesce(v_auth.envelope->'targetAssetIds' ? v_asset,false)
    or coalesce(v_auth.envelope->'excludedAssetIds' ? v_asset,false)
    or not coalesce(v_auth.envelope->'allowedTechniques' ? v_technique,false)
    or (v_resources->>'timeoutSeconds')::integer > (v_auth.envelope->>'maxDurationSeconds')::integer
    or (v_resources->>'timeoutSeconds')::numeric > extract(epoch from (v_auth.expires_at-clock_timestamp())) then
    raise exception 'active_verified_lab_authorization_required' using errcode='42501';
  end if;

  insert into ksi_private.ks_p_lab_runs(
    tenant_id,case_id,authorization_id,requested_by,profile,asset_id,image_digest,
    network_policy,resource_limits,max_attempts,idempotency_key
  ) values (
    p_tenant_id,p_case_id,p_authorization_row_id,v_actor,v_profile,v_asset,v_image,
    v_network,v_resources,(v_resources->>'maxAttempts')::integer,p_idempotency_key
  ) on conflict (tenant_id,idempotency_key) do nothing;
  get diagnostics v_inserted = row_count;

  select * into v_run from ksi_private.ks_p_lab_runs
  where tenant_id=p_tenant_id and idempotency_key=p_idempotency_key for update;
  if v_run.case_id<>p_case_id or v_run.authorization_id<>p_authorization_row_id
    or v_run.requested_by<>v_actor or v_run.profile<>v_profile
    or v_run.asset_id<>v_asset or v_run.image_digest<>v_image
    or v_run.network_policy<>v_network or v_run.resource_limits<>v_resources then
    raise exception 'idempotency_key_reused_with_different_payload' using errcode='23505';
  end if;
  if v_inserted=1 then
    insert into ksi_private.ks_p_lab_run_events(
      tenant_id,case_id,lab_run_id,actor_id,actor_kind,event_type,from_status,to_status,details
    ) values (
      p_tenant_id,p_case_id,v_run.id,v_actor,'user','enqueued',null,'queued',
      jsonb_build_object('profile',v_profile,'assetId',v_asset,'imageDigest',v_image)
    );
  end if;
  return jsonb_build_object('job',to_jsonb(v_run),'duplicate',v_inserted=0);
end;
$function$;

create or replace function ksi_api.ks_p_claim_lab_run(
  p_worker_id text, p_lease_seconds integer default 120
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_run ksi_private.ks_p_lab_runs%rowtype;
  v_from_status text;
begin
  if coalesce(auth.jwt()->>'role','')<>'service_role' then
    raise exception 'trusted_worker_role_required' using errcode='42501';
  end if;
  if coalesce(p_worker_id,'') !~ '^[A-Za-z0-9][A-Za-z0-9._:-]{2,127}$'
    or p_lease_seconds is null or p_lease_seconds not between 15 and 300 then
    raise exception 'invalid_worker_lease_request' using errcode='22023';
  end if;

  select r.* into v_run
  from ksi_private.ks_p_lab_runs r
  join ksi_private.ks_p_authorizations a
    on a.id=r.authorization_id and a.tenant_id=r.tenant_id and a.case_id=r.case_id
  where r.status in ('queued','retry_wait') and r.attempts<r.max_attempts
    and a.verification_status='verified' and a.revoked_at is null
    and a.issued_at<=clock_timestamp() and a.expires_at>clock_timestamp()
    and r.created_at + make_interval(secs => (r.resource_limits->>'timeoutSeconds')::integer) > clock_timestamp()
  order by r.created_at,r.id
  for update of r skip locked
  limit 1;
  if not found then return jsonb_build_object('claimed',false); end if;
  v_from_status := v_run.status;

  update ksi_private.ks_p_lab_runs
  set status='leased',lease_owner=p_worker_id,
      lease_until=clock_timestamp()+make_interval(secs=>p_lease_seconds),
      attempts=attempts+1,updated_at=clock_timestamp()
  where id=v_run.id
  returning * into v_run;

  insert into ksi_private.ks_p_lab_run_events(
    tenant_id,case_id,lab_run_id,actor_kind,event_type,from_status,to_status,details
  ) values (
    v_run.tenant_id,v_run.case_id,v_run.id,'worker','claimed',v_from_status,'leased',
    jsonb_build_object('workerId',p_worker_id,'attempt',v_run.attempts)
  );
  return jsonb_build_object('claimed',true,'job',to_jsonb(v_run));
end;
$function$;

create or replace function ksi_api.ks_p_heartbeat_lab_run(
  p_run_id uuid, p_worker_id text, p_lease_seconds integer default 120
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_run ksi_private.ks_p_lab_runs%rowtype;
begin
  if coalesce(auth.jwt()->>'role','')<>'service_role' then
    raise exception 'trusted_worker_role_required' using errcode='42501';
  end if;
  if coalesce(p_worker_id,'') !~ '^[A-Za-z0-9][A-Za-z0-9._:-]{2,127}$'
    or p_lease_seconds is null or p_lease_seconds not between 15 and 300 then
    raise exception 'invalid_worker_lease_request' using errcode='22023';
  end if;
  update ksi_private.ks_p_lab_runs r
  set lease_until=clock_timestamp()+make_interval(secs=>p_lease_seconds),
      updated_at=clock_timestamp()
  where r.id=p_run_id and r.lease_owner=p_worker_id
    and status in ('leased','running','cancel_requested','cleanup_pending')
    and lease_until>clock_timestamp()
    and (status='cleanup_pending' or exists (
      select 1 from ksi_private.ks_p_authorizations a
      where a.id=r.authorization_id and a.tenant_id=r.tenant_id and a.case_id=r.case_id
        and a.verification_status='verified' and a.revoked_at is null
        and a.issued_at<=clock_timestamp() and a.expires_at>clock_timestamp()
    ))
  returning * into v_run;
  if not found then raise exception 'active_worker_lease_not_owned_or_authorization_inactive' using errcode='42501'; end if;
  return jsonb_build_object('id',v_run.id,'status',v_run.status,'leaseUntil',v_run.lease_until);
end;
$function$;

create or replace function ksi_api.ks_p_transition_lab_run(
  p_run_id uuid, p_worker_id text, p_next_status text,
  p_cleanup_verified boolean default false, p_isolation_verified boolean default false
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_run ksi_private.ks_p_lab_runs%rowtype;
  v_now timestamptz := clock_timestamp();
  v_from_status text;
begin
  if coalesce(auth.jwt()->>'role','')<>'service_role' then
    raise exception 'trusted_worker_role_required' using errcode='42501';
  end if;
  if coalesce(p_worker_id,'') !~ '^[A-Za-z0-9][A-Za-z0-9._:-]{2,127}$'
    or p_next_status not in ('running','cleanup_pending','completed','retry_wait','failed','cancelled','quarantined') then
    raise exception 'invalid_lab_run_transition' using errcode='22023';
  end if;

  select * into v_run from ksi_private.ks_p_lab_runs
  where id=p_run_id and lease_owner=p_worker_id
    and status in ('leased','running','cancel_requested','cleanup_pending')
    and lease_until>v_now
  for update;
  if not found then raise exception 'active_worker_lease_not_owned' using errcode='42501'; end if;
  v_from_status := v_run.status;

  if not (
    (v_run.status='leased' and p_next_status in ('running','cleanup_pending','quarantined'))
    or (v_run.status='running' and p_next_status in ('cleanup_pending','quarantined'))
    or (v_run.status='cancel_requested' and p_next_status in ('cleanup_pending','quarantined'))
    or (v_run.status='cleanup_pending' and p_next_status in ('completed','retry_wait','failed','cancelled','quarantined'))
  ) then
    raise exception 'lab_run_transition_not_allowed' using errcode='22023';
  end if;

  if p_next_status in ('completed','retry_wait','failed','cancelled') and p_cleanup_verified is not true then
    raise exception 'cleanup_attestation_required' using errcode='42501';
  end if;
  if p_next_status='completed' and p_isolation_verified is not true then
    raise exception 'isolation_attestation_required' using errcode='42501';
  end if;
  if p_next_status='retry_wait' and v_run.attempts>=v_run.max_attempts then
    raise exception 'lab_run_retry_budget_exhausted' using errcode='42501';
  end if;

  update ksi_private.ks_p_lab_runs
  set status=p_next_status,
      cleanup_verified_at=case when p_cleanup_verified then v_now else cleanup_verified_at end,
      isolation_verified_at=case when p_isolation_verified then v_now else isolation_verified_at end,
      lease_owner=case when p_next_status in ('completed','retry_wait','failed','cancelled','quarantined') then null else lease_owner end,
      lease_until=case when p_next_status in ('completed','retry_wait','failed','cancelled','quarantined') then null else lease_until end,
      updated_at=v_now
  where id=v_run.id
  returning * into v_run;

  insert into ksi_private.ks_p_lab_run_events(
    tenant_id,case_id,lab_run_id,actor_kind,event_type,from_status,to_status,details
  ) values (
    v_run.tenant_id,v_run.case_id,v_run.id,'worker',
    case when p_next_status='quarantined' then 'quarantined' else 'transitioned' end,
    v_from_status,p_next_status,
    jsonb_build_object('workerId',p_worker_id,'cleanupAttested',p_cleanup_verified,'isolationAttested',p_isolation_verified)
  );
  return jsonb_build_object('id',v_run.id,'status',v_run.status,
    'cleanupVerifiedAt',v_run.cleanup_verified_at,'isolationVerifiedAt',v_run.isolation_verified_at);
end;
$function$;

create or replace function ksi_api.ks_p_cancel_lab_run(
  p_tenant_id uuid, p_run_id uuid
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := auth.uid();
  v_run ksi_private.ks_p_lab_runs%rowtype;
  v_next text;
begin
  if v_actor is null then raise exception 'authentication_required' using errcode='42501'; end if;
  if not exists (
    select 1 from ksi_private.ks_p_tenant_members m
    join ksi_private.ks_p_tenants t on t.id=m.tenant_id
    where m.tenant_id=p_tenant_id and m.user_id=v_actor
      and m.status='active' and m.role in ('owner','admin','analyst')
      and t.status='active'
  ) then raise exception 'tenant_membership_required' using errcode='42501'; end if;
  select * into v_run from ksi_private.ks_p_lab_runs
  where id=p_run_id and tenant_id=p_tenant_id for update;
  if not found then raise exception 'lab_run_not_found' using errcode='42501'; end if;
  if v_run.status in ('queued','retry_wait') then
    v_next := 'cancelled';
  elsif v_run.status in ('leased','running') then
    v_next := 'cancel_requested';
  elsif v_run.status in ('cancel_requested','cleanup_pending','cancelled') then
    v_next := v_run.status;
  else
    raise exception 'lab_run_not_cancellable' using errcode='42501';
  end if;
  update ksi_private.ks_p_lab_runs set status=v_next,updated_at=clock_timestamp()
  where id=v_run.id;
  if v_next<>v_run.status then
    insert into ksi_private.ks_p_lab_run_events(
      tenant_id,case_id,lab_run_id,actor_id,actor_kind,event_type,from_status,to_status,details
    ) values (
      p_tenant_id,v_run.case_id,v_run.id,v_actor,'user',
      case when v_next='cancelled' then 'cancelled' else 'cancel_requested' end,
      v_run.status,v_next,'{}'::jsonb
    );
  end if;
  return jsonb_build_object('id',v_run.id,'status',v_next);
end;
$function$;

create or replace function ksi_api.ks_p_recover_expired_lab_leases(
  p_limit integer default 100
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_count integer := 0;
begin
  if coalesce(auth.jwt()->>'role','')<>'service_role' then
    raise exception 'trusted_worker_role_required' using errcode='42501';
  end if;
  if p_limit is null or p_limit not between 1 and 500 then
    raise exception 'invalid_recovery_batch_limit' using errcode='22023';
  end if;
  with expired as (
    select id,tenant_id,case_id,status
    from ksi_private.ks_p_lab_runs
    where status in ('leased','running','cancel_requested','cleanup_pending')
      and lease_until<=clock_timestamp()
    order by lease_until
    limit p_limit
    for update skip locked
  ),
  quarantined as (
    update ksi_private.ks_p_lab_runs r
    set status='quarantined',lease_owner=null,lease_until=null,updated_at=clock_timestamp()
    from expired e where r.id=e.id
    returning r.id,r.tenant_id,r.case_id,e.status as previous_status
  )
  insert into ksi_private.ks_p_lab_run_events(
    tenant_id,case_id,lab_run_id,actor_kind,event_type,from_status,to_status,details
  )
  select tenant_id,case_id,id,'system','quarantined',previous_status,'quarantined',
    jsonb_build_object('reason','lease_expired')
  from quarantined;
  get diagnostics v_count=row_count;
  return jsonb_build_object('quarantinedCount',v_count);
end;
$function$;

revoke all on function ksi_api.ks_p_enqueue_lab_run(uuid,uuid,uuid,jsonb,text) from public, anon;
revoke all on function ksi_api.ks_p_claim_lab_run(text,integer) from public, anon, authenticated;
revoke all on function ksi_api.ks_p_heartbeat_lab_run(uuid,text,integer) from public, anon, authenticated;
revoke all on function ksi_api.ks_p_transition_lab_run(uuid,text,text,boolean,boolean) from public, anon, authenticated;
revoke all on function ksi_api.ks_p_cancel_lab_run(uuid,uuid) from public, anon;
revoke all on function ksi_api.ks_p_recover_expired_lab_leases(integer) from public, anon, authenticated;
grant execute on function ksi_api.ks_p_enqueue_lab_run(uuid,uuid,uuid,jsonb,text) to authenticated;
grant execute on function ksi_api.ks_p_claim_lab_run(text,integer) to service_role;
grant execute on function ksi_api.ks_p_heartbeat_lab_run(uuid,text,integer) to service_role;
grant execute on function ksi_api.ks_p_transition_lab_run(uuid,text,text,boolean,boolean) to service_role;
grant execute on function ksi_api.ks_p_cancel_lab_run(uuid,uuid) to authenticated;
grant execute on function ksi_api.ks_p_recover_expired_lab_leases(integer) to service_role;

    or p_lease_seconds is null or p_lease_seconds not between 15 and 300 then
    raise exception 'invalid_worker_lease_request' using errcode='22023';
  end if;

  select r.* into v_run
  from ksi_private.ks_p_lab_runs r
  join ksi_private.ks_p_authorizations a
    on a.id=r.authorization_id and a.tenant_id=r.tenant_id and a.case_id=r.case_id
  where r.status in ('queued','retry_wait') and r.attempts<r.max_attempts
    and a.verification_status='verified' and a.revoked_at is null
    and a.issued_at<=clock_timestamp() and a.expires_at>clock_timestamp()
    and r.created_at + make_interval(secs => (r.resource_limits->>'timeoutSeconds')::integer) > clock_timestamp()
  order by r.created_at,r.id
  for update of r skip locked
  limit 1;
  if not found then return jsonb_build_object('claimed',false); end if;

  update ksi_private.ks_p_lab_runs
  set status='leased',lease_owner=p_worker_id,
      lease_until=clock_timestamp()+make_interval(secs=>p_lease_seconds),
      attempts=attempts+1,updated_at=clock_timestamp()
  where id=v_run.id
  returning * into v_run;
  return jsonb_build_object('claimed',true,'job',to_jsonb(v_run));
end;
$function$;

create or replace function ksi_api.ks_p_heartbeat_lab_run(
  p_run_id uuid, p_worker_id text, p_lease_seconds integer default 120
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_run ksi_private.ks_p_lab_runs%rowtype;
begin
  if coalesce(auth.jwt()->>'role','')<>'service_role' then
    raise exception 'trusted_worker_role_required' using errcode='42501';
  end if;
  if coalesce(p_worker_id,'') !~ '^[A-Za-z0-9][A-Za-z0-9._:-]{2,127}$'
    or p_lease_seconds is null or p_lease_seconds not between 15 and 300 then
    raise exception 'invalid_worker_lease_request' using errcode='22023';
  end if;
  update ksi_private.ks_p_lab_runs r
  set lease_until=clock_timestamp()+make_interval(secs=>p_lease_seconds),
      updated_at=clock_timestamp()
  where r.id=p_run_id and r.lease_owner=p_worker_id
    and status in ('leased','running','cancel_requested','cleanup_pending')
    and lease_until>clock_timestamp()
    and (status='cleanup_pending' or exists (
      select 1 from ksi_private.ks_p_authorizations a
      where a.id=r.authorization_id and a.tenant_id=r.tenant_id and a.case_id=r.case_id
        and a.verification_status='verified' and a.revoked_at is null
        and a.issued_at<=clock_timestamp() and a.expires_at>clock_timestamp()
    ))
  returning * into v_run;
  if not found then raise exception 'active_worker_lease_not_owned_or_authorization_inactive' using errcode='42501'; end if;
  return jsonb_build_object('id',v_run.id,'status',v_run.status,'leaseUntil',v_run.lease_until);
end;
$function$;

create or replace function ksi_api.ks_p_transition_lab_run(
  p_run_id uuid, p_worker_id text, p_next_status text,
  p_cleanup_verified boolean default false, p_isolation_verified boolean default false
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_run ksi_private.ks_p_lab_runs%rowtype;
  v_now timestamptz := clock_timestamp();
begin
  if coalesce(auth.jwt()->>'role','')<>'service_role' then
    raise exception 'trusted_worker_role_required' using errcode='42501';
  end if;
  if coalesce(p_worker_id,'') !~ '^[A-Za-z0-9][A-Za-z0-9._:-]{2,127}$'
    or p_next_status not in ('running','cleanup_pending','completed','retry_wait','failed','cancelled','quarantined') then
    raise exception 'invalid_lab_run_transition' using errcode='22023';
  end if;
  select * into v_run from ksi_private.ks_p_lab_runs
  where id=p_run_id and lease_owner=p_worker_id
    and status in ('leased','running','cancel_requested','cleanup_pending')
    and lease_until>v_now
  for update;
  if not found then raise exception 'active_worker_lease_not_owned' using errcode='42501'; end if;

  if not (
    (v_run.status='leased' and p_next_status in ('running','cleanup_pending','quarantined'))
    or (v_run.status='running' and p_next_status in ('cleanup_pending','quarantined'))
    or (v_run.status='cancel_requested' and p_next_status in ('cleanup_pending','quarantined'))
    or (v_run.status='cleanup_pending' and p_next_status in ('completed','retry_wait','failed','cancelled','quarantined'))
  ) then raise exception 'lab_run_transition_not_allowed' using errcode='22023'; end if;

  if p_next_status in ('completed','retry_wait','failed','cancelled') and p_cleanup_verified is not true then
    raise exception 'cleanup_attestation_required' using errcode='42501';
  end if;
  if p_next_status='completed' and p_isolation_verified is not true then
    raise exception 'isolation_attestation_required' using errcode='42501';
  end if;
  if p_next_status='retry_wait' and v_run.attempts>=v_run.max_attempts then
    raise exception 'lab_run_retry_budget_exhausted' using errcode='42501';
  end if;

  update ksi_private.ks_p_lab_runs
  set status=p_next_status,
      cleanup_verified_at=case when p_cleanup_verified then v_now else cleanup_verified_at end,
      isolation_verified_at=case when p_isolation_verified then v_now else isolation_verified_at end,
      lease_owner=case when p_next_status in ('completed','retry_wait','failed','cancelled','quarantined') then null else lease_owner end,
      lease_until=case when p_next_status in ('completed','retry_wait','failed','cancelled','quarantined') then null else lease_until end,
      updated_at=v_now
  where id=v_run.id
  returning * into v_run;
  return jsonb_build_object('id',v_run.id,'status',v_run.status,
    'cleanupVerifiedAt',v_run.cleanup_verified_at,'isolationVerifiedAt',v_run.isolation_verified_at);
end;
$function$;

create or replace function ksi_api.ks_p_cancel_lab_run(
  p_tenant_id uuid, p_run_id uuid
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := auth.uid();
  v_run ksi_private.ks_p_lab_runs%rowtype;
  v_next text;
begin
  if v_actor is null then raise exception 'authentication_required' using errcode='42501'; end if;
  if not exists (
    select 1 from ksi_private.ks_p_tenant_members m
    join ksi_private.ks_p_tenants t on t.id=m.tenant_id
    where m.tenant_id=p_tenant_id and m.user_id=v_actor
      and m.status='active' and m.role in ('owner','admin','analyst')
      and t.status='active'
  ) then raise exception 'tenant_membership_required' using errcode='42501'; end if;
  select * into v_run from ksi_private.ks_p_lab_runs
  where id=p_run_id and tenant_id=p_tenant_id for update;
  if not found then raise exception 'lab_run_not_found' using errcode='42501'; end if;
  if v_run.status in ('queued','retry_wait') then
    v_next := 'cancelled';
  elsif v_run.status in ('leased','running') then
    v_next := 'cancel_requested';
  elsif v_run.status in ('cancel_requested','cleanup_pending','cancelled') then
    v_next := v_run.status;
  else
    raise exception 'lab_run_not_cancellable' using errcode='42501';
  end if;
  update ksi_private.ks_p_lab_runs set status=v_next,updated_at=clock_timestamp()
  where id=v_run.id;
  return jsonb_build_object('id',v_run.id,'status',v_next);
end;
$function$;

create or replace function ksi_api.ks_p_recover_expired_lab_leases(
  p_limit integer default 100
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_count integer := 0;
begin
  if coalesce(auth.jwt()->>'role','')<>'service_role' then
    raise exception 'trusted_worker_role_required' using errcode='42501';
  end if;
  if p_limit is null or p_limit not between 1 and 500 then
    raise exception 'invalid_recovery_batch_limit' using errcode='22023';
  end if;
  with expired as (
    select id from ksi_private.ks_p_lab_runs
    where status in ('leased','running','cancel_requested','cleanup_pending')
      and lease_until<=clock_timestamp()
    order by lease_until
    limit p_limit
    for update skip locked
  )
  update ksi_private.ks_p_lab_runs r
  set status='quarantined',lease_owner=null,lease_until=null,updated_at=clock_timestamp()
  from expired e where r.id=e.id;
  get diagnostics v_count=row_count;
  return jsonb_build_object('quarantinedCount',v_count);
end;
$function$;

revoke all on function ksi_api.ks_p_enqueue_lab_run(uuid,uuid,uuid,jsonb,text) from public, anon;
revoke all on function ksi_api.ks_p_claim_lab_run(text,integer) from public, anon, authenticated;
revoke all on function ksi_api.ks_p_heartbeat_lab_run(uuid,text,integer) from public, anon, authenticated;
revoke all on function ksi_api.ks_p_transition_lab_run(uuid,text,text,boolean,boolean) from public, anon, authenticated;
revoke all on function ksi_api.ks_p_cancel_lab_run(uuid,uuid) from public, anon;
revoke all on function ksi_api.ks_p_recover_expired_lab_leases(integer) from public, anon, authenticated;
grant execute on function ksi_api.ks_p_enqueue_lab_run(uuid,uuid,uuid,jsonb,text) to authenticated;
grant execute on function ksi_api.ks_p_claim_lab_run(text,integer) to service_role;
grant execute on function ksi_api.ks_p_heartbeat_lab_run(uuid,text,integer) to service_role;
grant execute on function ksi_api.ks_p_transition_lab_run(uuid,text,text,boolean,boolean) to service_role;
grant execute on function ksi_api.ks_p_cancel_lab_run(uuid,uuid) to authenticated;
grant execute on function ksi_api.ks_p_recover_expired_lab_leases(integer) to service_role;

    or p_next_status not in ('running','cleanup_pending','completed','retry_wait','failed','cancelled','quarantined') then
    raise exception 'invalid_lab_run_transition' using errcode='22023';
  end if;
  select * into v_run from ksi_private.ks_p_lab_runs
  where id=p_run_id and lease_owner=p_worker_id
    and status in ('leased','running','cancel_requested','cleanup_pending')
    and lease_until>v_now
  for update;
  if not found then raise exception 'active_worker_lease_not_owned' using errcode='42501'; end if;

  if not (
    (v_run.status='leased' and p_next_status in ('running','cleanup_pending','quarantined'))
    or (v_run.status='running' and p_next_status in ('cleanup_pending','quarantined'))
    or (v_run.status='cancel_requested' and p_next_status in ('cleanup_pending','quarantined'))
    or (v_run.status='cleanup_pending' and p_next_status in ('completed','retry_wait','failed','cancelled','quarantined'))
  ) then raise exception 'lab_run_transition_not_allowed' using errcode='22023'; end if;

  if p_next_status in ('completed','retry_wait','failed','cancelled') and p_cleanup_verified is not true then
    raise exception 'cleanup_attestation_required' using errcode='42501';
  end if;
  if p_next_status='completed' and p_isolation_verified is not true then
    raise exception 'isolation_attestation_required' using errcode='42501';
  end if;
  if p_next_status='retry_wait' and v_run.attempts>=v_run.max_attempts then
    raise exception 'lab_run_retry_budget_exhausted' using errcode='42501';
  end if;

  update ksi_private.ks_p_lab_runs
  set status=p_next_status,
      cleanup_verified_at=case when p_cleanup_verified then v_now else cleanup_verified_at end,
      isolation_verified_at=case when p_isolation_verified then v_now else isolation_verified_at end,
      lease_owner=case when p_next_status in ('completed','retry_wait','failed','cancelled','quarantined') then null else lease_owner end,
      lease_until=case when p_next_status in ('completed','retry_wait','failed','cancelled','quarantined') then null else lease_until end,
      updated_at=v_now
  where id=v_run.id
  returning * into v_run;
  return jsonb_build_object('id',v_run.id,'status',v_run.status,
    'cleanupVerifiedAt',v_run.cleanup_verified_at,'isolationVerifiedAt',v_run.isolation_verified_at);
end;
$function$;

create or replace function ksi_api.ks_p_cancel_lab_run(
  p_tenant_id uuid, p_run_id uuid
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := auth.uid();
  v_run ksi_private.ks_p_lab_runs%rowtype;
  v_next text;
begin
  if v_actor is null then raise exception 'authentication_required' using errcode='42501'; end if;
  if not exists (
    select 1 from ksi_private.ks_p_tenant_members m
    join ksi_private.ks_p_tenants t on t.id=m.tenant_id
    where m.tenant_id=p_tenant_id and m.user_id=v_actor
      and m.status='active' and m.role in ('owner','admin','analyst')
      and t.status='active'
  ) then raise exception 'tenant_membership_required' using errcode='42501'; end if;
  select * into v_run from ksi_private.ks_p_lab_runs
  where id=p_run_id and tenant_id=p_tenant_id for update;
  if not found then raise exception 'lab_run_not_found' using errcode='42501'; end if;
  if v_run.status in ('queued','retry_wait') then
    v_next := 'cancelled';
  elsif v_run.status in ('leased','running') then
    v_next := 'cancel_requested';
  elsif v_run.status in ('cancel_requested','cleanup_pending','cancelled') then
    v_next := v_run.status;
  else
    raise exception 'lab_run_not_cancellable' using errcode='42501';
  end if;
  update ksi_private.ks_p_lab_runs set status=v_next,updated_at=clock_timestamp()
  where id=v_run.id;
  return jsonb_build_object('id',v_run.id,'status',v_next);
end;
$function$;

create or replace function ksi_api.ks_p_recover_expired_lab_leases(
  p_limit integer default 100
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_count integer := 0;
begin
  if coalesce(auth.jwt()->>'role','')<>'service_role' then
    raise exception 'trusted_worker_role_required' using errcode='42501';
  end if;
  if p_limit is null or p_limit not between 1 and 500 then
    raise exception 'invalid_recovery_batch_limit' using errcode='22023';
  end if;
  with expired as (
    select id from ksi_private.ks_p_lab_runs
    where status in ('leased','running','cancel_requested','cleanup_pending')
      and lease_until<=clock_timestamp()
    order by lease_until
    limit p_limit
    for update skip locked
  )
  update ksi_private.ks_p_lab_runs r
  set status='quarantined',lease_owner=null,lease_until=null,updated_at=clock_timestamp()
  from expired e where r.id=e.id;
  get diagnostics v_count=row_count;
  return jsonb_build_object('quarantinedCount',v_count);
end;
$function$;

revoke all on function ksi_api.ks_p_enqueue_lab_run(uuid,uuid,uuid,jsonb,text) from public, anon;
revoke all on function ksi_api.ks_p_claim_lab_run(text,integer) from public, anon, authenticated;
revoke all on function ksi_api.ks_p_heartbeat_lab_run(uuid,text,integer) from public, anon, authenticated;
revoke all on function ksi_api.ks_p_transition_lab_run(uuid,text,text,boolean,boolean) from public, anon, authenticated;
revoke all on function ksi_api.ks_p_cancel_lab_run(uuid,uuid) from public, anon;
revoke all on function ksi_api.ks_p_recover_expired_lab_leases(integer) from public, anon, authenticated;
grant execute on function ksi_api.ks_p_enqueue_lab_run(uuid,uuid,uuid,jsonb,text) to authenticated;
grant execute on function ksi_api.ks_p_claim_lab_run(text,integer) to service_role;
grant execute on function ksi_api.ks_p_heartbeat_lab_run(uuid,text,integer) to service_role;
grant execute on function ksi_api.ks_p_transition_lab_run(uuid,text,text,boolean,boolean) to service_role;
grant execute on function ksi_api.ks_p_cancel_lab_run(uuid,uuid) to authenticated;
grant execute on function ksi_api.ks_p_recover_expired_lab_leases(integer) to service_role;

    or p_lease_seconds is null or p_lease_seconds not between 15 and 300 then
    raise exception 'invalid_worker_lease_request' using errcode='22023';
  end if;

  select r.* into v_run
  from ksi_private.ks_p_lab_runs r
  join ksi_private.ks_p_authorizations a
    on a.id=r.authorization_id and a.tenant_id=r.tenant_id and a.case_id=r.case_id
  where r.status in ('queued','retry_wait') and r.attempts<r.max_attempts
    and a.verification_status='verified' and a.revoked_at is null
    and a.issued_at<=clock_timestamp() and a.expires_at>clock_timestamp()
    and r.created_at + make_interval(secs => (r.resource_limits->>'timeoutSeconds')::integer) > clock_timestamp()
  order by r.created_at,r.id
  for update of r skip locked
  limit 1;
  if not found then return jsonb_build_object('claimed',false); end if;

  update ksi_private.ks_p_lab_runs
  set status='leased',lease_owner=p_worker_id,
      lease_until=clock_timestamp()+make_interval(secs=>p_lease_seconds),
      attempts=attempts+1,updated_at=clock_timestamp()
  where id=v_run.id
  returning * into v_run;
  return jsonb_build_object('claimed',true,'job',to_jsonb(v_run));
end;
$function$;

create or replace function ksi_api.ks_p_heartbeat_lab_run(
  p_run_id uuid, p_worker_id text, p_lease_seconds integer default 120
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_run ksi_private.ks_p_lab_runs%rowtype;
begin
  if coalesce(auth.jwt()->>'role','')<>'service_role' then
    raise exception 'trusted_worker_role_required' using errcode='42501';
  end if;
  if coalesce(p_worker_id,'') !~ '^[A-Za-z0-9][A-Za-z0-9._:-]{2,127}$'
    or p_lease_seconds is null or p_lease_seconds not between 15 and 300 then
    raise exception 'invalid_worker_lease_request' using errcode='22023';
  end if;
  update ksi_private.ks_p_lab_runs r
  set lease_until=clock_timestamp()+make_interval(secs=>p_lease_seconds),
      updated_at=clock_timestamp()
  where r.id=p_run_id and r.lease_owner=p_worker_id
    and status in ('leased','running','cancel_requested','cleanup_pending')
    and lease_until>clock_timestamp()
    and (status='cleanup_pending' or exists (
      select 1 from ksi_private.ks_p_authorizations a
      where a.id=r.authorization_id and a.tenant_id=r.tenant_id and a.case_id=r.case_id
        and a.verification_status='verified' and a.revoked_at is null
        and a.issued_at<=clock_timestamp() and a.expires_at>clock_timestamp()
    ))
  returning * into v_run;
  if not found then raise exception 'active_worker_lease_not_owned_or_authorization_inactive' using errcode='42501'; end if;
  return jsonb_build_object('id',v_run.id,'status',v_run.status,'leaseUntil',v_run.lease_until);
end;
$function$;

create or replace function ksi_api.ks_p_transition_lab_run(
  p_run_id uuid, p_worker_id text, p_next_status text,
  p_cleanup_verified boolean default false, p_isolation_verified boolean default false
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_run ksi_private.ks_p_lab_runs%rowtype;
  v_now timestamptz := clock_timestamp();
begin
  if coalesce(auth.jwt()->>'role','')<>'service_role' then
    raise exception 'trusted_worker_role_required' using errcode='42501';
  end if;
  if coalesce(p_worker_id,'') !~ '^[A-Za-z0-9][A-Za-z0-9._:-]{2,127}$'
    or p_next_status not in ('running','cleanup_pending','completed','retry_wait','failed','cancelled','quarantined') then
    raise exception 'invalid_lab_run_transition' using errcode='22023';
  end if;
  select * into v_run from ksi_private.ks_p_lab_runs
  where id=p_run_id and lease_owner=p_worker_id
    and status in ('leased','running','cancel_requested','cleanup_pending')
    and lease_until>v_now
  for update;
  if not found then raise exception 'active_worker_lease_not_owned' using errcode='42501'; end if;

  if not (
    (v_run.status='leased' and p_next_status in ('running','cleanup_pending','quarantined'))
    or (v_run.status='running' and p_next_status in ('cleanup_pending','quarantined'))
    or (v_run.status='cancel_requested' and p_next_status in ('cleanup_pending','quarantined'))
    or (v_run.status='cleanup_pending' and p_next_status in ('completed','retry_wait','failed','cancelled','quarantined'))
  ) then raise exception 'lab_run_transition_not_allowed' using errcode='22023'; end if;

  if p_next_status in ('completed','retry_wait','failed','cancelled') and p_cleanup_verified is not true then
    raise exception 'cleanup_attestation_required' using errcode='42501';
  end if;
  if p_next_status='completed' and p_isolation_verified is not true then
    raise exception 'isolation_attestation_required' using errcode='42501';
  end if;
  if p_next_status='retry_wait' and v_run.attempts>=v_run.max_attempts then
    raise exception 'lab_run_retry_budget_exhausted' using errcode='42501';
  end if;

  update ksi_private.ks_p_lab_runs
  set status=p_next_status,
      cleanup_verified_at=case when p_cleanup_verified then v_now else cleanup_verified_at end,
      isolation_verified_at=case when p_isolation_verified then v_now else isolation_verified_at end,
      lease_owner=case when p_next_status in ('completed','retry_wait','failed','cancelled','quarantined') then null else lease_owner end,
      lease_until=case when p_next_status in ('completed','retry_wait','failed','cancelled','quarantined') then null else lease_until end,
      updated_at=v_now
  where id=v_run.id
  returning * into v_run;
  return jsonb_build_object('id',v_run.id,'status',v_run.status,
    'cleanupVerifiedAt',v_run.cleanup_verified_at,'isolationVerifiedAt',v_run.isolation_verified_at);
end;
$function$;

create or replace function ksi_api.ks_p_cancel_lab_run(
  p_tenant_id uuid, p_run_id uuid
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := auth.uid();
  v_run ksi_private.ks_p_lab_runs%rowtype;
  v_next text;
begin
  if v_actor is null then raise exception 'authentication_required' using errcode='42501'; end if;
  if not exists (
    select 1 from ksi_private.ks_p_tenant_members m
    join ksi_private.ks_p_tenants t on t.id=m.tenant_id
    where m.tenant_id=p_tenant_id and m.user_id=v_actor
      and m.status='active' and m.role in ('owner','admin','analyst')
      and t.status='active'
  ) then raise exception 'tenant_membership_required' using errcode='42501'; end if;
  select * into v_run from ksi_private.ks_p_lab_runs
  where id=p_run_id and tenant_id=p_tenant_id for update;
  if not found then raise exception 'lab_run_not_found' using errcode='42501'; end if;
  if v_run.status in ('queued','retry_wait') then
    v_next := 'cancelled';
  elsif v_run.status in ('leased','running') then
    v_next := 'cancel_requested';
  elsif v_run.status in ('cancel_requested','cleanup_pending','cancelled') then
    v_next := v_run.status;
  else
    raise exception 'lab_run_not_cancellable' using errcode='42501';
  end if;
  update ksi_private.ks_p_lab_runs set status=v_next,updated_at=clock_timestamp()
  where id=v_run.id;
  return jsonb_build_object('id',v_run.id,'status',v_next);
end;
$function$;

create or replace function ksi_api.ks_p_recover_expired_lab_leases(
  p_limit integer default 100
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_count integer := 0;
begin
  if coalesce(auth.jwt()->>'role','')<>'service_role' then
    raise exception 'trusted_worker_role_required' using errcode='42501';
  end if;
  if p_limit is null or p_limit not between 1 and 500 then
    raise exception 'invalid_recovery_batch_limit' using errcode='22023';
  end if;
  with expired as (
    select id from ksi_private.ks_p_lab_runs
    where status in ('leased','running','cancel_requested','cleanup_pending')
      and lease_until<=clock_timestamp()
    order by lease_until
    limit p_limit
    for update skip locked
  )
  update ksi_private.ks_p_lab_runs r
  set status='quarantined',lease_owner=null,lease_until=null,updated_at=clock_timestamp()
  from expired e where r.id=e.id;
  get diagnostics v_count=row_count;
  return jsonb_build_object('quarantinedCount',v_count);
end;
$function$;

revoke all on function ksi_api.ks_p_enqueue_lab_run(uuid,uuid,uuid,jsonb,text) from public, anon;
revoke all on function ksi_api.ks_p_claim_lab_run(text,integer) from public, anon, authenticated;
revoke all on function ksi_api.ks_p_heartbeat_lab_run(uuid,text,integer) from public, anon, authenticated;
revoke all on function ksi_api.ks_p_transition_lab_run(uuid,text,text,boolean,boolean) from public, anon, authenticated;
revoke all on function ksi_api.ks_p_cancel_lab_run(uuid,uuid) from public, anon;
revoke all on function ksi_api.ks_p_recover_expired_lab_leases(integer) from public, anon, authenticated;
grant execute on function ksi_api.ks_p_enqueue_lab_run(uuid,uuid,uuid,jsonb,text) to authenticated;
grant execute on function ksi_api.ks_p_claim_lab_run(text,integer) to service_role;
grant execute on function ksi_api.ks_p_heartbeat_lab_run(uuid,text,integer) to service_role;
grant execute on function ksi_api.ks_p_transition_lab_run(uuid,text,text,boolean,boolean) to service_role;
grant execute on function ksi_api.ks_p_cancel_lab_run(uuid,uuid) to authenticated;
grant execute on function ksi_api.ks_p_recover_expired_lab_leases(integer) to service_role;

    or p_lease_seconds is null or p_lease_seconds not between 15 and 300 then
    raise exception 'invalid_worker_lease_request' using errcode='22023';
  end if;

  select r.* into v_run
  from ksi_private.ks_p_lab_runs r
  join ksi_private.ks_p_authorizations a
    on a.id=r.authorization_id and a.tenant_id=r.tenant_id and a.case_id=r.case_id
  where r.status in ('queued','retry_wait') and r.attempts<r.max_attempts
    and a.verification_status='verified' and a.revoked_at is null
    and a.issued_at<=clock_timestamp() and a.expires_at>clock_timestamp()
    and r.created_at + make_interval(secs => (r.resource_limits->>'timeoutSeconds')::integer) > clock_timestamp()
  order by r.created_at,r.id
  for update of r skip locked
  limit 1;
  if not found then return jsonb_build_object('claimed',false); end if;
  v_from_status := v_run.status;

  update ksi_private.ks_p_lab_runs
  set status='leased',lease_owner=p_worker_id,
      lease_until=clock_timestamp()+make_interval(secs=>p_lease_seconds),
      attempts=attempts+1,updated_at=clock_timestamp()
  where id=v_run.id
  returning * into v_run;
  insert into ksi_private.ks_p_lab_run_events(
    tenant_id,case_id,lab_run_id,actor_kind,event_type,from_status,to_status,details
  ) values (
    v_run.tenant_id,v_run.case_id,v_run.id,'worker','claimed',v_from_status,'leased',
    jsonb_build_object('workerId',p_worker_id,'attempt',v_run.attempts)
  );
  return jsonb_build_object('claimed',true,'job',to_jsonb(v_run));
end;
$function$;

create or replace function ksi_api.ks_p_heartbeat_lab_run(
  p_run_id uuid, p_worker_id text, p_lease_seconds integer default 120
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_run ksi_private.ks_p_lab_runs%rowtype;
begin
  if coalesce(auth.jwt()->>'role','')<>'service_role' then
    raise exception 'trusted_worker_role_required' using errcode='42501';
  end if;
  if coalesce(p_worker_id,'') !~ '^[A-Za-z0-9][A-Za-z0-9._:-]{2,127}$'
    or p_lease_seconds is null or p_lease_seconds not between 15 and 300 then
    raise exception 'invalid_worker_lease_request' using errcode='22023';
  end if;
  update ksi_private.ks_p_lab_runs r
  set lease_until=clock_timestamp()+make_interval(secs=>p_lease_seconds),
      updated_at=clock_timestamp()
  where r.id=p_run_id and r.lease_owner=p_worker_id
    and status in ('leased','running','cancel_requested','cleanup_pending')
    and lease_until>clock_timestamp()
    and (status='cleanup_pending' or exists (
      select 1 from ksi_private.ks_p_authorizations a
      where a.id=r.authorization_id and a.tenant_id=r.tenant_id and a.case_id=r.case_id
        and a.verification_status='verified' and a.revoked_at is null
        and a.issued_at<=clock_timestamp() and a.expires_at>clock_timestamp()
    ))
  returning * into v_run;
  if not found then raise exception 'active_worker_lease_not_owned_or_authorization_inactive' using errcode='42501'; end if;
  return jsonb_build_object('id',v_run.id,'status',v_run.status,'leaseUntil',v_run.lease_until);
end;
$function$;

create or replace function ksi_api.ks_p_transition_lab_run(
  p_run_id uuid, p_worker_id text, p_next_status text,
  p_cleanup_verified boolean default false, p_isolation_verified boolean default false
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_run ksi_private.ks_p_lab_runs%rowtype;
  v_now timestamptz := clock_timestamp();
  v_from_status text;
begin
  if coalesce(auth.jwt()->>'role','')<>'service_role' then
    raise exception 'trusted_worker_role_required' using errcode='42501';
  end if;
  if coalesce(p_worker_id,'') !~ '^[A-Za-z0-9][A-Za-z0-9._:-]{2,127}
    raise exception 'invalid_lab_run_transition' using errcode='22023';
  end if;
  select * into v_run from ksi_private.ks_p_lab_runs
  where id=p_run_id and lease_owner=p_worker_id
    and status in ('leased','running','cancel_requested','cleanup_pending')
    and lease_until>v_now
  for update;
  if not found then raise exception 'active_worker_lease_not_owned' using errcode='42501'; end if;
  v_from_status := v_run.status;

  if not (
    (v_run.status='leased' and p_next_status in ('running','cleanup_pending','quarantined'))
    or (v_run.status='running' and p_next_status in ('cleanup_pending','quarantined'))
    or (v_run.status='cancel_requested' and p_next_status in ('cleanup_pending','quarantined'))
    or (v_run.status='cleanup_pending' and p_next_status in ('completed','retry_wait','failed','cancelled','quarantined'))
  ) then raise exception 'lab_run_transition_not_allowed' using errcode='22023'; end if;

  if p_next_status in ('completed','retry_wait','failed','cancelled') and p_cleanup_verified is not true then
    raise exception 'cleanup_attestation_required' using errcode='42501';
  end if;
  if p_next_status='completed' and p_isolation_verified is not true then
    raise exception 'isolation_attestation_required' using errcode='42501';
  end if;
  if p_next_status='retry_wait' and v_run.attempts>=v_run.max_attempts then
    raise exception 'lab_run_retry_budget_exhausted' using errcode='42501';
  end if;

  update ksi_private.ks_p_lab_runs
  set status=p_next_status,
      cleanup_verified_at=case when p_cleanup_verified then v_now else cleanup_verified_at end,
      isolation_verified_at=case when p_isolation_verified then v_now else isolation_verified_at end,
      lease_owner=case when p_next_status in ('completed','retry_wait','failed','cancelled','quarantined') then null else lease_owner end,
      lease_until=case when p_next_status in ('completed','retry_wait','failed','cancelled','quarantined') then null else lease_until end,
      updated_at=v_now
  where id=v_run.id
  returning * into v_run;
  insert into ksi_private.ks_p_lab_run_events(
    tenant_id,case_id,lab_run_id,actor_kind,event_type,from_status,to_status,details
  ) values (
    v_run.tenant_id,v_run.case_id,v_run.id,'worker',
    case when p_next_status='quarantined' then 'quarantined' else 'transitioned' end,
    v_from_status,p_next_status,
    jsonb_build_object('workerId',p_worker_id,'cleanupAttested',p_cleanup_verified,'isolationAttested',p_isolation_verified)
  );
  return jsonb_build_object('id',v_run.id,'status',v_run.status,
    'cleanupVerifiedAt',v_run.cleanup_verified_at,'isolationVerifiedAt',v_run.isolation_verified_at);
end;
$function$;

create or replace function ksi_api.ks_p_cancel_lab_run(
  p_tenant_id uuid, p_run_id uuid
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := auth.uid();
  v_run ksi_private.ks_p_lab_runs%rowtype;
  v_next text;
begin
  if v_actor is null then raise exception 'authentication_required' using errcode='42501'; end if;
  if not exists (
    select 1 from ksi_private.ks_p_tenant_members m
    join ksi_private.ks_p_tenants t on t.id=m.tenant_id
    where m.tenant_id=p_tenant_id and m.user_id=v_actor
      and m.status='active' and m.role in ('owner','admin','analyst')
      and t.status='active'
  ) then raise exception 'tenant_membership_required' using errcode='42501'; end if;
  select * into v_run from ksi_private.ks_p_lab_runs
  where id=p_run_id and tenant_id=p_tenant_id for update;
  if not found then raise exception 'lab_run_not_found' using errcode='42501'; end if;
  if v_run.status in ('queued','retry_wait') then
    v_next := 'cancelled';
  elsif v_run.status in ('leased','running') then
    v_next := 'cancel_requested';
  elsif v_run.status in ('cancel_requested','cleanup_pending','cancelled') then
    v_next := v_run.status;
  else
    raise exception 'lab_run_not_cancellable' using errcode='42501';
  end if;
  update ksi_private.ks_p_lab_runs set status=v_next,updated_at=clock_timestamp()
  where id=v_run.id;
  if v_next<>v_run.status then
    insert into ksi_private.ks_p_lab_run_events(
      tenant_id,case_id,lab_run_id,actor_id,actor_kind,event_type,from_status,to_status,details
    ) values (
      p_tenant_id,v_run.case_id,v_run.id,v_actor,'user',
      case when v_next='cancelled' then 'cancelled' else 'cancel_requested' end,
      v_run.status,v_next,'{}'::jsonb
    );
  end if;
  return jsonb_build_object('id',v_run.id,'status',v_next);
end;
$function$;

create or replace function ksi_api.ks_p_recover_expired_lab_leases(
  p_limit integer default 100
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_count integer := 0;
begin
  if coalesce(auth.jwt()->>'role','')<>'service_role' then
    raise exception 'trusted_worker_role_required' using errcode='42501';
  end if;
  if p_limit is null or p_limit not between 1 and 500 then
    raise exception 'invalid_recovery_batch_limit' using errcode='22023';
  end if;
  with expired as (
    select id,tenant_id,case_id,status
    from ksi_private.ks_p_lab_runs
    where status in ('leased','running','cancel_requested','cleanup_pending')
      and lease_until<=clock_timestamp()
    order by lease_until
    limit p_limit
    for update skip locked
  ),
  quarantined as (
    update ksi_private.ks_p_lab_runs r
    set status='quarantined',lease_owner=null,lease_until=null,updated_at=clock_timestamp()
    from expired e where r.id=e.id
    returning r.id,r.tenant_id,r.case_id,e.status as previous_status
  )
  insert into ksi_private.ks_p_lab_run_events(
    tenant_id,case_id,lab_run_id,actor_kind,event_type,from_status,to_status,details
  )
  select tenant_id,case_id,id,'system','quarantined',previous_status,'quarantined',
    jsonb_build_object('reason','lease_expired')
  from quarantined;
  get diagnostics v_count=row_count;
  return jsonb_build_object('quarantinedCount',v_count);
end;
$function$;

revoke all on function ksi_api.ks_p_enqueue_lab_run(uuid,uuid,uuid,jsonb,text) from public, anon;
revoke all on function ksi_api.ks_p_claim_lab_run(text,integer) from public, anon, authenticated;
revoke all on function ksi_api.ks_p_heartbeat_lab_run(uuid,text,integer) from public, anon, authenticated;
revoke all on function ksi_api.ks_p_transition_lab_run(uuid,text,text,boolean,boolean) from public, anon, authenticated;
revoke all on function ksi_api.ks_p_cancel_lab_run(uuid,uuid) from public, anon;
revoke all on function ksi_api.ks_p_recover_expired_lab_leases(integer) from public, anon, authenticated;
grant execute on function ksi_api.ks_p_enqueue_lab_run(uuid,uuid,uuid,jsonb,text) to authenticated;
grant execute on function ksi_api.ks_p_claim_lab_run(text,integer) to service_role;
grant execute on function ksi_api.ks_p_heartbeat_lab_run(uuid,text,integer) to service_role;
grant execute on function ksi_api.ks_p_transition_lab_run(uuid,text,text,boolean,boolean) to service_role;
grant execute on function ksi_api.ks_p_cancel_lab_run(uuid,uuid) to authenticated;
grant execute on function ksi_api.ks_p_recover_expired_lab_leases(integer) to service_role;

    or p_lease_seconds is null or p_lease_seconds not between 15 and 300 then
    raise exception 'invalid_worker_lease_request' using errcode='22023';
  end if;

  select r.* into v_run
  from ksi_private.ks_p_lab_runs r
  join ksi_private.ks_p_authorizations a
    on a.id=r.authorization_id and a.tenant_id=r.tenant_id and a.case_id=r.case_id
  where r.status in ('queued','retry_wait') and r.attempts<r.max_attempts
    and a.verification_status='verified' and a.revoked_at is null
    and a.issued_at<=clock_timestamp() and a.expires_at>clock_timestamp()
    and r.created_at + make_interval(secs => (r.resource_limits->>'timeoutSeconds')::integer) > clock_timestamp()
  order by r.created_at,r.id
  for update of r skip locked
  limit 1;
  if not found then return jsonb_build_object('claimed',false); end if;

  update ksi_private.ks_p_lab_runs
  set status='leased',lease_owner=p_worker_id,
      lease_until=clock_timestamp()+make_interval(secs=>p_lease_seconds),
      attempts=attempts+1,updated_at=clock_timestamp()
  where id=v_run.id
  returning * into v_run;
  return jsonb_build_object('claimed',true,'job',to_jsonb(v_run));
end;
$function$;

create or replace function ksi_api.ks_p_heartbeat_lab_run(
  p_run_id uuid, p_worker_id text, p_lease_seconds integer default 120
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_run ksi_private.ks_p_lab_runs%rowtype;
begin
  if coalesce(auth.jwt()->>'role','')<>'service_role' then
    raise exception 'trusted_worker_role_required' using errcode='42501';
  end if;
  if coalesce(p_worker_id,'') !~ '^[A-Za-z0-9][A-Za-z0-9._:-]{2,127}$'
    or p_lease_seconds is null or p_lease_seconds not between 15 and 300 then
    raise exception 'invalid_worker_lease_request' using errcode='22023';
  end if;
  update ksi_private.ks_p_lab_runs r
  set lease_until=clock_timestamp()+make_interval(secs=>p_lease_seconds),
      updated_at=clock_timestamp()
  where r.id=p_run_id and r.lease_owner=p_worker_id
    and status in ('leased','running','cancel_requested','cleanup_pending')
    and lease_until>clock_timestamp()
    and (status='cleanup_pending' or exists (
      select 1 from ksi_private.ks_p_authorizations a
      where a.id=r.authorization_id and a.tenant_id=r.tenant_id and a.case_id=r.case_id
        and a.verification_status='verified' and a.revoked_at is null
        and a.issued_at<=clock_timestamp() and a.expires_at>clock_timestamp()
    ))
  returning * into v_run;
  if not found then raise exception 'active_worker_lease_not_owned_or_authorization_inactive' using errcode='42501'; end if;
  return jsonb_build_object('id',v_run.id,'status',v_run.status,'leaseUntil',v_run.lease_until);
end;
$function$;

create or replace function ksi_api.ks_p_transition_lab_run(
  p_run_id uuid, p_worker_id text, p_next_status text,
  p_cleanup_verified boolean default false, p_isolation_verified boolean default false
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_run ksi_private.ks_p_lab_runs%rowtype;
  v_now timestamptz := clock_timestamp();
begin
  if coalesce(auth.jwt()->>'role','')<>'service_role' then
    raise exception 'trusted_worker_role_required' using errcode='42501';
  end if;
  if coalesce(p_worker_id,'') !~ '^[A-Za-z0-9][A-Za-z0-9._:-]{2,127}$'
    or p_next_status not in ('running','cleanup_pending','completed','retry_wait','failed','cancelled','quarantined') then
    raise exception 'invalid_lab_run_transition' using errcode='22023';
  end if;
  select * into v_run from ksi_private.ks_p_lab_runs
  where id=p_run_id and lease_owner=p_worker_id
    and status in ('leased','running','cancel_requested','cleanup_pending')
    and lease_until>v_now
  for update;
  if not found then raise exception 'active_worker_lease_not_owned' using errcode='42501'; end if;

  if not (
    (v_run.status='leased' and p_next_status in ('running','cleanup_pending','quarantined'))
    or (v_run.status='running' and p_next_status in ('cleanup_pending','quarantined'))
    or (v_run.status='cancel_requested' and p_next_status in ('cleanup_pending','quarantined'))
    or (v_run.status='cleanup_pending' and p_next_status in ('completed','retry_wait','failed','cancelled','quarantined'))
  ) then raise exception 'lab_run_transition_not_allowed' using errcode='22023'; end if;

  if p_next_status in ('completed','retry_wait','failed','cancelled') and p_cleanup_verified is not true then
    raise exception 'cleanup_attestation_required' using errcode='42501';
  end if;
  if p_next_status='completed' and p_isolation_verified is not true then
    raise exception 'isolation_attestation_required' using errcode='42501';
  end if;
  if p_next_status='retry_wait' and v_run.attempts>=v_run.max_attempts then
    raise exception 'lab_run_retry_budget_exhausted' using errcode='42501';
  end if;

  update ksi_private.ks_p_lab_runs
  set status=p_next_status,
      cleanup_verified_at=case when p_cleanup_verified then v_now else cleanup_verified_at end,
      isolation_verified_at=case when p_isolation_verified then v_now else isolation_verified_at end,
      lease_owner=case when p_next_status in ('completed','retry_wait','failed','cancelled','quarantined') then null else lease_owner end,
      lease_until=case when p_next_status in ('completed','retry_wait','failed','cancelled','quarantined') then null else lease_until end,
      updated_at=v_now
  where id=v_run.id
  returning * into v_run;
  return jsonb_build_object('id',v_run.id,'status',v_run.status,
    'cleanupVerifiedAt',v_run.cleanup_verified_at,'isolationVerifiedAt',v_run.isolation_verified_at);
end;
$function$;

create or replace function ksi_api.ks_p_cancel_lab_run(
  p_tenant_id uuid, p_run_id uuid
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := auth.uid();
  v_run ksi_private.ks_p_lab_runs%rowtype;
  v_next text;
begin
  if v_actor is null then raise exception 'authentication_required' using errcode='42501'; end if;
  if not exists (
    select 1 from ksi_private.ks_p_tenant_members m
    join ksi_private.ks_p_tenants t on t.id=m.tenant_id
    where m.tenant_id=p_tenant_id and m.user_id=v_actor
      and m.status='active' and m.role in ('owner','admin','analyst')
      and t.status='active'
  ) then raise exception 'tenant_membership_required' using errcode='42501'; end if;
  select * into v_run from ksi_private.ks_p_lab_runs
  where id=p_run_id and tenant_id=p_tenant_id for update;
  if not found then raise exception 'lab_run_not_found' using errcode='42501'; end if;
  if v_run.status in ('queued','retry_wait') then
    v_next := 'cancelled';
  elsif v_run.status in ('leased','running') then
    v_next := 'cancel_requested';
  elsif v_run.status in ('cancel_requested','cleanup_pending','cancelled') then
    v_next := v_run.status;
  else
    raise exception 'lab_run_not_cancellable' using errcode='42501';
  end if;
  update ksi_private.ks_p_lab_runs set status=v_next,updated_at=clock_timestamp()
  where id=v_run.id;
  return jsonb_build_object('id',v_run.id,'status',v_next);
end;
$function$;

create or replace function ksi_api.ks_p_recover_expired_lab_leases(
  p_limit integer default 100
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_count integer := 0;
begin
  if coalesce(auth.jwt()->>'role','')<>'service_role' then
    raise exception 'trusted_worker_role_required' using errcode='42501';
  end if;
  if p_limit is null or p_limit not between 1 and 500 then
    raise exception 'invalid_recovery_batch_limit' using errcode='22023';
  end if;
  with expired as (
    select id from ksi_private.ks_p_lab_runs
    where status in ('leased','running','cancel_requested','cleanup_pending')
      and lease_until<=clock_timestamp()
    order by lease_until
    limit p_limit
    for update skip locked
  )
  update ksi_private.ks_p_lab_runs r
  set status='quarantined',lease_owner=null,lease_until=null,updated_at=clock_timestamp()
  from expired e where r.id=e.id;
  get diagnostics v_count=row_count;
  return jsonb_build_object('quarantinedCount',v_count);
end;
$function$;

revoke all on function ksi_api.ks_p_enqueue_lab_run(uuid,uuid,uuid,jsonb,text) from public, anon;
revoke all on function ksi_api.ks_p_claim_lab_run(text,integer) from public, anon, authenticated;
revoke all on function ksi_api.ks_p_heartbeat_lab_run(uuid,text,integer) from public, anon, authenticated;
revoke all on function ksi_api.ks_p_transition_lab_run(uuid,text,text,boolean,boolean) from public, anon, authenticated;
revoke all on function ksi_api.ks_p_cancel_lab_run(uuid,uuid) from public, anon;
revoke all on function ksi_api.ks_p_recover_expired_lab_leases(integer) from public, anon, authenticated;
grant execute on function ksi_api.ks_p_enqueue_lab_run(uuid,uuid,uuid,jsonb,text) to authenticated;
grant execute on function ksi_api.ks_p_claim_lab_run(text,integer) to service_role;
grant execute on function ksi_api.ks_p_heartbeat_lab_run(uuid,text,integer) to service_role;
grant execute on function ksi_api.ks_p_transition_lab_run(uuid,text,text,boolean,boolean) to service_role;
grant execute on function ksi_api.ks_p_cancel_lab_run(uuid,uuid) to authenticated;
grant execute on function ksi_api.ks_p_recover_expired_lab_leases(integer) to service_role;

    or p_next_status not in ('running','cleanup_pending','completed','retry_wait','failed','cancelled','quarantined') then
    raise exception 'invalid_lab_run_transition' using errcode='22023';
  end if;
  select * into v_run from ksi_private.ks_p_lab_runs
  where id=p_run_id and lease_owner=p_worker_id
    and status in ('leased','running','cancel_requested','cleanup_pending')
    and lease_until>v_now
  for update;
  if not found then raise exception 'active_worker_lease_not_owned' using errcode='42501'; end if;

  if not (
    (v_run.status='leased' and p_next_status in ('running','cleanup_pending','quarantined'))
    or (v_run.status='running' and p_next_status in ('cleanup_pending','quarantined'))
    or (v_run.status='cancel_requested' and p_next_status in ('cleanup_pending','quarantined'))
    or (v_run.status='cleanup_pending' and p_next_status in ('completed','retry_wait','failed','cancelled','quarantined'))
  ) then raise exception 'lab_run_transition_not_allowed' using errcode='22023'; end if;

  if p_next_status in ('completed','retry_wait','failed','cancelled') and p_cleanup_verified is not true then
    raise exception 'cleanup_attestation_required' using errcode='42501';
  end if;
  if p_next_status='completed' and p_isolation_verified is not true then
    raise exception 'isolation_attestation_required' using errcode='42501';
  end if;
  if p_next_status='retry_wait' and v_run.attempts>=v_run.max_attempts then
    raise exception 'lab_run_retry_budget_exhausted' using errcode='42501';
  end if;

  update ksi_private.ks_p_lab_runs
  set status=p_next_status,
      cleanup_verified_at=case when p_cleanup_verified then v_now else cleanup_verified_at end,
      isolation_verified_at=case when p_isolation_verified then v_now else isolation_verified_at end,
      lease_owner=case when p_next_status in ('completed','retry_wait','failed','cancelled','quarantined') then null else lease_owner end,
      lease_until=case when p_next_status in ('completed','retry_wait','failed','cancelled','quarantined') then null else lease_until end,
      updated_at=v_now
  where id=v_run.id
  returning * into v_run;
  return jsonb_build_object('id',v_run.id,'status',v_run.status,
    'cleanupVerifiedAt',v_run.cleanup_verified_at,'isolationVerifiedAt',v_run.isolation_verified_at);
end;
$function$;

create or replace function ksi_api.ks_p_cancel_lab_run(
  p_tenant_id uuid, p_run_id uuid
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := auth.uid();
  v_run ksi_private.ks_p_lab_runs%rowtype;
  v_next text;
begin
  if v_actor is null then raise exception 'authentication_required' using errcode='42501'; end if;
  if not exists (
    select 1 from ksi_private.ks_p_tenant_members m
    join ksi_private.ks_p_tenants t on t.id=m.tenant_id
    where m.tenant_id=p_tenant_id and m.user_id=v_actor
      and m.status='active' and m.role in ('owner','admin','analyst')
      and t.status='active'
  ) then raise exception 'tenant_membership_required' using errcode='42501'; end if;
  select * into v_run from ksi_private.ks_p_lab_runs
  where id=p_run_id and tenant_id=p_tenant_id for update;
  if not found then raise exception 'lab_run_not_found' using errcode='42501'; end if;
  if v_run.status in ('queued','retry_wait') then
    v_next := 'cancelled';
  elsif v_run.status in ('leased','running') then
    v_next := 'cancel_requested';
  elsif v_run.status in ('cancel_requested','cleanup_pending','cancelled') then
    v_next := v_run.status;
  else
    raise exception 'lab_run_not_cancellable' using errcode='42501';
  end if;
  update ksi_private.ks_p_lab_runs set status=v_next,updated_at=clock_timestamp()
  where id=v_run.id;
  return jsonb_build_object('id',v_run.id,'status',v_next);
end;
$function$;

create or replace function ksi_api.ks_p_recover_expired_lab_leases(
  p_limit integer default 100
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_count integer := 0;
begin
  if coalesce(auth.jwt()->>'role','')<>'service_role' then
    raise exception 'trusted_worker_role_required' using errcode='42501';
  end if;
  if p_limit is null or p_limit not between 1 and 500 then
    raise exception 'invalid_recovery_batch_limit' using errcode='22023';
  end if;
  with expired as (
    select id from ksi_private.ks_p_lab_runs
    where status in ('leased','running','cancel_requested','cleanup_pending')
      and lease_until<=clock_timestamp()
    order by lease_until
    limit p_limit
    for update skip locked
  )
  update ksi_private.ks_p_lab_runs r
  set status='quarantined',lease_owner=null,lease_until=null,updated_at=clock_timestamp()
  from expired e where r.id=e.id;
  get diagnostics v_count=row_count;
  return jsonb_build_object('quarantinedCount',v_count);
end;
$function$;

revoke all on function ksi_api.ks_p_enqueue_lab_run(uuid,uuid,uuid,jsonb,text) from public, anon;
revoke all on function ksi_api.ks_p_claim_lab_run(text,integer) from public, anon, authenticated;
revoke all on function ksi_api.ks_p_heartbeat_lab_run(uuid,text,integer) from public, anon, authenticated;
revoke all on function ksi_api.ks_p_transition_lab_run(uuid,text,text,boolean,boolean) from public, anon, authenticated;
revoke all on function ksi_api.ks_p_cancel_lab_run(uuid,uuid) from public, anon;
revoke all on function ksi_api.ks_p_recover_expired_lab_leases(integer) from public, anon, authenticated;
grant execute on function ksi_api.ks_p_enqueue_lab_run(uuid,uuid,uuid,jsonb,text) to authenticated;
grant execute on function ksi_api.ks_p_claim_lab_run(text,integer) to service_role;
grant execute on function ksi_api.ks_p_heartbeat_lab_run(uuid,text,integer) to service_role;
grant execute on function ksi_api.ks_p_transition_lab_run(uuid,text,text,boolean,boolean) to service_role;
grant execute on function ksi_api.ks_p_cancel_lab_run(uuid,uuid) to authenticated;
grant execute on function ksi_api.ks_p_recover_expired_lab_leases(integer) to service_role;

    or p_lease_seconds is null or p_lease_seconds not between 15 and 300 then
    raise exception 'invalid_worker_lease_request' using errcode='22023';
  end if;

  select r.* into v_run
  from ksi_private.ks_p_lab_runs r
  join ksi_private.ks_p_authorizations a
    on a.id=r.authorization_id and a.tenant_id=r.tenant_id and a.case_id=r.case_id
  where r.status in ('queued','retry_wait') and r.attempts<r.max_attempts
    and a.verification_status='verified' and a.revoked_at is null
    and a.issued_at<=clock_timestamp() and a.expires_at>clock_timestamp()
    and r.created_at + make_interval(secs => (r.resource_limits->>'timeoutSeconds')::integer) > clock_timestamp()
  order by r.created_at,r.id
  for update of r skip locked
  limit 1;
  if not found then return jsonb_build_object('claimed',false); end if;

  update ksi_private.ks_p_lab_runs
  set status='leased',lease_owner=p_worker_id,
      lease_until=clock_timestamp()+make_interval(secs=>p_lease_seconds),
      attempts=attempts+1,updated_at=clock_timestamp()
  where id=v_run.id
  returning * into v_run;
  return jsonb_build_object('claimed',true,'job',to_jsonb(v_run));
end;
$function$;

create or replace function ksi_api.ks_p_heartbeat_lab_run(
  p_run_id uuid, p_worker_id text, p_lease_seconds integer default 120
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_run ksi_private.ks_p_lab_runs%rowtype;
begin
  if coalesce(auth.jwt()->>'role','')<>'service_role' then
    raise exception 'trusted_worker_role_required' using errcode='42501';
  end if;
  if coalesce(p_worker_id,'') !~ '^[A-Za-z0-9][A-Za-z0-9._:-]{2,127}$'
    or p_lease_seconds is null or p_lease_seconds not between 15 and 300 then
    raise exception 'invalid_worker_lease_request' using errcode='22023';
  end if;
  update ksi_private.ks_p_lab_runs r
  set lease_until=clock_timestamp()+make_interval(secs=>p_lease_seconds),
      updated_at=clock_timestamp()
  where r.id=p_run_id and r.lease_owner=p_worker_id
    and status in ('leased','running','cancel_requested','cleanup_pending')
    and lease_until>clock_timestamp()
    and (status='cleanup_pending' or exists (
      select 1 from ksi_private.ks_p_authorizations a
      where a.id=r.authorization_id and a.tenant_id=r.tenant_id and a.case_id=r.case_id
        and a.verification_status='verified' and a.revoked_at is null
        and a.issued_at<=clock_timestamp() and a.expires_at>clock_timestamp()
    ))
  returning * into v_run;
  if not found then raise exception 'active_worker_lease_not_owned_or_authorization_inactive' using errcode='42501'; end if;
  return jsonb_build_object('id',v_run.id,'status',v_run.status,'leaseUntil',v_run.lease_until);
end;
$function$;

create or replace function ksi_api.ks_p_transition_lab_run(
  p_run_id uuid, p_worker_id text, p_next_status text,
  p_cleanup_verified boolean default false, p_isolation_verified boolean default false
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_run ksi_private.ks_p_lab_runs%rowtype;
  v_now timestamptz := clock_timestamp();
begin
  if coalesce(auth.jwt()->>'role','')<>'service_role' then
    raise exception 'trusted_worker_role_required' using errcode='42501';
  end if;
  if coalesce(p_worker_id,'') !~ '^[A-Za-z0-9][A-Za-z0-9._:-]{2,127}$'
    or p_next_status not in ('running','cleanup_pending','completed','retry_wait','failed','cancelled','quarantined') then
    raise exception 'invalid_lab_run_transition' using errcode='22023';
  end if;
  select * into v_run from ksi_private.ks_p_lab_runs
  where id=p_run_id and lease_owner=p_worker_id
    and status in ('leased','running','cancel_requested','cleanup_pending')
    and lease_until>v_now
  for update;
  if not found then raise exception 'active_worker_lease_not_owned' using errcode='42501'; end if;

  if not (
    (v_run.status='leased' and p_next_status in ('running','cleanup_pending','quarantined'))
    or (v_run.status='running' and p_next_status in ('cleanup_pending','quarantined'))
    or (v_run.status='cancel_requested' and p_next_status in ('cleanup_pending','quarantined'))
    or (v_run.status='cleanup_pending' and p_next_status in ('completed','retry_wait','failed','cancelled','quarantined'))
  ) then raise exception 'lab_run_transition_not_allowed' using errcode='22023'; end if;

  if p_next_status in ('completed','retry_wait','failed','cancelled') and p_cleanup_verified is not true then
    raise exception 'cleanup_attestation_required' using errcode='42501';
  end if;
  if p_next_status='completed' and p_isolation_verified is not true then
    raise exception 'isolation_attestation_required' using errcode='42501';
  end if;
  if p_next_status='retry_wait' and v_run.attempts>=v_run.max_attempts then
    raise exception 'lab_run_retry_budget_exhausted' using errcode='42501';
  end if;

  update ksi_private.ks_p_lab_runs
  set status=p_next_status,
      cleanup_verified_at=case when p_cleanup_verified then v_now else cleanup_verified_at end,
      isolation_verified_at=case when p_isolation_verified then v_now else isolation_verified_at end,
      lease_owner=case when p_next_status in ('completed','retry_wait','failed','cancelled','quarantined') then null else lease_owner end,
      lease_until=case when p_next_status in ('completed','retry_wait','failed','cancelled','quarantined') then null else lease_until end,
      updated_at=v_now
  where id=v_run.id
  returning * into v_run;
  return jsonb_build_object('id',v_run.id,'status',v_run.status,
    'cleanupVerifiedAt',v_run.cleanup_verified_at,'isolationVerifiedAt',v_run.isolation_verified_at);
end;
$function$;

create or replace function ksi_api.ks_p_cancel_lab_run(
  p_tenant_id uuid, p_run_id uuid
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := auth.uid();
  v_run ksi_private.ks_p_lab_runs%rowtype;
  v_next text;
begin
  if v_actor is null then raise exception 'authentication_required' using errcode='42501'; end if;
  if not exists (
    select 1 from ksi_private.ks_p_tenant_members m
    join ksi_private.ks_p_tenants t on t.id=m.tenant_id
    where m.tenant_id=p_tenant_id and m.user_id=v_actor
      and m.status='active' and m.role in ('owner','admin','analyst')
      and t.status='active'
  ) then raise exception 'tenant_membership_required' using errcode='42501'; end if;
  select * into v_run from ksi_private.ks_p_lab_runs
  where id=p_run_id and tenant_id=p_tenant_id for update;
  if not found then raise exception 'lab_run_not_found' using errcode='42501'; end if;
  if v_run.status in ('queued','retry_wait') then
    v_next := 'cancelled';
  elsif v_run.status in ('leased','running') then
    v_next := 'cancel_requested';
  elsif v_run.status in ('cancel_requested','cleanup_pending','cancelled') then
    v_next := v_run.status;
  else
    raise exception 'lab_run_not_cancellable' using errcode='42501';
  end if;
  update ksi_private.ks_p_lab_runs set status=v_next,updated_at=clock_timestamp()
  where id=v_run.id;
  return jsonb_build_object('id',v_run.id,'status',v_next);
end;
$function$;

create or replace function ksi_api.ks_p_recover_expired_lab_leases(
  p_limit integer default 100
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_count integer := 0;
begin
  if coalesce(auth.jwt()->>'role','')<>'service_role' then
    raise exception 'trusted_worker_role_required' using errcode='42501';
  end if;
  if p_limit is null or p_limit not between 1 and 500 then
    raise exception 'invalid_recovery_batch_limit' using errcode='22023';
  end if;
  with expired as (
    select id from ksi_private.ks_p_lab_runs
    where status in ('leased','running','cancel_requested','cleanup_pending')
      and lease_until<=clock_timestamp()
    order by lease_until
    limit p_limit
    for update skip locked
  )
  update ksi_private.ks_p_lab_runs r
  set status='quarantined',lease_owner=null,lease_until=null,updated_at=clock_timestamp()
  from expired e where r.id=e.id;
  get diagnostics v_count=row_count;
  return jsonb_build_object('quarantinedCount',v_count);
end;
$function$;

revoke all on function ksi_api.ks_p_enqueue_lab_run(uuid,uuid,uuid,jsonb,text) from public, anon;
revoke all on function ksi_api.ks_p_claim_lab_run(text,integer) from public, anon, authenticated;
revoke all on function ksi_api.ks_p_heartbeat_lab_run(uuid,text,integer) from public, anon, authenticated;
revoke all on function ksi_api.ks_p_transition_lab_run(uuid,text,text,boolean,boolean) from public, anon, authenticated;
revoke all on function ksi_api.ks_p_cancel_lab_run(uuid,uuid) from public, anon;
revoke all on function ksi_api.ks_p_recover_expired_lab_leases(integer) from public, anon, authenticated;
grant execute on function ksi_api.ks_p_enqueue_lab_run(uuid,uuid,uuid,jsonb,text) to authenticated;
grant execute on function ksi_api.ks_p_claim_lab_run(text,integer) to service_role;
grant execute on function ksi_api.ks_p_heartbeat_lab_run(uuid,text,integer) to service_role;
grant execute on function ksi_api.ks_p_transition_lab_run(uuid,text,text,boolean,boolean) to service_role;
grant execute on function ksi_api.ks_p_cancel_lab_run(uuid,uuid) to authenticated;
grant execute on function ksi_api.ks_p_recover_expired_lab_leases(integer) to service_role;

    or p_next_status not in ('running','cleanup_pending','completed','retry_wait','failed','cancelled','quarantined') then
    raise exception 'invalid_lab_run_transition' using errcode='22023';
  end if;
  select * into v_run from ksi_private.ks_p_lab_runs
  where id=p_run_id and lease_owner=p_worker_id
    and status in ('leased','running','cancel_requested','cleanup_pending')
    and lease_until>v_now
  for update;
  if not found then raise exception 'active_worker_lease_not_owned' using errcode='42501'; end if;
  v_from_status := v_run.status;

  if not (
    (v_run.status='leased' and p_next_status in ('running','cleanup_pending','quarantined'))
    or (v_run.status='running' and p_next_status in ('cleanup_pending','quarantined'))
    or (v_run.status='cancel_requested' and p_next_status in ('cleanup_pending','quarantined'))
    or (v_run.status='cleanup_pending' and p_next_status in ('completed','retry_wait','failed','cancelled','quarantined'))
  ) then raise exception 'lab_run_transition_not_allowed' using errcode='22023'; end if;

  if p_next_status in ('completed','retry_wait','failed','cancelled') and p_cleanup_verified is not true then
    raise exception 'cleanup_attestation_required' using errcode='42501';
  end if;
  if p_next_status='completed' and p_isolation_verified is not true then
    raise exception 'isolation_attestation_required' using errcode='42501';
  end if;
  if p_next_status='retry_wait' and v_run.attempts>=v_run.max_attempts then
    raise exception 'lab_run_retry_budget_exhausted' using errcode='42501';
  end if;

  update ksi_private.ks_p_lab_runs
  set status=p_next_status,
      cleanup_verified_at=case when p_cleanup_verified then v_now else cleanup_verified_at end,
      isolation_verified_at=case when p_isolation_verified then v_now else isolation_verified_at end,
      lease_owner=case when p_next_status in ('completed','retry_wait','failed','cancelled','quarantined') then null else lease_owner end,
      lease_until=case when p_next_status in ('completed','retry_wait','failed','cancelled','quarantined') then null else lease_until end,
      updated_at=v_now
  where id=v_run.id
  returning * into v_run;
  insert into ksi_private.ks_p_lab_run_events(
    tenant_id,case_id,lab_run_id,actor_kind,event_type,from_status,to_status,details
  ) values (
    v_run.tenant_id,v_run.case_id,v_run.id,'worker',
    case when p_next_status='quarantined' then 'quarantined' else 'transitioned' end,
    v_from_status,p_next_status,
    jsonb_build_object('workerId',p_worker_id,'cleanupAttested',p_cleanup_verified,'isolationAttested',p_isolation_verified)
  );
  return jsonb_build_object('id',v_run.id,'status',v_run.status,
    'cleanupVerifiedAt',v_run.cleanup_verified_at,'isolationVerifiedAt',v_run.isolation_verified_at);
end;
$function$;

create or replace function ksi_api.ks_p_cancel_lab_run(
  p_tenant_id uuid, p_run_id uuid
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := auth.uid();
  v_run ksi_private.ks_p_lab_runs%rowtype;
  v_next text;
begin
  if v_actor is null then raise exception 'authentication_required' using errcode='42501'; end if;
  if not exists (
    select 1 from ksi_private.ks_p_tenant_members m
    join ksi_private.ks_p_tenants t on t.id=m.tenant_id
    where m.tenant_id=p_tenant_id and m.user_id=v_actor
      and m.status='active' and m.role in ('owner','admin','analyst')
      and t.status='active'
  ) then raise exception 'tenant_membership_required' using errcode='42501'; end if;
  select * into v_run from ksi_private.ks_p_lab_runs
  where id=p_run_id and tenant_id=p_tenant_id for update;
  if not found then raise exception 'lab_run_not_found' using errcode='42501'; end if;
  if v_run.status in ('queued','retry_wait') then
    v_next := 'cancelled';
  elsif v_run.status in ('leased','running') then
    v_next := 'cancel_requested';
  elsif v_run.status in ('cancel_requested','cleanup_pending','cancelled') then
    v_next := v_run.status;
  else
    raise exception 'lab_run_not_cancellable' using errcode='42501';
  end if;
  update ksi_private.ks_p_lab_runs set status=v_next,updated_at=clock_timestamp()
  where id=v_run.id;
  if v_next<>v_run.status then
    insert into ksi_private.ks_p_lab_run_events(
      tenant_id,case_id,lab_run_id,actor_id,actor_kind,event_type,from_status,to_status,details
    ) values (
      p_tenant_id,v_run.case_id,v_run.id,v_actor,'user',
      case when v_next='cancelled' then 'cancelled' else 'cancel_requested' end,
      v_run.status,v_next,'{}'::jsonb
    );
  end if;
  return jsonb_build_object('id',v_run.id,'status',v_next);
end;
$function$;

create or replace function ksi_api.ks_p_recover_expired_lab_leases(
  p_limit integer default 100
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_count integer := 0;
begin
  if coalesce(auth.jwt()->>'role','')<>'service_role' then
    raise exception 'trusted_worker_role_required' using errcode='42501';
  end if;
  if p_limit is null or p_limit not between 1 and 500 then
    raise exception 'invalid_recovery_batch_limit' using errcode='22023';
  end if;
  with expired as (
    select id,tenant_id,case_id,status
    from ksi_private.ks_p_lab_runs
    where status in ('leased','running','cancel_requested','cleanup_pending')
      and lease_until<=clock_timestamp()
    order by lease_until
    limit p_limit
    for update skip locked
  ),
  quarantined as (
    update ksi_private.ks_p_lab_runs r
    set status='quarantined',lease_owner=null,lease_until=null,updated_at=clock_timestamp()
    from expired e where r.id=e.id
    returning r.id,r.tenant_id,r.case_id,e.status as previous_status
  )
  insert into ksi_private.ks_p_lab_run_events(
    tenant_id,case_id,lab_run_id,actor_kind,event_type,from_status,to_status,details
  )
  select tenant_id,case_id,id,'system','quarantined',previous_status,'quarantined',
    jsonb_build_object('reason','lease_expired')
  from quarantined;
  get diagnostics v_count=row_count;
  return jsonb_build_object('quarantinedCount',v_count);
end;
$function$;

revoke all on function ksi_api.ks_p_enqueue_lab_run(uuid,uuid,uuid,jsonb,text) from public, anon;
revoke all on function ksi_api.ks_p_claim_lab_run(text,integer) from public, anon, authenticated;
revoke all on function ksi_api.ks_p_heartbeat_lab_run(uuid,text,integer) from public, anon, authenticated;
revoke all on function ksi_api.ks_p_transition_lab_run(uuid,text,text,boolean,boolean) from public, anon, authenticated;
revoke all on function ksi_api.ks_p_cancel_lab_run(uuid,uuid) from public, anon;
revoke all on function ksi_api.ks_p_recover_expired_lab_leases(integer) from public, anon, authenticated;
grant execute on function ksi_api.ks_p_enqueue_lab_run(uuid,uuid,uuid,jsonb,text) to authenticated;
grant execute on function ksi_api.ks_p_claim_lab_run(text,integer) to service_role;
grant execute on function ksi_api.ks_p_heartbeat_lab_run(uuid,text,integer) to service_role;
grant execute on function ksi_api.ks_p_transition_lab_run(uuid,text,text,boolean,boolean) to service_role;
grant execute on function ksi_api.ks_p_cancel_lab_run(uuid,uuid) to authenticated;
grant execute on function ksi_api.ks_p_recover_expired_lab_leases(integer) to service_role;

    or p_lease_seconds is null or p_lease_seconds not between 15 and 300 then
    raise exception 'invalid_worker_lease_request' using errcode='22023';
  end if;

  select r.* into v_run
  from ksi_private.ks_p_lab_runs r
  join ksi_private.ks_p_authorizations a
    on a.id=r.authorization_id and a.tenant_id=r.tenant_id and a.case_id=r.case_id
  where r.status in ('queued','retry_wait') and r.attempts<r.max_attempts
    and a.verification_status='verified' and a.revoked_at is null
    and a.issued_at<=clock_timestamp() and a.expires_at>clock_timestamp()
    and r.created_at + make_interval(secs => (r.resource_limits->>'timeoutSeconds')::integer) > clock_timestamp()
  order by r.created_at,r.id
  for update of r skip locked
  limit 1;
  if not found then return jsonb_build_object('claimed',false); end if;

  update ksi_private.ks_p_lab_runs
  set status='leased',lease_owner=p_worker_id,
      lease_until=clock_timestamp()+make_interval(secs=>p_lease_seconds),
      attempts=attempts+1,updated_at=clock_timestamp()
  where id=v_run.id
  returning * into v_run;
  return jsonb_build_object('claimed',true,'job',to_jsonb(v_run));
end;
$function$;

create or replace function ksi_api.ks_p_heartbeat_lab_run(
  p_run_id uuid, p_worker_id text, p_lease_seconds integer default 120
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_run ksi_private.ks_p_lab_runs%rowtype;
begin
  if coalesce(auth.jwt()->>'role','')<>'service_role' then
    raise exception 'trusted_worker_role_required' using errcode='42501';
  end if;
  if coalesce(p_worker_id,'') !~ '^[A-Za-z0-9][A-Za-z0-9._:-]{2,127}$'
    or p_lease_seconds is null or p_lease_seconds not between 15 and 300 then
    raise exception 'invalid_worker_lease_request' using errcode='22023';
  end if;
  update ksi_private.ks_p_lab_runs r
  set lease_until=clock_timestamp()+make_interval(secs=>p_lease_seconds),
      updated_at=clock_timestamp()
  where r.id=p_run_id and r.lease_owner=p_worker_id
    and status in ('leased','running','cancel_requested','cleanup_pending')
    and lease_until>clock_timestamp()
    and (status='cleanup_pending' or exists (
      select 1 from ksi_private.ks_p_authorizations a
      where a.id=r.authorization_id and a.tenant_id=r.tenant_id and a.case_id=r.case_id
        and a.verification_status='verified' and a.revoked_at is null
        and a.issued_at<=clock_timestamp() and a.expires_at>clock_timestamp()
    ))
  returning * into v_run;
  if not found then raise exception 'active_worker_lease_not_owned_or_authorization_inactive' using errcode='42501'; end if;
  return jsonb_build_object('id',v_run.id,'status',v_run.status,'leaseUntil',v_run.lease_until);
end;
$function$;

create or replace function ksi_api.ks_p_transition_lab_run(
  p_run_id uuid, p_worker_id text, p_next_status text,
  p_cleanup_verified boolean default false, p_isolation_verified boolean default false
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_run ksi_private.ks_p_lab_runs%rowtype;
  v_now timestamptz := clock_timestamp();
begin
  if coalesce(auth.jwt()->>'role','')<>'service_role' then
    raise exception 'trusted_worker_role_required' using errcode='42501';
  end if;
  if coalesce(p_worker_id,'') !~ '^[A-Za-z0-9][A-Za-z0-9._:-]{2,127}$'
    or p_next_status not in ('running','cleanup_pending','completed','retry_wait','failed','cancelled','quarantined') then
    raise exception 'invalid_lab_run_transition' using errcode='22023';
  end if;
  select * into v_run from ksi_private.ks_p_lab_runs
  where id=p_run_id and lease_owner=p_worker_id
    and status in ('leased','running','cancel_requested','cleanup_pending')
    and lease_until>v_now
  for update;
  if not found then raise exception 'active_worker_lease_not_owned' using errcode='42501'; end if;

  if not (
    (v_run.status='leased' and p_next_status in ('running','cleanup_pending','quarantined'))
    or (v_run.status='running' and p_next_status in ('cleanup_pending','quarantined'))
    or (v_run.status='cancel_requested' and p_next_status in ('cleanup_pending','quarantined'))
    or (v_run.status='cleanup_pending' and p_next_status in ('completed','retry_wait','failed','cancelled','quarantined'))
  ) then raise exception 'lab_run_transition_not_allowed' using errcode='22023'; end if;

  if p_next_status in ('completed','retry_wait','failed','cancelled') and p_cleanup_verified is not true then
    raise exception 'cleanup_attestation_required' using errcode='42501';
  end if;
  if p_next_status='completed' and p_isolation_verified is not true then
    raise exception 'isolation_attestation_required' using errcode='42501';
  end if;
  if p_next_status='retry_wait' and v_run.attempts>=v_run.max_attempts then
    raise exception 'lab_run_retry_budget_exhausted' using errcode='42501';
  end if;

  update ksi_private.ks_p_lab_runs
  set status=p_next_status,
      cleanup_verified_at=case when p_cleanup_verified then v_now else cleanup_verified_at end,
      isolation_verified_at=case when p_isolation_verified then v_now else isolation_verified_at end,
      lease_owner=case when p_next_status in ('completed','retry_wait','failed','cancelled','quarantined') then null else lease_owner end,
      lease_until=case when p_next_status in ('completed','retry_wait','failed','cancelled','quarantined') then null else lease_until end,
      updated_at=v_now
  where id=v_run.id
  returning * into v_run;
  return jsonb_build_object('id',v_run.id,'status',v_run.status,
    'cleanupVerifiedAt',v_run.cleanup_verified_at,'isolationVerifiedAt',v_run.isolation_verified_at);
end;
$function$;

create or replace function ksi_api.ks_p_cancel_lab_run(
  p_tenant_id uuid, p_run_id uuid
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := auth.uid();
  v_run ksi_private.ks_p_lab_runs%rowtype;
  v_next text;
begin
  if v_actor is null then raise exception 'authentication_required' using errcode='42501'; end if;
  if not exists (
    select 1 from ksi_private.ks_p_tenant_members m
    join ksi_private.ks_p_tenants t on t.id=m.tenant_id
    where m.tenant_id=p_tenant_id and m.user_id=v_actor
      and m.status='active' and m.role in ('owner','admin','analyst')
      and t.status='active'
  ) then raise exception 'tenant_membership_required' using errcode='42501'; end if;
  select * into v_run from ksi_private.ks_p_lab_runs
  where id=p_run_id and tenant_id=p_tenant_id for update;
  if not found then raise exception 'lab_run_not_found' using errcode='42501'; end if;
  if v_run.status in ('queued','retry_wait') then
    v_next := 'cancelled';
  elsif v_run.status in ('leased','running') then
    v_next := 'cancel_requested';
  elsif v_run.status in ('cancel_requested','cleanup_pending','cancelled') then
    v_next := v_run.status;
  else
    raise exception 'lab_run_not_cancellable' using errcode='42501';
  end if;
  update ksi_private.ks_p_lab_runs set status=v_next,updated_at=clock_timestamp()
  where id=v_run.id;
  return jsonb_build_object('id',v_run.id,'status',v_next);
end;
$function$;

create or replace function ksi_api.ks_p_recover_expired_lab_leases(
  p_limit integer default 100
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_count integer := 0;
begin
  if coalesce(auth.jwt()->>'role','')<>'service_role' then
    raise exception 'trusted_worker_role_required' using errcode='42501';
  end if;
  if p_limit is null or p_limit not between 1 and 500 then
    raise exception 'invalid_recovery_batch_limit' using errcode='22023';
  end if;
  with expired as (
    select id from ksi_private.ks_p_lab_runs
    where status in ('leased','running','cancel_requested','cleanup_pending')
      and lease_until<=clock_timestamp()
    order by lease_until
    limit p_limit
    for update skip locked
  )
  update ksi_private.ks_p_lab_runs r
  set status='quarantined',lease_owner=null,lease_until=null,updated_at=clock_timestamp()
  from expired e where r.id=e.id;
  get diagnostics v_count=row_count;
  return jsonb_build_object('quarantinedCount',v_count);
end;
$function$;

revoke all on function ksi_api.ks_p_enqueue_lab_run(uuid,uuid,uuid,jsonb,text) from public, anon;
revoke all on function ksi_api.ks_p_claim_lab_run(text,integer) from public, anon, authenticated;
revoke all on function ksi_api.ks_p_heartbeat_lab_run(uuid,text,integer) from public, anon, authenticated;
revoke all on function ksi_api.ks_p_transition_lab_run(uuid,text,text,boolean,boolean) from public, anon, authenticated;
revoke all on function ksi_api.ks_p_cancel_lab_run(uuid,uuid) from public, anon;
revoke all on function ksi_api.ks_p_recover_expired_lab_leases(integer) from public, anon, authenticated;
grant execute on function ksi_api.ks_p_enqueue_lab_run(uuid,uuid,uuid,jsonb,text) to authenticated;
grant execute on function ksi_api.ks_p_claim_lab_run(text,integer) to service_role;
grant execute on function ksi_api.ks_p_heartbeat_lab_run(uuid,text,integer) to service_role;
grant execute on function ksi_api.ks_p_transition_lab_run(uuid,text,text,boolean,boolean) to service_role;
grant execute on function ksi_api.ks_p_cancel_lab_run(uuid,uuid) to authenticated;
grant execute on function ksi_api.ks_p_recover_expired_lab_leases(integer) to service_role;

    or p_next_status not in ('running','cleanup_pending','completed','retry_wait','failed','cancelled','quarantined') then
    raise exception 'invalid_lab_run_transition' using errcode='22023';
  end if;
  select * into v_run from ksi_private.ks_p_lab_runs
  where id=p_run_id and lease_owner=p_worker_id
    and status in ('leased','running','cancel_requested','cleanup_pending')
    and lease_until>v_now
  for update;
  if not found then raise exception 'active_worker_lease_not_owned' using errcode='42501'; end if;

  if not (
    (v_run.status='leased' and p_next_status in ('running','cleanup_pending','quarantined'))
    or (v_run.status='running' and p_next_status in ('cleanup_pending','quarantined'))
    or (v_run.status='cancel_requested' and p_next_status in ('cleanup_pending','quarantined'))
    or (v_run.status='cleanup_pending' and p_next_status in ('completed','retry_wait','failed','cancelled','quarantined'))
  ) then raise exception 'lab_run_transition_not_allowed' using errcode='22023'; end if;

  if p_next_status in ('completed','retry_wait','failed','cancelled') and p_cleanup_verified is not true then
    raise exception 'cleanup_attestation_required' using errcode='42501';
  end if;
  if p_next_status='completed' and p_isolation_verified is not true then
    raise exception 'isolation_attestation_required' using errcode='42501';
  end if;
  if p_next_status='retry_wait' and v_run.attempts>=v_run.max_attempts then
    raise exception 'lab_run_retry_budget_exhausted' using errcode='42501';
  end if;

  update ksi_private.ks_p_lab_runs
  set status=p_next_status,
      cleanup_verified_at=case when p_cleanup_verified then v_now else cleanup_verified_at end,
      isolation_verified_at=case when p_isolation_verified then v_now else isolation_verified_at end,
      lease_owner=case when p_next_status in ('completed','retry_wait','failed','cancelled','quarantined') then null else lease_owner end,
      lease_until=case when p_next_status in ('completed','retry_wait','failed','cancelled','quarantined') then null else lease_until end,
      updated_at=v_now
  where id=v_run.id
  returning * into v_run;
  return jsonb_build_object('id',v_run.id,'status',v_run.status,
    'cleanupVerifiedAt',v_run.cleanup_verified_at,'isolationVerifiedAt',v_run.isolation_verified_at);
end;
$function$;

create or replace function ksi_api.ks_p_cancel_lab_run(
  p_tenant_id uuid, p_run_id uuid
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := auth.uid();
  v_run ksi_private.ks_p_lab_runs%rowtype;
  v_next text;
begin
  if v_actor is null then raise exception 'authentication_required' using errcode='42501'; end if;
  if not exists (
    select 1 from ksi_private.ks_p_tenant_members m
    join ksi_private.ks_p_tenants t on t.id=m.tenant_id
    where m.tenant_id=p_tenant_id and m.user_id=v_actor
      and m.status='active' and m.role in ('owner','admin','analyst')
      and t.status='active'
  ) then raise exception 'tenant_membership_required' using errcode='42501'; end if;
  select * into v_run from ksi_private.ks_p_lab_runs
  where id=p_run_id and tenant_id=p_tenant_id for update;
  if not found then raise exception 'lab_run_not_found' using errcode='42501'; end if;
  if v_run.status in ('queued','retry_wait') then
    v_next := 'cancelled';
  elsif v_run.status in ('leased','running') then
    v_next := 'cancel_requested';
  elsif v_run.status in ('cancel_requested','cleanup_pending','cancelled') then
    v_next := v_run.status;
  else
    raise exception 'lab_run_not_cancellable' using errcode='42501';
  end if;
  update ksi_private.ks_p_lab_runs set status=v_next,updated_at=clock_timestamp()
  where id=v_run.id;
  return jsonb_build_object('id',v_run.id,'status',v_next);
end;
$function$;

create or replace function ksi_api.ks_p_recover_expired_lab_leases(
  p_limit integer default 100
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_count integer := 0;
begin
  if coalesce(auth.jwt()->>'role','')<>'service_role' then
    raise exception 'trusted_worker_role_required' using errcode='42501';
  end if;
  if p_limit is null or p_limit not between 1 and 500 then
    raise exception 'invalid_recovery_batch_limit' using errcode='22023';
  end if;
  with expired as (
    select id from ksi_private.ks_p_lab_runs
    where status in ('leased','running','cancel_requested','cleanup_pending')
      and lease_until<=clock_timestamp()
    order by lease_until
    limit p_limit
    for update skip locked
  )
  update ksi_private.ks_p_lab_runs r
  set status='quarantined',lease_owner=null,lease_until=null,updated_at=clock_timestamp()
  from expired e where r.id=e.id;
  get diagnostics v_count=row_count;
  return jsonb_build_object('quarantinedCount',v_count);
end;
$function$;

revoke all on function ksi_api.ks_p_enqueue_lab_run(uuid,uuid,uuid,jsonb,text) from public, anon;
revoke all on function ksi_api.ks_p_claim_lab_run(text,integer) from public, anon, authenticated;
revoke all on function ksi_api.ks_p_heartbeat_lab_run(uuid,text,integer) from public, anon, authenticated;
revoke all on function ksi_api.ks_p_transition_lab_run(uuid,text,text,boolean,boolean) from public, anon, authenticated;
revoke all on function ksi_api.ks_p_cancel_lab_run(uuid,uuid) from public, anon;
revoke all on function ksi_api.ks_p_recover_expired_lab_leases(integer) from public, anon, authenticated;
grant execute on function ksi_api.ks_p_enqueue_lab_run(uuid,uuid,uuid,jsonb,text) to authenticated;
grant execute on function ksi_api.ks_p_claim_lab_run(text,integer) to service_role;
grant execute on function ksi_api.ks_p_heartbeat_lab_run(uuid,text,integer) to service_role;
grant execute on function ksi_api.ks_p_transition_lab_run(uuid,text,text,boolean,boolean) to service_role;
grant execute on function ksi_api.ks_p_cancel_lab_run(uuid,uuid) to authenticated;
grant execute on function ksi_api.ks_p_recover_expired_lab_leases(integer) to service_role;

    or p_lease_seconds is null or p_lease_seconds not between 15 and 300 then
    raise exception 'invalid_worker_lease_request' using errcode='22023';
  end if;

  select r.* into v_run
  from ksi_private.ks_p_lab_runs r
  join ksi_private.ks_p_authorizations a
    on a.id=r.authorization_id and a.tenant_id=r.tenant_id and a.case_id=r.case_id
  where r.status in ('queued','retry_wait') and r.attempts<r.max_attempts
    and a.verification_status='verified' and a.revoked_at is null
    and a.issued_at<=clock_timestamp() and a.expires_at>clock_timestamp()
    and r.created_at + make_interval(secs => (r.resource_limits->>'timeoutSeconds')::integer) > clock_timestamp()
  order by r.created_at,r.id
  for update of r skip locked
  limit 1;
  if not found then return jsonb_build_object('claimed',false); end if;

  update ksi_private.ks_p_lab_runs
  set status='leased',lease_owner=p_worker_id,
      lease_until=clock_timestamp()+make_interval(secs=>p_lease_seconds),
      attempts=attempts+1,updated_at=clock_timestamp()
  where id=v_run.id
  returning * into v_run;
  return jsonb_build_object('claimed',true,'job',to_jsonb(v_run));
end;
$function$;

create or replace function ksi_api.ks_p_heartbeat_lab_run(
  p_run_id uuid, p_worker_id text, p_lease_seconds integer default 120
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_run ksi_private.ks_p_lab_runs%rowtype;
begin
  if coalesce(auth.jwt()->>'role','')<>'service_role' then
    raise exception 'trusted_worker_role_required' using errcode='42501';
  end if;
  if coalesce(p_worker_id,'') !~ '^[A-Za-z0-9][A-Za-z0-9._:-]{2,127}$'
    or p_lease_seconds is null or p_lease_seconds not between 15 and 300 then
    raise exception 'invalid_worker_lease_request' using errcode='22023';
  end if;
  update ksi_private.ks_p_lab_runs r
  set lease_until=clock_timestamp()+make_interval(secs=>p_lease_seconds),
      updated_at=clock_timestamp()
  where r.id=p_run_id and r.lease_owner=p_worker_id
    and status in ('leased','running','cancel_requested','cleanup_pending')
    and lease_until>clock_timestamp()
    and (status='cleanup_pending' or exists (
      select 1 from ksi_private.ks_p_authorizations a
      where a.id=r.authorization_id and a.tenant_id=r.tenant_id and a.case_id=r.case_id
        and a.verification_status='verified' and a.revoked_at is null
        and a.issued_at<=clock_timestamp() and a.expires_at>clock_timestamp()
    ))
  returning * into v_run;
  if not found then raise exception 'active_worker_lease_not_owned_or_authorization_inactive' using errcode='42501'; end if;
  return jsonb_build_object('id',v_run.id,'status',v_run.status,'leaseUntil',v_run.lease_until);
end;
$function$;

create or replace function ksi_api.ks_p_transition_lab_run(
  p_run_id uuid, p_worker_id text, p_next_status text,
  p_cleanup_verified boolean default false, p_isolation_verified boolean default false
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_run ksi_private.ks_p_lab_runs%rowtype;
  v_now timestamptz := clock_timestamp();
begin
  if coalesce(auth.jwt()->>'role','')<>'service_role' then
    raise exception 'trusted_worker_role_required' using errcode='42501';
  end if;
  if coalesce(p_worker_id,'') !~ '^[A-Za-z0-9][A-Za-z0-9._:-]{2,127}$'
    or p_next_status not in ('running','cleanup_pending','completed','retry_wait','failed','cancelled','quarantined') then
    raise exception 'invalid_lab_run_transition' using errcode='22023';
  end if;
  select * into v_run from ksi_private.ks_p_lab_runs
  where id=p_run_id and lease_owner=p_worker_id
    and status in ('leased','running','cancel_requested','cleanup_pending')
    and lease_until>v_now
  for update;
  if not found then raise exception 'active_worker_lease_not_owned' using errcode='42501'; end if;

  if not (
    (v_run.status='leased' and p_next_status in ('running','cleanup_pending','quarantined'))
    or (v_run.status='running' and p_next_status in ('cleanup_pending','quarantined'))
    or (v_run.status='cancel_requested' and p_next_status in ('cleanup_pending','quarantined'))
    or (v_run.status='cleanup_pending' and p_next_status in ('completed','retry_wait','failed','cancelled','quarantined'))
  ) then raise exception 'lab_run_transition_not_allowed' using errcode='22023'; end if;

  if p_next_status in ('completed','retry_wait','failed','cancelled') and p_cleanup_verified is not true then
    raise exception 'cleanup_attestation_required' using errcode='42501';
  end if;
  if p_next_status='completed' and p_isolation_verified is not true then
    raise exception 'isolation_attestation_required' using errcode='42501';
  end if;
  if p_next_status='retry_wait' and v_run.attempts>=v_run.max_attempts then
    raise exception 'lab_run_retry_budget_exhausted' using errcode='42501';
  end if;

  update ksi_private.ks_p_lab_runs
  set status=p_next_status,
      cleanup_verified_at=case when p_cleanup_verified then v_now else cleanup_verified_at end,
      isolation_verified_at=case when p_isolation_verified then v_now else isolation_verified_at end,
      lease_owner=case when p_next_status in ('completed','retry_wait','failed','cancelled','quarantined') then null else lease_owner end,
      lease_until=case when p_next_status in ('completed','retry_wait','failed','cancelled','quarantined') then null else lease_until end,
      updated_at=v_now
  where id=v_run.id
  returning * into v_run;
  return jsonb_build_object('id',v_run.id,'status',v_run.status,
    'cleanupVerifiedAt',v_run.cleanup_verified_at,'isolationVerifiedAt',v_run.isolation_verified_at);
end;
$function$;

create or replace function ksi_api.ks_p_cancel_lab_run(
  p_tenant_id uuid, p_run_id uuid
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := auth.uid();
  v_run ksi_private.ks_p_lab_runs%rowtype;
  v_next text;
begin
  if v_actor is null then raise exception 'authentication_required' using errcode='42501'; end if;
  if not exists (
    select 1 from ksi_private.ks_p_tenant_members m
    join ksi_private.ks_p_tenants t on t.id=m.tenant_id
    where m.tenant_id=p_tenant_id and m.user_id=v_actor
      and m.status='active' and m.role in ('owner','admin','analyst')
      and t.status='active'
  ) then raise exception 'tenant_membership_required' using errcode='42501'; end if;
  select * into v_run from ksi_private.ks_p_lab_runs
  where id=p_run_id and tenant_id=p_tenant_id for update;
  if not found then raise exception 'lab_run_not_found' using errcode='42501'; end if;
  if v_run.status in ('queued','retry_wait') then
    v_next := 'cancelled';
  elsif v_run.status in ('leased','running') then
    v_next := 'cancel_requested';
  elsif v_run.status in ('cancel_requested','cleanup_pending','cancelled') then
    v_next := v_run.status;
  else
    raise exception 'lab_run_not_cancellable' using errcode='42501';
  end if;
  update ksi_private.ks_p_lab_runs set status=v_next,updated_at=clock_timestamp()
  where id=v_run.id;
  return jsonb_build_object('id',v_run.id,'status',v_next);
end;
$function$;

create or replace function ksi_api.ks_p_recover_expired_lab_leases(
  p_limit integer default 100
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_count integer := 0;
begin
  if coalesce(auth.jwt()->>'role','')<>'service_role' then
    raise exception 'trusted_worker_role_required' using errcode='42501';
  end if;
  if p_limit is null or p_limit not between 1 and 500 then
    raise exception 'invalid_recovery_batch_limit' using errcode='22023';
  end if;
  with expired as (
    select id from ksi_private.ks_p_lab_runs
    where status in ('leased','running','cancel_requested','cleanup_pending')
      and lease_until<=clock_timestamp()
    order by lease_until
    limit p_limit
    for update skip locked
  )
  update ksi_private.ks_p_lab_runs r
  set status='quarantined',lease_owner=null,lease_until=null,updated_at=clock_timestamp()
  from expired e where r.id=e.id;
  get diagnostics v_count=row_count;
  return jsonb_build_object('quarantinedCount',v_count);
end;
$function$;

revoke all on function ksi_api.ks_p_enqueue_lab_run(uuid,uuid,uuid,jsonb,text) from public, anon;
revoke all on function ksi_api.ks_p_claim_lab_run(text,integer) from public, anon, authenticated;
revoke all on function ksi_api.ks_p_heartbeat_lab_run(uuid,text,integer) from public, anon, authenticated;
revoke all on function ksi_api.ks_p_transition_lab_run(uuid,text,text,boolean,boolean) from public, anon, authenticated;
revoke all on function ksi_api.ks_p_cancel_lab_run(uuid,uuid) from public, anon;
revoke all on function ksi_api.ks_p_recover_expired_lab_leases(integer) from public, anon, authenticated;
grant execute on function ksi_api.ks_p_enqueue_lab_run(uuid,uuid,uuid,jsonb,text) to authenticated;
grant execute on function ksi_api.ks_p_claim_lab_run(text,integer) to service_role;
grant execute on function ksi_api.ks_p_heartbeat_lab_run(uuid,text,integer) to service_role;
grant execute on function ksi_api.ks_p_transition_lab_run(uuid,text,text,boolean,boolean) to service_role;
grant execute on function ksi_api.ks_p_cancel_lab_run(uuid,uuid) to authenticated;
grant execute on function ksi_api.ks_p_recover_expired_lab_leases(integer) to service_role;

    or p_lease_seconds is null or p_lease_seconds not between 15 and 300 then
    raise exception 'invalid_worker_lease_request' using errcode='22023';
  end if;

  select r.* into v_run
  from ksi_private.ks_p_lab_runs r
  join ksi_private.ks_p_authorizations a
    on a.id=r.authorization_id and a.tenant_id=r.tenant_id and a.case_id=r.case_id
  where r.status in ('queued','retry_wait') and r.attempts<r.max_attempts
    and a.verification_status='verified' and a.revoked_at is null
    and a.issued_at<=clock_timestamp() and a.expires_at>clock_timestamp()
    and r.created_at + make_interval(secs => (r.resource_limits->>'timeoutSeconds')::integer) > clock_timestamp()
  order by r.created_at,r.id
  for update of r skip locked
  limit 1;
  if not found then return jsonb_build_object('claimed',false); end if;
  v_from_status := v_run.status;

  update ksi_private.ks_p_lab_runs
  set status='leased',lease_owner=p_worker_id,
      lease_until=clock_timestamp()+make_interval(secs=>p_lease_seconds),
      attempts=attempts+1,updated_at=clock_timestamp()
  where id=v_run.id
  returning * into v_run;
  insert into ksi_private.ks_p_lab_run_events(
    tenant_id,case_id,lab_run_id,actor_kind,event_type,from_status,to_status,details
  ) values (
    v_run.tenant_id,v_run.case_id,v_run.id,'worker','claimed',v_from_status,'leased',
    jsonb_build_object('workerId',p_worker_id,'attempt',v_run.attempts)
  );
  return jsonb_build_object('claimed',true,'job',to_jsonb(v_run));
end;
$function$;

create or replace function ksi_api.ks_p_heartbeat_lab_run(
  p_run_id uuid, p_worker_id text, p_lease_seconds integer default 120
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_run ksi_private.ks_p_lab_runs%rowtype;
begin
  if coalesce(auth.jwt()->>'role','')<>'service_role' then
    raise exception 'trusted_worker_role_required' using errcode='42501';
  end if;
  if coalesce(p_worker_id,'') !~ '^[A-Za-z0-9][A-Za-z0-9._:-]{2,127}$'
    or p_lease_seconds is null or p_lease_seconds not between 15 and 300 then
    raise exception 'invalid_worker_lease_request' using errcode='22023';
  end if;
  update ksi_private.ks_p_lab_runs r
  set lease_until=clock_timestamp()+make_interval(secs=>p_lease_seconds),
      updated_at=clock_timestamp()
  where r.id=p_run_id and r.lease_owner=p_worker_id
    and status in ('leased','running','cancel_requested','cleanup_pending')
    and lease_until>clock_timestamp()
    and (status='cleanup_pending' or exists (
      select 1 from ksi_private.ks_p_authorizations a
      where a.id=r.authorization_id and a.tenant_id=r.tenant_id and a.case_id=r.case_id
        and a.verification_status='verified' and a.revoked_at is null
        and a.issued_at<=clock_timestamp() and a.expires_at>clock_timestamp()
    ))
  returning * into v_run;
  if not found then raise exception 'active_worker_lease_not_owned_or_authorization_inactive' using errcode='42501'; end if;
  return jsonb_build_object('id',v_run.id,'status',v_run.status,'leaseUntil',v_run.lease_until);
end;
$function$;

create or replace function ksi_api.ks_p_transition_lab_run(
  p_run_id uuid, p_worker_id text, p_next_status text,
  p_cleanup_verified boolean default false, p_isolation_verified boolean default false
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_run ksi_private.ks_p_lab_runs%rowtype;
  v_now timestamptz := clock_timestamp();
  v_from_status text;
begin
  if coalesce(auth.jwt()->>'role','')<>'service_role' then
    raise exception 'trusted_worker_role_required' using errcode='42501';
  end if;
  if coalesce(p_worker_id,'') !~ '^[A-Za-z0-9][A-Za-z0-9._:-]{2,127}
    raise exception 'invalid_lab_run_transition' using errcode='22023';
  end if;
  select * into v_run from ksi_private.ks_p_lab_runs
  where id=p_run_id and lease_owner=p_worker_id
    and status in ('leased','running','cancel_requested','cleanup_pending')
    and lease_until>v_now
  for update;
  if not found then raise exception 'active_worker_lease_not_owned' using errcode='42501'; end if;
  v_from_status := v_run.status;

  if not (
    (v_run.status='leased' and p_next_status in ('running','cleanup_pending','quarantined'))
    or (v_run.status='running' and p_next_status in ('cleanup_pending','quarantined'))
    or (v_run.status='cancel_requested' and p_next_status in ('cleanup_pending','quarantined'))
    or (v_run.status='cleanup_pending' and p_next_status in ('completed','retry_wait','failed','cancelled','quarantined'))
  ) then raise exception 'lab_run_transition_not_allowed' using errcode='22023'; end if;

  if p_next_status in ('completed','retry_wait','failed','cancelled') and p_cleanup_verified is not true then
    raise exception 'cleanup_attestation_required' using errcode='42501';
  end if;
  if p_next_status='completed' and p_isolation_verified is not true then
    raise exception 'isolation_attestation_required' using errcode='42501';
  end if;
  if p_next_status='retry_wait' and v_run.attempts>=v_run.max_attempts then
    raise exception 'lab_run_retry_budget_exhausted' using errcode='42501';
  end if;

  update ksi_private.ks_p_lab_runs
  set status=p_next_status,
      cleanup_verified_at=case when p_cleanup_verified then v_now else cleanup_verified_at end,
      isolation_verified_at=case when p_isolation_verified then v_now else isolation_verified_at end,
      lease_owner=case when p_next_status in ('completed','retry_wait','failed','cancelled','quarantined') then null else lease_owner end,
      lease_until=case when p_next_status in ('completed','retry_wait','failed','cancelled','quarantined') then null else lease_until end,
      updated_at=v_now
  where id=v_run.id
  returning * into v_run;
  insert into ksi_private.ks_p_lab_run_events(
    tenant_id,case_id,lab_run_id,actor_kind,event_type,from_status,to_status,details
  ) values (
    v_run.tenant_id,v_run.case_id,v_run.id,'worker',
    case when p_next_status='quarantined' then 'quarantined' else 'transitioned' end,
    v_from_status,p_next_status,
    jsonb_build_object('workerId',p_worker_id,'cleanupAttested',p_cleanup_verified,'isolationAttested',p_isolation_verified)
  );
  return jsonb_build_object('id',v_run.id,'status',v_run.status,
    'cleanupVerifiedAt',v_run.cleanup_verified_at,'isolationVerifiedAt',v_run.isolation_verified_at);
end;
$function$;

create or replace function ksi_api.ks_p_cancel_lab_run(
  p_tenant_id uuid, p_run_id uuid
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := auth.uid();
  v_run ksi_private.ks_p_lab_runs%rowtype;
  v_next text;
begin
  if v_actor is null then raise exception 'authentication_required' using errcode='42501'; end if;
  if not exists (
    select 1 from ksi_private.ks_p_tenant_members m
    join ksi_private.ks_p_tenants t on t.id=m.tenant_id
    where m.tenant_id=p_tenant_id and m.user_id=v_actor
      and m.status='active' and m.role in ('owner','admin','analyst')
      and t.status='active'
  ) then raise exception 'tenant_membership_required' using errcode='42501'; end if;
  select * into v_run from ksi_private.ks_p_lab_runs
  where id=p_run_id and tenant_id=p_tenant_id for update;
  if not found then raise exception 'lab_run_not_found' using errcode='42501'; end if;
  if v_run.status in ('queued','retry_wait') then
    v_next := 'cancelled';
  elsif v_run.status in ('leased','running') then
    v_next := 'cancel_requested';
  elsif v_run.status in ('cancel_requested','cleanup_pending','cancelled') then
    v_next := v_run.status;
  else
    raise exception 'lab_run_not_cancellable' using errcode='42501';
  end if;
  update ksi_private.ks_p_lab_runs set status=v_next,updated_at=clock_timestamp()
  where id=v_run.id;
  if v_next<>v_run.status then
    insert into ksi_private.ks_p_lab_run_events(
      tenant_id,case_id,lab_run_id,actor_id,actor_kind,event_type,from_status,to_status,details
    ) values (
      p_tenant_id,v_run.case_id,v_run.id,v_actor,'user',
      case when v_next='cancelled' then 'cancelled' else 'cancel_requested' end,
      v_run.status,v_next,'{}'::jsonb
    );
  end if;
  return jsonb_build_object('id',v_run.id,'status',v_next);
end;
$function$;

create or replace function ksi_api.ks_p_recover_expired_lab_leases(
  p_limit integer default 100
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_count integer := 0;
begin
  if coalesce(auth.jwt()->>'role','')<>'service_role' then
    raise exception 'trusted_worker_role_required' using errcode='42501';
  end if;
  if p_limit is null or p_limit not between 1 and 500 then
    raise exception 'invalid_recovery_batch_limit' using errcode='22023';
  end if;
  with expired as (
    select id,tenant_id,case_id,status
    from ksi_private.ks_p_lab_runs
    where status in ('leased','running','cancel_requested','cleanup_pending')
      and lease_until<=clock_timestamp()
    order by lease_until
    limit p_limit
    for update skip locked
  ),
  quarantined as (
    update ksi_private.ks_p_lab_runs r
    set status='quarantined',lease_owner=null,lease_until=null,updated_at=clock_timestamp()
    from expired e where r.id=e.id
    returning r.id,r.tenant_id,r.case_id,e.status as previous_status
  )
  insert into ksi_private.ks_p_lab_run_events(
    tenant_id,case_id,lab_run_id,actor_kind,event_type,from_status,to_status,details
  )
  select tenant_id,case_id,id,'system','quarantined',previous_status,'quarantined',
    jsonb_build_object('reason','lease_expired')
  from quarantined;
  get diagnostics v_count=row_count;
  return jsonb_build_object('quarantinedCount',v_count);
end;
$function$;

revoke all on function ksi_api.ks_p_enqueue_lab_run(uuid,uuid,uuid,jsonb,text) from public, anon;
revoke all on function ksi_api.ks_p_claim_lab_run(text,integer) from public, anon, authenticated;
revoke all on function ksi_api.ks_p_heartbeat_lab_run(uuid,text,integer) from public, anon, authenticated;
revoke all on function ksi_api.ks_p_transition_lab_run(uuid,text,text,boolean,boolean) from public, anon, authenticated;
revoke all on function ksi_api.ks_p_cancel_lab_run(uuid,uuid) from public, anon;
revoke all on function ksi_api.ks_p_recover_expired_lab_leases(integer) from public, anon, authenticated;
grant execute on function ksi_api.ks_p_enqueue_lab_run(uuid,uuid,uuid,jsonb,text) to authenticated;
grant execute on function ksi_api.ks_p_claim_lab_run(text,integer) to service_role;
grant execute on function ksi_api.ks_p_heartbeat_lab_run(uuid,text,integer) to service_role;
grant execute on function ksi_api.ks_p_transition_lab_run(uuid,text,text,boolean,boolean) to service_role;
grant execute on function ksi_api.ks_p_cancel_lab_run(uuid,uuid) to authenticated;
grant execute on function ksi_api.ks_p_recover_expired_lab_leases(integer) to service_role;

    or p_lease_seconds is null or p_lease_seconds not between 15 and 300 then
    raise exception 'invalid_worker_lease_request' using errcode='22023';
  end if;

  select r.* into v_run
  from ksi_private.ks_p_lab_runs r
  join ksi_private.ks_p_authorizations a
    on a.id=r.authorization_id and a.tenant_id=r.tenant_id and a.case_id=r.case_id
  where r.status in ('queued','retry_wait') and r.attempts<r.max_attempts
    and a.verification_status='verified' and a.revoked_at is null
    and a.issued_at<=clock_timestamp() and a.expires_at>clock_timestamp()
    and r.created_at + make_interval(secs => (r.resource_limits->>'timeoutSeconds')::integer) > clock_timestamp()
  order by r.created_at,r.id
  for update of r skip locked
  limit 1;
  if not found then return jsonb_build_object('claimed',false); end if;

  update ksi_private.ks_p_lab_runs
  set status='leased',lease_owner=p_worker_id,
      lease_until=clock_timestamp()+make_interval(secs=>p_lease_seconds),
      attempts=attempts+1,updated_at=clock_timestamp()
  where id=v_run.id
  returning * into v_run;
  return jsonb_build_object('claimed',true,'job',to_jsonb(v_run));
end;
$function$;

create or replace function ksi_api.ks_p_heartbeat_lab_run(
  p_run_id uuid, p_worker_id text, p_lease_seconds integer default 120
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_run ksi_private.ks_p_lab_runs%rowtype;
begin
  if coalesce(auth.jwt()->>'role','')<>'service_role' then
    raise exception 'trusted_worker_role_required' using errcode='42501';
  end if;
  if coalesce(p_worker_id,'') !~ '^[A-Za-z0-9][A-Za-z0-9._:-]{2,127}$'
    or p_lease_seconds is null or p_lease_seconds not between 15 and 300 then
    raise exception 'invalid_worker_lease_request' using errcode='22023';
  end if;
  update ksi_private.ks_p_lab_runs r
  set lease_until=clock_timestamp()+make_interval(secs=>p_lease_seconds),
      updated_at=clock_timestamp()
  where r.id=p_run_id and r.lease_owner=p_worker_id
    and status in ('leased','running','cancel_requested','cleanup_pending')
    and lease_until>clock_timestamp()
    and (status='cleanup_pending' or exists (
      select 1 from ksi_private.ks_p_authorizations a
      where a.id=r.authorization_id and a.tenant_id=r.tenant_id and a.case_id=r.case_id
        and a.verification_status='verified' and a.revoked_at is null
        and a.issued_at<=clock_timestamp() and a.expires_at>clock_timestamp()
    ))
  returning * into v_run;
  if not found then raise exception 'active_worker_lease_not_owned_or_authorization_inactive' using errcode='42501'; end if;
  return jsonb_build_object('id',v_run.id,'status',v_run.status,'leaseUntil',v_run.lease_until);
end;
$function$;

create or replace function ksi_api.ks_p_transition_lab_run(
  p_run_id uuid, p_worker_id text, p_next_status text,
  p_cleanup_verified boolean default false, p_isolation_verified boolean default false
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_run ksi_private.ks_p_lab_runs%rowtype;
  v_now timestamptz := clock_timestamp();
begin
  if coalesce(auth.jwt()->>'role','')<>'service_role' then
    raise exception 'trusted_worker_role_required' using errcode='42501';
  end if;
  if coalesce(p_worker_id,'') !~ '^[A-Za-z0-9][A-Za-z0-9._:-]{2,127}$'
    or p_next_status not in ('running','cleanup_pending','completed','retry_wait','failed','cancelled','quarantined') then
    raise exception 'invalid_lab_run_transition' using errcode='22023';
  end if;
  select * into v_run from ksi_private.ks_p_lab_runs
  where id=p_run_id and lease_owner=p_worker_id
    and status in ('leased','running','cancel_requested','cleanup_pending')
    and lease_until>v_now
  for update;
  if not found then raise exception 'active_worker_lease_not_owned' using errcode='42501'; end if;

  if not (
    (v_run.status='leased' and p_next_status in ('running','cleanup_pending','quarantined'))
    or (v_run.status='running' and p_next_status in ('cleanup_pending','quarantined'))
    or (v_run.status='cancel_requested' and p_next_status in ('cleanup_pending','quarantined'))
    or (v_run.status='cleanup_pending' and p_next_status in ('completed','retry_wait','failed','cancelled','quarantined'))
  ) then raise exception 'lab_run_transition_not_allowed' using errcode='22023'; end if;

  if p_next_status in ('completed','retry_wait','failed','cancelled') and p_cleanup_verified is not true then
    raise exception 'cleanup_attestation_required' using errcode='42501';
  end if;
  if p_next_status='completed' and p_isolation_verified is not true then
    raise exception 'isolation_attestation_required' using errcode='42501';
  end if;
  if p_next_status='retry_wait' and v_run.attempts>=v_run.max_attempts then
    raise exception 'lab_run_retry_budget_exhausted' using errcode='42501';
  end if;

  update ksi_private.ks_p_lab_runs
  set status=p_next_status,
      cleanup_verified_at=case when p_cleanup_verified then v_now else cleanup_verified_at end,
      isolation_verified_at=case when p_isolation_verified then v_now else isolation_verified_at end,
      lease_owner=case when p_next_status in ('completed','retry_wait','failed','cancelled','quarantined') then null else lease_owner end,
      lease_until=case when p_next_status in ('completed','retry_wait','failed','cancelled','quarantined') then null else lease_until end,
      updated_at=v_now
  where id=v_run.id
  returning * into v_run;
  return jsonb_build_object('id',v_run.id,'status',v_run.status,
    'cleanupVerifiedAt',v_run.cleanup_verified_at,'isolationVerifiedAt',v_run.isolation_verified_at);
end;
$function$;

create or replace function ksi_api.ks_p_cancel_lab_run(
  p_tenant_id uuid, p_run_id uuid
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := auth.uid();
  v_run ksi_private.ks_p_lab_runs%rowtype;
  v_next text;
begin
  if v_actor is null then raise exception 'authentication_required' using errcode='42501'; end if;
  if not exists (
    select 1 from ksi_private.ks_p_tenant_members m
    join ksi_private.ks_p_tenants t on t.id=m.tenant_id
    where m.tenant_id=p_tenant_id and m.user_id=v_actor
      and m.status='active' and m.role in ('owner','admin','analyst')
      and t.status='active'
  ) then raise exception 'tenant_membership_required' using errcode='42501'; end if;
  select * into v_run from ksi_private.ks_p_lab_runs
  where id=p_run_id and tenant_id=p_tenant_id for update;
  if not found then raise exception 'lab_run_not_found' using errcode='42501'; end if;
  if v_run.status in ('queued','retry_wait') then
    v_next := 'cancelled';
  elsif v_run.status in ('leased','running') then
    v_next := 'cancel_requested';
  elsif v_run.status in ('cancel_requested','cleanup_pending','cancelled') then
    v_next := v_run.status;
  else
    raise exception 'lab_run_not_cancellable' using errcode='42501';
  end if;
  update ksi_private.ks_p_lab_runs set status=v_next,updated_at=clock_timestamp()
  where id=v_run.id;
  return jsonb_build_object('id',v_run.id,'status',v_next);
end;
$function$;

create or replace function ksi_api.ks_p_recover_expired_lab_leases(
  p_limit integer default 100
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_count integer := 0;
begin
  if coalesce(auth.jwt()->>'role','')<>'service_role' then
    raise exception 'trusted_worker_role_required' using errcode='42501';
  end if;
  if p_limit is null or p_limit not between 1 and 500 then
    raise exception 'invalid_recovery_batch_limit' using errcode='22023';
  end if;
  with expired as (
    select id from ksi_private.ks_p_lab_runs
    where status in ('leased','running','cancel_requested','cleanup_pending')
      and lease_until<=clock_timestamp()
    order by lease_until
    limit p_limit
    for update skip locked
  )
  update ksi_private.ks_p_lab_runs r
  set status='quarantined',lease_owner=null,lease_until=null,updated_at=clock_timestamp()
  from expired e where r.id=e.id;
  get diagnostics v_count=row_count;
  return jsonb_build_object('quarantinedCount',v_count);
end;
$function$;

revoke all on function ksi_api.ks_p_enqueue_lab_run(uuid,uuid,uuid,jsonb,text) from public, anon;
revoke all on function ksi_api.ks_p_claim_lab_run(text,integer) from public, anon, authenticated;
revoke all on function ksi_api.ks_p_heartbeat_lab_run(uuid,text,integer) from public, anon, authenticated;
revoke all on function ksi_api.ks_p_transition_lab_run(uuid,text,text,boolean,boolean) from public, anon, authenticated;
revoke all on function ksi_api.ks_p_cancel_lab_run(uuid,uuid) from public, anon;
revoke all on function ksi_api.ks_p_recover_expired_lab_leases(integer) from public, anon, authenticated;
grant execute on function ksi_api.ks_p_enqueue_lab_run(uuid,uuid,uuid,jsonb,text) to authenticated;
grant execute on function ksi_api.ks_p_claim_lab_run(text,integer) to service_role;
grant execute on function ksi_api.ks_p_heartbeat_lab_run(uuid,text,integer) to service_role;
grant execute on function ksi_api.ks_p_transition_lab_run(uuid,text,text,boolean,boolean) to service_role;
grant execute on function ksi_api.ks_p_cancel_lab_run(uuid,uuid) to authenticated;
grant execute on function ksi_api.ks_p_recover_expired_lab_leases(integer) to service_role;

    or p_next_status not in ('running','cleanup_pending','completed','retry_wait','failed','cancelled','quarantined') then
    raise exception 'invalid_lab_run_transition' using errcode='22023';
  end if;
  select * into v_run from ksi_private.ks_p_lab_runs
  where id=p_run_id and lease_owner=p_worker_id
    and status in ('leased','running','cancel_requested','cleanup_pending')
    and lease_until>v_now
  for update;
  if not found then raise exception 'active_worker_lease_not_owned' using errcode='42501'; end if;

  if not (
    (v_run.status='leased' and p_next_status in ('running','cleanup_pending','quarantined'))
    or (v_run.status='running' and p_next_status in ('cleanup_pending','quarantined'))
    or (v_run.status='cancel_requested' and p_next_status in ('cleanup_pending','quarantined'))
    or (v_run.status='cleanup_pending' and p_next_status in ('completed','retry_wait','failed','cancelled','quarantined'))
  ) then raise exception 'lab_run_transition_not_allowed' using errcode='22023'; end if;

  if p_next_status in ('completed','retry_wait','failed','cancelled') and p_cleanup_verified is not true then
    raise exception 'cleanup_attestation_required' using errcode='42501';
  end if;
  if p_next_status='completed' and p_isolation_verified is not true then
    raise exception 'isolation_attestation_required' using errcode='42501';
  end if;
  if p_next_status='retry_wait' and v_run.attempts>=v_run.max_attempts then
    raise exception 'lab_run_retry_budget_exhausted' using errcode='42501';
  end if;

  update ksi_private.ks_p_lab_runs
  set status=p_next_status,
      cleanup_verified_at=case when p_cleanup_verified then v_now else cleanup_verified_at end,
      isolation_verified_at=case when p_isolation_verified then v_now else isolation_verified_at end,
      lease_owner=case when p_next_status in ('completed','retry_wait','failed','cancelled','quarantined') then null else lease_owner end,
      lease_until=case when p_next_status in ('completed','retry_wait','failed','cancelled','quarantined') then null else lease_until end,
      updated_at=v_now
  where id=v_run.id
  returning * into v_run;
  return jsonb_build_object('id',v_run.id,'status',v_run.status,
    'cleanupVerifiedAt',v_run.cleanup_verified_at,'isolationVerifiedAt',v_run.isolation_verified_at);
end;
$function$;

create or replace function ksi_api.ks_p_cancel_lab_run(
  p_tenant_id uuid, p_run_id uuid
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := auth.uid();
  v_run ksi_private.ks_p_lab_runs%rowtype;
  v_next text;
begin
  if v_actor is null then raise exception 'authentication_required' using errcode='42501'; end if;
  if not exists (
    select 1 from ksi_private.ks_p_tenant_members m
    join ksi_private.ks_p_tenants t on t.id=m.tenant_id
    where m.tenant_id=p_tenant_id and m.user_id=v_actor
      and m.status='active' and m.role in ('owner','admin','analyst')
      and t.status='active'
  ) then raise exception 'tenant_membership_required' using errcode='42501'; end if;
  select * into v_run from ksi_private.ks_p_lab_runs
  where id=p_run_id and tenant_id=p_tenant_id for update;
  if not found then raise exception 'lab_run_not_found' using errcode='42501'; end if;
  if v_run.status in ('queued','retry_wait') then
    v_next := 'cancelled';
  elsif v_run.status in ('leased','running') then
    v_next := 'cancel_requested';
  elsif v_run.status in ('cancel_requested','cleanup_pending','cancelled') then
    v_next := v_run.status;
  else
    raise exception 'lab_run_not_cancellable' using errcode='42501';
  end if;
  update ksi_private.ks_p_lab_runs set status=v_next,updated_at=clock_timestamp()
  where id=v_run.id;
  return jsonb_build_object('id',v_run.id,'status',v_next);
end;
$function$;

create or replace function ksi_api.ks_p_recover_expired_lab_leases(
  p_limit integer default 100
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_count integer := 0;
begin
  if coalesce(auth.jwt()->>'role','')<>'service_role' then
    raise exception 'trusted_worker_role_required' using errcode='42501';
  end if;
  if p_limit is null or p_limit not between 1 and 500 then
    raise exception 'invalid_recovery_batch_limit' using errcode='22023';
  end if;
  with expired as (
    select id from ksi_private.ks_p_lab_runs
    where status in ('leased','running','cancel_requested','cleanup_pending')
      and lease_until<=clock_timestamp()
    order by lease_until
    limit p_limit
    for update skip locked
  )
  update ksi_private.ks_p_lab_runs r
  set status='quarantined',lease_owner=null,lease_until=null,updated_at=clock_timestamp()
  from expired e where r.id=e.id;
  get diagnostics v_count=row_count;
  return jsonb_build_object('quarantinedCount',v_count);
end;
$function$;

revoke all on function ksi_api.ks_p_enqueue_lab_run(uuid,uuid,uuid,jsonb,text) from public, anon;
revoke all on function ksi_api.ks_p_claim_lab_run(text,integer) from public, anon, authenticated;
revoke all on function ksi_api.ks_p_heartbeat_lab_run(uuid,text,integer) from public, anon, authenticated;
revoke all on function ksi_api.ks_p_transition_lab_run(uuid,text,text,boolean,boolean) from public, anon, authenticated;
revoke all on function ksi_api.ks_p_cancel_lab_run(uuid,uuid) from public, anon;
revoke all on function ksi_api.ks_p_recover_expired_lab_leases(integer) from public, anon, authenticated;
grant execute on function ksi_api.ks_p_enqueue_lab_run(uuid,uuid,uuid,jsonb,text) to authenticated;
grant execute on function ksi_api.ks_p_claim_lab_run(text,integer) to service_role;
grant execute on function ksi_api.ks_p_heartbeat_lab_run(uuid,text,integer) to service_role;
grant execute on function ksi_api.ks_p_transition_lab_run(uuid,text,text,boolean,boolean) to service_role;
grant execute on function ksi_api.ks_p_cancel_lab_run(uuid,uuid) to authenticated;
grant execute on function ksi_api.ks_p_recover_expired_lab_leases(integer) to service_role;

    or p_lease_seconds is null or p_lease_seconds not between 15 and 300 then
    raise exception 'invalid_worker_lease_request' using errcode='22023';
  end if;

  select r.* into v_run
  from ksi_private.ks_p_lab_runs r
  join ksi_private.ks_p_authorizations a
    on a.id=r.authorization_id and a.tenant_id=r.tenant_id and a.case_id=r.case_id
  where r.status in ('queued','retry_wait') and r.attempts<r.max_attempts
    and a.verification_status='verified' and a.revoked_at is null
    and a.issued_at<=clock_timestamp() and a.expires_at>clock_timestamp()
    and r.created_at + make_interval(secs => (r.resource_limits->>'timeoutSeconds')::integer) > clock_timestamp()
  order by r.created_at,r.id
  for update of r skip locked
  limit 1;
  if not found then return jsonb_build_object('claimed',false); end if;

  update ksi_private.ks_p_lab_runs
  set status='leased',lease_owner=p_worker_id,
      lease_until=clock_timestamp()+make_interval(secs=>p_lease_seconds),
      attempts=attempts+1,updated_at=clock_timestamp()
  where id=v_run.id
  returning * into v_run;
  return jsonb_build_object('claimed',true,'job',to_jsonb(v_run));
end;
$function$;

create or replace function ksi_api.ks_p_heartbeat_lab_run(
  p_run_id uuid, p_worker_id text, p_lease_seconds integer default 120
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_run ksi_private.ks_p_lab_runs%rowtype;
begin
  if coalesce(auth.jwt()->>'role','')<>'service_role' then
    raise exception 'trusted_worker_role_required' using errcode='42501';
  end if;
  if coalesce(p_worker_id,'') !~ '^[A-Za-z0-9][A-Za-z0-9._:-]{2,127}$'
    or p_lease_seconds is null or p_lease_seconds not between 15 and 300 then
    raise exception 'invalid_worker_lease_request' using errcode='22023';
  end if;
  update ksi_private.ks_p_lab_runs r
  set lease_until=clock_timestamp()+make_interval(secs=>p_lease_seconds),
      updated_at=clock_timestamp()
  where r.id=p_run_id and r.lease_owner=p_worker_id
    and status in ('leased','running','cancel_requested','cleanup_pending')
    and lease_until>clock_timestamp()
    and (status='cleanup_pending' or exists (
      select 1 from ksi_private.ks_p_authorizations a
      where a.id=r.authorization_id and a.tenant_id=r.tenant_id and a.case_id=r.case_id
        and a.verification_status='verified' and a.revoked_at is null
        and a.issued_at<=clock_timestamp() and a.expires_at>clock_timestamp()
    ))
  returning * into v_run;
  if not found then raise exception 'active_worker_lease_not_owned_or_authorization_inactive' using errcode='42501'; end if;
  return jsonb_build_object('id',v_run.id,'status',v_run.status,'leaseUntil',v_run.lease_until);
end;
$function$;

create or replace function ksi_api.ks_p_transition_lab_run(
  p_run_id uuid, p_worker_id text, p_next_status text,
  p_cleanup_verified boolean default false, p_isolation_verified boolean default false
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_run ksi_private.ks_p_lab_runs%rowtype;
  v_now timestamptz := clock_timestamp();
begin
  if coalesce(auth.jwt()->>'role','')<>'service_role' then
    raise exception 'trusted_worker_role_required' using errcode='42501';
  end if;
  if coalesce(p_worker_id,'') !~ '^[A-Za-z0-9][A-Za-z0-9._:-]{2,127}$'
    or p_next_status not in ('running','cleanup_pending','completed','retry_wait','failed','cancelled','quarantined') then
    raise exception 'invalid_lab_run_transition' using errcode='22023';
  end if;
  select * into v_run from ksi_private.ks_p_lab_runs
  where id=p_run_id and lease_owner=p_worker_id
    and status in ('leased','running','cancel_requested','cleanup_pending')
    and lease_until>v_now
  for update;
  if not found then raise exception 'active_worker_lease_not_owned' using errcode='42501'; end if;

  if not (
    (v_run.status='leased' and p_next_status in ('running','cleanup_pending','quarantined'))
    or (v_run.status='running' and p_next_status in ('cleanup_pending','quarantined'))
    or (v_run.status='cancel_requested' and p_next_status in ('cleanup_pending','quarantined'))
    or (v_run.status='cleanup_pending' and p_next_status in ('completed','retry_wait','failed','cancelled','quarantined'))
  ) then raise exception 'lab_run_transition_not_allowed' using errcode='22023'; end if;

  if p_next_status in ('completed','retry_wait','failed','cancelled') and p_cleanup_verified is not true then
    raise exception 'cleanup_attestation_required' using errcode='42501';
  end if;
  if p_next_status='completed' and p_isolation_verified is not true then
    raise exception 'isolation_attestation_required' using errcode='42501';
  end if;
  if p_next_status='retry_wait' and v_run.attempts>=v_run.max_attempts then
    raise exception 'lab_run_retry_budget_exhausted' using errcode='42501';
  end if;

  update ksi_private.ks_p_lab_runs
  set status=p_next_status,
      cleanup_verified_at=case when p_cleanup_verified then v_now else cleanup_verified_at end,
      isolation_verified_at=case when p_isolation_verified then v_now else isolation_verified_at end,
      lease_owner=case when p_next_status in ('completed','retry_wait','failed','cancelled','quarantined') then null else lease_owner end,
      lease_until=case when p_next_status in ('completed','retry_wait','failed','cancelled','quarantined') then null else lease_until end,
      updated_at=v_now
  where id=v_run.id
  returning * into v_run;
  return jsonb_build_object('id',v_run.id,'status',v_run.status,
    'cleanupVerifiedAt',v_run.cleanup_verified_at,'isolationVerifiedAt',v_run.isolation_verified_at);
end;
$function$;

create or replace function ksi_api.ks_p_cancel_lab_run(
  p_tenant_id uuid, p_run_id uuid
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_actor uuid := auth.uid();
  v_run ksi_private.ks_p_lab_runs%rowtype;
  v_next text;
begin
  if v_actor is null then raise exception 'authentication_required' using errcode='42501'; end if;
  if not exists (
    select 1 from ksi_private.ks_p_tenant_members m
    join ksi_private.ks_p_tenants t on t.id=m.tenant_id
    where m.tenant_id=p_tenant_id and m.user_id=v_actor
      and m.status='active' and m.role in ('owner','admin','analyst')
      and t.status='active'
  ) then raise exception 'tenant_membership_required' using errcode='42501'; end if;
  select * into v_run from ksi_private.ks_p_lab_runs
  where id=p_run_id and tenant_id=p_tenant_id for update;
  if not found then raise exception 'lab_run_not_found' using errcode='42501'; end if;
  if v_run.status in ('queued','retry_wait') then
    v_next := 'cancelled';
  elsif v_run.status in ('leased','running') then
    v_next := 'cancel_requested';
  elsif v_run.status in ('cancel_requested','cleanup_pending','cancelled') then
    v_next := v_run.status;
  else
    raise exception 'lab_run_not_cancellable' using errcode='42501';
  end if;
  update ksi_private.ks_p_lab_runs set status=v_next,updated_at=clock_timestamp()
  where id=v_run.id;
  return jsonb_build_object('id',v_run.id,'status',v_next);
end;
$function$;

create or replace function ksi_api.ks_p_recover_expired_lab_leases(
  p_limit integer default 100
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_count integer := 0;
begin
  if coalesce(auth.jwt()->>'role','')<>'service_role' then
    raise exception 'trusted_worker_role_required' using errcode='42501';
  end if;
  if p_limit is null or p_limit not between 1 and 500 then
    raise exception 'invalid_recovery_batch_limit' using errcode='22023';
  end if;
  with expired as (
    select id from ksi_private.ks_p_lab_runs
    where status in ('leased','running','cancel_requested','cleanup_pending')
      and lease_until<=clock_timestamp()
    order by lease_until
    limit p_limit
    for update skip locked
  )
  update ksi_private.ks_p_lab_runs r
  set status='quarantined',lease_owner=null,lease_until=null,updated_at=clock_timestamp()
  from expired e where r.id=e.id;
  get diagnostics v_count=row_count;
  return jsonb_build_object('quarantinedCount',v_count);
end;
$function$;

revoke all on function ksi_api.ks_p_enqueue_lab_run(uuid,uuid,uuid,jsonb,text) from public, anon;
revoke all on function ksi_api.ks_p_claim_lab_run(text,integer) from public, anon, authenticated;
revoke all on function ksi_api.ks_p_heartbeat_lab_run(uuid,text,integer) from public, anon, authenticated;
revoke all on function ksi_api.ks_p_transition_lab_run(uuid,text,text,boolean,boolean) from public, anon, authenticated;
revoke all on function ksi_api.ks_p_cancel_lab_run(uuid,uuid) from public, anon;
revoke all on function ksi_api.ks_p_recover_expired_lab_leases(integer) from public, anon, authenticated;
grant execute on function ksi_api.ks_p_enqueue_lab_run(uuid,uuid,uuid,jsonb,text) to authenticated;
grant execute on function ksi_api.ks_p_claim_lab_run(text,integer) to service_role;
grant execute on function ksi_api.ks_p_heartbeat_lab_run(uuid,text,integer) to service_role;
grant execute on function ksi_api.ks_p_transition_lab_run(uuid,text,text,boolean,boolean) to service_role;
grant execute on function ksi_api.ks_p_cancel_lab_run(uuid,uuid) to authenticated;
grant execute on function ksi_api.ks_p_recover_expired_lab_leases(integer) to service_role;
