import { describe, it, expect, beforeAll, afterAll } from "vitest";
import type { Server } from "node:http";
import { app } from "../src/ui";
import { db } from "../src/db";

describe("API Integration Test Suite", () => {
  let server: Server;
  let baseUrl: string;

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
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => {
      server.close(() => resolve());
    });
  });

  describe("Sources API (/api/sources)", () => {
    it("GET /api/sources returns active sources list with HTTP 200", async () => {
      const res = await fetch(`${baseUrl}/api/sources`);
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(Array.isArray(data.sources || data)).toBe(true);
    });

    it("POST /api/sources rejects invalid payload with HTTP 400", async () => {
      const res = await fetch(`${baseUrl}/api/sources`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "" }),
      });
      expect(res.status).toBe(400);
      const data = await res.json();
      expect(data.error).toBeDefined();
    });

    it("GET /api/sources/:id returns HTTP 404 for non-existent source", async () => {
      const res = await fetch(`${baseUrl}/api/sources/999999`);
      expect(res.status).toBe(404);
    });

    it("GET /api/sources/inspect rejects missing url with HTTP 400", async () => {
      const res = await fetch(`${baseUrl}/api/sources/inspect`);
      expect(res.status).toBe(400);
      const data = await res.json();
      expect(data.error).toBeDefined();
    });
  });

  describe("Content API (/api/content)", () => {
    it("GET /api/content returns content items with HTTP 200", async () => {
      const res = await fetch(`${baseUrl}/api/content`);
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(Array.isArray(data.items || data)).toBe(true);
    });

    it("GET /api/content?view=library returns library records with HTTP 200", async () => {
      const res = await fetch(`${baseUrl}/api/content?view=library`);
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(Array.isArray(data.items)).toBe(true);
    });

    it("GET /api/content/:id returns HTTP 404 for non-existent content", async () => {
      const res = await fetch(`${baseUrl}/api/content/999999`);
      expect(res.status).toBe(404);
    });

    it("PATCH /api/content/:id/read returns HTTP 404 for non-existent content", async () => {
      const res = await fetch(`${baseUrl}/api/content/999999/read`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ is_read: true }),
      });
      expect(res.status).toBe(404);
    });

    it("PATCH /api/content/:id/read sets read_at when marked read and clears it when unread", async () => {
      const inserted = db
        .prepare(
          `INSERT INTO content (raw_text, status, is_read)
           VALUES ('Temporary test article for read_at', 'completed', 0)`
        )
        .run();
      const testId = Number(inserted.lastInsertRowid);

      try {
        const markReadRes = await fetch(`${baseUrl}/api/content/${testId}/read`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ is_read: true }),
        });
        expect(markReadRes.status).toBe(200);
        const readData = await markReadRes.json();
        expect(readData.item.is_read).toBe(true);
        expect(typeof readData.item.read_at).toBe("string");
        expect(Number.isFinite(Date.parse(readData.item.read_at))).toBe(true);

        const markUnreadRes = await fetch(`${baseUrl}/api/content/${testId}/read`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ is_read: false }),
        });
        expect(markUnreadRes.status).toBe(200);
        const unreadData = await markUnreadRes.json();
        expect(unreadData.item.is_read).toBe(false);
        expect(unreadData.item.read_at).toBeNull();
      } finally {
        db.prepare("DELETE FROM content WHERE id = ?").run(testId);
      }
    });
  });

  describe("Stories & Taxonomy API", () => {
    it("POST /api/stories/:id/follow returns HTTP 400 for invalid story ID", async () => {
      const res = await fetch(`${baseUrl}/api/stories/invalid/follow`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ is_followed: true }),
      });
      expect(res.status).toBe(400);
      const data = await res.json();
      expect(data.error).toBe("Invalid story ID");
    });

    it("POST /api/stories/:id/follow returns HTTP 404 for non-existent story", async () => {
      const res = await fetch(`${baseUrl}/api/stories/999999/follow`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ is_followed: true }),
      });
      expect(res.status).toBe(404);
      const data = await res.json();
      expect(data.error).toBe("Story not found");
    });

    it("GET /api/taxonomy/shelves returns curated shelves with HTTP 200", async () => {
      const res = await fetch(`${baseUrl}/api/taxonomy/shelves`);
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data).toBeDefined();
    });
  });

  describe("System & Database API", () => {
    it("GET /api/system/database/schema returns table definitions with HTTP 200", async () => {
      const res = await fetch(`${baseUrl}/api/system/database/schema`);
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(Array.isArray(data.schema)).toBe(true);
      expect(data.schema.length).toBeGreaterThan(0);
    });

    it("GET /api/system/database/summary returns schema metadata with HTTP 200", async () => {
      const res = await fetch(`${baseUrl}/api/system/database/summary`);
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.tableCount).toBeGreaterThan(0);
      expect(data.journalMode).toBeDefined();
    });

    it("POST /api/system/database/query executes safe read-only queries", async () => {
      const res = await fetch(`${baseUrl}/api/system/database/query`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sql: "SELECT 1 as test_num" }),
      });
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.rowCount).toBe(1);
      expect(data.rows[0].test_num).toBe(1);
    });

    it("POST /api/system/database/query rejects mutation statements with HTTP 400", async () => {
      const res = await fetch(`${baseUrl}/api/system/database/query`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sql: "DROP TABLE sources" }),
      });
      expect(res.status).toBe(400);
      const data = await res.json();
      expect(data.error).toContain("read-only");
    });
  });

  describe("Library Stage Processing API (/api/library)", () => {
    it("POST /api/library/rerun-stage returns HTTP 400 when missing parameters", async () => {
      const res = await fetch(`${baseUrl}/api/library/rerun-stage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      expect(res.status).toBe(400);
      const data = await res.json();
      expect(data.error).toBe("Missing contentId or stage");
    });

    it("POST /api/library/rerun-stage returns HTTP 400 for invalid stage name", async () => {
      const res = await fetch(`${baseUrl}/api/library/rerun-stage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ contentId: 1, stage: "nonexistent_stage" }),
      });
      expect(res.status).toBe(400);
      const data = await res.json();
      expect(data.error).toBe("Invalid stage specified");
    });
  });
});
