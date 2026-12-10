import type { SpecialistPermission } from "./contracts";

export type DatabaseDialect = "postgres" | "sqlite";
export type QueryValue = string | number | boolean | null;
export type FilterOperator = "eq" | "neq" | "gt" | "gte" | "lt" | "lte" | "is-null" | "not-null";
export type QueryFilter = Readonly<{ column: string; operator: FilterOperator; value?: QueryValue }>;
export type SqlPlan = Readonly<{ dialect: DatabaseDialect; sql: string; params: readonly QueryValue[]; readOnly: boolean; requiresOwnerApproval: boolean }>;
export type ColumnDefinition = Readonly<{ name: string; type: "text" | "integer" | "real" | "boolean" | "blob" | "timestamp"; nullable?: boolean; primaryKey?: boolean }>;
export type TableDefinition = Readonly<{ name: string; columns: readonly ColumnDefinition[] }>;
const IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_]{0,62}$/;
export function validateDatabaseIdentifier(value: string): boolean { return IDENTIFIER.test(value); }
function quoteIdentifier(value: string, dialect: DatabaseDialect): string {
  if (!validateDatabaseIdentifier(value)) throw new Error("Invalid database identifier.");
  return dialect === "postgres" ? `"${value}"` : `"${value}"`;
}
function placeholder(dialect: DatabaseDialect, index: number): string { return dialect === "postgres" ? `$${index}` : "?"; }
function filtersSql(filters: readonly QueryFilter[], dialect: DatabaseDialect, params: QueryValue[]): string {
  return filters.map(filter => {
    const column = quoteIdentifier(filter.column, dialect);
    if (filter.operator === "is-null") return `${column} IS NULL`;
    if (filter.operator === "not-null") return `${column} IS NOT NULL`;
    if (!("value" in filter)) throw new Error("Filter value is required.");
    const operators: Record<Exclude<FilterOperator, "is-null" | "not-null">, string> = { eq: "=", neq: "<>", gt: ">", gte: ">=", lt: "<", lte: "<=" };
    params.push(filter.value ?? null);
    return `${column} ${operators[filter.operator as keyof typeof operators]} ${placeholder(dialect, params.length)}`;
  }).join(" AND ");
}
function validateFilters(filters: readonly QueryFilter[]) {
  if (!Array.isArray(filters)) throw new Error("Filters must be an array.");
  for (const filter of filters) if (!validateDatabaseIdentifier(filter.column)) throw new Error("Invalid filter column.");
}
export function validateTableDefinition(table: TableDefinition) {
  const errors: string[] = [];
  if (!validateDatabaseIdentifier(table.name)) errors.push("Invalid table name.");
  if (!table.columns.length) errors.push("A table must contain at least one column.");
  if (new Set(table.columns.map(column => column.name)).size !== table.columns.length) errors.push("Column names must be unique.");
  for (const column of table.columns) {
    if (!validateDatabaseIdentifier(column.name)) errors.push(`Invalid column name: ${column.name}`);
    if (!["text", "integer", "real", "boolean", "blob", "timestamp"].includes(column.type)) errors.push(`Unsupported column type: ${column.type}`);
  }
  if (table.columns.filter(column => column.primaryKey).length > 1) errors.push("Only one primary key is supported in the initial schema contract.");
  return { valid: errors.length === 0, errors };
}
export function buildSelectPlan(input: { dialect: DatabaseDialect; table: string; columns: readonly string[]; filters?: readonly QueryFilter[]; limit?: number; orderBy?: { column: string; direction: "asc" | "desc" } }): SqlPlan {
  const { dialect, table, columns } = input;
  if (!["postgres", "sqlite"].includes(dialect)) throw new Error("Unsupported database dialect.");
  if (!columns.length) throw new Error("At least one selected column is required.");
  const selected = columns.map(column => quoteIdentifier(column, dialect)).join(", ");
  const params: QueryValue[] = [];
  const filters = input.filters ?? []; validateFilters(filters);
  let sql = `SELECT ${selected} FROM ${quoteIdentifier(table, dialect)}`;
  if (filters.length) sql += ` WHERE ${filtersSql(filters, dialect, params)}`;
  if (input.orderBy) {
    if (!validateDatabaseIdentifier(input.orderBy.column)) throw new Error("Invalid order column.");
    sql += ` ORDER BY ${quoteIdentifier(input.orderBy.column, dialect)} ${input.orderBy.direction.toUpperCase()}`;
  }
  if (input.limit !== undefined) {
    if (!Number.isInteger(input.limit) || input.limit < 1 || input.limit > 1000) throw new Error("Query limit must be an integer between 1 and 1000.");
    sql += ` LIMIT ${input.limit}`;
  }
  return { dialect, sql, params, readOnly: true, requiresOwnerApproval: false };
}
export function buildInsertPlan(input: { dialect: DatabaseDialect; table: string; values: Readonly<Record<string, QueryValue>> }): SqlPlan {
  const entries = Object.entries(input.values);
  if (!entries.length) throw new Error("Insert requires at least one value.");
  const columns = entries.map(([key]) => quoteIdentifier(key, input.dialect));
  const params = entries.map(([, value]) => value);
  const slots = params.map((_, index) => placeholder(input.dialect, index + 1));
  return { dialect: input.dialect, sql: `INSERT INTO ${quoteIdentifier(input.table, input.dialect)} (${columns.join(", ")}) VALUES (${slots.join(", ")})`, params, readOnly: false, requiresOwnerApproval: true };
}
export function buildUpdatePlan(input: { dialect: DatabaseDialect; table: string; values: Readonly<Record<string, QueryValue>>; filters: readonly QueryFilter[] }): SqlPlan {
  const entries = Object.entries(input.values); if (!entries.length) throw new Error("Update requires at least one value.");
  if (!input.filters.length) throw new Error("Unfiltered updates are blocked.");
  validateFilters(input.filters);
  const params: QueryValue[] = entries.map(([, value]) => value);
  const assignments = entries.map(([key], index) => `${quoteIdentifier(key, input.dialect)} = ${placeholder(input.dialect, index + 1)}`);
  const where = filtersSql(input.filters, input.dialect, params);
  return { dialect: input.dialect, sql: `UPDATE ${quoteIdentifier(input.table, input.dialect)} SET ${assignments.join(", ")} WHERE ${where}`, params, readOnly: false, requiresOwnerApproval: true };
}
export function buildDeletePlan(input: { dialect: DatabaseDialect; table: string; filters: readonly QueryFilter[] }): SqlPlan {
  if (!input.filters.length) throw new Error("Unfiltered deletes are blocked.");
  validateFilters(input.filters); const params: QueryValue[] = []; const where = filtersSql(input.filters, input.dialect, params);
  return { dialect: input.dialect, sql: `DELETE FROM ${quoteIdentifier(input.table, input.dialect)} WHERE ${where}`, params, readOnly: false, requiresOwnerApproval: true };
}
export function planSchemaMigration(input: { dialect: DatabaseDialect; table: TableDefinition; operation: "create" | "drop" }): { sql: string; requiresOwnerApproval: true; destructive: boolean } {
  if (input.operation === "create") {
    const validation = validateTableDefinition(input.table); if (!validation.valid) throw new Error(validation.errors.join(" "));
    const columns = input.table.columns.map(column => {
      const types: Record<ColumnDefinition["type"], Record<DatabaseDialect, string>> = { text: { postgres: "TEXT", sqlite: "TEXT" }, integer: { postgres: "BIGINT", sqlite: "INTEGER" }, real: { postgres: "DOUBLE PRECISION", sqlite: "REAL" }, boolean: { postgres: "BOOLEAN", sqlite: "INTEGER" }, blob: { postgres: "BYTEA", sqlite: "BLOB" }, timestamp: { postgres: "TIMESTAMPTZ", sqlite: "TEXT" } };
      return `${quoteIdentifier(column.name, input.dialect)} ${types[column.type][input.dialect]}${column.primaryKey ? " PRIMARY KEY" : ""}${column.nullable === false ? " NOT NULL" : ""}`;
    });
    return { sql: `CREATE TABLE ${quoteIdentifier(input.table.name, input.dialect)} (${columns.join(", ")})`, requiresOwnerApproval: true, destructive: false };
  }
  return { sql: `DROP TABLE ${quoteIdentifier(input.table.name, input.dialect)}`, requiresOwnerApproval: true, destructive: true };
}
export function canRunDatabasePlan(plan: SqlPlan, context: { permissions: readonly SpecialistPermission[]; ownerApproved: boolean }): boolean {
  const required = plan.readOnly ? "database:read" : "database:write";
  return context.permissions.includes(required) && (!plan.requiresOwnerApproval || context.ownerApproved);
}
export type DatabaseDriver = Readonly<{ execute: (sql: string, params: readonly QueryValue[]) => Promise<Readonly<{ rows: readonly Record<string, unknown>[]; rowCount: number }>> }>;
/** Adapter contract only. A concrete driver must be supplied by a trusted runtime; this module never opens network connections. */
export async function executeDatabasePlan(driver: DatabaseDriver, plan: SqlPlan, context: { permissions: readonly SpecialistPermission[]; ownerApproved: boolean }) {
  if (!canRunDatabasePlan(plan, context)) throw new Error("Database operation is not authorized.");
  if (typeof driver?.execute !== "function") throw new Error("A trusted database driver is required.");
  return driver.execute(plan.sql, plan.params);
}
