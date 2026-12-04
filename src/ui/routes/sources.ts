import { Router, Request, Response } from "express";
import { exec } from "node:child_process";
import { z } from "zod";
import { CONFIG } from "../../config";
import {
  db,
  CreateSourceInputSchema,
  parseSourceRecord,
  getSetting,
} from "../../db";
import {
  tagSingleSource,
  tagAllSources,
  addManualSourceTag,
  removeSourceTag,
} from "../../agent/source_tagger";
import { syncClassifierIncremental } from "../../agent/hierarchical_classifier";
import { decodeHtmlEntities } from "../../utils/text";
import { isArticleWithinMaxAge } from "../../utils/articleAge";
import {
  SYSTEM_SOURCES_CATALOGUE,
  VALET_FEEDBACK_SOURCE_URL,
  VALET_STATUS_SOURCE_URL,
  VALET_SUGGESTIONS_SOURCE_URL,
  ensureDefaultSystemSourcesSeeded,
  isSystemSource,
  syncFeedbackSystemSource,
  syncSuggestionsSystemSource,
} from "../../utils/systemSources";
import {
  computeCatalogueSuggestions,
  dismissSuggestedSource,
} from "../../utils/sourceSuggestions";

export const sourcesRouter = Router();

/**
 * Restarts the Gatherer process immediately using the PM2 CLI.
 */
export function triggerGathererRestart(): Promise<{
  triggered: boolean;
  output: string;
}> {
  return new Promise((resolve) => {
    exec("pm2 restart gatherer", (error, stdout, stderr) => {
      if (error) {
        console.warn(
          `[UI Server] pm2 restart gatherer returned non-zero (${error.message}). stderr: ${stderr.trim()}`
        );
        resolve({
          triggered: false,
          output: stderr.trim() || error.message,
        });
        return;
      }
      resolve({
        triggered: true,
        output: stdout.trim(),
      });
    });
  });
}

/**
 * GET /api/sources
 * Lists all configured external data sources.
 */
sourcesRouter.get("/", (_req: Request, res: Response) => {
  try {
    if (process.env.NODE_ENV !== "test") {
      try {
        ensureDefaultSystemSourcesSeeded();
        syncFeedbackSystemSource();
        syncSuggestionsSystemSource();
      } catch {
        // Non-fatal if system source sync fails
      }
    }
    const rows = db
      .prepare(`SELECT * FROM sources ORDER BY id DESC`)
      .all();
    const sources = rows.map(parseSourceRecord);
    res.json({ sources });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    res.status(500).json({ error: message });
  }
});

/**
 * GET /api/sources/suggestions
 * Returns all unsubscribed, non-dismissed RSS feed suggestions prioritized against
 * My Algorithm tags, About Me directives, and existing subscriptions.
 */
sourcesRouter.get("/suggestions", (_req: Request, res: Response) => {
  try {
    if (process.env.NODE_ENV !== "test") {
      try {
        ensureDefaultSystemSourcesSeeded();
      } catch {
        // Ignore seed failure
      }
    }
    const existingRows = db
      .prepare(`SELECT url FROM sources`)
      .all() as { url: string }[];
    const existingUrls = new Set(existingRows.map((r) => r.url.trim().toLowerCase()));

    // Always surface any unsubscribed built-in Valet system sources at the top
    const systemSuggestions = SYSTEM_SOURCES_CATALOGUE.filter((sug) => {
      const urlNorm = sug.url.trim().toLowerCase();
      return !existingUrls.has(urlNorm);
    });

    const catalogueSuggestions = computeCatalogueSuggestions(db);
    res.json({ suggestions: [...systemSuggestions, ...catalogueSuggestions] });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    res.status(500).json({ error: message });
  }
});

/**
 * POST /api/sources/suggestions/dismiss
 * Dismisses a suggested source by ID or URL so it is removed from suggestions and the feed.
 */
