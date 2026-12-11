import type { SpecialistPermission } from "./contracts";

export type DatabaseDialect = "postgres" | "sqlite";
export type QueryValue = string | number | boolean | null;
export type FilterOperator = "eq" | "neq" | "gt" | "gte" | "lt" | "lte" | "is-null" | "not-null";
export type QueryFilter = Readonly<{ column: string; operator: FilterOperator; value?: QueryValue }>;
export type SqlPlan = Readonly<{ dialect: DatabaseDialect; sql: string; params: readonly QueryValue[]; readOnly: boolean; requiresOwnerApproval: boolean }>;
export type ColumnDefinition = Readonly<{ name: string; type: "text" | "integer" | "real" | "boolean" | "blob" | "timestamp"; nullable?: boolean; primaryKey?: boolean }>;
export type TableDefinition = Readonly<{ name: string; columns: readonly ColumnDefinition[] }>;
const IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_]{0,62}$/;
function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}
const MAX_COLUMNS = 128;
const MAX_FILTERS = 100;
const MAX_VALUE_LENGTH = 16_384;
function assertDialect(value: unknown): asserts value is DatabaseDialect {
  if (value !== "postgres" && value !== "sqlite") throw new Error("Unsupported database dialect.");
}
function isQueryValue(value: unknown): value is QueryValue {
  return value === null || typeof value === "boolean"
    || (typeof value === "number" && Number.isFinite(value))
    || (typeof value === "string" && value.length <= MAX_VALUE_LENGTH);
}
function assertValues(values: unknown): asserts values is Readonly<Record<string, QueryValue>> {
  if (!values || typeof values !== "object" || Array.isArray(values)) throw new Error("Database values must be an object.");
  const entries = Object.entries(values);
  if (!entries.length || entries.length > MAX_COLUMNS) throw new Error(`Database values must contain between 1 and ${MAX_COLUMNS} entries.`);
  for (const [key, value] of entries) {
    if (!IDENTIFIER.test(key)) throw new Error("Invalid database value column.");
    if (!isQueryValue(value)) throw new Error("Database values must be finite scalar parameters within the size limit.");
  }
}
export function validateDatabaseIdentifier(value: string): boolean { return typeof value === "string" && IDENTIFIER.test(value); }
function quoteIdentifier(value: string, dialect: DatabaseDialect): string {
  assertDialect(dialect);
  if (!validateDatabaseIdentifier(value)) throw new Error("Invalid database identifier.");
  return dialect === "postgres" ? `"${value}"` : `"${value}"`;
}
function placeholder(dialect: DatabaseDialect, index: number): string { assertDialect(dialect); return dialect === "postgres" ? `$${index}` : "?"; }
function filtersSql(filters: readonly QueryFilter[], dialect: DatabaseDialect, params: QueryValue[]): string {
  validateFilters(filters);
  return filters.map(filter => {
    const column = quoteIdentifier(filter.column, dialect);
    if (filter.operator === "is-null") return `${column} IS NULL`;
    if (filter.operator === "not-null") return `${column} IS NOT NULL`;
    if (!("value" in filter) || !isQueryValue(filter.value)) throw new Error("Filter value must be a bounded scalar parameter.");
    const operators: Record<Exclude<FilterOperator, "is-null" | "not-null">, string> = { eq: "=", neq: "<>", gt: ">", gte: ">=", lt: "<", lte: "<=" };
    if (!(filter.operator in operators)) throw new Error("Unsupported filter operator.");
    params.push(filter.value);
    return `${column} ${operators[filter.operator as keyof typeof operators]} ${placeholder(dialect, params.length)}`;
  }).join(" AND ");
}
function validateFilters(filters: readonly QueryFilter[]) {
  if (!Array.isArray(filters) || filters.length > MAX_FILTERS) throw new Error(`Filters must be an array of at most ${MAX_FILTERS} entries.`);
  for (const filter of filters) {
    if (!filter || typeof filter !== "object" || !validateDatabaseIdentifier(filter.column)) throw new Error("Invalid filter column.");
    if (!["eq", "neq", "gt", "gte", "lt", "lte", "is-null", "not-null"].includes(filter.operator)) throw new Error("Unsupported filter operator.");
    if (filter.operator === "is-null" || filter.operator === "not-null") continue;
    if (!("value" in filter) || !isQueryValue(filter.value)) throw new Error("Filter value must be a bounded scalar parameter.");
  }
}
export function validateTableDefinition(table: TableDefinition) {
  const errors: string[] = [];
  if (!table || typeof table !== "object" || Array.isArray(table)) return { valid: false, errors: ["Table definition must be an object."] };
  if (!validateDatabaseIdentifier(table.name)) errors.push("Invalid table name.");
  if (!Array.isArray(table.columns) || table.columns.length < 1 || table.columns.length > MAX_COLUMNS) {
    return { valid: false, errors: [...errors, `A table must contain between 1 and ${MAX_COLUMNS} columns.`] };
  }
  const names = table.columns.map((column) => column && typeof column === "object" && typeof column.name === "string"
    ? column.name.normalize("NFC").toLowerCase() : undefined);
  if (new Set(names).size !== names.length) errors.push("Column names must be unique across case and Unicode normalization.");
  for (const column of table.columns) {
    if (!column || typeof column !== "object" || Array.isArray(column)) { errors.push("Column definition must be an object."); continue; }
    if (!validateDatabaseIdentifier(column.name)) errors.push("Invalid column name.");
    if (!["text", "integer", "real", "boolean", "blob", "timestamp"].includes(column.type)) errors.push("Unsupported column type.");
    if (column.nullable !== undefined && typeof column.nullable !== "boolean") errors.push("Column nullable flag must be boolean.");
    if (column.primaryKey !== undefined && typeof column.primaryKey !== "boolean") errors.push("Column primary key flag must be boolean.");
  }
  if (table.columns.filter(column => column && typeof column === "object" && column.primaryKey === true).length > 1) errors.push("Only one primary key is supported in the initial schema contract.");
  return { valid: errors.length === 0, errors };
}
export function buildSelectPlan(input: { dialect: DatabaseDialect; table: string; columns: readonly string[]; filters?: readonly QueryFilter[]; limit?: number; orderBy?: { column: string; direction: "asc" | "desc" } }): SqlPlan {
  const { dialect, table, columns } = input;
  assertDialect(dialect);
  if (!Array.isArray(columns) || !columns.length || columns.length > MAX_COLUMNS) throw new Error(`Selected columns must contain between 1 and ${MAX_COLUMNS} entries.`);
  const selected = columns.map(column => quoteIdentifier(column, dialect)).join(", ");
  const params: QueryValue[] = [];
  const filters = input.filters ?? []; validateFilters(filters);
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
  assertValues(input.values);
  const entries = Object.entries(input.values);
  const columns = entries.map(([key]) => quoteIdentifier(key, input.dialect));
  const params = entries.map(([, value]) => value);
  const slots = params.map((_, index) => placeholder(input.dialect, index + 1));
  return { dialect: input.dialect, sql: `INSERT INTO ${quoteIdentifier(input.table, input.dialect)} (${columns.join(", ")}) VALUES (${slots.join(", ")})`, params, readOnly: false, requiresOwnerApproval: true };
}
export function buildUpdatePlan(input: { dialect: DatabaseDialect; table: string; values: Readonly<Record<string, QueryValue>>; filters: readonly QueryFilter[] }): SqlPlan {
  assertDialect(input.dialect);
  assertValues(input.values);
  const entries = Object.entries(input.values);
  if (!Array.isArray(input.filters) || !input.filters.length) throw new Error("Unfiltered updates are blocked.");
  validateFilters(input.filters);
  const params: QueryValue[] = entries.map(([, value]) => value);
  const assignments = entries.map(([key], index) => `${quoteIdentifier(key, input.dialect)} = ${placeholder(input.dialect, index + 1)}`);
  const where = filtersSql(input.filters, input.dialect, params);
  return { dialect: input.dialect, sql: `UPDATE ${quoteIdentifier(input.table, input.dialect)} SET ${assignments.join(", ")} WHERE ${where}`, params, readOnly: false, requiresOwnerApproval: true };
}
export function buildDeletePlan(input: { dialect: DatabaseDialect; table: string; filters: readonly QueryFilter[] }): SqlPlan {
  assertDialect(input.dialect);
  if (!Array.isArray(input.filters) || !input.filters.length) throw new Error("Unfiltered deletes are blocked.");
  validateFilters(input.filters); const params: QueryValue[] = []; const where = filtersSql(input.filters, input.dialect, params);
  return { dialect: input.dialect, sql: `DELETE FROM ${quoteIdentifier(input.table, input.dialect)} WHERE ${where}`, params, readOnly: false, requiresOwnerApproval: true };
}
export function planSchemaMigration(input: { dialect: DatabaseDialect; table: TableDefinition; operation: "create" | "drop" }): { sql: string; requiresOwnerApproval: true; destructive: boolean } {
  assertDialect(input.dialect);
  if (!input || !["create", "drop"].includes(input.operation)) throw new Error("Unsupported schema migration operation.");
  if (input.operation === "create") {
    const validation = validateTableDefinition(input.table); if (!validation.valid) throw new Error(validation.errors.join(" "));
    const columns = input.table.columns.map(column => {
      const types: Record<ColumnDefinition["type"], Record<DatabaseDialect, string>> = { text: { postgres: "TEXT", sqlite: "TEXT" }, integer: { postgres: "BIGINT", sqlite: "INTEGER" }, real: { postgres: "DOUBLE PRECISION", sqlite: "REAL" }, boolean: { postgres: "BOOLEAN", sqlite: "INTEGER" }, blob: { postgres: "BYTEA", sqlite: "BLOB" }, timestamp: { postgres: "TIMESTAMPTZ", sqlite: "TEXT" } };
      return `${quoteIdentifier(column.name, input.dialect)} ${types[column.type][input.dialect]}${column.primaryKey ? " PRIMARY KEY" : ""}${column.nullable === false ? " NOT NULL" : ""}`;
    });
    return { sql: `CREATE TABLE ${quoteIdentifier(input.table.name, input.dialect)} (${columns.join(", ")})`, requiresOwnerApproval: true, destructive: false };
  }
  if (!input.table || !validateDatabaseIdentifier(input.table.name)) throw new Error("Invalid table name.");
  return { sql: `DROP TABLE ${quoteIdentifier(input.table.name, input.dialect)}`, requiresOwnerApproval: true, destructive: true };
}
const SQL_IDENTIFIER = '"[A-Za-z_][A-Za-z0-9_]{0,62}"';
function sqlPlaceholderPattern(dialect: DatabaseDialect): string {
  return dialect === "postgres" ? "\\$[1-9][0-9]*" : "\\?";
}
function hasExactPlaceholders(sql: string, dialect: DatabaseDialect, count: number): boolean {
  if (dialect === "sqlite") return (sql.match(/\\?/g) ?? []).length === count;
  const found = Array.from(sql.matchAll(/\\$([1-9][0-9]*)/g), match => Number(match[1]));
  return found.length === count && found.every((value, index) => value === index + 1);
}
function isGeneratedSqlShape(sql: string, dialect: DatabaseDialect, paramCount: number): boolean {
  const id = SQL_IDENTIFIER;
  const placeholder = sqlPlaceholderPattern(dialect);
  const predicate = id + " (?:IS NULL|IS NOT NULL|(?:=|<>|>=|<=|>|<) " + placeholder + ")";
  const where = predicate + "(?: AND " + predicate + ")*";
  const select = new RegExp("^SELECT " + id + "(?:, " + id + ")* FROM " + id + "(?: WHERE " + where + ")?(?: ORDER BY " + id + " (?:ASC|DESC))?(?: LIMIT [1-9][0-9]{0,2})?$");
  const insert = new RegExp("^INSERT INTO " + id + " \\((?:" + id + ")(?:, " + id + ")*\\) VALUES \\(" + placeholder + "(?:, " + placeholder + ")*\\)$");
  const update = new RegExp("^UPDATE " + id + " SET " + id + " = " + placeholder + "(?:, " + id + " = " + placeholder + ")* WHERE " + where + "$");
  const remove = new RegExp("^DELETE FROM " + id + " WHERE " + where + "$");
  return (select.test(sql) || insert.test(sql) || update.test(sql) || remove.test(sql))
    && hasExactPlaceholders(sql, dialect, paramCount);
}
function isValidSqlPlan(plan: unknown): plan is SqlPlan {
  if (!isRecord(plan) || typeof plan.sql !== "string" || !plan.sql.trim() || plan.sql.length > 65_536
    || !Array.isArray(plan.params) || plan.params.length > MAX_COLUMNS + MAX_FILTERS
    || !plan.params.every(isQueryValue)
    || typeof plan.readOnly !== "boolean" || typeof plan.requiresOwnerApproval !== "boolean") return false;
  try { assertDialect(plan.dialect); } catch { return false; }
  if (plan.readOnly) return plan.requiresOwnerApproval === false
    && /^SELECT\\b/.test(plan.sql) && isGeneratedSqlShape(plan.sql, plan.dialect, plan.params.length);
  return plan.requiresOwnerApproval === true
    && /^(?:INSERT|UPDATE|DELETE)\\b/.test(plan.sql) && isGeneratedSqlShape(plan.sql, plan.dialect, plan.params.length);
}
export function canRunDatabasePlan(plan: SqlPlan, context: { permissions: readonly SpecialistPermission[]; ownerApproved: boolean }): boolean {
  if (!isValidSqlPlan(plan) || !isRecord(context) || !Array.isArray(context.permissions)
    || !context.permissions.every((permission) => typeof permission === "string")
    || typeof context.ownerApproved !== "boolean") return false;
  const required = plan.readOnly ? "database:read" : "database:write";
  return context.permissions.includes(required) && (plan.readOnly || context.ownerApproved);
}
export type DatabaseDriver = Readonly<{ execute: (sql: string, params: readonly QueryValue[]) => Promise<Readonly<{ rows: readonly Record<string, unknown>[]; rowCount: number }>> }>;
/** Adapter contract only. A concrete driver must be supplied by a trusted runtime; this module never opens network connections. */
export async function executeDatabasePlan(driver: DatabaseDriver, plan: SqlPlan, context: { permissions: readonly SpecialistPermission[]; ownerApproved: boolean }) {
  if (!canRunDatabasePlan(plan, context)) throw new Error("Database operation is not authorized.");
  if (typeof driver?.execute !== "function") throw new Error("A trusted database driver is required.");
  return driver.execute(plan.sql, plan.params);
}
