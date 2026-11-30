import type Database from "better-sqlite3";
import { db } from "./index";

export interface ColumnDefinition {
  cid: number;
  name: string;
  type: string;
  notnull: boolean;
  dflt_value: string | null;
  pk: boolean;
}

export interface TableSchema {
  name: string;
  type: "table" | "view" | "index" | "trigger";
  sql: string | null;
  columns: ColumnDefinition[];
  rowCount?: number;
}

export interface QueryResult<T = Record<string, unknown>> {
  rows: T[];
  rowCount: number;
  executionTimeMs: number;
  columns: string[];
}

export interface DatabaseSummary {
  tableCount: number;
  tables: string[];
  totalRows: number;
  journalMode: string;
}

/**
 * Validates that an SQL statement only executes read-only operations.
 */
export function isReadOnlySql(sql: string): boolean {
  const normalized = sql.trim().replace(/\s+/g, " ").toUpperCase();
  const allowedPrefixes = ["SELECT", "PRAGMA", "EXPLAIN", "WITH"];
  const isAllowedPrefix = allowedPrefixes.some((prefix) =>
    normalized === prefix || normalized.startsWith(`${prefix} `)
  );

  if (!isAllowedPrefix) {
    return false;
  }

  // Reject mutating PRAGMA assignments (e.g. PRAGMA journal_mode = DELETE) while allowing read-only PRAGMA calls
  if (normalized.startsWith("PRAGMA")) {
    if (normalized.includes("=")) {
      return false;
    }
    const pragmaCallMatch = normalized.match(/^PRAGMA\s+([A-Z0-9_]+)\s*\(/);
    if (pragmaCallMatch && pragmaCallMatch[1] !== "TABLE_INFO" && pragmaCallMatch[1] !== "INDEX_LIST" && pragmaCallMatch[1] !== "FOREIGN_KEY_LIST") {
      return false;
    }
  }

  // Reject destructive SQL keywords regardless of surrounding whitespace
  const forbiddenKeywordPattern =
    /\b(INSERT|UPDATE|DELETE|REPLACE|DROP|ALTER|CREATE|VACUUM|ATTACH|DETACH|REINDEX)\b/;

  return !forbiddenKeywordPattern.test(normalized);
}

/**
 * Returns column definitions for a specific database table.
 */
export function getTableColumns(
  tableName: string,
  databaseInstance: Database.Database = db
): ColumnDefinition[] {
  // Use parameterized or sanitized table name
  const safeName = tableName.replace(/[^a-zA-Z0-9_]/g, "");
  if (!safeName) return [];

  const rows = databaseInstance.pragma(`table_info("${safeName}")`) as Array<{
    cid: number;
    name: string;
    type: string;
    notnull: number;
    dflt_value: string | null;
    pk: number;
  }>;

  return rows.map((r) => ({
    cid: r.cid,
    name: r.name,
    type: r.type,
    notnull: Boolean(r.notnull),
    dflt_value: r.dflt_value,
    pk: Boolean(r.pk),
  }));
}

/**
 * Returns table schemas, column lists, and row counts across the database.
 */
export function getDatabaseSchema(
  databaseInstance: Database.Database = db
): TableSchema[] {
  const masterRows = databaseInstance
    .prepare(
      `SELECT name, type, sql
       FROM sqlite_master
       WHERE type IN ('table', 'view') AND name NOT LIKE 'sqlite_%'
       ORDER BY name ASC`
    )
    .all() as Array<{ name: string; type: "table" | "view"; sql: string | null }>;

  return masterRows.map((tbl) => {
    const columns = getTableColumns(tbl.name, databaseInstance);
    let rowCount = 0;
    try {
      const countRow = databaseInstance
        .prepare(`SELECT COUNT(*) as count FROM "${tbl.name}"`)
        .get() as { count: number } | undefined;
      rowCount = countRow?.count ?? 0;
    } catch {
      rowCount = 0;
    }

    return {
      name: tbl.name,
      type: tbl.type,
      sql: tbl.sql,
      columns,
      rowCount,
    };
  });
}

/**
 * Safely executes a read-only SQL query with duration tracking.
 */
export function executeReadOnlyQuery<T = Record<string, unknown>>(
  sql: string,
  params: unknown[] = [],
  maxRows: number = 100,
  databaseInstance: Database.Database = db
): QueryResult<T> {
  if (!isReadOnlySql(sql)) {
    throw new Error("Only read-only SELECT or PRAGMA statements are permitted.");
  }

  const startTime = Date.now();
  const statement = databaseInstance.prepare(sql);
  if (!statement.readonly) {
    throw new Error("Only read-only SELECT or PRAGMA statements are permitted.");
  }
  const rows = (statement.all(...params) as T[]).slice(0, maxRows);
  const executionTimeMs = Date.now() - startTime;

  const columns = rows.length > 0 && typeof rows[0] === "object" && rows[0] !== null
    ? Object.keys(rows[0])
    : [];

  return {
    rows,
    rowCount: rows.length,
    executionTimeMs,
    columns,
  };
}

/**
 * Returns summary metrics for all SQLite tables and current journal mode.
 */
export function getDatabaseSummary(
  databaseInstance: Database.Database = db
): DatabaseSummary {
  const schemas = getDatabaseSchema(databaseInstance);
  const totalRows = schemas.reduce((acc, s) => acc + (s.rowCount ?? 0), 0);
  const journalModeRow = databaseInstance.pragma("journal_mode") as Array<{ journal_mode: string }>;
  const journalMode = journalModeRow[0]?.journal_mode || "wal";

  return {
    tableCount: schemas.length,
    tables: schemas.map((s) => s.name),
    totalRows,
    journalMode,
  };
}