sourcesRouter.post("/suggestions/dismiss", (req: Request, res: Response) => {
  try {
    const { id, url } = (req.body || {}) as { id?: string; url?: string };
    const target = (typeof id === "string" && id.trim()) || (typeof url === "string" && url.trim());
    if (!target) {
      res.status(400).json({ error: "Suggestion id or url is required." });
      return;
    }
    dismissSuggestedSource(target, db);
    if (url && typeof url === "string" && url.trim()) {
      dismissSuggestedSource(url.trim(), db);
    }
    if (process.env.NODE_ENV !== "test") {
      try {
        syncSuggestionsSystemSource({ force: true });
      } catch {
        // Non-fatal
      }
    }
    res.json({ success: true });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    res.status(500).json({ error: message });
  }
});

/**
 * GET /api/sources/inspect?url=...
 * Inspects a source URL to auto-populate title/name, feed type, and favicon.
 */
sourcesRouter.get("/inspect", async (req: Request, res: Response) => {
  try {
    const urlParam = req.query.url;
    if (typeof urlParam !== "string" || !urlParam) {
      res.status(400).json({ error: "Missing url parameter" });
      return;
    }

    try {
      const targetUrl = new URL(urlParam);
      if (targetUrl.protocol !== "http:" && targetUrl.protocol !== "https:") {
        res.status(400).json({ error: "Only HTTP and HTTPS URLs are permitted" });
        return;
      }
      const origin = targetUrl.origin;
      const defaultFavicon = `https://www.google.com/s2/favicons?domain=${encodeURIComponent(targetUrl.hostname)}&sz=64`;

      const response = await fetch(targetUrl.toString(), {
        headers: {
          "User-Agent": CONFIG.GATHERER.USER_AGENT,
          Accept: CONFIG.GATHERER.ACCEPT_HEADER,
        },
        signal: AbortSignal.timeout(6000),
      });

      if (!response.ok) {
        res.json({
          name: targetUrl.hostname.replace(/^www\./, ""),
          type: "web",
          favicon: defaultFavicon,
        });
        return;
      }

      const contentType = response.headers.get("content-type") || "";
      const text = await response.text();

      let detectedType: "web" | "rss" | "json" = "web";
      let detectedName = "";
      let detectedDescription = "";
      let detectedSiteUrl = origin;

      if (contentType.includes("json") || text.trim().startsWith("{") || text.trim().startsWith("[")) {
        detectedType = "json";
        detectedName = targetUrl.hostname.replace(/^www\./, "") + " API";
      } else if (
        contentType.includes("xml") ||
        contentType.includes("rss") ||
        contentType.includes("atom") ||
        text.includes("<rss") ||
        text.includes("<feed")
      ) {
        detectedType = "rss";
        const { parseFeedMetadata } = await import("../../gatherer/index");
        const meta = parseFeedMetadata(text, targetUrl.toString());
        if (meta.title) detectedName = meta.title;
        if (meta.description) detectedDescription = meta.description;
        if (meta.link) detectedSiteUrl = meta.link;
      } else {
        detectedType = "web";
        const { parseHtmlMetadata } = await import("../../gatherer/index");
        const meta = parseHtmlMetadata(text, targetUrl.toString());
        if (meta.title) detectedName = meta.title;
        if (meta.description) detectedDescription = meta.description;
        if (meta.link) detectedSiteUrl = meta.link;
      }

      if (!detectedName) {
        detectedName = targetUrl.hostname
          .replace(/^www\./, "")
          .split(".")[0];
        detectedName = detectedName.charAt(0).toUpperCase() + detectedName.slice(1);
      }

      res.json({
        name: detectedName,
        type: detectedType,
        description: detectedDescription || undefined,
        siteUrl: detectedSiteUrl || undefined,
        favicon: defaultFavicon,
      });
    } catch {
      try {
        const u = new URL(urlParam);
        res.json({
          name: u.hostname.replace(/^www\./, ""),
          type: "web",
          favicon: `https://www.google.com/s2/favicons?domain=${encodeURIComponent(u.hostname)}&sz=64`,
        });
      } catch {
        res.status(400).json({ error: "Invalid URL" });
      }
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    res.status(500).json({ error: message });
  }
});

/**
 * POST /api/sources
 * Adds a new data source and triggers Gatherer restart.
 */
sourcesRouter.post("/", async (req: Request, res: Response) => {
  try {
    const parsedInput = CreateSourceInputSchema.safeParse(req.body);
    if (!parsedInput.success) {
      res.status(400).json({
        error: parsedInput.error.errors.map((e) => e.message).join(", "),
      });
      return;
    }

    const { name, url, type, description, site_url } = parsedInput.data;

    const insertedRow = db
      .prepare(
        `INSERT INTO sources (name, url, type, enabled, description, site_url, last_fetch_count)
         VALUES (@name, @url, @type, 1, @description, @site_url, 0)
         RETURNING *`
      )
      .get({
        name,
        url,
        type,
        description: description || null,
        site_url: site_url || null,
      });

    const source = parseSourceRecord(insertedRow);
    if (isSystemSource(source)) {
      const defaultTags = JSON.stringify([
        { tag: "valet", origin: "auto" },
        { tag: "system", origin: "auto" },
      ]);
      db.prepare(`UPDATE sources SET tags_json = ? WHERE id = ?`).run(defaultTags, source.id);
      if (source.url === VALET_FEEDBACK_SOURCE_URL) {
        try {
          syncFeedbackSystemSource({ force: true });
        } catch {
          // Ignore sync failure on initial creation
        }
      } else if (source.url === VALET_STATUS_SOURCE_URL) {
        try {
          const { inspectSystemEngineHealth } = await import("./system");
          await inspectSystemEngineHealth(true);
        } catch {
          // Ignore sync failure on initial creation
        }
      } else if (source.url === VALET_SUGGESTIONS_SOURCE_URL) {
        try {
          syncSuggestionsSystemSource({ force: true });
        } catch {
          // Ignore sync failure on initial creation
        }
      }
      const updated = db.prepare("SELECT * FROM sources WHERE id = ?").get(source.id);
      res.status(201).json({
        source: updated ? parseSourceRecord(updated) : source,
        gathererRestart: { triggered: false, output: "System source synced immediately" },
      });
      return;
    }

    // Refresh Suggested Sources feed so newly subscribed source is removed from suggestions
    if (process.env.NODE_ENV !== "test") {
      try {
        syncSuggestionsSystemSource({ force: true });
      } catch {
        // Non-fatal
      }
    }

    // Automatically tag newly added source in the background
    void tagSingleSource(source.id).catch((err) =>
      console.warn(`[Source Tagger] Auto-tag failed for source #${source.id}:`, err)
    );
    void syncClassifierIncremental({ triggerFullIfEmpty: true }).catch(() => { });
    const pm2Result = await triggerGathererRestart();

    res.status(201).json({
      source,
      gathererRestart: pm2Result,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const status = message.includes("UNIQUE constraint failed") ? 409 : 500;
    res.status(status).json({
      error:
        status === 409
          ? "A data source with this URL already exists."
          : message,
    });
  }
});

const ManualTagSchema = z.object({
  tag: z.string().trim().min(1).max(40),
});

/**
 * POST /api/sources/retag-all
 * Retags all sources via the Source Tagger bot while preserving sticky manual tags.
 */
sourcesRouter.post("/retag-all", async (_req: Request, res: Response) => {
  try {
    const result = await tagAllSources();
    res.json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    res.status(500).json({ error: message });
  }
});

/**
 * POST /api/sources/:id/retag
 * Retags a single source while preserving sticky manual tags.
 */
sourcesRouter.post("/:id/retag", async (req: Request, res: Response) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: "Invalid source ID" });
      return;
    }
    const tags = await tagSingleSource(id);
    const updated = db.prepare("SELECT * FROM sources WHERE id = ?").get(id);
    res.json({ tags, source: updated ? parseSourceRecord(updated) : null });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    res.status(message.includes("not found") ? 404 : 500).json({ error: message });
  }
});

