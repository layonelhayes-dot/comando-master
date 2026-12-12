import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const schema = readFileSync("docs/sql/KS-P-PERSISTENCE-SCHEMA-PROPOSAL.sql", "utf8");

describe("KS-P private persistence schema proposal", () => {
  it("defines tenant isolation before tenant-owned records", () => {
    for (const table of [
      "ks_p_tenants",
      "ks_p_tenant_members",
      "ks_p_cases",
      "ks_p_trusted_signer_keys",
      "ks_p_authorizations",
      "ks_p_evidence_events",
      "ks_p_lab_runs",
      "ks_p_response_approvals",
      "ks_p_detection_events",
    ]) {
      expect(schema).toContain(`create table if not exists ksi_private.${table}`);
      expect(schema).toContain(`alter table ksi_private.${table} enable row level security`);
    }
  });

  it("binds authorization, evidence and lab records to the same tenant and case", () => {
    expect(schema).toContain("foreign key (case_id, tenant_id) references ksi_private.ks_p_cases(id, tenant_id)");
    expect(schema).toContain("foreign key (tenant_id, signer_key_fingerprint)");
    expect(schema).toContain("foreign key (authorization_id, tenant_id, case_id)");
    expect(schema).toContain("verification_status text not null default 'pending'");
  });

  it("accepts only public P-256 signer keys", () => {
    expect(schema).toContain("public_jwk ?& array['kty','crv','x','y']");
    expect(schema).toContain("public_jwk->>'crv' = 'P-256'");
    expect(schema).toContain("not (public_jwk ? 'd')");
  });

  it("keeps the evidence event table append-only through ordinary grants", () => {
    expect(schema).toContain("revoke all on ksi_private.ks_p_evidence_events from public, anon, authenticated, service_role");
    expect(schema).toContain("grant select, insert on ksi_private.ks_p_evidence_events to service_role");
    expect(schema).toContain("revoke all on ksi_private.ks_p_detection_events from public, anon, authenticated, service_role");
    expect(schema).toContain("grant select, insert on ksi_private.ks_p_detection_events to service_role");
    expect(schema).not.toMatch(/grant[^;]*update[^;]*ks_p_detection_events/is);
    expect(schema).not.toMatch(/grant[^;]*delete[^;]*ks_p_detection_events/is);
    expect(schema).not.toMatch(/grant[^;]*update[^;]*ks_p_evidence_events/is);
    expect(schema).not.toMatch(/grant[^;]*delete[^;]*ks_p_evidence_events/is);
  });

  it("keeps all private tables inaccessible to client roles", () => {
    expect(schema).toContain("revoke all on all tables in schema ksi_private from public, anon, authenticated");
    expect(schema).toContain("revoke all on schema ksi_private from public, anon, authenticated");
    expect(schema).not.toMatch(/grant\s+execute\s+on\s+function/i);
  });

  it("does not pretend RPCs or production deployment are included in the schema proposal", () => {
    expect(schema).toContain("DESIGN ONLY");
    expect(schema).toContain("No RPCs are defined in this schema proposal");
    expect(schema).not.toMatch(/create\s+(or\s+replace\s+)?function/i);
  });
});
