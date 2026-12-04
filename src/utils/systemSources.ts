import crypto from "node:crypto";
import type Database from "better-sqlite3";
import { db, getSetting, setSetting, SYSTEM_SOURCE_URLS } from "../db";
import type { ProcessedAnalysis } from "../db";
import type { SystemEngineHealthResponse } from "./engineHealth";
import {
  formatFeedbackPageContext,
  formatTaggedElement,
  listFeedbackItems,
  type FeedbackItem,
} from "./feedbackStore";
import {
  computeCatalogueSuggestions,
  type ComputedSourceSuggestion,
} from "./sourceSuggestions";

export const VALET_FEEDBACK_SOURCE_URL = "valet://system/feedback";
export const VALET_STATUS_SOURCE_URL = "valet://system/status";
export const VALET_SUGGESTIONS_SOURCE_URL = "valet://system/suggestions";

export type StatusCardImageVariant = "paused" | "warning" | "error" | "healthy";

/**
 * Generates a Valet-branded SVG hero banner matching status warning, error, paused, or healthy state.
 */
export function renderStatusCardSvg(variant: StatusCardImageVariant): string {
  const palette: Record<
    StatusCardImageVariant,
    {
      bgStart: string;
      bgEnd: string;
      border: string;
      badgeBg: string;
      badgeText: string;
      accent: string;
      eyebrow: string;
      headline: string;
      subline: string;
    }
  > = {
    paused: {
      bgStart: "#fffbeb",
      bgEnd: "#fef3c7",
      border: "#f59e0b",
      badgeBg: "#fde68a",
      badgeText: "#92400e",
      accent: "#d97706",
      eyebrow: "VALET · APP STATUS",
      headline: "Background Processing Paused",
      subline: "Gathering, queue execution, and AI reading are suspended until resumed.",
    },
    warning: {
      bgStart: "#fffbeb",
      bgEnd: "#fef3c7",
      border: "#f59e0b",
      badgeBg: "#fde68a",
      badgeText: "#92400e",
      accent: "#d97706",
      eyebrow: "VALET · APP STATUS",
      headline: "Engine Warning",
      subline: "One or more background engines or feeds need attention in Settings.",
    },
    error: {
      bgStart: "#fef2f2",
      bgEnd: "#fee2e2",
      border: "#ef4444",
      badgeBg: "#fecaca",
      badgeText: "#991b1b",
      accent: "#dc2626",
      eyebrow: "VALET · APP STATUS",
      headline: "Action Required",
      subline: "An engine process or AI inference server reported a failure.",
    },
    healthy: {
      bgStart: "#ecfdf5",
      bgEnd: "#d1fae5",
      border: "#10b981",
      badgeBg: "#a7f3d0",
      badgeText: "#065f46",
      accent: "#059669",
      eyebrow: "VALET · APP STATUS",
      headline: "All Engines Nominal",
      subline: "UI Server, Agents, Gatherer, and AI Server are operating normally.",
    },
  };

  const c = palette[variant];
  const glyph =
    variant === "paused"
      ? `<rect x="44" y="42" width="12" height="36" rx="3" fill="${c.accent}" /><rect x="64" y="42" width="12" height="36" rx="3" fill="${c.accent}" />`
      : variant === "healthy"
        ? `<path d="M43 60L55 72L78 48" stroke="${c.accent}" stroke-width="6.5" stroke-linecap="round" stroke-linejoin="round" fill="none" />`
        : `<path d="M60 39L82 77H38L60 39Z" stroke="${c.accent}" stroke-width="4.5" stroke-linejoin="round" fill="none" /><line x1="60" y1="52" x2="60" y2="64" stroke="${c.accent}" stroke-width="4.5" stroke-linecap="round" /><circle cx="60" cy="71" r="2.6" fill="${c.accent}" />`;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="420" viewBox="0 0 800 420" role="img" aria-label="${c.headline}">
  <defs>
    <linearGradient id="valetStatusBg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${c.bgStart}" />
      <stop offset="100%" stop-color="${c.bgEnd}" />
    </linearGradient>
  </defs>
  <rect width="800" height="420" rx="24" fill="url(#valetStatusBg)" />
  <rect x="16" y="16" width="768" height="388" rx="18" fill="none" stroke="${c.border}" stroke-width="2" stroke-opacity="0.45" />

  <!-- Valet Brand Mark -->
  <g transform="translate(52, 48)">
    <rect width="54" height="54" rx="13" fill="#046090" />
    <path d="M16 18L27 35L38 18" stroke="#ffffff" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round" fill="none" />
    <text x="72" y="25" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" font-size="18" font-weight="700" letter-spacing="1.4" fill="#046090">VALET</text>
    <text x="72" y="47" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" font-size="14" font-weight="600" letter-spacing="0.8" fill="${c.badgeText}">${c.eyebrow}</text>
  </g>

  <!-- Right-aligned status glyph -->
  <g transform="translate(606, 40)">
    <circle cx="60" cy="60" r="48" fill="${c.badgeBg}" />
    ${glyph}
  </g>

  <!-- Primary Status Message -->
  <text x="52" y="248" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" font-size="40" font-weight="800" fill="${c.badgeText}">${c.headline}</text>
  <text x="52" y="294" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" font-size="20" font-weight="500" fill="#475569">${c.subline}</text>

  <!-- Status Pill Footer -->
  <g transform="translate(52, 336)">
    <rect width="150" height="34" rx="17" fill="${c.badgeBg}" stroke="${c.border}" stroke-width="1.5" />
    <circle cx="22" cy="17" r="5" fill="${c.accent}" />
    <text x="36" y="22" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" font-size="14" font-weight="700" fill="${c.badgeText}">${variant.toUpperCase()}</text>
  </g>
</svg>`;
}

export interface SystemSourceCatalogueEntry {
  id: string;
  name: string;
  url: string;
  site_url?: string;
  type: "system";
  description: string;
  category: string;
  matchReason: string;
  suitabilityScore: number;
}

export const SYSTEM_SOURCES_CATALOGUE: SystemSourceCatalogueEntry[] = [
  {
    id: "sys-valet-feedback",
    name: "Valet Feedback",
    url: VALET_FEEDBACK_SOURCE_URL,
    type: "system",
    description:
      "Tracks live feedback submissions, UI notes, and resolution updates directly inside your feed.",
    category: "Valet System",
    matchReason: "Built-in Valet system source",
    suitabilityScore: 100,
  },
  {
    id: "sys-valet-status",
    name: "App Status",
    url: VALET_STATUS_SOURCE_URL,
    type: "system",
    description:
      "Surfaces background engine warnings, inference server outages, and recovery updates in your feed.",
    category: "Valet System",
    matchReason: "Built-in Valet system source",
    suitabilityScore: 99,
  },
  {
    id: "sys-valet-suggestions",
    name: "Suggested Subscriptions",
    url: VALET_SUGGESTIONS_SOURCE_URL,
    type: "system",
    description:
      "Curated subscription recommendations prioritized against your interests and My Algorithm tags.",
    category: "Valet System",
    matchReason: "Built-in Valet system source",
    suitabilityScore: 98,
  },
];

let lastSyncedFeedbackKey: string | null = null;
let lastSyncedSuggestionsKey: string | null = null;

/**
 * Returns true if the supplied URL matches a built-in Valet system source.
 */
export function isSystemSourceUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  return (SYSTEM_SOURCE_URLS as readonly string[]).includes(url.trim());
}

/**
 * Returns true if a source record represents a built-in Valet system source.
 */
export function isSystemSource(src: { type?: string | null; url?: string | null }): boolean {
  return src.type === "system" || isSystemSourceUrl(src.url);
}

function hashPayload(payload: string): string {
  return crypto.createHash("sha256").update(payload).digest("hex");
}

function buildFeedbackArticle(item: FeedbackItem): {
  canonicalUrl: string;
  rawText: string;
  analysis: ProcessedAnalysis;
  imageUrl: string | null;
  publishedAt: string;
} {
  const canonicalUrl = `${VALET_FEEDBACK_SOURCE_URL}/${item.id}`;
  const statusTag = item.status === "open" ? "Open" : "Resolved";
  const catLabel = item.category ? item.category.toUpperCase() : "FEEDBACK";
  const sectionLabel =
    item.pageContext.breadcrumb || item.pageContext.view || "App";
  const formattedContext = formatFeedbackPageContext(item.pageContext);

  const firstCommentLine =
    item.comment
      .split(/\r?\n/)
      .map((l) => l.trim())
      .find(Boolean) || "";
  const shortSnippet = firstCommentLine
    ? firstCommentLine.length > 72
      ? `${firstCommentLine.slice(0, 72)}…`
      : firstCommentLine
    : `${catLabel} in ${sectionLabel}`;

  const title = `[${statusTag}] ${shortSnippet}`;

  const summaryParts: string[] = [];
  if (item.comment) {
    summaryParts.push(item.comment);
  }
  if (item.resolution) {
    summaryParts.push(`Resolution: ${item.resolution}`);
  }
  const summary = summaryParts.join("\n\n") || `${catLabel} logged from ${sectionLabel}.`;

  const rawLines = [
    title,
    "",
    `Status: ${item.status.toUpperCase()}`,
    `Category: ${item.category}`,
    formattedContext ? `Context: ${formattedContext}` : "",
    item.comment ? `\nComment:\n${item.comment}` : "",
    item.resolution ? `\nResolution:\n${item.resolution}` : "",
    item.taggedElements.length > 0
      ? `\nTagged Elements:\n${item.taggedElements.map((el) => `- ${formatTaggedElement(el)}`).join("\n")}`
      : "",
    item.images.length > 0
      ? `\nScreenshots:\n${item.images.map((img) => `- ${img.localPath}`).join("\n")}`
      : "",
  ].filter(Boolean);

  const firstImage = item.images[0];
  const imageUrl = firstImage ? firstImage.apiPath : null;

  const keyEntities = Array.from(
    new Set([
      "Valet Feedback",
      statusTag,
      item.category.toLowerCase(),
      ...(sectionLabel ? [sectionLabel] : []),
    ])
  ).slice(0, 6);

  const actionItems: string[] = [];
  if (item.status === "open") {
    actionItems.push(`Run npm run feedback show ${item.id} to review and resolve`);
  } else if (item.resolution) {
    actionItems.push(item.resolution);
  }

  const analysis: ProcessedAnalysis = {
    title,
    summary,
    category: "valet-feedback",
    sentiment: item.status === "open" ? "neutral" : "positive",
    keyEntities,
    actionItems,
    relevanceScore: item.status === "open" ? 100 : 85,
  };

  return {
    canonicalUrl,
    rawText: rawLines.join("\n"),
    analysis,
    imageUrl,
    publishedAt: item.createdAt || new Date().toISOString(),
  };
}

/**
 * Seeds the default Valet Feedback system source once without re-creating user-deleted sources.
 */
export function ensureDefaultSystemSourcesSeeded(): void {
  db.prepare(
    `UPDATE sources SET name = 'App Status' WHERE url = ? AND name = 'Valet Status'`
  ).run(VALET_STATUS_SOURCE_URL);

  db.prepare(
    `UPDATE sources SET name = 'Suggested Subscriptions' WHERE url = ? AND name = 'Suggested Sources'`
  ).run(VALET_SUGGESTIONS_SOURCE_URL);

  const alreadySeeded = getSetting<boolean>("systemSourcesSeededV1", false);
  if (!alreadySeeded) {
    const feedbackMeta = SYSTEM_SOURCES_CATALOGUE.find(
      (s) => s.url === VALET_FEEDBACK_SOURCE_URL
    );
    if (feedbackMeta) {
      const defaultTags = JSON.stringify([
        { tag: "valet", origin: "auto" },
        { tag: "system", origin: "auto" },
      ]);
      db.prepare(
        `INSERT OR IGNORE INTO sources (name, url, type, enabled, description, tags_json, last_fetch_count)
         VALUES (@name, @url, 'system', 1, @description, @tags_json, 0)`
      ).run({
        name: feedbackMeta.name,
        url: feedbackMeta.url,
        description: feedbackMeta.description,
        tags_json: defaultTags,
      });
    }

    setSetting("systemSourcesSeededV1", true);
  }

  const suggestionsSeeded = getSetting<boolean>("systemSuggestionsSeededV1", false);
  if (!suggestionsSeeded) {
    const suggestionsMeta = SYSTEM_SOURCES_CATALOGUE.find(
      (s) => s.url === VALET_SUGGESTIONS_SOURCE_URL
    );
    if (suggestionsMeta) {
      const defaultTags = JSON.stringify([
        { tag: "valet", origin: "auto" },
        { tag: "suggestions", origin: "auto" },
      ]);
      db.prepare(
        `INSERT OR IGNORE INTO sources (name, url, type, enabled, description, tags_json, last_fetch_count)
         VALUES (@name, @url, 'system', 1, @description, @tags_json, 0)`
      ).run({
        name: suggestionsMeta.name,
        url: suggestionsMeta.url,
        description: suggestionsMeta.description,
        tags_json: defaultTags,
      });
    }

    setSetting("systemSuggestionsSeededV1", true);
  }
}

/**
 * Syncs `feedback_items` SQLite rows into content rows when Valet Feedback is enabled.
 */
export function syncFeedbackSystemSource(options?: {
  force?: boolean;
  db?: Database.Database;
}): { synced: number; removed: number; skipped?: boolean } {
  const database = options?.db ?? db;
  const source = database
    .prepare(`SELECT id, enabled FROM sources WHERE url = ? LIMIT 1`)
    .get(VALET_FEEDBACK_SOURCE_URL) as { id: number; enabled: number } | undefined;

  if (!source || !source.enabled) {
    return { synced: 0, removed: 0, skipped: true };
  }

  const fingerprint = database
    .prepare(
      `SELECT COUNT(*) as cnt, COALESCE(MAX(updated_at), '') as max_updated FROM feedback_items`
    )
    .get() as { cnt: number; max_updated: string };

  const cacheKey = `${database.name}:${source.id}:${fingerprint.cnt}:${fingerprint.max_updated}`;

  if (!options?.force && lastSyncedFeedbackKey === cacheKey) {
    return { synced: 0, removed: 0, skipped: true };
  }

  const entries = listFeedbackItems({
    status: "all",
    order: "desc",
    db: database,
  });

  let synced = 0;
  let removed = 0;

  const syncTx = database.transaction(() => {
    const existingRows = database
      .prepare(`SELECT id, canonical_url, content_hash FROM content WHERE source_id = ?`)
      .all(source.id) as Array<{
      id: number;
      canonical_url: string | null;
      content_hash: string | null;
    }>;

    const existingByCanonical = new Map(
      existingRows
        .filter((r) => Boolean(r.canonical_url))
        .map((r) => [r.canonical_url as string, r])
    );

    const activeCanonicals = new Set<string>();

    const updateStmt = database.prepare(`
      UPDATE content
      SET raw_text = @raw_text,
          content_hash = @content_hash,
          image_url = @image_url,
          published_at = @published_at,
          analysis_json = @analysis_json,
          status = 'completed',
          scout_status = 'passed',
          reader_status = 'completed',
          organiser_status = 'completed',
          curator_status = 'completed',
          error_message = NULL,
          updated_at = datetime('now')
      WHERE id = @id
    `);

    const insertStmt = database.prepare(`
      INSERT INTO content (
        source_id, source_url, canonical_url, raw_text, content_hash,
        image_url, published_at, status, scout_status, reader_status,
        organiser_status, curator_status, analysis_json
      ) VALUES (
        @source_id, @source_url, @canonical_url, @raw_text, @content_hash,
        @image_url, @published_at, 'completed', 'passed', 'completed',
        'completed', 'completed', @analysis_json
      )
    `);

    for (const entry of entries) {
      const article = buildFeedbackArticle(entry);
      activeCanonicals.add(article.canonicalUrl);

      const analysisJson = JSON.stringify(article.analysis);
      const nextHash = hashPayload(`${article.rawText}\n${analysisJson}\n${article.imageUrl ?? ""}`);
      const existing = existingByCanonical.get(article.canonicalUrl);

      if (existing) {
        if (existing.content_hash !== nextHash) {
          updateStmt.run({
            id: existing.id,
            raw_text: article.rawText,
            content_hash: nextHash,
            image_url: article.imageUrl,
            published_at: article.publishedAt,
            analysis_json: analysisJson,
          });
          synced += 1;
        }
      } else {
        insertStmt.run({
          source_id: source.id,
          source_url: VALET_FEEDBACK_SOURCE_URL,
          canonical_url: article.canonicalUrl,
          raw_text: article.rawText,
          content_hash: nextHash,
          image_url: article.imageUrl,
          published_at: article.publishedAt,
          analysis_json: analysisJson,
        });
        synced += 1;
      }
    }

    const deleteStmt = database.prepare(`DELETE FROM content WHERE id = ?`);
    for (const row of existingRows) {
      if (!row.canonical_url || !activeCanonicals.has(row.canonical_url)) {
        deleteStmt.run(row.id);
        removed += 1;
      }
    }

    database.prepare(
      `UPDATE sources
       SET last_fetched_at = datetime('now'),
           last_fetch_count = @count,
           fetch_error_count = 0,
           last_error_message = NULL
       WHERE id = @id`
    ).run({ id: source.id, count: entries.length });
  });

  syncTx();
  lastSyncedFeedbackKey = cacheKey;
  return { synced, removed };
}

function getSuggestionFaviconUrl(sug: ComputedSourceSuggestion): string | null {
  try {
    const domain = new URL(sug.site_url || sug.url).hostname.replace(/^www\./, "");
    if (!domain) return null;
    return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=128`;
  } catch {
    return null;
  }
}