/**
 * POST /api/sources/:id/tags
 * Adds a sticky manual tag to a source.
 */
sourcesRouter.post("/:id/tags", (req: Request, res: Response) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: "Invalid source ID" });
      return;
    }
    const parsed = ManualTagSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.message });
      return;
    }
    const tags = addManualSourceTag(id, parsed.data.tag);
    res.json({ tags });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    res.status(message.includes("not found") ? 404 : 500).json({ error: message });
  }
});

/**
 * DELETE /api/sources/:id/tags/:tag
 * Removes a tag from a source.
 */
sourcesRouter.delete("/:id/tags/:tag", (req: Request, res: Response) => {
  try {
    const id = Number(req.params.id);
    const tag = String(req.params.tag || "");
    if (!Number.isInteger(id) || id <= 0 || !tag.trim()) {
      res.status(400).json({ error: "Invalid source ID or tag" });
      return;
    }
    const tags = removeSourceTag(id, tag);
    res.json({ tags });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    res.status(message.includes("not found") ? 404 : 500).json({ error: message });
  }
});

/**
 * PATCH /api/sources/:id/toggle
 * Enables or disables an existing data source.
 */
sourcesRouter.patch("/:id/toggle", async (req: Request, res: Response) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: "Invalid source ID" });
      return;
    }

    const updated = db
      .prepare(
        `UPDATE sources
         SET enabled = CASE WHEN enabled = 1 THEN 0 ELSE 1 END
         WHERE id = @id
         RETURNING *`
      )
      .get({ id });

    if (!updated) {
      res.status(404).json({ error: "Source not found" });
      return;
    }

    const parsed = parseSourceRecord(updated);
    if (parsed.enabled && isSystemSource(parsed)) {
      if (parsed.url === VALET_FEEDBACK_SOURCE_URL) {
        try {
          syncFeedbackSystemSource({ force: true });
        } catch {}
      } else if (parsed.url === VALET_STATUS_SOURCE_URL) {
        try {
          const { inspectSystemEngineHealth } = await import("./system");
          await inspectSystemEngineHealth(true);
        } catch {}
      }
      const refreshed = db.prepare("SELECT * FROM sources WHERE id = ?").get(id);
      res.json({ source: refreshed ? parseSourceRecord(refreshed) : parsed });
      return;
    }

    res.json({ source: parsed });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    res.status(500).json({ error: message });
  }
});

