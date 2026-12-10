import type { SpecialistPermission } from "./contracts";

export type DatabaseDialect = "postgres" | "sqlite";
export type QueryValue = string | number | boolean | null;
export type FilterOperator = "eq" | "neq" | "gt" | "gte" | "lt" | "lte" | "is-null" | "not-null";
export type QueryFilter = Readonly<{ column: string; operator: FilterOperator; value?: QueryValue }>;
export type SqlPlan = Readonly<{ dialect: DatabaseDialect; sql: string; params: readonly QueryValue[]; readOnly: boolean; requiresOwnerApproval: boolean }>;
export type ColumnDefinition = Readonly<{ name: string; type: "text" | "integer" | "real" | "boolean" | "blob" | "timestamp"; nullable?: boolean; primaryKey?: boolean }>;
export type TableDefinition = Readonly<{ name: string; columns: readonly ColumnDefinition[] }>;

const IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_]{0,62}$/;
const DIALECTS = new Set<DatabaseDialect>(["postgres", "sqlite"]);
const FILTER_OPERATORS = new Set<FilterOperator>(["eq", "neq", "gt", "gte", "lt", "lte", "is-null", "not-null"]);
const COLUMN_TYPES = new Set<ColumnDefinition["type"]>(["text", "integer", "real", "boolean", "blob", "timestamp"]);

export function validateDatabaseIdentifier(value: string): boolean {
  return typeof value === "string" && IDENTIFIER.test(value);
}
function assertDialect(value: unknown): asserts value is DatabaseDialect {
  if (typeof value !== "string" || !DIALECTS.has(value as DatabaseDialect)) throw new Error("Unsupported database dialect.");
}
function assertQueryValue(value: unknown): asserts value is QueryValue {
  if (value !== null && typeof value !== "string" && typeof value !== "boolean" &&
      !(typeof value === "number" && Number.isFinite(value))) {
    throw new Error("Query values must be finite numbers, strings, booleans, or null.");
  }
}
function quoteIdentifier(value: string, dialect: DatabaseDialect): string {
  assertDialect(dialect);
  if (!validateDatabaseIdentifier(value)) throw new Error("Invalid database identifier.");
  return `"${value}"`;
}
function placeholder(dialect: DatabaseDialect, index: number): string {
  return dialect === "postgres" ? `$${index}` : "?";
}
function validateFilters(filters: readonly QueryFilter[]): void {
  if (!Array.isArray(filters)) throw new Error("Filters must be an array.");
  for (const filter of filters) {
    if (!filter || typeof filter !== "object" || !validateDatabaseIdentifier(filter.column)) throw new Error("Invalid filter column.");
    if (typeof filter.operator !== "string" || !FILTER_OPERATORS.has(filter.operator)) throw new Error("Unsupported filter operator.");
    if (filter.operator !== "is-null" && filter.operator !== "not-null") {
      if (!Object.prototype.hasOwnProperty.call(filter, "value")) throw new Error("Filter value is required.");
      assertQueryValue(filter.value);
    }
  }
}
function filtersSql(filters: readonly QueryFilter[], dialect: DatabaseDialect, params: QueryValue[]): string {
  validateFilters(filters);
  const operators: Record<Exclude<FilterOperator, "is-null" | "not-null">, string> = {
    eq: "=", neq: "<>", gt: ">", gte: ">=", lt: "<", lte: "<=",
  };
  return filters.map(filter => {
    const column = quoteIdentifier(filter.column, dialect);
    if (filter.operator === "is-null") return `${column} IS NULL`;
    if (filter.operator === "not-null") return `${column} IS NOT NULL`;
    params.push(filter.value as QueryValue);
    return `${column} ${operators[filter.operator]} ${placeholder(dialect, params.length)}`;
  }).join(" AND ");
}

