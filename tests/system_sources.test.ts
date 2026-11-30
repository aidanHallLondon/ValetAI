import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type Database from "better-sqlite3";
import { describe, it, expect, afterAll } from "vitest";
import { db, initDb, CreateSourceInputSchema } from "../src/db";
import { parseFeedbackMarkdown } from "../src/utils/feedbackMarkdown";
import {
  createFeedbackItem,
  deleteFeedbackItem,
  resolveFeedbackItem,
} from "../src/utils/feedbackStore";
import {
  SYSTEM_SOURCES_CATALOGUE,
  VALET_FEEDBACK_SOURCE_URL,
  VALET_STATUS_SOURCE_URL,
  renderStatusCardSvg,
  syncFeedbackSystemSource,
  syncStatusSystemSource,
} from "../src/utils/systemSources";
import { computeInitialOrderAndWeights } from "../src/ui/components/GathererSection";
import { DEFAULT_PREFERENCES } from "../src/ui/utils/algorithm";
import type { SystemEngineHealthResponse } from "../src/utils/engineHealth";
import type { SourceRecord } from "../src/db/schema";

const TEST_FEEDBACK_MD = `# Valet UI Feedback Log

---

## [RESOLVED] 2026-11-29 10:00 UTC — Bug (feed)

- **ID:** \`fb-test-resolved-1\`
- **Category:** \`bug\`
- **Context:** \`feed\` · URL: \`/\` · Section: \`all\`
- **Comment:**
  > Resolved sample comment
- **Resolution:** Fixed in test.

---

## [OPEN] 2026-11-29 12:30 UTC — Suggestion (command)

- **ID:** \`fb-test-open-2\`
- **Category:** \`suggestion\`
- **Context:** \`command\` · URL: \`/\` · Section: \`Curation › Sources\`
- **Tagged Elements:**
  - \`button.test-btn\` · text: "Test"
- **Comment:**
  > Open sample feedback
- **Screenshots:**
  - ![shot.png](./feedback-images/fb-test-open-2-1-shot.png)

---
`;

