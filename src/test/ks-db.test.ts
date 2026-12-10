import { describe, expect, it } from "vitest";
import { buildDeletePlan, buildInsertPlan, buildSelectPlan, buildUpdatePlan, canRunDatabasePlan, planSchemaMigration, validateDatabaseIdentifier, validateTableDefinition } from "../lib/specialists/ks-db";

describe("KS-DB", () => {
  it("validates identifiers and table schemas", () => {
    expect(validateDatabaseIdentifier("customer_records")).toBe(true);
    expect(validateDatabaseIdentifier("customers; DROP TABLE users")).toBe(false);
    expect(validateTableDefinition({ name: "customers", columns: [{ name: "id", type: "integer", primaryKey: true }, { name: "name", type: "text", nullable: false }] }).valid).toBe(true);
    expect(validateTableDefinition(null as never).valid).toBe(false);
    expect(validateTableDefinition({ name: "customers", columns: [] }).valid).toBe(false);
  });
  it("builds parameterized select queries", () => {
    const plan = buildSelectPlan({ dialect: "postgres", table: "customers", columns: ["id", "name"], filters: [{ column: "name", operator: "eq", value: "'; DROP TABLE x; --" }], limit: 20 });
    expect(plan.sql).toContain("$1");
    expect(plan.params).toEqual(["'; DROP TABLE x; --"]);
    expect(plan.readOnly).toBe(true);
  });
  it("rejects invalid runtime operators, values, directions and dialects", () => {
    expect(() => buildSelectPlan({ dialect: "postgres", table: "t", columns: ["id"], filters: [{ column: "id", operator: "raw-sql" as never, value: "x" }] })).toThrow(/operator/i);
    expect(() => buildSelectPlan({ dialect: "postgres", table: "t", columns: ["id"], orderBy: { column: "id", direction: "desc; DROP TABLE t" as never } })).toThrow(/direction/i);
    expect(() => buildSelectPlan({ dialect: "mysql" as never, table: "t", columns: ["id"] })).toThrow(/dialect/i);
    expect(() => buildInsertPlan({ dialect: "sqlite", table: "t", values: { x: { nested: true } as never } })).toThrow(/Query values/i);
  });
  it("blocks unfiltered update and delete operations", () => {
    expect(() => buildUpdatePlan({ dialect: "sqlite", table: "customers", values: { name: "A" }, filters: [] })).toThrow();
    expect(() => buildDeletePlan({ dialect: "sqlite", table: "customers", filters: [] })).toThrow();
  });
  it("requires owner approval for writes and destructive schema operations", () => {
    const insert = buildInsertPlan({ dialect: "sqlite", table: "customers", values: { name: "A" } });
    expect(canRunDatabasePlan(insert, { permissions: ["database:write"], ownerApproved: false })).toBe(false);
    expect(canRunDatabasePlan(insert, { permissions: ["database:write"], ownerApproved: true })).toBe(true);
    expect(planSchemaMigration({ dialect: "sqlite", table: { name: "customers", columns: [{ name: "id", type: "integer", primaryKey: true }] }, operation: "drop" }).destructive).toBe(true);
    expect(() => planSchemaMigration({ dialect: "sqlite", table: { name: "customers", columns: [] }, operation: "truncate" as never })).toThrow(/operation/i);
  });
});