function buildSuggestionArticle(sug: ComputedSourceSuggestion): {
  canonicalUrl: string;
  rawText: string;
  analysis: ProcessedAnalysis;
  imageUrl: string | null;
  publishedAt: string;
} {
  const canonicalUrl = `${VALET_SUGGESTIONS_SOURCE_URL}/${sug.id}`;
  const relevanceScore = Math.max(
    10,
    Math.min(48, Math.round(sug.suitabilityScore * 0.48))
  );
  const ageMinutes = Math.max(360, (100 - sug.suitabilityScore) * 45 + 360);
  const publishedAt = new Date(Date.now() - ageMinutes * 60_000)
    .toISOString()
    .replace("T", " ")
    .slice(0, 19);

  const rawText = [
    sug.name,
    "",
    sug.description,
    "",
    `Why suggested: ${sug.matchReason}`,
    `Category: ${sug.category}`,
    `Suitability: ${sug.suitabilityScore}%`,
    `Feed URL: ${sug.url}`,
    sug.site_url ? `Site URL: ${sug.site_url}` : "",
    `Suggestion ID: ${sug.id}`,
  ]
    .filter(Boolean)
    .join("\n");

  const analysis: ProcessedAnalysis = {
    title: sug.name,
    summary: `${sug.description} (${sug.matchReason})`,
    category: sug.category,
    keyEntities: Array.from(
      new Set(["Suggested Subscriptions", sug.category, ...(sug.keywords || []).slice(0, 4)])
    ),
    sentiment: "positive",
    actionItems: [],
    relevanceScore,
  };

  const imageUrl = getSuggestionFaviconUrl(sug);
  return { canonicalUrl, rawText, analysis, imageUrl, publishedAt };
}