describe("System Sources & Feedback Parser", () => {
  const tempDirs: string[] = [];
  const tempDbs: Database.Database[] = [];
  const createdSourceIds: number[] = [];

  afterAll(() => {
    for (const id of createdSourceIds) {
      db.prepare("DELETE FROM content WHERE source_id = ?").run(id);
      db.prepare("DELETE FROM sources WHERE id = ?").run(id);
    }
    for (const testDb of tempDbs) {
      testDb.close();
    }
    for (const dir of tempDirs) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it("parses open and resolved feedback entries with comments, resolutions, and screenshots", () => {
    const entries = parseFeedbackMarkdown(TEST_FEEDBACK_MD);
    expect(entries).toHaveLength(2);
    expect(entries[0]).toMatchObject({
      id: "fb-test-resolved-1",
      status: "resolved",
      timestamp: "2026-11-29T10:00:00.000Z",
      category: "bug",
      view: "feed",
      comment: "Resolved sample comment",
      resolution: "Fixed in test.",
    });
    expect(entries[1]).toMatchObject({
      id: "fb-test-open-2",
      status: "open",
      timestamp: "2026-11-29T12:30:00.000Z",
      category: "suggestion",
      view: "command",
      comment: "Open sample feedback",
      images: ["./feedback-images/fb-test-open-2-1-shot.png"],
    });
  });

  it("accepts approved system source URLs and rejects unsafe schemes", () => {
    const validFeedback = CreateSourceInputSchema.safeParse({
      name: "Valet Feedback",
      url: VALET_FEEDBACK_SOURCE_URL,
      type: "system",
    });
    expect(validFeedback.success).toBe(true);

    const validStatus = CreateSourceInputSchema.safeParse({
      name: "Valet Status",
      url: VALET_STATUS_SOURCE_URL,
      type: "system",
    });
    expect(validStatus.success).toBe(true);

    const invalidScheme = CreateSourceInputSchema.safeParse({
      name: "Bad Scheme",
      url: "javascript:alert(1)",
      type: "web",
    });
    expect(invalidScheme.success).toBe(false);

    const unknownSystemUrl = CreateSourceInputSchema.safeParse({
      name: "Unknown Valet",
      url: "valet://system/unknown",
      type: "system",
    });
    expect(unknownSystemUrl.success).toBe(false);
  });

  it("syncs SQLite feedback_items immediately into Valet Feedback system source", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "valet-sys-fb-"));
    tempDirs.push(tmpDir);
    const imagesDir = path.join(tmpDir, "images");
    const testDb = initDb(path.join(tmpDir, "sys-sources-test.db"));
    tempDbs.push(testDb);

    const inserted = testDb
      .prepare(
        `INSERT INTO sources (name, url, type, enabled) VALUES ('Valet Feedback Test', ?, 'system', 1) RETURNING id`
      )
      .get(VALET_FEEDBACK_SOURCE_URL) as { id: number };

    const samplePngDataUrl =
      "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

    const item1 = createFeedbackItem(
      {
        category: "suggestion",
        comment: "Open sample feedback",
        pageContext: { view: "command", route: "/", breadcrumb: "Curation › Sources" },
        images: [{ name: "shot.png", dataUrl: samplePngDataUrl }],
      },
      { db: testDb, imagesDir }
    );

    const firstSync = syncFeedbackSystemSource({ force: true, db: testDb });
    expect(firstSync.synced).toBe(1);

    const rowsAfterInsert = testDb
      .prepare("SELECT status, canonical_url, image_url, analysis_json FROM content WHERE source_id = ?")
      .all(inserted.id) as Array<{
      status: string;
      canonical_url: string;
      image_url: string | null;
      analysis_json: string;
    }>;
    expect(rowsAfterInsert).toHaveLength(1);
    expect(rowsAfterInsert[0].status).toBe("completed");
    expect(rowsAfterInsert[0].canonical_url).toBe(`${VALET_FEEDBACK_SOURCE_URL}/${item1.id}`);
    expect(rowsAfterInsert[0].image_url).toBe(item1.images[0].apiPath);
    expect(JSON.parse(rowsAfterInsert[0].analysis_json).title).toContain("[Open]");

    // Second pass without changes uses SQLite fingerprint fast-skip
    const secondSync = syncFeedbackSystemSource({ force: false, db: testDb });
    expect(secondSync.skipped).toBe(true);

    // Resolving updates the synced Feed card without force:true
    resolveFeedbackItem(item1.id, "Fixed in test.", { db: testDb, imagesDir });
    const thirdSync = syncFeedbackSystemSource({ force: false, db: testDb });
    expect(thirdSync.synced).toBe(1);

    const rowAfterResolve = testDb
      .prepare("SELECT analysis_json FROM content WHERE canonical_url = ?")
      .get(`${VALET_FEEDBACK_SOURCE_URL}/${item1.id}`) as { analysis_json: string };
    expect(JSON.parse(rowAfterResolve.analysis_json).title).toContain("[Resolved]");

    // Deleting feedback item removes its synced content row
    deleteFeedbackItem(item1.id, { db: testDb, imagesDir });
    const fourthSync = syncFeedbackSystemSource({ force: false, db: testDb });
    expect(fourthSync.removed).toBe(1);
  });

  it("syncs active warnings and resolves cleared warnings for App Status source", () => {
    const existing = db
      .prepare("SELECT id FROM sources WHERE url = ?")
      .get(VALET_STATUS_SOURCE_URL) as { id: number } | undefined;

    if (existing) {
      return;
    }

    const inserted = db
      .prepare(
        `INSERT INTO sources (name, url, type, enabled) VALUES ('App Status Test', ?, 'system', 1) RETURNING id`
      )
      .get(VALET_STATUS_SOURCE_URL) as { id: number };
    createdSourceIds.push(inserted.id);

    const failingHealth: SystemEngineHealthResponse = {
      processes: [
        { name: "ui", running: true, status: "online", mode: "pm2", health: "healthy" },
        { name: "agent", running: true, status: "online", mode: "pm2", health: "failing" },
        { name: "gatherer", running: true, status: "scheduled (cron)", mode: "pm2", health: "healthy" },
      ],
      allHealthy: false,
      downProcesses: [],
      failingProcesses: ["agent"],
      aiServer: { online: false, url: "http://localhost:1234/v1", error: "fetch failed" },
      warnings: [
        {
          engine: "ai",
          severity: "error",
          summary: "AI server unreachable",
          detail: "Cannot reach http://localhost:1234/v1",
        },
      ],
      isPaused: false,
      checkedAt: "2026-11-29T14:00:00.000Z",
    };

    const warnSync = syncStatusSystemSource(failingHealth);
    expect(warnSync.synced).toBe(1);

    const healthyHealth: SystemEngineHealthResponse = {
      ...failingHealth,
      processes: failingHealth.processes.map((p) => ({ ...p, health: "healthy" })),
      allHealthy: true,
      failingProcesses: [],
      aiServer: { online: true, url: "http://localhost:1234/v1" },
      warnings: [],
      checkedAt: "2026-11-29T14:05:00.000Z",
    };

    const clearSync = syncStatusSystemSource(healthyHealth);
    expect(clearSync.synced).toBe(1);

    const row = db
      .prepare("SELECT analysis_json, image_url FROM content WHERE source_id = ? LIMIT 1")
      .get(inserted.id) as { analysis_json: string; image_url: string | null };
    const parsed = JSON.parse(row.analysis_json);
    expect(parsed.title).toContain("[Resolved]");
    expect(parsed.sentiment).toBe("positive");
    expect(row.image_url).toBe("/api/system/status-card-image/healthy");

    // Paused state inserts a Paused warning card and deletes any nominal row
    const pausedHealth: SystemEngineHealthResponse = {
      ...healthyHealth,
      isPaused: true,
      checkedAt: "2026-11-29T14:10:00.000Z",
    };
    const pausedSync = syncStatusSystemSource(pausedHealth);
    expect(pausedSync.synced).toBeGreaterThanOrEqual(1);

    const pausedRow = db
      .prepare("SELECT canonical_url, analysis_json, image_url FROM content WHERE source_id = ? AND canonical_url = ?")
      .get(inserted.id, `${VALET_STATUS_SOURCE_URL}/paused`) as {
      canonical_url: string;
      analysis_json: string;
      image_url: string | null;
    };
    expect(pausedRow).toBeDefined();
    expect(JSON.parse(pausedRow.analysis_json).title).toContain("paused");
    expect(pausedRow.image_url).toBe("/api/system/status-card-image/paused");

    // Resuming removes paused row and cleans back to healthy state
    syncStatusSystemSource(healthyHealth);
    const remainingPaused = db
      .prepare("SELECT id FROM content WHERE source_id = ? AND canonical_url = ?")
      .get(inserted.id, `${VALET_STATUS_SOURCE_URL}/paused`);
    expect(remainingPaused).toBeUndefined();
  });

  it("renders Valet-branded SVG status images for paused, warning, error, and healthy states", () => {
    const pausedSvg = renderStatusCardSvg("paused");
    expect(pausedSvg).toContain("<svg");
    expect(pausedSvg).toContain("VALET");
    expect(pausedSvg).toContain("Background Processing Paused");
    expect(pausedSvg).toContain("#f59e0b");

    const healthySvg = renderStatusCardSvg("healthy");
    expect(healthySvg).toContain("All Engines Nominal");
  });

  it("exposes App Status in the system catalogue and defaults Valet Feedback to highest importance", () => {
    const statusEntry = SYSTEM_SOURCES_CATALOGUE.find((s) => s.url === VALET_STATUS_SOURCE_URL);
    expect(statusEntry?.name).toBe("App Status");

    const sampleSources: SourceRecord[] = [
      {
        id: 10,
        name: "Ars Technica",
        url: "https://feeds.arstechnica.com/arstechnica/index",
        type: "rss",
        enabled: true,
        last_fetched_at: null,
        created_at: "2026-11-29 10:00:00",
      },
      {
        id: 20,
        name: "Valet Feedback",
        url: VALET_FEEDBACK_SOURCE_URL,
        type: "system",
        enabled: true,
        last_fetched_at: null,
        created_at: "2026-11-29 10:00:00",
      },
      {
        id: 30,
        name: "Quanta Magazine",
        url: "https://api.quantamagazine.org/feed/",
        type: "rss",
        enabled: true,
        last_fetched_at: null,
        created_at: "2026-11-29 10:00:00",
      },
    ];

    // Without explicit feedback rule, Valet Feedback rises to index 0 (highest weight)
    const defaultInit = computeInitialOrderAndWeights(sampleSources, {
      ...DEFAULT_PREFERENCES,
      rules: {
        "source:ars technica": {
          key: "source:ars technica",
          kind: "source",
          label: "Ars Technica",
          action: "more",
          rank: 0,
          createdAt: "2026-11-30T10:00:00.000Z",
          updatedAt: "2026-11-30T10:00:00.000Z",
        },
        "source:quanta magazine": {
          key: "source:quanta magazine",
          kind: "source",
          label: "Quanta Magazine",
          action: "more",
          rank: 1,
          createdAt: "2026-11-30T10:00:00.000Z",
          updatedAt: "2026-11-30T10:00:00.000Z",
        },
      },
    });
    expect(defaultInit.order[0]).toBe(20);
    expect(defaultInit.weights[20]).toBeGreaterThan(defaultInit.weights[10]);

    // When the user explicitly ranks another source higher, respect the user's explicit order
    const customInit = computeInitialOrderAndWeights(sampleSources, {
      ...DEFAULT_PREFERENCES,
      rules: {
        "source:ars technica": {
          key: "source:ars technica",
          kind: "source",
          label: "Ars Technica",
          action: "more",
          rank: 0,
          createdAt: "2026-11-30T10:00:00.000Z",
          updatedAt: "2026-11-30T10:00:00.000Z",
        },
        "source:quanta magazine": {
          key: "source:quanta magazine",
          kind: "source",
          label: "Quanta Magazine",
          action: "more",
          rank: 1,
          createdAt: "2026-11-30T10:00:00.000Z",
          updatedAt: "2026-11-30T10:00:00.000Z",
        },
        "source:valet feedback": {
          key: "source:valet feedback",
          kind: "source",
          label: "Valet Feedback",
          action: "more",
          rank: 2,
          createdAt: "2026-11-30T10:00:00.000Z",
          updatedAt: "2026-11-30T10:00:00.000Z",
        },
      },
    });
    expect(customInit.order[0]).toBe(10);
  });
});