export function validateTableDefinition(table: TableDefinition) {
  const errors: string[] = [];
  if (!table || typeof table !== "object" || Array.isArray(table)) {
    return { valid: false, errors: ["A table definition is required."] };
  }
  if (!validateDatabaseIdentifier(table.name)) errors.push("Invalid table name.");
  if (!Array.isArray(table.columns) || table.columns.length === 0) {
    errors.push("A table must contain at least one column.");
    return { valid: false, errors };
  }
  const names = table.columns.map(column => column && typeof column === "object" ? column.name : "");
  if (new Set(names).size !== names.length) errors.push("Column names must be unique.");
  let primaryKeys = 0;
  for (const column of table.columns) {
    if (!column || typeof column !== "object") { errors.push("Invalid column definition."); continue; }
    if (!validateDatabaseIdentifier(column.name)) errors.push(`Invalid column name: ${String(column.name)}`);
    if (!COLUMN_TYPES.has(column.type)) errors.push(`Unsupported column type: ${String(column.type)}`);
    if (column.nullable !== undefined && typeof column.nullable !== "boolean") errors.push("Column nullable must be boolean.");
    if (column.primaryKey !== undefined && typeof column.primaryKey !== "boolean") errors.push("Column primaryKey must be boolean.");
    if (column.primaryKey === true) primaryKeys++;
  }
  if (primaryKeys > 1) errors.push("Only one primary key is supported in the initial schema contract.");
  return { valid: errors.length === 0, errors };
}

