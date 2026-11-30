/**
 * Versioned database migration runner.
 * Manages incremental schema changes and prevents duplicate executions.
 */

import type Database from "better-sqlite3";

export interface Migration {
  id: string;
  name: string;
  up: (db: Database.Database) => void;
}

/**
 * Checks if a specific column exists in a database table.
 */
export function hasColumn(
  db: Database.Database,
  tableName: string,
  columnName: string
): boolean {
  const columns = db.prepare(`PRAGMA table_info(${tableName})`).all() as Array<{
    name: string;
  }>;
  return columns.some((col) => col.name === columnName);
}

/**
 * All defined schema migrations in chronological execution order.
 */
export const MIGRATIONS: Migration[] = [
  {
    id: "001_sources_metadata",
    name: "Add metadata fields to sources table",
    up: (db) => {
      if (!hasColumn(db, "sources", "description")) {
        db.exec("ALTER TABLE sources ADD COLUMN description TEXT;");
      }
      if (!hasColumn(db, "sources", "site_url")) {
        db.exec("ALTER TABLE sources ADD COLUMN site_url TEXT;");
      }
      if (!hasColumn(db, "sources", "last_fetch_count")) {
        db.exec("ALTER TABLE sources ADD COLUMN last_fetch_count INTEGER NOT NULL DEFAULT 0;");
      }
    },
  },
  {
    id: "002_content_deduplication_and_stories",
    name: "Add deduplication, canonical URLs, and story associations to content table",
    up: (db) => {
      if (!hasColumn(db, "content", "content_hash")) {
        db.exec("ALTER TABLE content ADD COLUMN content_hash TEXT;");
        db.exec("CREATE INDEX IF NOT EXISTS idx_content_hash ON content(content_hash);");
      }
      if (!hasColumn(db, "content", "image_url")) {
        db.exec("ALTER TABLE content ADD COLUMN image_url TEXT;");
      }
      if (!hasColumn(db, "content", "published_at")) {
        db.exec("ALTER TABLE content ADD COLUMN published_at TEXT;");
      }
      if (!hasColumn(db, "content", "is_read")) {
        db.exec("ALTER TABLE content ADD COLUMN is_read INTEGER NOT NULL DEFAULT 0;");
      }
      if (!hasColumn(db, "content", "canonical_url")) {
        db.exec("ALTER TABLE content ADD COLUMN canonical_url TEXT;");
        db.exec("CREATE INDEX IF NOT EXISTS idx_content_canonical_url ON content(canonical_url);");
      }
      if (!hasColumn(db, "content", "story_id")) {
        db.exec("ALTER TABLE content ADD COLUMN story_id INTEGER REFERENCES stories(id) ON DELETE SET NULL;");
        db.exec("CREATE INDEX IF NOT EXISTS idx_content_story_id ON content(story_id);");
      }
    },
  },
  {
    id: "003_agent_stage_pipeline",
    name: "Add agent stage versions, statuses, and performance timings to content table",
    up: (db) => {
      const columnsToAdd: Array<{ name: string; definition: string }> = [
        { name: "scout_version", definition: "TEXT" },
        { name: "scout_status", definition: "TEXT DEFAULT 'pending'" },
        { name: "scout_reason", definition: "TEXT" },
        { name: "scout_score", definition: "INTEGER" },
        { name: "reader_version", definition: "TEXT" },
        { name: "reader_status", definition: "TEXT DEFAULT 'pending'" },
        { name: "organiser_version", definition: "TEXT" },
        { name: "organiser_status", definition: "TEXT DEFAULT 'pending'" },
        { name: "curator_version", definition: "TEXT" },
        { name: "curator_status", definition: "TEXT DEFAULT 'pending'" },
        { name: "curated_shelf", definition: "TEXT" },
        { name: "last_prompt", definition: "TEXT" },
        { name: "last_response", definition: "TEXT" },
        { name: "processing_time_ms", definition: "INTEGER" },
        { name: "stage_timings", definition: "TEXT" },
      ];

      for (const col of columnsToAdd) {
        if (!hasColumn(db, "content", col.name)) {
          db.exec(`ALTER TABLE content ADD COLUMN ${col.name} ${col.definition};`);
        }
      }
    },
  },
  {
    id: "004_backfill_agent_versions",
    name: "Backfill completed legacy rows to version v1",
    up: (db) => {
      db.exec(`
        UPDATE content
        SET reader_version = 'v1',
            reader_status = CASE WHEN status = 'completed' THEN 'completed' WHEN status = 'failed' THEN 'failed' ELSE 'pending' END
        WHERE reader_version IS NULL AND status IN ('completed', 'failed');

        UPDATE content
        SET organiser_version = 'v1',
            organiser_status = 'completed'
        WHERE story_id IS NOT NULL AND organiser_version IS NULL;

        UPDATE content
        SET curator_version = 'v1',
            curator_status = 'completed'
        WHERE status = 'completed' AND curator_version IS NULL;
      `);
    },
  },
  {
    id: "005_feed_health_monitoring",
    name: "Add health monitoring and network telemetry fields to sources table",
    up: (db) => {
      if (!hasColumn(db, "sources", "fetch_error_count")) {
        db.exec("ALTER TABLE sources ADD COLUMN fetch_error_count INTEGER NOT NULL DEFAULT 0;");
      }
      if (!hasColumn(db, "sources", "last_fetch_latency_ms")) {
        db.exec("ALTER TABLE sources ADD COLUMN last_fetch_latency_ms INTEGER;");
      }
      if (!hasColumn(db, "sources", "last_http_status")) {
        db.exec("ALTER TABLE sources ADD COLUMN last_http_status INTEGER;");
      }
      if (!hasColumn(db, "sources", "last_error_message")) {
        db.exec("ALTER TABLE sources ADD COLUMN last_error_message TEXT;");
      }
    },
  },
  {
    id: "006_content_fts5",
    name: "Create FTS5 full-text search virtual table and automated sync triggers for content",
    up: (db) => {
      // 1. Create content_fts virtual table using FTS5
      db.exec(`
        CREATE VIRTUAL TABLE IF NOT EXISTS content_fts USING fts5(
          content_id UNINDEXED,
          title,
          summary,
          raw_text,
          key_entities,
          tokenize = 'porter unicode61'
        );
      `);

      // 2. Populate initial records from existing content rows
      db.exec(`
        INSERT INTO content_fts(content_id, title, summary, raw_text, key_entities)
        SELECT
          id,
          COALESCE(json_extract(analysis_json, '$.title'), ''),
          COALESCE(json_extract(analysis_json, '$.summary'), ''),
          COALESCE(raw_text, ''),
          COALESCE(json_extract(analysis_json, '$.keyEntities'), '')
        FROM content;
      `);

      // 3. Automated synchronization triggers
      db.exec(`
        CREATE TRIGGER IF NOT EXISTS content_ai_fts AFTER INSERT ON content BEGIN
          INSERT INTO content_fts(content_id, title, summary, raw_text, key_entities)
          VALUES (
            new.id,
            COALESCE(json_extract(new.analysis_json, '$.title'), ''),
            COALESCE(json_extract(new.analysis_json, '$.summary'), ''),
            COALESCE(new.raw_text, ''),
            COALESCE(json_extract(new.analysis_json, '$.keyEntities'), '')
          );
        END;

        CREATE TRIGGER IF NOT EXISTS content_ad_fts AFTER DELETE ON content BEGIN
          DELETE FROM content_fts WHERE content_id = old.id;
        END;

        CREATE TRIGGER IF NOT EXISTS content_au_fts AFTER UPDATE ON content BEGIN
          DELETE FROM content_fts WHERE content_id = old.id;
          INSERT INTO content_fts(content_id, title, summary, raw_text, key_entities)
          VALUES (
            new.id,
            COALESCE(json_extract(new.analysis_json, '$.title'), ''),
            COALESCE(json_extract(new.analysis_json, '$.summary'), ''),
            COALESCE(new.raw_text, ''),
            COALESCE(json_extract(new.analysis_json, '$.keyEntities'), '')
          );
        END;
      `);
    },
  },
  {
    id: "007_vector_index_cleanup",
    name: "Automate vector deletion and cleanup orphan content embeddings",
    up: (db) => {
      // Automatic vector deletion trigger when content items are removed
      db.exec(`
        CREATE TRIGGER IF NOT EXISTS content_ad_vec AFTER DELETE ON content BEGIN
          DELETE FROM content_embeddings WHERE content_id = old.id;
        END;
      `);

      // Clean up any historical orphan embeddings
      try {
        const orphanRows = db
          .prepare(
            "SELECT content_id FROM content_embeddings WHERE content_id NOT IN (SELECT id FROM content)"
          )
          .all() as Array<{ content_id: number | bigint }>;

        if (orphanRows.length > 0) {
          const deleteStmt = db.prepare("DELETE FROM content_embeddings WHERE content_id = ?");
          for (const row of orphanRows) {
            deleteStmt.run(BigInt(row.content_id));
          }
        }
      } catch (err) {
        console.error("[Migration 007] Orphan vector cleanup error:", err);
      }
    },
  },
  {
    id: "008_source_tags_and_locale",
    name: "Add tags_json and locale columns to sources table",
    up: (db) => {
      const cols = db.prepare("PRAGMA table_info(sources)").all() as Array<{ name: string }>;
      const colNames = new Set(cols.map((c) => c.name));
      if (!colNames.has("tags_json")) {
        db.exec("ALTER TABLE sources ADD COLUMN tags_json TEXT NOT NULL DEFAULT '[]';");
      }
      if (!colNames.has("locale")) {
        db.exec("ALTER TABLE sources ADD COLUMN locale TEXT;");
      }
    },
  },
  {
    id: "009_hierarchical_classifier_persistence",
    name: "Persist hierarchical classifier tree, centroids, and article paths",
    up: (db) => {
      db.exec(`
        CREATE TABLE IF NOT EXISTS classifier_snapshot (
          id INTEGER PRIMARY KEY CHECK (id = 1),
          status TEXT NOT NULL DEFAULT 'idle',
          params_json TEXT NOT NULL,
          tree_json TEXT NOT NULL,
          stats_json TEXT NOT NULL,
          uncategorized_json TEXT NOT NULL DEFAULT '[]',
          logs_json TEXT NOT NULL DEFAULT '[]',
          centroids_json TEXT NOT NULL DEFAULT '{}',
          updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS classifier_article_paths (
          content_id INTEGER PRIMARY KEY REFERENCES content(id) ON DELETE CASCADE,
          paths_json TEXT NOT NULL DEFAULT '[]',
          updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        );
      `);
    },
  },
  {
    id: "010_content_read_at",
    name: "Add read_at timestamp column to content table",
    up: (db) => {
      if (!hasColumn(db, "content", "read_at")) {
        db.exec("ALTER TABLE content ADD COLUMN read_at TEXT;");
        db.exec(
          "UPDATE content SET read_at = updated_at WHERE is_read = 1 AND read_at IS NULL;"
        );
        db.exec("CREATE INDEX IF NOT EXISTS idx_content_read_at ON content(read_at);");
      }
    },
  },
  {
    id: "011_feedback_items",
    name: "Create feedback_items table for SQLite-backed UI feedback storage",
    up: (db) => {
      db.exec(`
        CREATE TABLE IF NOT EXISTS feedback_items (
          id TEXT PRIMARY KEY,
          status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved')),
          category TEXT NOT NULL DEFAULT 'suggestion',
          comment TEXT NOT NULL DEFAULT '',
          page_context_json TEXT NOT NULL DEFAULT '{}',
          tagged_elements_json TEXT NOT NULL DEFAULT '[]',
          images_json TEXT NOT NULL DEFAULT '[]',
          resolution TEXT,
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          resolved_at TEXT,
          updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        CREATE INDEX IF NOT EXISTS idx_feedback_items_status ON feedback_items(status);
        CREATE INDEX IF NOT EXISTS idx_feedback_items_created_at ON feedback_items(created_at DESC);
      `);
    },
  },
];

/**
 * Initializes the migrations ledger and applies any outstanding migrations.
 */
export function applyMigrations(db: Database.Database): number {
  // Ensure the migrations ledger table exists
  db.exec(`
    CREATE TABLE IF NOT EXISTS _schema_migrations (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  const appliedRows = db
    .prepare("SELECT id FROM _schema_migrations")
    .all() as Array<{ id: string }>;
  const appliedIds = new Set(appliedRows.map((r) => r.id));

  let newlyAppliedCount = 0;

  for (const migration of MIGRATIONS) {
    if (!appliedIds.has(migration.id)) {
      console.log(`[Migrations] Applying migration ${migration.id}: ${migration.name}`);
      const runTx = db.transaction(() => {
        migration.up(db);
        db.prepare(
          "INSERT INTO _schema_migrations (id, name) VALUES (?, ?)"
        ).run(migration.id, migration.name);
      });
      runTx();
      newlyAppliedCount++;
    }
  }

  return newlyAppliedCount;
}