/**
 * Syncs unsubscribed, non-dismissed feed suggestions into content rows when Suggested Sources is enabled.
 */
export function syncSuggestionsSystemSource(options?: {
  force?: boolean;
  db?: Database.Database;
}): { synced: number; removed: number; skipped?: boolean } {
  const database = options?.db ?? db;
  const source = database
    .prepare(`SELECT id, enabled FROM sources WHERE url = ? LIMIT 1`)
    .get(VALET_SUGGESTIONS_SOURCE_URL) as { id: number; enabled: number } | undefined;

  if (!source || !source.enabled) {
    return { synced: 0, removed: 0, skipped: true };
  }

  const suggestions = computeCatalogueSuggestions(database);
  const fingerprint = suggestions
    .map((s) => `${s.id}:${s.suitabilityScore}:${s.matchReason}`)
    .join("|");
  const cacheKey = `${database.name}:${source.id}:${hashPayload(fingerprint)}`;

  if (!options?.force && lastSyncedSuggestionsKey === cacheKey) {
    return { synced: 0, removed: 0, skipped: true };
  }

  const existingRows = database
    .prepare(`SELECT id, canonical_url, content_hash FROM content WHERE source_id = ?`)
    .all(source.id) as { id: number; canonical_url: string | null; content_hash: string | null }[];

  const existingByCanonical = new Map<string, { id: number; content_hash: string | null }>();
  for (const row of existingRows) {
    if (row.canonical_url) {
      existingByCanonical.set(row.canonical_url, row);
    }
  }

  const activeCanonicals = new Set<string>();
  let synced = 0;
  let removed = 0;

  const syncTx = database.transaction(() => {
    const updateStmt = database.prepare(`
      UPDATE content
      SET raw_text = @raw_text,
          content_hash = @content_hash,
          image_url = @image_url,
          published_at = @published_at,
          analysis_json = @analysis_json,
          status = 'completed',
          scout_status = 'passed',
          reader_status = 'completed',
          organiser_status = 'completed',
          curator_status = 'completed',
          error_message = NULL,
          updated_at = datetime('now')
      WHERE id = @id
    `);

    const insertStmt = database.prepare(`
      INSERT INTO content (
        source_id, source_url, canonical_url, raw_text, content_hash,
        image_url, published_at, status, scout_status, reader_status,
        organiser_status, curator_status, analysis_json
      ) VALUES (
        @source_id, @source_url, @canonical_url, @raw_text, @content_hash,
        @image_url, @published_at, 'completed', 'passed', 'completed',
        'completed', 'completed', @analysis_json
      )
    `);

    for (const sug of suggestions) {
      const article = buildSuggestionArticle(sug);
      activeCanonicals.add(article.canonicalUrl);

      const analysisJson = JSON.stringify(article.analysis);
      const nextHash = hashPayload(`${article.rawText}\n${analysisJson}\n${article.imageUrl}`);
      const existing = existingByCanonical.get(article.canonicalUrl);

      if (existing) {
        if (existing.content_hash !== nextHash) {
          updateStmt.run({
            id: existing.id,
            raw_text: article.rawText,
            content_hash: nextHash,
            image_url: article.imageUrl,
            published_at: article.publishedAt,
            analysis_json: analysisJson,
          });
          synced += 1;
        }
      } else {
        insertStmt.run({
          source_id: source.id,
          source_url: VALET_SUGGESTIONS_SOURCE_URL,
          canonical_url: article.canonicalUrl,
          raw_text: article.rawText,
          content_hash: nextHash,
          image_url: article.imageUrl,
          published_at: article.publishedAt,
          analysis_json: analysisJson,
        });
        synced += 1;
      }
    }

    const deleteStmt = database.prepare(`DELETE FROM content WHERE id = ?`);
    for (const row of existingRows) {
      if (!row.canonical_url || !activeCanonicals.has(row.canonical_url)) {
        deleteStmt.run(row.id);
        removed += 1;
      }
    }

    database.prepare(
      `UPDATE sources
       SET last_fetched_at = datetime('now'),
           last_fetch_count = @count,
           fetch_error_count = 0,
           last_error_message = NULL
       WHERE id = @id`
    ).run({ id: source.id, count: suggestions.length });
  });

  syncTx();
  lastSyncedSuggestionsKey = cacheKey;
  return { synced, removed };
}