export function buildSelectPlan(input: { dialect: DatabaseDialect; table: string; columns: readonly string[]; filters?: readonly QueryFilter[]; limit?: number; orderBy?: { column: string; direction: "asc" | "desc" } }): SqlPlan {
  const { dialect, table, columns } = input;
  assertDialect(dialect);
  if (!Array.isArray(columns) || !columns.length) throw new Error("At least one selected column is required.");
  const selected = columns.map(column => quoteIdentifier(column, dialect)).join(", ");
  const params: QueryValue[] = [];
  const filters = input.filters ?? [];
  let sql = `SELECT ${selected} FROM ${quoteIdentifier(table, dialect)}`;
  if (filters.length) sql += ` WHERE ${filtersSql(filters, dialect, params)}`;
  if (input.orderBy) {
    if (!validateDatabaseIdentifier(input.orderBy.column)) throw new Error("Invalid order column.");
    if (input.orderBy.direction !== "asc" && input.orderBy.direction !== "desc") throw new Error("Invalid order direction.");
    sql += ` ORDER BY ${quoteIdentifier(input.orderBy.column, dialect)} ${input.orderBy.direction.toUpperCase()}`;
  }
  if (input.limit !== undefined) {
    if (!Number.isInteger(input.limit) || input.limit < 1 || input.limit > 1000) throw new Error("Query limit must be an integer between 1 and 1000.");
    sql += ` LIMIT ${input.limit}`;
  }
  return { dialect, sql, params, readOnly: true, requiresOwnerApproval: false };
}
export function buildInsertPlan(input: { dialect: DatabaseDialect; table: string; values: Readonly<Record<string, QueryValue>> }): SqlPlan {
  assertDialect(input.dialect);
  if (!input.values || typeof input.values !== "object" || Array.isArray(input.values)) throw new Error("Insert values must be an object.");
  const entries = Object.entries(input.values);
  if (!entries.length) throw new Error("Insert requires at least one value.");
  const columns = entries.map(([key]) => quoteIdentifier(key, input.dialect));
  const params = entries.map(([, value]) => { assertQueryValue(value); return value; });
  const slots = params.map((_, index) => placeholder(input.dialect, index + 1));
  return { dialect: input.dialect, sql: `INSERT INTO ${quoteIdentifier(input.table, input.dialect)} (${columns.join(", ")}) VALUES (${slots.join(", ")})`, params, readOnly: false, requiresOwnerApproval: true };
}
export function buildUpdatePlan(input: { dialect: DatabaseDialect; table: string; values: Readonly<Record<string, QueryValue>>; filters: readonly QueryFilter[] }): SqlPlan {
  assertDialect(input.dialect);
  if (!input.values || typeof input.values !== "object" || Array.isArray(input.values)) throw new Error("Update values must be an object.");
  const entries = Object.entries(input.values);
  if (!entries.length) throw new Error("Update requires at least one value.");
  if (!Array.isArray(input.filters) || !input.filters.length) throw new Error("Unfiltered updates are blocked.");
  const params: QueryValue[] = entries.map(([, value]) => { assertQueryValue(value); return value; });
  const assignments = entries.map(([key], index) => `${quoteIdentifier(key, input.dialect)} = ${placeholder(input.dialect, index + 1)}`);
  const where = filtersSql(input.filters, input.dialect, params);
  return { dialect: input.dialect, sql: `UPDATE ${quoteIdentifier(input.table, input.dialect)} SET ${assignments.join(", ")} WHERE ${where}`, params, readOnly: false, requiresOwnerApproval: true };
}
export function buildDeletePlan(input: { dialect: DatabaseDialect; table: string; filters: readonly QueryFilter[] }): SqlPlan {
  assertDialect(input.dialect);
  if (!Array.isArray(input.filters) || !input.filters.length) throw new Error("Unfiltered deletes are blocked.");
  const params: QueryValue[] = [];
  const where = filtersSql(input.filters, input.dialect, params);
  return { dialect: input.dialect, sql: `DELETE FROM ${quoteIdentifier(input.table, input.dialect)} WHERE ${where}`, params, readOnly: false, requiresOwnerApproval: true };
}
export function planSchemaMigration(input: { dialect: DatabaseDialect; table: TableDefinition; operation: "create" | "drop" }): { sql: string; requiresOwnerApproval: true; destructive: boolean } {
  assertDialect(input.dialect);
  if (input.operation !== "create" && input.operation !== "drop") throw new Error("Unsupported schema migration operation.");
  if (input.operation === "create") {
    const validation = validateTableDefinition(input.table);
    if (!validation.valid) throw new Error(validation.errors.join(" "));
    const types: Record<ColumnDefinition["type"], Record<DatabaseDialect, string>> = {
      text: { postgres: "TEXT", sqlite: "TEXT" }, integer: { postgres: "BIGINT", sqlite: "INTEGER" },
      real: { postgres: "DOUBLE PRECISION", sqlite: "REAL" }, boolean: { postgres: "BOOLEAN", sqlite: "INTEGER" },
      blob: { postgres: "BYTEA", sqlite: "BLOB" }, timestamp: { postgres: "TIMESTAMPTZ", sqlite: "TEXT" },
    };
    const columns = input.table.columns.map(column =>
      `${quoteIdentifier(column.name, input.dialect)} ${types[column.type][input.dialect]}${column.primaryKey ? " PRIMARY KEY" : ""}${column.nullable === false ? " NOT NULL" : ""}`
    );
    return { sql: `CREATE TABLE ${quoteIdentifier(input.table.name, input.dialect)} (${columns.join(", ")})`, requiresOwnerApproval: true, destructive: false };
  }
  if (!validateDatabaseIdentifier(input.table?.name)) throw new Error("Invalid table name.");
  return { sql: `DROP TABLE ${quoteIdentifier(input.table.name, input.dialect)}`, requiresOwnerApproval: true, destructive: true };
}
export function canRunDatabasePlan(plan: SqlPlan, context: { permissions: readonly SpecialistPermission[]; ownerApproved: boolean }): boolean {
  if (!plan || !context || !Array.isArray(context.permissions)) return false;
  const required = plan.readOnly ? "database:read" : "database:write";
  return context.permissions.includes(required) && (!plan.requiresOwnerApproval || context.ownerApproved === true);
}
export type DatabaseDriver = Readonly<{ execute: (sql: string, params: readonly QueryValue[]) => Promise<Readonly<{ rows: readonly Record<string, unknown>[]; rowCount: number }>> }>;
/** Adapter contract only. A concrete driver must be supplied by a trusted runtime; this module never opens network connections. */
export async function executeDatabasePlan(driver: DatabaseDriver, plan: SqlPlan, context: { permissions: readonly SpecialistPermission[]; ownerApproved: boolean }) {
  if (!canRunDatabasePlan(plan, context)) throw new Error("Database operation is not authorized.");
  if (typeof driver?.execute !== "function") throw new Error("A trusted database driver is required.");
  return driver.execute(plan.sql, plan.params);
}
