import { describe, it, expect, beforeAll, afterAll } from "vitest";
import type { Server } from "node:http";
import fs from "node:fs";
import path from "node:path";
import { app } from "../src/ui";
import {
  db,
  createDatabaseBackup,
  listDatabaseBackups,
  getLatestBackup,
} from "../src/db";
import { generateOpml, parseOpml } from "../src/ui/routes/sources";

describe("Data Portability (OPML) & Automated Database Backups", () => {
  let server: Server;
  let baseUrl: string;
  const testBackupDir = path.resolve(process.cwd(), "data", "test_backups");

  beforeAll(async () => {
    if (!fs.existsSync(testBackupDir)) {
      fs.mkdirSync(testBackupDir, { recursive: true });
    }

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
    if (fs.existsSync(testBackupDir)) {
      fs.rmSync(testBackupDir, { recursive: true, force: true });
    }

    await new Promise<void>((resolve) => {
      server.close(() => resolve());
    });
  }, 20_000);

  describe("OPML Export & Parsing", () => {
    const sampleSources = [
      {
        name: "Ars Technica & Science",
        url: "https://feeds.arstechnica.com/arstechnica/index",
        type: "rss",
        site_url: "https://arstechnica.com",
        description: "Original high-context tech and AI reporting.",
      },
      {
        name: "BBC News 'Local'",
        url: "http://feeds.bbci.co.uk/news/rss.xml",
        type: "rss",
        site_url: "https://www.bbc.co.uk/news",
        description: null,
      },
    ];

    it("generates valid escaped OPML 2.0 XML", () => {
      const xml = generateOpml(sampleSources);
      expect(xml).toContain('<?xml version="1.0" encoding="UTF-8"?>');
      expect(xml).toContain('<opml version="2.0">');
      expect(xml).toContain('text="Ars Technica &amp; Science"');
      expect(xml).toContain('xmlUrl="https://feeds.arstechnica.com/arstechnica/index"');
      expect(xml).toContain('text="BBC News &apos;Local&apos;"');
    });

    it("parses OPML outline elements correctly", () => {
      const opmlInput = `
        <?xml version="1.0" encoding="UTF-8"?>
        <opml version="2.0">
          <head><title>Test Feeds</title></head>
          <body>
            <outline text="Technology">
              <outline text="The Verge" title="The Verge" type="rss" xmlUrl="https://www.theverge.com/rss/index.xml" htmlUrl="https://www.theverge.com"/>
              <outline text="MIT Tech Review" xmlUrl="https://www.technologyreview.com/feed/" />
            </outline>
          </body>
        </opml>
      `;

      const parsed = parseOpml(opmlInput);
      expect(parsed).toHaveLength(2);
      expect(parsed[0].name).toBe("The Verge");
      expect(parsed[0].url).toBe("https://www.theverge.com/rss/index.xml");
      expect(parsed[0].site_url).toBe("https://www.theverge.com");
      expect(parsed[1].name).toBe("MIT Tech Review");
      expect(parsed[1].url).toBe("https://www.technologyreview.com/feed/");
    });

    it("round-trips query-string URLs with ampersands via OPML without double-encoding", () => {
      const url = "https://news.google.com/rss/search?q=when:24h+site:reuters.com&hl=en-GB&gl=GB&ceid=GB:en";
      const xml = generateOpml([{ name: "Reuters @ Google News", url, type: "rss" }]);
      const parsed = parseOpml(xml);
      expect(parsed).toHaveLength(1);
      expect(parsed[0].url).toBe(url);
    });
  });

  describe("OPML HTTP Endpoints", () => {
    it("GET /api/sources/opml/export returns XML file with attachment headers", async () => {
      const res = await fetch(`${baseUrl}/api/sources/opml/export`);
      expect(res.status).toBe(200);
      expect(res.headers.get("content-type")).toContain("text/xml");
      expect(res.headers.get("content-disposition")).toContain('attachment; filename="valet-feeds.opml"');

      const xml = await res.text();
      expect(xml).toContain("<opml");
      expect(xml).toContain("<outline");
    });

    it("POST /api/sources/opml/import inserts new feeds into database", async () => {
      const testFeedUrl = `https://test-feed-${Date.now()}.example.com/rss.xml`;
      const opmlToImport = `
        <opml version="2.0">
          <body>
            <outline text="Unique Test Feed" title="Unique Test Feed" xmlUrl="${testFeedUrl}" htmlUrl="https://example.com" description="Test Import Description" />
          </body>
        </opml>
      `;

      const res = await fetch(`${baseUrl}/api/sources/opml/import`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ opml: opmlToImport }),
      });

      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.success).toBe(true);
      expect(data.totalFound).toBe(1);
      expect(data.imported).toBe(1);

      // Verify feed exists in SQLite
      const row = db.prepare("SELECT * FROM sources WHERE url = ?").get(testFeedUrl) as any;
      expect(row).toBeDefined();
      expect(row.name).toBe("Unique Test Feed");

      // Cleanup
      db.prepare("DELETE FROM sources WHERE url = ?").run(testFeedUrl);
    });

    it("POST /api/sources/opml/import returns 400 for empty or invalid payload", async () => {
      const res = await fetch(`${baseUrl}/api/sources/opml/import`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ opml: "invalid empty xml" }),
      });

      expect(res.status).toBe(400);
    });
  });

  describe("Automated Database Backups", () => {
    it("creates a compressed .db.gz backup file", async () => {
      const backup = await createDatabaseBackup({ destinationDir: testBackupDir });
      expect(backup.filename).toMatch(/^valet-backup_.*\.db\.gz$/);
      expect(fs.existsSync(backup.filePath)).toBe(true);
      expect(backup.sizeBytes).toBeGreaterThan(0);
      expect(backup.uncompressedSizeBytes).toBeGreaterThan(backup.sizeBytes);

      const backups = listDatabaseBackups({ destinationDir: testBackupDir });
      expect(backups.length).toBeGreaterThanOrEqual(1);

      const latest = getLatestBackup({ destinationDir: testBackupDir });
      expect(latest).toBeDefined();
      expect(latest?.filename).toBe(backup.filename);
    }, 20_000);

    it("POST /api/system/database/backup creates a backup snapshot", async () => {
      const res = await fetch(`${baseUrl}/api/system/database/backup`, {
        method: "POST",
      });
      expect(res.status).toBe(201);
      const data = await res.json();
      expect(data.success).toBe(true);
      expect(data.backup).toBeDefined();
      expect(data.backup.filename).toContain(".db.gz");
    }, 20_000);

    it("GET /api/system/database/backups returns available archives", async () => {
      const res = await fetch(`${baseUrl}/api/system/database/backups`);
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(Array.isArray(data.backups)).toBe(true);
      expect(data.count).toBeGreaterThanOrEqual(1);
    });

    it("GET /api/system/database/backup/download streams compressed backup", async () => {
      const res = await fetch(`${baseUrl}/api/system/database/backup/download`);
      expect(res.status).toBe(200);
      expect(res.headers.get("content-type")).toBe("application/gzip");
      expect(res.headers.get("content-disposition")).toContain('attachment; filename="valet-backup_');

      const buffer = await res.arrayBuffer();
      expect(buffer.byteLength).toBeGreaterThan(100);
    }, 20_000);
  });
});

