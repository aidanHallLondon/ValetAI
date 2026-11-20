import { describe, it, expect, beforeAll, afterAll } from "vitest";
import type { Server } from "node:http";
import { app } from "../src/ui";
import {
  db,
  searchContentFts,
  sanitizeFts5Query,
  cleanupOrphanEmbeddings,
  toFloat32VectorBuffer,
  EMBEDDING_DIMENSIONS,
} from "../src/db";

describe("SQLite Full-Text Search (FTS5) & Vector Index Optimization", () => {
  let server: Server;
  let baseUrl: string;
  let createdContentId: number | bigint;

  beforeAll(async () => {
    await new Promise<void>((resolve) => {
      server = app.listen(0, () => {
        const addr = server.address();
        if (typeof addr === "object" && addr) {
          baseUrl = `http://localhost:${addr.port}`;
        }
        resolve();
      });
    });

    // Insert a distinct test content item for full-text search testing
    const insertRes = db
      .prepare(`
        INSERT INTO content (raw_text, status, analysis_json)
        VALUES (?, 'completed', ?)
      `)
      .run(
        "Autonomous aerospace drones perform atmospheric telemetry analysis over Antarctica.",
        JSON.stringify({
          title: "Antarctica Autonomous Drone Exploration",
          summary: "Autonomous aerospace drones measure atmospheric fluctuations over polar ice shelves.",
          category: "research",
          sentiment: "positive",
          keyEntities: ["Antarctica", "Aerospace Institute"],
          actionItems: ["Monitor polar telemetry stream"],
          relevanceScore: 92,
        })
      );
    createdContentId = insertRes.lastInsertRowid;
  });

  afterAll(async () => {
    try {
      db.prepare("DELETE FROM content WHERE id = ?").run(createdContentId);
    } catch {}

    await new Promise<void>((resolve) => {
      server.close(() => resolve());
    });
  });

  describe("sanitizeFts5Query", () => {
    it("handles empty or whitespace strings safely", () => {
      expect(sanitizeFts5Query("")).toBe("");
      expect(sanitizeFts5Query("   ")).toBe("");
    });

    it("sanitizes special characters and appends wildcard prefix markers", () => {
      const sanitized = sanitizeFts5Query("drone* telemetry!! 'exploration' [polar]");
      expect(sanitized).toBe('"drone"* "telemetry"* "exploration"* "polar"*');
    });
  });

  describe("FTS5 Full-Text Search Queries & Triggers", () => {
    it("finds content items matching title keywords", () => {
      const results = searchContentFts("Antarctica Autonomous Drone");
      expect(results.length).toBeGreaterThan(0);
      const match = results.find((r) => r.id === Number(createdContentId));
      expect(match).toBeDefined();
      expect(match?.analysis?.title).toContain("Antarctica");
    });

    it("finds content items matching raw text keywords", () => {
      const results = searchContentFts("atmospheric telemetry");
      expect(results.length).toBeGreaterThan(0);
      const match = results.find((r) => r.id === Number(createdContentId));
      expect(match).toBeDefined();
    });

    it("finds content items matching key entities", () => {
      const results = searchContentFts("Aerospace Institute");
      expect(results.length).toBeGreaterThan(0);
      const match = results.find((r) => r.id === Number(createdContentId));
      expect(match).toBeDefined();
    });

    it("updates FTS index automatically via content update trigger", () => {
      db.prepare(`
        UPDATE content
        SET raw_text = ?,
            analysis_json = ?
        WHERE id = ?
      `).run(
        "Stratospheric balloons record atmospheric pressure and wind vectors over the Arctic tundra.",
        JSON.stringify({
          title: "Stratospheric Balloon Weather Mapping",
          summary: "High altitude balloons record meteorological changes over northern tundra.",
          category: "research",
          sentiment: "neutral",
          keyEntities: ["Weather Bureau", "Tundra Observatory"],
          actionItems: [],
          relevanceScore: 80,
        }),
        createdContentId
      );

      const oldSearch = searchContentFts("Antarctica Autonomous Drone");
      const oldMatch = oldSearch.find((r) => r.id === Number(createdContentId));
      expect(oldMatch).toBeUndefined();

      const newSearch = searchContentFts("Stratospheric Balloon");
      const newMatch = newSearch.find((r) => r.id === Number(createdContentId));
      expect(newMatch).toBeDefined();
    });
  });

  describe("HTTP Search Endpoints", () => {
    it("GET /api/content/search returns matched records with query meta", async () => {
      const res = await fetch(`${baseUrl}/api/content/search?q=Stratospheric+Balloon`);
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data).toHaveProperty("query", "Stratospheric Balloon");
      expect(Array.isArray(data.items)).toBe(true);
      expect(data.total).toBeGreaterThan(0);
    });

    it("GET /api/content/search returns empty list for empty query", async () => {
      const res = await fetch(`${baseUrl}/api/content/search?q=`);
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.items).toEqual([]);
      expect(data.total).toBe(0);
    });

    it("GET /api/content supports ?q= parameter", async () => {
      const res = await fetch(`${baseUrl}/api/content?q=Stratospheric`);
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(Array.isArray(data.items)).toBe(true);
      expect(data.total).toBeGreaterThan(0);
    });
  });

  describe("Vector Index Optimization & Orphan Embeddings Cleanup", () => {
    it("detects and removes orphan vector rows without active content records", () => {
      const dummyContentId = 999999999n;
      // Ensure no content record exists for this id
      db.prepare("DELETE FROM content WHERE id = ?").run(Number(dummyContentId));

      const dummyEmbedding = new Array(EMBEDDING_DIMENSIONS).fill(0.05);
      const vectorBuffer = toFloat32VectorBuffer(dummyEmbedding);

      // Insert dummy embedding directly into content_embeddings
      db.prepare("DELETE FROM content_embeddings WHERE content_id = ?").run(dummyContentId);
      db.prepare("INSERT INTO content_embeddings (content_id, embedding) VALUES (?, ?)").run(
        dummyContentId,
        vectorBuffer
      );

      // Verify dummy embedding is present
      const checkBefore = db
        .prepare("SELECT content_id FROM content_embeddings WHERE content_id = ?")
        .get(dummyContentId);
      expect(checkBefore).toBeDefined();

      // Run cleanup routine
      const cleanedCount = cleanupOrphanEmbeddings(db);
      expect(cleanedCount).toBeGreaterThanOrEqual(1);

      // Verify dummy embedding is gone
      const checkAfter = db
        .prepare("SELECT content_id FROM content_embeddings WHERE content_id = ?")
        .get(dummyContentId);
      expect(checkAfter).toBeUndefined();
    });

    it("POST /api/system/maintenance/clean-orphans triggers cleanup via API", async () => {
      const res = await fetch(`${baseUrl}/api/system/maintenance/clean-orphans`, {
        method: "POST",
      });
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.success).toBe(true);
      expect(typeof data.cleanedEmbeddings).toBe("number");
    });

    it("automatically deletes vector embedding when parent content row is deleted via trigger", () => {
      // 1. Create content row
      const insRes = db
        .prepare("INSERT INTO content (raw_text, status) VALUES ('Trigger vector test', 'completed')")
        .run();
      const testId = BigInt(insRes.lastInsertRowid);

      // 2. Insert vector embedding for this row
      const dummyEmbedding = new Array(EMBEDDING_DIMENSIONS).fill(0.01);
      db.prepare("INSERT INTO content_embeddings (content_id, embedding) VALUES (?, ?)").run(
        testId,
        toFloat32VectorBuffer(dummyEmbedding)
      );

      const beforeDelete = db
        .prepare("SELECT content_id FROM content_embeddings WHERE content_id = ?")
        .get(testId);
      expect(beforeDelete).toBeDefined();

      // 3. Delete parent content row
      db.prepare("DELETE FROM content WHERE id = ?").run(Number(testId));

      // 4. Verify vector embedding was automatically deleted via trigger content_ad_vec
      const afterDelete = db
        .prepare("SELECT content_id FROM content_embeddings WHERE content_id = ?")
        .get(testId);
      expect(afterDelete).toBeUndefined();
    });
  });
});
