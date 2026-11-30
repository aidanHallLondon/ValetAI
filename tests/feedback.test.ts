import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type Database from "better-sqlite3";
import express from "express";
import type { Server } from "node:http";
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { initDb } from "../src/db";
import {
  countOpenFeedbackEntries,
  formatFeedbackMarkdownEntry,
  parseDataUrlImage,
} from "../src/utils/feedbackMarkdown";
import { importLegacyMarkdownFeedback } from "../src/utils/feedbackStore";
import { createFeedbackRouter } from "../src/ui/routes/feedback";
import {
  FEEDBACK_DRAFT_META_KEY,
  clearFeedbackDraft,
  loadFeedbackDraftMeta,
  saveFeedbackDraftMeta,
} from "../src/ui/utils/feedbackDraftStorage";

// Minimal 1x1 transparent PNG
const SAMPLE_PNG_DATA_URL =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

describe("Feedback Markdown Utilities", () => {
  it("parses valid PNG/JPEG/WebP data URLs and rejects SVG or invalid data", () => {
    const png = parseDataUrlImage(SAMPLE_PNG_DATA_URL);
    expect(png.ok).toBe(true);
    if (png.ok) {
      expect(png.ext).toBe("png");
      expect(png.buffer.length).toBeGreaterThan(0);
    }

    const svg = parseDataUrlImage("data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=");
    expect(svg.ok).toBe(false);

    const invalid = parseDataUrlImage("not-a-data-url");
    expect(invalid.ok).toBe(false);
  });

  it("formats agent-friendly Markdown entries and counts open items", () => {
    const md = formatFeedbackMarkdownEntry({
      id: "fb-1",
      createdAt: "2026-11-28T10:45:00.000Z",
      category: "ui",
      comment: "Tighten header padding\non small screens",
      pageContext: {
        view: "feed",
        route: "/",
        breadcrumb: "All Articles",
        viewport: "1280x800",
        theme: "dark",
      },
      taggedElements: [
        {
          selector: ".app-header",
          tag: "header",
          label: "Main header",
          landmark: "header",
        },
      ],
      images: [
        {
          filename: "fb-1-1-shot.png",
          originalName: "shot.png",
          relativePath: "./feedback-images/fb-1-1-shot.png",
        },
      ],
    });

    expect(md).toContain("## [OPEN] 2026-11-28 10:45 UTC — UI (feed)");
    expect(md).toContain("`.app-header`");
    expect(md).toContain("> Tighten header padding");
    expect(md).toContain("![shot.png](./feedback-images/fb-1-1-shot.png)");
    expect(countOpenFeedbackEntries(md)).toBe(1);
  });
});