/**
 * POST /api/sources/:id/refresh
 * Immediately harvests content from a single specific source.
 */
sourcesRouter.post("/:id/refresh", async (req: Request, res: Response) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: "Invalid source ID" });
      return;
    }

    const sourceRow = db.prepare("SELECT * FROM sources WHERE id = ?").get(id);
    if (!sourceRow) {
      res.status(404).json({ error: "Source not found" });
      return;
    }

    const source = parseSourceRecord(sourceRow);
    if (isSystemSource(source)) {
      let syncedCount = 0;
      if (source.url === VALET_FEEDBACK_SOURCE_URL) {
        const result = syncFeedbackSystemSource({ force: true });
        syncedCount = result.synced;
      } else if (source.url === VALET_STATUS_SOURCE_URL) {
        const { inspectSystemEngineHealth } = await import("./system");
        const health = await inspectSystemEngineHealth(true);
        syncedCount = health.warnings.length || 1;
      }
      const updatedSource = db.prepare("SELECT * FROM sources WHERE id = ?").get(id);
      res.json({
        success: true,
        insertedCount: syncedCount,
        latencyMs: 0,
        source: updatedSource ? parseSourceRecord(updatedSource) : source,
      });
      return;
    }
    const tFetchStart = Date.now();
    let httpStatus: number | null = null;

    try {
      const {
        extractReadableText,
        parseRssFeed,
        computeContentHash,
        normalizeCanonicalUrl,
        parseFeedMetadata,
        parseHtmlMetadata,
        getMaxArticleAgeDays,
      } = await import("../../gatherer/index");
      const response = await fetch(source.url, {
        headers: {
          "User-Agent": CONFIG.GATHERER.USER_AGENT,
          Accept: CONFIG.GATHERER.ACCEPT_HEADER,
        },
        signal: AbortSignal.timeout(CONFIG.GATHERER.FETCH_TIMEOUT_MS),
      });

      httpStatus = response.status;
      const latencyMs = Date.now() - tFetchStart;

      if (!response.ok) {
        throw new Error(`HTTP ${response.status} ${response.statusText}`);
      }

      const contentType = response.headers.get("content-type") ?? "text/plain";
      const rawBody = await response.text();

      const isRss =
        source.type === "rss" ||
        contentType.includes("xml") ||
        rawBody.includes("<rss") ||
        rawBody.includes("<feed");

      let extractedDescription: string | null = null;
      let extractedSiteUrl: string | null = null;

      if (isRss) {
        const meta = parseFeedMetadata(rawBody, source.url);
        if (meta.description) extractedDescription = meta.description;
        if (meta.link) extractedSiteUrl = meta.link;
      } else {
        const meta = parseHtmlMetadata(rawBody, source.url);
        if (meta.description) extractedDescription = meta.description;
        if (meta.link) extractedSiteUrl = meta.link;
      }

      const checkDuplicateStmt = db.prepare(
        "SELECT id FROM content WHERE content_hash = ? LIMIT 1"
      );

      const insertStmt = db.prepare(`
        INSERT INTO content (source_id, source_url, canonical_url, raw_text, content_hash, image_url, published_at, status)
        VALUES (@source_id, @source_url, @canonical_url, @raw_text, @content_hash, @image_url, @published_at, 'pending')
      `);

      let inserted = 0;
      let skippedOld = 0;
      const maxArticleAgeDays = getMaxArticleAgeDays();
      if (isRss) {
        const items = parseRssFeed(rawBody, source.url);
        for (const item of items.slice(0, 8)) {
          if (!isArticleWithinMaxAge(item.publishedAt, maxArticleAgeDays)) {
            skippedOld++;
            continue;
          }
          const itemUrl = item.url || source.url;
          const hash = computeContentHash(item.text, item.title);
          if (!checkDuplicateStmt.get(hash)) {
            insertStmt.run({
              source_id: source.id,
              source_url: itemUrl,
              canonical_url: normalizeCanonicalUrl(itemUrl),
              raw_text: item.text,
              content_hash: hash,
              image_url: item.imageUrl || null,
              published_at: item.publishedAt || new Date().toISOString(),
            });
            inserted++;
          }
        }
      } else {
        const text = extractReadableText(rawBody, contentType, source.type);
        if (text) {
          const hash = computeContentHash(text);
          if (!checkDuplicateStmt.get(hash)) {
            insertStmt.run({
              source_id: source.id,
              source_url: source.url,
              canonical_url: normalizeCanonicalUrl(source.url),
              raw_text: text,
              content_hash: hash,
              image_url: null,
              published_at: new Date().toISOString(),
            });
            inserted++;
          }
        }
      }

      db.prepare(`
        UPDATE sources
        SET last_fetched_at = datetime('now'),
            last_fetch_count = @inserted,
            last_fetch_latency_ms = @latencyMs,
            last_http_status = @httpStatus,
            fetch_error_count = 0,
            last_error_message = NULL,
            description = COALESCE(@description, description),
            site_url = COALESCE(@siteUrl, site_url)
        WHERE id = @id
      `).run({
        id: source.id,
        inserted,
        latencyMs,
        httpStatus,
        description: extractedDescription,
        siteUrl: extractedSiteUrl,
      });
      res.json({ success: true, refreshed: true, inserted, skippedOld });
    } catch (err) {
      const latencyMs = Date.now() - tFetchStart;
      const message = err instanceof Error ? err.message : String(err);
      db.prepare(`
        UPDATE sources
        SET last_fetched_at = datetime('now'),
            last_fetch_latency_ms = @latencyMs,
            last_http_status = @httpStatus,
            fetch_error_count = fetch_error_count + 1,
            last_error_message = @errorMessage
        WHERE id = @id
      `).run({
        id: source.id,
        latencyMs,
        httpStatus,
        errorMessage: message,
      });
      res.status(500).json({ error: message });
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    res.status(500).json({ error: message });
  }
});

