import { describe, it, expect } from "vitest";
import Database from "better-sqlite3";
import {
  isReadOnlySql,
  getTableColumns,
  getDatabaseSchema,
  executeReadOnlyQuery,
  getDatabaseSummary,
} from "../src/db/queryRunner";

describe("queryRunner utilities", () => {
  it("strictly validates read-only SQL queries", () => {
    expect(isReadOnlySql("SELECT * FROM content")).toBe(true);
    expect(isReadOnlySql("PRAGMA table_info(sources)")).toBe(true);
    expect(isReadOnlySql("EXPLAIN QUERY PLAN SELECT 1")).toBe(true);
    expect(isReadOnlySql("WITH cte AS (SELECT 1) SELECT * FROM cte")).toBe(true);

    // Destructive queries must be rejected
    expect(isReadOnlySql("INSERT INTO sources (name) VALUES ('evil')")).toBe(false);
    expect(isReadOnlySql("UPDATE content SET status = 'failed'")).toBe(false);
    expect(isReadOnlySql("DELETE FROM content WHERE id = 1")).toBe(false);
    expect(isReadOnlySql("DROP TABLE sources")).toBe(false);
    expect(isReadOnlySql("ALTER TABLE content ADD COLUMN evil TEXT")).toBe(false);
    expect(isReadOnlySql("CREATE TABLE hacked (id INT)")).toBe(false);
    expect(isReadOnlySql("WITH x AS (SELECT 1)\nDELETE\nFROM content")).toBe(false);
    expect(isReadOnlySql("REPLACE INTO sources (name) VALUES ('evil')")).toBe(false);
    expect(isReadOnlySql("PRAGMA journal_mode = DELETE")).toBe(false);
    expect(isReadOnlySql("PRAGMA writable_schema = ON")).toBe(false);
    expect(isReadOnlySql("PRAGMA journal_mode")).toBe(true);
  });

  it("inspects database schema and table columns from in-memory SQLite", () => {
    const memDb = new Database(":memory:");
    memDb.exec(`
      CREATE TABLE test_table (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        score REAL DEFAULT 0.0
      );
      INSERT INTO test_table (name, score) VALUES ('alpha', 10.5);
      INSERT INTO test_table (name, score) VALUES ('beta', 20.0);
    `);

    const cols = getTableColumns("test_table", memDb);
    expect(cols).toHaveLength(3);
    expect(cols.map((c) => c.name)).toEqual(["id", "name", "score"]);
    expect(cols[0].pk).toBe(true);
    expect(cols[1].notnull).toBe(true);

    const schema = getDatabaseSchema(memDb);
    expect(schema).toHaveLength(1);
    expect(schema[0].name).toBe("test_table");
    expect(schema[0].rowCount).toBe(2);

    const summary = getDatabaseSummary(memDb);
    expect(summary.tableCount).toBe(1);
    expect(summary.tables).toEqual(["test_table"]);
    expect(summary.totalRows).toBe(2);

    memDb.close();
  });

  it("executes safe read-only queries with execution metrics", () => {
    const memDb = new Database(":memory:");
    memDb.exec(`
      CREATE TABLE items (id INT, title TEXT);
      INSERT INTO items VALUES (1, 'Hello');
      INSERT INTO items VALUES (2, 'World');
    `);

    const result = executeReadOnlyQuery<{ id: number; title: string }>(
      "SELECT * FROM items ORDER BY id ASC",
      [],
      10,
      memDb
    );

    expect(result.rowCount).toBe(2);
    expect(result.rows[0].title).toBe("Hello");
    expect(result.rows[1].title).toBe("World");
    expect(result.columns).toEqual(["id", "title"]);
    expect(result.executionTimeMs).toBeGreaterThanOrEqual(0);

    // Mutation query must throw
    expect(() => {
      executeReadOnlyQuery("DELETE FROM items", [], 10, memDb);
    }).toThrow(/Only read-only/);

    memDb.close();
  });
});