describe("Feedback Router SQLite Integration", () => {
  let tmpDir: string;
  let imagesDir: string;
  let testDb: Database.Database;
  let server: Server;
  let baseUrl: string;

  beforeEach(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "valet-feedback-test-"));
    imagesDir = path.join(tmpDir, "feedback-images");
    testDb = initDb(path.join(tmpDir, "feedback-test.db"));
    const testApp = express();
    testApp.use(
      "/api/feedback",
      express.json({ limit: "25mb" }),
      createFeedbackRouter({ db: testDb, imagesDir })
    );

    await new Promise<void>((resolve) => {
      server = testApp.listen(0, () => {
        const addr = server.address();
        if (typeof addr === "object" && addr) {
          baseUrl = `http://localhost:${addr.port}`;
        }
        resolve();
      });
    });
  });

  afterEach(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    testDb.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("persists feedback items, serves screenshots, and manages open/resolved lifecycle", async () => {
    const res1 = await fetch(`${baseUrl}/api/feedback`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        category: "bug",
        comment: "Card image overlaps title slightly.",
        pageContext: { view: "feed", route: "/" },
        taggedElements: [{ selector: ".feed-card", tag: "article" }],
        images: [{ name: "overlap.png", dataUrl: SAMPLE_PNG_DATA_URL }],
      }),
    });

    expect(res1.status).toBe(201);
    const body1 = await res1.json();
    expect(body1.success).toBe(true);
    expect(body1.storage).toBe("sqlite");
    expect(body1.openCount).toBe(1);
    expect(body1.savedImages).toHaveLength(1);

    const savedImgPath = path.join(imagesDir, body1.savedImages[0].filename);
    expect(fs.existsSync(savedImgPath)).toBe(true);

    const imgGetRes = await fetch(
      `${baseUrl}/api/feedback/images/${encodeURIComponent(body1.savedImages[0].filename)}`
    );
    expect(imgGetRes.status).toBe(200);

    const invalidImgRes = await fetch(`${baseUrl}/api/feedback/images/bad-name.svg`);
    expect(invalidImgRes.status).toBe(400);

    const missingImgRes = await fetch(`${baseUrl}/api/feedback/images/missing.png`);
    expect(missingImgRes.status).toBe(404);

    const res2 = await fetch(`${baseUrl}/api/feedback`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        category: "suggestion",
        comment: "Second note without image.",
        pageContext: { view: "command", route: "/", breadcrumb: "Curation › Sources" },
      }),
    });
    expect(res2.status).toBe(201);
    const body2 = await res2.json();
    expect(body2.openCount).toBe(2);

    const getRes = await fetch(`${baseUrl}/api/feedback`);
    const getBody = await getRes.json();
    expect(getBody.exists).toBe(true);
    expect(getBody.storage).toBe("sqlite");
    expect(getBody.openCount).toBe(2);
    expect(getBody.resolvedCount).toBe(0);
    expect(getBody.items).toHaveLength(2);

    const showRes = await fetch(`${baseUrl}/api/feedback/${body1.id}`);
    expect(showRes.status).toBe(200);
    const showBody = await showRes.json();
    expect(showBody.item.id).toBe(body1.id);
    expect(showBody.item.images[0].apiPath).toBe(
      `/api/feedback/images/${body1.savedImages[0].filename}`
    );

    const badResolveRes = await fetch(`${baseUrl}/api/feedback/${body1.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "resolved", resolution: "   " }),
    });
    expect(badResolveRes.status).toBe(400);

    const resolveRes = await fetch(`${baseUrl}/api/feedback/${body1.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "resolved", resolution: "Fixed image overlap." }),
    });
    expect(resolveRes.status).toBe(200);
    const resolveBody = await resolveRes.json();
    expect(resolveBody.openCount).toBe(1);
    expect(resolveBody.item.status).toBe("resolved");
    expect(resolveBody.item.resolution).toBe("Fixed image overlap.");

    const resolvedListRes = await fetch(`${baseUrl}/api/feedback?status=resolved`);
    const resolvedList = await resolvedListRes.json();
    expect(resolvedList.items).toHaveLength(1);
    expect(resolvedList.items[0].id).toBe(body1.id);

    const reopenRes = await fetch(`${baseUrl}/api/feedback/${body1.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "open" }),
    });
    expect(reopenRes.status).toBe(200);
    const reopenBody = await reopenRes.json();
    expect(reopenBody.openCount).toBe(2);
    expect(reopenBody.item.status).toBe("open");

    const delRes = await fetch(`${baseUrl}/api/feedback/${body1.id}`, {
      method: "DELETE",
    });
    expect(delRes.status).toBe(200);
    const delBody = await delRes.json();
    expect(delBody.openCount).toBe(1);
    expect(fs.existsSync(savedImgPath)).toBe(false);

    const missingRes = await fetch(`${baseUrl}/api/feedback/${body1.id}`);
    expect(missingRes.status).toBe(404);
  });

  it("rejects empty submissions and unsupported screenshot MIME types", async () => {
    const emptyRes = await fetch(`${baseUrl}/api/feedback`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ comment: "   ", images: [] }),
    });
    expect(emptyRes.status).toBe(400);

    const svgRes = await fetch(`${baseUrl}/api/feedback`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        comment: "Bad image",
        images: [{ name: "bad.svg", dataUrl: "data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=" }],
      }),
    });
    expect(svgRes.status).toBe(400);
  });

  it("imports legacy feedback markdown and screenshots idempotently", async () => {
    const legacyDocsDir = path.join(tmpDir, "legacy-docs");
    const legacyImagesDir = path.join(legacyDocsDir, "feedback-images");
    fs.mkdirSync(legacyImagesDir, { recursive: true });
    fs.writeFileSync(path.join(legacyImagesDir, "fb-legacy-1-1-shot.png"), Buffer.from("pngdata"));

    const legacyMd = `# Valet UI Feedback Log

---

## [OPEN] 2026-11-30 10:00 UTC — Suggestion (feed)

- **ID:** \`fb-legacy-1\`
- **Category:** \`suggestion\`
- **Context:** \`feed\` · URL: \`/\` · Section: \`all\`
- **Comment:**
  > Legacy open item
- **Screenshots:**
  - ![shot.png](./feedback-images/fb-legacy-1-1-shot.png)

---
`;
    fs.writeFileSync(path.join(legacyDocsDir, "feedback.md"), legacyMd, "utf8");

    const first = importLegacyMarkdownFeedback({
      docsDir: legacyDocsDir,
      db: testDb,
      imagesDir,
    });
    expect(first).toEqual({ imported: 1, skipped: 0, copiedImages: 1 });
    expect(fs.existsSync(path.join(imagesDir, "fb-legacy-1-1-shot.png"))).toBe(true);

    const second = importLegacyMarkdownFeedback({
      docsDir: legacyDocsDir,
      db: testDb,
      imagesDir,
    });
    expect(second).toEqual({ imported: 0, skipped: 1, copiedImages: 0 });
  });
});