/**
 * DELETE /api/sources/:id
 * Removes a data source from the database.
 */
sourcesRouter.delete("/:id", (req: Request, res: Response) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: "Invalid source ID" });
      return;
    }

    const existing = db.prepare("SELECT * FROM sources WHERE id = ?").get(id) as
      | { id: number; type?: string; url?: string }
      | undefined;
    if (!existing) {
      res.status(404).json({ error: "Source not found" });
      return;
    }

    db.transaction(() => {
      db.prepare("DELETE FROM content WHERE source_id = ?").run(id);
      db.prepare(
        "DELETE FROM stories WHERE representative_content_id NOT IN (SELECT id FROM content)"
      ).run();
      db.prepare(`DELETE FROM sources WHERE id = @id`).run({ id });
    })();

    void syncClassifierIncremental().catch(() => { });
    res.json({ deleted: true, id });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    res.status(500).json({ error: message });
  }
});

/**
 * Escapes reserved XML characters.
 */
function escapeXml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/**
 * Formats a list of source records into standard OPML 2.0 XML.
 */
export function generateOpml(sources: Array<{ name: string; url: string; type: string; site_url?: string | null; description?: string | null }>): string {
  const dateStr = new Date().toUTCString();
  const outlines = sources
    .map((s) => {
      const attrs = [
        `text="${escapeXml(s.name)}"`,
        `title="${escapeXml(s.name)}"`,
        `type="${escapeXml(s.type)}"`,
        `xmlUrl="${escapeXml(s.url)}"`,
      ];
      if (s.site_url) attrs.push(`htmlUrl="${escapeXml(s.site_url)}"`);
      if (s.description) attrs.push(`description="${escapeXml(s.description)}"`);
      return `    <outline ${attrs.join(" ")} />`;
    })
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>
<opml version="2.0">
  <head>
    <title>Valet AI Feed Subscriptions</title>
    <dateCreated>${dateStr}</dateCreated>
  </head>
  <body>
${outlines}
  </body>
</opml>
`;
}

/**
 * Parses outline elements from an OPML document.
 */
export function parseOpml(xml: string): Array<{
  name: string;
  url: string;
  site_url?: string;
  description?: string;
  type: "rss" | "web" | "json";
}> {
  const items: Array<{
    name: string;
    url: string;
    site_url?: string;
    description?: string;
    type: "rss" | "web" | "json";
  }> = [];

  const tagRegex = /<outline\b([^>]*?)(?:\/?>)/gi;
  let match: RegExpExecArray | null;

  while ((match = tagRegex.exec(xml)) !== null) {
    const attrsStr = match[1];
    const getAttr = (name: string): string | undefined => {
      const m = attrsStr.match(new RegExp(`\\b${name}=(?:"([^"]*)"|'([^']*)')`, "i"));
      return m ? (m[1] ?? m[2]) : undefined;
    };

    const feedUrlRaw = getAttr("xmlUrl") || getAttr("url");
    if (!feedUrlRaw) continue;
    const feedUrl = decodeHtmlEntities(feedUrlRaw).trim();
    let parsedFeedUrl: URL;
    try {
      parsedFeedUrl = new URL(feedUrl);
      if (parsedFeedUrl.protocol !== "http:" && parsedFeedUrl.protocol !== "https:") {
        continue;
      }
    } catch {
      continue;
    }

    const rawName = getAttr("text") || getAttr("title");
    let name = rawName ? decodeHtmlEntities(rawName).trim() : "";
    if (!name) {
      name = parsedFeedUrl.hostname.replace(/^www\./, "") || "Imported Feed";
    }

    const rawHtmlUrl = getAttr("htmlUrl") || getAttr("site_url");
    let htmlUrl = rawHtmlUrl ? decodeHtmlEntities(rawHtmlUrl).trim() : undefined;
    if (htmlUrl) {
      try {
        const u = new URL(htmlUrl);
        if (u.protocol !== "http:" && u.protocol !== "https:") htmlUrl = undefined;
      } catch {
        htmlUrl = undefined;
      }
    }
    const rawDesc = getAttr("description");
    const desc = rawDesc ? decodeHtmlEntities(rawDesc) : undefined;
    const rawType = (getAttr("type") || "").toLowerCase();
    const type = rawType === "json" ? "json" : rawType === "web" ? "web" : "rss";

    items.push({
      name,
      url: feedUrl,
      site_url: htmlUrl,
      description: desc,
      type,
    });
  }

  return items;
}