/**
 * Syncs live engine status issues and recovery updates into the Valet Status system source.
 */
export function syncStatusSystemSource(health: SystemEngineHealthResponse): { synced: number } {
  db.prepare(
    `UPDATE sources SET name = 'App Status' WHERE url = ? AND name = 'Valet Status'`
  ).run(VALET_STATUS_SOURCE_URL);

  db.prepare(
    `UPDATE sources SET name = 'Suggested Subscriptions' WHERE url = ? AND name = 'Suggested Sources'`
  ).run(VALET_SUGGESTIONS_SOURCE_URL);

  const source = db
    .prepare(`SELECT id, enabled FROM sources WHERE url = ? LIMIT 1`)
    .get(VALET_STATUS_SOURCE_URL) as { id: number; enabled: number } | undefined;

  if (!source || !source.enabled) {
    return { synced: 0 };
  }

  let synced = 0;

  const syncTx = db.transaction(() => {
    const existingRows = db
      .prepare(`SELECT id, canonical_url, content_hash FROM content WHERE source_id = ?`)
      .all(source.id) as Array<{
      id: number;
      canonical_url: string | null;
      content_hash: string | null;
    }>;

    const existingByCanonical = new Map(
      existingRows
        .filter((r) => Boolean(r.canonical_url))
        .map((r) => [r.canonical_url as string, r])
    );

    const updateStmt = db.prepare(`
      UPDATE content
      SET raw_text = @raw_text,
          content_hash = @content_hash,
          image_url = @image_url,
          published_at = @published_at,
          analysis_json = @analysis_json,
          status = 'completed',
          scout_status = 'passed',
          reader_status = 'completed',
          organiser_status = 'completed',
          curator_status = 'completed',
          error_message = NULL,
          updated_at = datetime('now')
      WHERE id = @id
    `);

    const insertStmt = db.prepare(`
      INSERT INTO content (
        source_id, source_url, canonical_url, raw_text, content_hash,
        image_url, published_at, status, scout_status, reader_status,
        organiser_status, curator_status, analysis_json
      ) VALUES (
        @source_id, @source_url, @canonical_url, @raw_text, @content_hash,
        @image_url, @published_at, 'completed', 'passed', 'completed',
        'completed', 'completed', @analysis_json
      )
    `);

    const upsertStatusItem = (
      canonicalUrl: string,
      title: string,
      summary: string,
      sentiment: ProcessedAnalysis["sentiment"],
      relevanceScore: number,
      engineLabel: string,
      imageUrl: string | null
    ) => {
      const analysis: ProcessedAnalysis = {
        title,
        summary,
        category: "system-status",
        sentiment,
        keyEntities: ["App Status", engineLabel],
        actionItems: sentiment === "positive" ? [] : [summary],
        relevanceScore,
      };
      const rawText = `${title}\n\n${summary}`;
      const analysisJson = JSON.stringify(analysis);
      const nextHash = hashPayload(`${rawText}\n${analysisJson}\n${imageUrl ?? ""}`);
      const existing = existingByCanonical.get(canonicalUrl);

      if (existing) {
        if (existing.content_hash !== nextHash) {
          updateStmt.run({
            id: existing.id,
            raw_text: rawText,
            content_hash: nextHash,
            image_url: imageUrl,
            published_at: health.checkedAt || new Date().toISOString(),
            analysis_json: analysisJson,
          });
          synced += 1;
        }
      } else {
        insertStmt.run({
          source_id: source.id,
          source_url: VALET_STATUS_SOURCE_URL,
          canonical_url: canonicalUrl,
          raw_text: rawText,
          content_hash: nextHash,
          image_url: imageUrl,
          published_at: health.checkedAt || new Date().toISOString(),
          analysis_json: analysisJson,
        });
        synced += 1;
      }
    };

    const nominalCanonical = `${VALET_STATUS_SOURCE_URL}/nominal`;
    const pausedCanonical = `${VALET_STATUS_SOURCE_URL}/paused`;
    const deleteByCanonicalStmt = db.prepare(
      `DELETE FROM content WHERE source_id = ? AND canonical_url = ?`
    );

    if (health.isPaused) {
      upsertStatusItem(
        pausedCanonical,
        "Warning: Background processing is paused",
        "Queue processing, AI reading, and scheduled source harvesting are suspended. Open Settings → Status to resume.",
        "negative",
        95,
        "Paused",
        "/api/system/status-card-image/paused"
      );
      deleteByCanonicalStmt.run(source.id, nominalCanonical);
    } else {
      deleteByCanonicalStmt.run(source.id, pausedCanonical);
    }

    const activeWarningCanonicals = new Set<string>();
    const warningsByEngine = new Map<string, typeof health.warnings>();
    for (const warning of health.warnings) {
      const list = warningsByEngine.get(warning.engine) ?? [];
      list.push(warning);
      warningsByEngine.set(warning.engine, list);
    }

    if (warningsByEngine.size > 0) {
      deleteByCanonicalStmt.run(source.id, nominalCanonical);
    }

    for (const [engine, engineWarnings] of warningsByEngine.entries()) {
      const canonicalUrl = `${VALET_STATUS_SOURCE_URL}/${engine}`;
      activeWarningCanonicals.add(canonicalUrl);
      const hasError = engineWarnings.some((w) => w.severity === "error");
      const prefix = hasError ? "[Error]" : "[Warning]";
      const title = `${prefix} ${engineWarnings[0].summary}`;
      const summary = engineWarnings.map((w) => w.detail).join("\n\n");
      upsertStatusItem(
        canonicalUrl,
        title,
        summary,
        hasError ? "critical" : "negative",
        hasError ? 99 : 90,
        engine.toUpperCase(),
        hasError ? "/api/system/status-card-image/error" : "/api/system/status-card-image/warning"
      );
    }

    for (const row of existingRows) {
      if (
        !row.canonical_url ||
        row.canonical_url === nominalCanonical ||
        row.canonical_url === pausedCanonical
      ) {
        continue;
      }
      if (!activeWarningCanonicals.has(row.canonical_url)) {
        const engineName = row.canonical_url.split("/").pop() || "system";
        const engineLabel = engineName.toUpperCase();
        upsertStatusItem(
          row.canonical_url,
          `[Resolved] ${engineLabel} status returned to healthy`,
          `Background ${engineName} health checks are now passing.`,
          "positive",
          30,
          engineLabel,
          "/api/system/status-card-image/healthy"
        );
      }
    }

    const hasResolvedRows = existingRows.some(
      (r) =>
        r.canonical_url &&
        r.canonical_url !== nominalCanonical &&
        r.canonical_url !== pausedCanonical
    );

    if (!health.isPaused && health.warnings.length === 0 && !hasResolvedRows) {
      upsertStatusItem(
        nominalCanonical,
        "System Status: All engines nominal",
        "UI Server, Agents, Gatherer, and AI Server are online and operating normally.",
        "positive",
        25,
        "System",
        "/api/system/status-card-image/healthy"
      );
    }

    db.prepare(
      `UPDATE sources
       SET last_fetched_at = datetime('now'),
           last_fetch_count = @count,
           fetch_error_count = 0,
           last_error_message = NULL
       WHERE id = @id`
    ).run({
      id: source.id,
      count: health.warnings.length + (health.isPaused ? 1 : 0) || 1,
    });
  });

  syncTx();
  return { synced };
}