describe("Feedback Sticky Draft Storage", () => {
  const originalLocalStorageDescriptor = Object.getOwnPropertyDescriptor(
    globalThis,
    "localStorage",
  );
  let storeMap: Map<string, string>;

  beforeEach(() => {
    storeMap = new Map<string, string>();
    const memoryStorage: Storage = {
      get length() {
        return storeMap.size;
      },
      clear: () => storeMap.clear(),
      getItem: (key: string) => storeMap.get(key) ?? null,
      key: (index: number) => Array.from(storeMap.keys())[index] ?? null,
      removeItem: (key: string) => {
        storeMap.delete(key);
      },
      setItem: (key: string, value: string) => {
        storeMap.set(key, String(value));
      },
    };
    Object.defineProperty(globalThis, "localStorage", {
      value: memoryStorage,
      configurable: true,
    });
  });

  afterEach(() => {
    if (originalLocalStorageDescriptor) {
      Object.defineProperty(globalThis, "localStorage", originalLocalStorageDescriptor);
    } else {
      delete (globalThis as { localStorage?: Storage }).localStorage;
    }
  });

  it("saves, loads, and clears draft metadata in localStorage", async () => {
    expect(loadFeedbackDraftMeta()).toBeNull();

    saveFeedbackDraftMeta({
      isOpen: true,
      category: "ui",
      comment: "Sticky draft comment across refresh",
      taggedElements: [{ selector: ".header-status", tag: "button", label: "Status" }],
      position: { left: 120, top: 84 },
      updatedAt: 1700000000000,
    });

    const loaded = loadFeedbackDraftMeta();
    expect(loaded).not.toBeNull();
    expect(loaded?.isOpen).toBe(true);
    expect(loaded?.category).toBe("ui");
    expect(loaded?.comment).toBe("Sticky draft comment across refresh");
    expect(loaded?.taggedElements).toHaveLength(1);
    expect(loaded?.position).toEqual({ left: 120, top: 84 });

    await clearFeedbackDraft();
    expect(loadFeedbackDraftMeta()).toBeNull();
  });

  it("ignores corrupt JSON and sanitizes invalid draft fields", () => {
    storeMap.set(FEEDBACK_DRAFT_META_KEY, "{not-valid-json");
    expect(loadFeedbackDraftMeta()).toBeNull();

    storeMap.set(
      FEEDBACK_DRAFT_META_KEY,
      JSON.stringify({
        isOpen: 1,
        category: "unknown-category",
        comment: "Recovered comment",
        taggedElements: [{ bad: true }, { selector: "#nav", tag: "nav" }],
        position: { left: "bad", top: 10 },
      }),
    );

    const sanitized = loadFeedbackDraftMeta();
    expect(sanitized).not.toBeNull();
    expect(sanitized?.isOpen).toBe(true);
    expect(sanitized?.category).toBe("suggestion");
    expect(sanitized?.comment).toBe("Recovered comment");
    expect(sanitized?.taggedElements).toEqual([{ selector: "#nav", tag: "nav" }]);
    expect(sanitized?.position).toBeUndefined();
  });
});
