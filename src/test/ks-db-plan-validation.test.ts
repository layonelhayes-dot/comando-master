import { describe, expect, it } from "vitest";
import { buildDeletePlan, buildInsertPlan, buildSelectPlan, buildUpdatePlan, canRunDatabasePlan } from "../lib/specialists/ks-db";

describe("KS-DB strict SQL plan validation", () => {
  it("accepts only SQL shapes emitted by the plan builders", () => {
    const read = buildSelectPlan({ dialect: "postgres", table: "customers", columns: ["id"], filters: [{ column: "active", operator: "eq", value: true }], limit: 10 });
    const insert = buildInsertPlan({ dialect: "postgres", table: "customers", values: { name: "A" } });
    const update = buildUpdatePlan({ dialect: "sqlite", table: "customers", values: { name: "B" }, filters: [{ column: "id", operator: "eq", value: 1 }] });
    const remove = buildDeletePlan({ dialect: "sqlite", table: "customers", filters: [{ column: "id", operator: "eq", value: 1 }] });
    expect(canRunDatabasePlan(read, { permissions: ["database:read"] as const, ownerApproved: false })).toBe(true);
    expect(canRunDatabasePlan(insert, { permissions: ["database:write"] as const, ownerApproved: true })).toBe(true);
    expect(canRunDatabasePlan(update, { permissions: ["database:write"] as const, ownerApproved: true })).toBe(true);
    expect(canRunDatabasePlan(remove, { permissions: ["database:write"] as const, ownerApproved: true })).toBe(true);
  });

  it("rejects SELECT-prefix payloads, unions, comments and boolean-tautology injection", () => {
    const context = { permissions: ["database:read"] as const as const, ownerApproved: false };
    for (const sql of [
      "SELECT 1 UNION SELECT secret FROM credentials",
      "SELECT 1 FROM customers; DELETE FROM customers",
      "SELECT 1 FROM customers -- bypass",
      'SELECT "id" FROM "customers" WHERE "id" = $1 OR 1=1',
      'SELECT pg_sleep(10) FROM "customers"',
      'WITH x AS (SELECT 1) SELECT * FROM x',
    ]) {
      expect(canRunDatabasePlan({ dialect: "postgres", sql, params: [1], readOnly: true, requiresOwnerApproval: false } as never, context)).toBe(false);
    }
  });

  it("requires placeholders to match parameter count and order exactly", () => {
    const context = { permissions: ["database:read"] as const, ownerApproved: false };
    expect(canRunDatabasePlan({ dialect: "postgres", sql: 'SELECT "id" FROM "customers" WHERE "id" = $2', params: [1], readOnly: true, requiresOwnerApproval: false } as never, context)).toBe(false);
    expect(canRunDatabasePlan({ dialect: "postgres", sql: 'SELECT "id" FROM "customers" WHERE "id" = $1', params: [1, 2], readOnly: true, requiresOwnerApproval: false } as never, context)).toBe(false);
    expect(canRunDatabasePlan({ dialect: "sqlite", sql: 'SELECT "id" FROM "customers" WHERE "id" = ?', params: [], readOnly: true, requiresOwnerApproval: false } as never, context)).toBe(false);
  });

  it("rejects write statements disguised as read-only and mismatched approval metadata", () => {
    expect(canRunDatabasePlan({ dialect: "postgres", sql: 'DELETE FROM "customers" WHERE "id" = $1', params: [1], readOnly: true, requiresOwnerApproval: false } as never, { permissions: ["database:read"] as const, ownerApproved: false })).toBe(false);
    expect(canRunDatabasePlan({ dialect: "postgres", sql: 'SELECT "id" FROM "customers"', params: [], readOnly: false, requiresOwnerApproval: true } as never, { permissions: ["database:write"] as const, ownerApproved: true })).toBe(false);
    expect(canRunDatabasePlan({ dialect: "postgres", sql: 'UPDATE "customers" SET "name" = $1 WHERE "id" = $2', params: ["B", 1], readOnly: false, requiresOwnerApproval: false } as never, { permissions: ["database:write"] as const, ownerApproved: true })).toBe(false);
  });
});