/**
 * GET /api/sources/opml/export or /api/sources/export.opml
 * Exports all configured RSS data sources as a downloadable OPML 2.0 XML file.
 */
sourcesRouter.get(["/opml/export", "/export.opml"], (_req: Request, res: Response) => {
  try {
    const rawRows = db.prepare("SELECT * FROM sources WHERE type != 'system' ORDER BY name ASC").all() as Array<{
      name: string;
      url: string;
      type: string;
      site_url: string | null;
      description: string | null;
    }>;

    const xml = generateOpml(rawRows);

    res.setHeader("Content-Type", "text/xml; charset=utf-8");
    res.setHeader("Content-Disposition", 'attachment; filename="valet-feeds.opml"');
    res.send(xml);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    res.status(500).json({ error: "Failed to export OPML", details: message });
  }
});

/**
 * POST /api/sources/opml/import
 * Imports feed subscriptions from an OPML document payload.
 */
sourcesRouter.post("/opml/import", async (req: Request, res: Response) => {
  try {
    let xmlContent = "";
    if (typeof req.body?.opml === "string") {
      xmlContent = req.body.opml;
    } else if (typeof req.body === "string") {
      xmlContent = req.body;
    } else if (req.body && typeof req.body.xml === "string") {
      xmlContent = req.body.xml;
    }

    if (!xmlContent || !xmlContent.trim()) {
      res.status(400).json({ error: "Missing OPML XML content in request body" });
      return;
    }

    const parsedFeeds = parseOpml(xmlContent);
    if (parsedFeeds.length === 0) {
      res.status(400).json({ error: "No valid RSS outline items found in OPML content" });
      return;
    }

    let importedCount = 0;
    let updatedCount = 0;

    const insertStmt = db.prepare(`
      INSERT INTO sources (name, url, type, site_url, description, enabled)
      VALUES (@name, @url, @type, @site_url, @description, 1)
      ON CONFLICT(url) DO UPDATE SET
        name = COALESCE(sources.name, excluded.name),
        site_url = COALESCE(sources.site_url, excluded.site_url),
        description = COALESCE(sources.description, excluded.description)
    `);

    const importTransaction = db.transaction((feeds: typeof parsedFeeds) => {
      for (const feed of feeds) {
        const existing = db.prepare("SELECT id FROM sources WHERE url = ?").get(feed.url);
        insertStmt.run({
          name: feed.name,
          url: feed.url,
          type: feed.type,
          site_url: feed.site_url || null,
          description: feed.description || null,
        });

        if (existing) {
          updatedCount++;
        } else {
          importedCount++;
        }
      }
    });

    importTransaction(parsedFeeds);

    // If new feeds were added, trigger Gatherer restart
    if (importedCount > 0) {
      void triggerGathererRestart();
      void syncClassifierIncremental({ triggerFullIfEmpty: true }).catch(() => { });
    }

    res.json({
      success: true,
      totalFound: parsedFeeds.length,
      imported: importedCount,
      updated: updatedCount,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    res.status(500).json({ error: "Failed to import OPML", details: message });
  }
});

