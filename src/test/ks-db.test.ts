import { describe, expect, it } from "vitest";
import { buildDeletePlan, buildInsertPlan, buildSelectPlan, buildUpdatePlan, canRunDatabasePlan, planSchemaMigration, validateDatabaseIdentifier, validateTableDefinition } from "../lib/specialists/ks-db";

describe("KS-DB", () => {
  it("validates identifiers and table schemas", () => {
    expect(validateDatabaseIdentifier("customer_records")).toBe(true);
    expect(validateDatabaseIdentifier("customers; DROP TABLE users")).toBe(false);
    expect(validateTableDefinition({ name: "customers", columns: [{ name: "id", type: "integer", primaryKey: true }, { name: "name", type: "text", nullable: false }] }).valid).toBe(true);
  });
  it("builds parameterized select queries", () => {
    const plan = buildSelectPlan({ dialect: "postgres", table: "customers", columns: ["id", "name"], filters: [{ column: "name", operator: "eq", value: "'; DROP TABLE x; --" }], limit: 20 });
    expect(plan.sql).toContain("$1");
    expect(plan.params).toEqual(["'; DROP TABLE x; --"]);
    expect(plan.readOnly).toBe(true);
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
  });
  it("rejects malformed runtime schemas, dialects and filter operators", () => {
    expect(validateTableDefinition(null as never)).toMatchObject({ valid: false });
    expect(validateTableDefinition({ name: "records", columns: [{ name: "id", type: "integer", nullable: "no" }] } as never).valid).toBe(false);
    expect(validateTableDefinition({ name: "records", columns: [
      { name: "customerId", type: "integer" }, { name: "CUSTOMERID", type: "text" },
    ] }).valid).toBe(false);
    expect(() => buildSelectPlan({ dialect: "mysql", table: "records", columns: ["id"] } as never)).toThrow(/dialect/i);
    expect(() => buildSelectPlan({ dialect: "sqlite", table: "records", columns: ["id"], filters: [{ column: "id", operator: "raw-sql", value: 1 }] } as never)).toThrow(/operator/i);
    expect(() => buildSelectPlan({ dialect: "sqlite", table: "records", columns: ["id"], orderBy: { column: "id", direction: "sideways" } } as never)).toThrow(/order direction/i);
  });

  it("rejects non-scalar and oversized SQL parameter values", () => {
    expect(() => buildInsertPlan({ dialect: "sqlite", table: "records", values: { payload: { nested: true } } as never })).toThrow(/scalar parameter/i);
    expect(() => buildInsertPlan({ dialect: "sqlite", table: "records", values: { payload: Number.NaN } })).toThrow(/scalar parameter/i);
    expect(() => buildInsertPlan({ dialect: "sqlite", table: "records", values: { payload: "x".repeat(16_385) } })).toThrow(/scalar parameter/i);
    expect(() => buildUpdatePlan({ dialect: "sqlite", table: "records", values: { payload: "ok" }, filters: [{ column: "id", operator: "eq", value: { id: 1 } as never }] })).toThrow(/scalar parameter/i);
  });

  it("rejects invalid dialects and unsafe drop targets", () => {
    expect(() => buildInsertPlan({ dialect: "mysql", table: "records", values: { name: "x" } } as never)).toThrow(/dialect/i);
    expect(() => buildUpdatePlan({ dialect: "mysql", table: "records", values: { name: "x" }, filters: [{ column: "id", operator: "eq", value: 1 }] } as never)).toThrow(/dialect/i);
    expect(() => buildDeletePlan({ dialect: "mysql", table: "records", filters: [{ column: "id", operator: "eq", value: 1 }] } as never)).toThrow(/dialect/i);
    expect(() => planSchemaMigration({ dialect: "sqlite", table: { name: "bad;table", columns: [] }, operation: "drop" } as never)).toThrow(/table name/i);
  });

  it("fails closed on malformed or forged SQL plan authorization metadata", () => {
    const context = { permissions: ["database:write"] as const, ownerApproved: true };
    expect(canRunDatabasePlan({
      dialect: "postgres", sql: "DELETE FROM customers", params: [],
      readOnly: false, requiresOwnerApproval: false,
    } as never, context)).toBe(false);
    expect(canRunDatabasePlan({
      dialect: "mysql", sql: "SELECT 1", params: [],
      readOnly: true, requiresOwnerApproval: false,
    } as never, { permissions: ["database:read"], ownerApproved: false })).toBe(false);
    expect(canRunDatabasePlan({
      dialect: "postgres", sql: "SELECT 1", params: [],
      readOnly: true, requiresOwnerApproval: true,
    } as never, { permissions: ["database:read"], ownerApproved: true })).toBe(false);
    expect(canRunDatabasePlan({
      dialect: "postgres", sql: "DELETE FROM customers", params: [],
      readOnly: true, requiresOwnerApproval: false,
    } as never, { permissions: ["database:read"], ownerApproved: false })).toBe(false);
    expect(canRunDatabasePlan({
      dialect: "postgres", sql: "SELECT 1; DELETE FROM customers", params: [],
      readOnly: true, requiresOwnerApproval: false,
    } as never, { permissions: ["database:read"], ownerApproved: false })).toBe(false);
    expect(canRunDatabasePlan({
      dialect: "postgres", sql: "SELECT 1", params: Array.from({ length: 229 }, () => 1),
      readOnly: true, requiresOwnerApproval: false,
    } as never, { permissions: ["database:read"], ownerApproved: false })).toBe(false);
  });

});
