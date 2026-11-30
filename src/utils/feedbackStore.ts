import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type Database from "better-sqlite3";
import { CONFIG } from "../config";
import {
  db,
  FeedbackItemRowSchema,
  type FeedbackImageRecord,
  type FeedbackStatus,
} from "../db";
import {
  MAX_FEEDBACK_IMAGES,
  parseDataUrlImage,
  parseFeedbackMarkdown,
  type FeedbackCategory,
  type FeedbackPageContext,
  type TaggedElementInfo,
} from "./feedbackMarkdown";

export const DEFAULT_FEEDBACK_IMAGES_DIR = path.resolve(
  process.cwd(),
  CONFIG.DATABASE.DATA_DIR,
  "feedback-images"
);

export type StoredFeedbackPageContext = Partial<FeedbackPageContext> & {
  rawContext?: string;
};

export type StoredFeedbackTaggedElement = TaggedElementInfo | string;

export interface FeedbackItem {
  id: string;
  status: FeedbackStatus;
  category: string;
  comment: string;
  pageContext: StoredFeedbackPageContext;
  taggedElements: StoredFeedbackTaggedElement[];
  images: Array<
    FeedbackImageRecord & {
      apiPath: string;
      localPath: string;
    }
  >;
  resolution: string | null;
  createdAt: string;
  resolvedAt: string | null;
  updatedAt: string;
}

export interface FeedbackCounts {
  openCount: number;
  resolvedCount: number;
  totalCount: number;
}

export interface CreateFeedbackItemInput {
  category?: FeedbackCategory;
  comment?: string;
  pageContext?: FeedbackPageContext;
  taggedElements?: TaggedElementInfo[];
  images?: Array<{ name?: string; dataUrl: string }>;
}

export interface FeedbackStoreOptions {
  db?: Database.Database;
  imagesDir?: string;
}

const VALID_IMAGE_FILENAME_RE = /^[a-zA-Z0-9._-]+\.(png|jpg|jpeg|webp|gif)$/i;

function sanitizeFileSlug(rawName: string): string {
  const base = path.basename(rawName, path.extname(rawName));
  const cleaned = base
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return cleaned.slice(0, 32) || "screenshot";
}

function safeParseJson<T>(raw: string, fallback: T): T {
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function resolveImagesDir(imagesDir?: string): string {
  return path.resolve(imagesDir ?? DEFAULT_FEEDBACK_IMAGES_DIR);
}

function hydrateFeedbackRow(rawRow: unknown, imagesDir?: string): FeedbackItem {
  const row = FeedbackItemRowSchema.parse(rawRow);
  const resolvedImagesDir = resolveImagesDir(imagesDir);
  const relDir = path.relative(process.cwd(), resolvedImagesDir);
  const localDirPrefix =
    relDir && !relDir.startsWith("..") && !path.isAbsolute(relDir)
      ? relDir.split(path.sep).join("/")
      : `${CONFIG.DATABASE.DATA_DIR}/feedback-images`;

  const pageContext = safeParseJson<StoredFeedbackPageContext>(row.page_context_json, {});
  const taggedElements = safeParseJson<StoredFeedbackTaggedElement[]>(
    row.tagged_elements_json,
    []
  );
  const rawImages = safeParseJson<FeedbackImageRecord[]>(row.images_json, []);

  const images = rawImages
    .filter((img) => Boolean(img?.filename))
    .map((img) => ({
      filename: path.basename(img.filename),
      originalName: img.originalName || path.basename(img.filename),
      ...(img.relativePath ? { relativePath: img.relativePath } : {}),
      apiPath: `/api/feedback/images/${encodeURIComponent(path.basename(img.filename))}`,
      localPath: `${localDirPrefix}/${path.basename(img.filename)}`,
    }));

  return {
    id: row.id,
    status: row.status,
    category: row.category,
    comment: row.comment,
    pageContext,
    taggedElements,
    images,
    resolution: row.resolution ?? null,
    createdAt: row.created_at,
    resolvedAt: row.resolved_at ?? null,
    updatedAt: row.updated_at,
  };
}

/**
 * Formats stored feedback page context into a compact one-line string.
 */
export function formatFeedbackPageContext(ctx: StoredFeedbackPageContext): string {
  if (ctx.rawContext && ctx.rawContext.trim()) {
    return ctx.rawContext.trim();
  }
  const parts: string[] = [];
  if (ctx.view) parts.push(`\`${ctx.view}\``);
  if (ctx.route) parts.push(`URL: \`${ctx.route}\``);
  if (ctx.breadcrumb) parts.push(`Section: \`${ctx.breadcrumb}\``);
  if (ctx.viewport) parts.push(`Viewport: \`${ctx.viewport}\``);
  if (ctx.theme) parts.push(`Theme: \`${ctx.theme}\``);
  return parts.join(" · ");
}

/**
 * Formats a tagged element object or legacy bullet string into readable text.
 */
export function formatTaggedElement(el: StoredFeedbackTaggedElement): string {
  if (typeof el === "string") {
    return el;
  }
  const details: string[] = [`\`${el.selector}\``];
  if (el.label) details.push(`label: "${el.label}"`);
  if (el.textSnippet) details.push(`text: "${el.textSnippet}"`);
  if (el.landmark) details.push(`in \`${el.landmark}\``);
  if (el.rect) {
    details.push(
      `${Math.round(el.rect.width)}×${Math.round(el.rect.height)} at (${Math.round(el.rect.x)}, ${Math.round(el.rect.y)})`
    );
  }
  return details.join(" · ");
}

/**
 * Counts open feedback rows stored in SQLite.
 */
export function countOpenFeedback(database: Database.Database = db): number {
  const row = database
    .prepare(`SELECT COUNT(*) as count FROM feedback_items WHERE status = 'open'`)
    .get() as { count: number };
  return Number(row.count) || 0;
}

/**
 * Returns open, resolved, and total feedback counts from SQLite.
 */
export function getFeedbackCounts(database: Database.Database = db): FeedbackCounts {
  const rows = database
    .prepare(`SELECT status, COUNT(*) as count FROM feedback_items GROUP BY status`)
    .all() as Array<{ status: string; count: number }>;

  let openCount = 0;
  let resolvedCount = 0;
  for (const row of rows) {
    if (row.status === "open") openCount = Number(row.count) || 0;
    if (row.status === "resolved") resolvedCount = Number(row.count) || 0;
  }

  return {
    openCount,
    resolvedCount,
    totalCount: openCount + resolvedCount,
  };
}

/**
 * Lists feedback items filtered by status and ordered chronologically.
 */
export function listFeedbackItems(
  options?: FeedbackStoreOptions & {
    status?: "open" | "resolved" | "all";
    limit?: number;
    order?: "asc" | "desc";
  }
): FeedbackItem[] {
  const database = options?.db ?? db;
  const status = options?.status ?? "open";
  const orderSql = options?.order === "desc" ? "DESC" : "ASC";
  const hasLimit = typeof options?.limit === "number" && options.limit > 0;
  const limitValue = hasLimit ? Math.floor(options!.limit!) : undefined;

  const whereClause = status === "all" ? "" : `WHERE status = @status`;
  const limitClause = hasLimit ? `LIMIT @limit` : "";

  const rows = database
    .prepare(
      `SELECT * FROM feedback_items ${whereClause} ORDER BY created_at ${orderSql}, id ${orderSql} ${limitClause}`
    )
    .all({
      ...(status === "all" ? {} : { status }),
      ...(hasLimit ? { limit: limitValue } : {}),
    });

  return rows.map((row) => hydrateFeedbackRow(row, options?.imagesDir));
}

/**
 * Retrieves one feedback item by ID or returns null when absent.
 */
export function getFeedbackItem(
  id: string,
  options?: FeedbackStoreOptions
): FeedbackItem | null {
  const database = options?.db ?? db;
  const row = database.prepare(`SELECT * FROM feedback_items WHERE id = ? LIMIT 1`).get(id);
  return row ? hydrateFeedbackRow(row, options?.imagesDir) : null;
}

/**
 * Validates screenshots, stores image files, and inserts a new feedback row into SQLite.
 */
export function createFeedbackItem(
  input: CreateFeedbackItemInput,
  options?: FeedbackStoreOptions
): FeedbackItem {
  const database = options?.db ?? db;
  const imagesDir = resolveImagesDir(options?.imagesDir);
  const category = input.category ?? "suggestion";
  const comment = (input.comment ?? "").trim();
  const pageContext = input.pageContext ?? { view: "unknown", route: "/" };
  const taggedElements = input.taggedElements ?? [];
  const rawImages = input.images ?? [];

  if (!comment && rawImages.length === 0) {
    throw new Error("Provide a comment or attach at least one screenshot.");
  }
  if (rawImages.length > MAX_FEEDBACK_IMAGES) {
    throw new Error(`Attach at most ${MAX_FEEDBACK_IMAGES} screenshots.`);
  }

  const decodedImages: Array<{
    originalName: string;
    slug: string;
    ext: "png" | "jpg" | "webp" | "gif";
    buffer: Buffer;
  }> = [];

  for (const img of rawImages) {
    const parsed = parseDataUrlImage(img.dataUrl);
    if (!parsed.ok) {
      throw new Error(parsed.error);
    }
    const origName = img.name?.trim() || "screenshot";
    decodedImages.push({
      originalName: origName,
      slug: sanitizeFileSlug(origName),
      ext: parsed.ext,
      buffer: parsed.buffer,
    });
  }

  const createdAt = new Date().toISOString();
  const timestampSlug = createdAt
    .replace(/[-:]/g, "")
    .replace(/\.\d+Z$/, "Z")
    .replace("T", "-");
  const id = `fb-${timestampSlug}-${crypto.randomBytes(3).toString("hex")}`;

  const savedImages: FeedbackImageRecord[] = [];
  if (decodedImages.length > 0) {
    fs.mkdirSync(imagesDir, { recursive: true });
    decodedImages.forEach((img, idx) => {
      const filename = `${id}-${idx + 1}-${img.slug}.${img.ext}`;
      const targetPath = path.join(imagesDir, filename);
      fs.writeFileSync(targetPath, img.buffer);
      savedImages.push({
        filename,
        originalName: img.originalName,
        relativePath: `./feedback-images/${filename}`,
      });
    });
  }

  try {
    database
      .prepare(
        `INSERT INTO feedback_items (
          id, status, category, comment, page_context_json,
          tagged_elements_json, images_json, created_at, updated_at
        ) VALUES (
          @id, 'open', @category, @comment, @page_context_json,
          @tagged_elements_json, @images_json, @created_at, @updated_at
        )`
      )
      .run({
        id,
        category,
        comment,
        page_context_json: JSON.stringify(pageContext),
        tagged_elements_json: JSON.stringify(taggedElements),
        images_json: JSON.stringify(savedImages),
        created_at: createdAt,
        updated_at: createdAt,
      });
  } catch (err) {
    for (const saved of savedImages) {
      const targetPath = path.join(imagesDir, saved.filename);
      if (fs.existsSync(targetPath)) {
        fs.rmSync(targetPath, { force: true });
      }
    }
    throw err;
  }

  const created = getFeedbackItem(id, { db: database, imagesDir });
  if (!created) {
    throw new Error("Failed to read back created feedback item.");
  }
  return created;
}

/**
 * Marks a feedback item resolved and stores the agent resolution summary.
 */
export function resolveFeedbackItem(
  id: string,
  resolution: string,
  options?: FeedbackStoreOptions
): FeedbackItem | null {
  const trimmedResolution = resolution.trim();
  if (!trimmedResolution) {
    throw new Error("Resolution summary cannot be empty.");
  }

  const database = options?.db ?? db;
  const nowIso = new Date().toISOString();
  const result = database
    .prepare(
      `UPDATE feedback_items
       SET status = 'resolved',
           resolution = @resolution,
           resolved_at = COALESCE(resolved_at, @nowIso),
           updated_at = @nowIso
       WHERE id = @id`
    )
    .run({ id, resolution: trimmedResolution, nowIso });

  if (result.changes === 0) {
    return null;
  }

  return getFeedbackItem(id, options);
}

/**
 * Reopens a resolved feedback item for further triage.
 */
export function reopenFeedbackItem(
  id: string,
  options?: FeedbackStoreOptions
): FeedbackItem | null {
  const database = options?.db ?? db;
  const nowIso = new Date().toISOString();
  const result = database
    .prepare(
      `UPDATE feedback_items
       SET status = 'open',
           resolved_at = NULL,
           updated_at = @nowIso
       WHERE id = @id`
    )
    .run({ id, nowIso });

  if (result.changes === 0) {
    return null;
  }

  return getFeedbackItem(id, options);
}

/**
 * Deletes a feedback item from SQLite and removes its saved screenshot files.
 */
export function deleteFeedbackItem(
  id: string,
  options?: FeedbackStoreOptions
): boolean {
  const database = options?.db ?? db;
  const imagesDir = resolveImagesDir(options?.imagesDir);
  const existing = getFeedbackItem(id, { db: database, imagesDir });
  if (!existing) {
    return false;
  }

  const result = database.prepare(`DELETE FROM feedback_items WHERE id = ?`).run(id);
  if (result.changes === 0) {
    return false;
  }

  for (const img of existing.images) {
    const safeName = path.basename(img.filename);
    const imgPath = path.join(imagesDir, safeName);
    if (fs.existsSync(imgPath)) {
      fs.rmSync(imgPath, { force: true });
    }
  }

  return true;
}

/**
 * Resolves a validated absolute path for a stored feedback screenshot file.
 */
export function getFeedbackImagePath(
  filename: string,
  imagesDir?: string
): { valid: false } | { valid: true; filePath: string | null } {
  if (!VALID_IMAGE_FILENAME_RE.test(filename)) {
    return { valid: false };
  }
  const resolvedDir = resolveImagesDir(imagesDir);
  const safeName = path.basename(filename);
  const filePath = path.join(resolvedDir, safeName);
  if (!fs.existsSync(filePath)) {
    return { valid: true, filePath: null };
  }
  return { valid: true, filePath };
}

function parseLegacyContext(view: string, contextText: string): StoredFeedbackPageContext {
  const urlMatch = contextText.match(/URL:\s*`([^`]+)`/);
  const sectionMatch = contextText.match(/Section:\s*`([^`]+)`/);
  const viewportMatch = contextText.match(/Viewport:\s*`([^`]+)`/);
  const themeMatch = contextText.match(/Theme:\s*`([^`]+)`/);

  return {
    view: view || "unknown",
    route: urlMatch ? urlMatch[1] : "/",
    ...(sectionMatch ? { breadcrumb: sectionMatch[1] } : {}),
    ...(viewportMatch ? { viewport: viewportMatch[1] } : {}),
    ...(themeMatch ? { theme: themeMatch[1] } : {}),
    ...(contextText ? { rawContext: contextText } : {}),
  };
}

/**
 * Imports legacy `docs/feedback.md` entries and screenshots idempotently into SQLite.
 */
export function importLegacyMarkdownFeedback(options?: {
  docsDir?: string;
  db?: Database.Database;
  imagesDir?: string;
}): { imported: number; skipped: number; copiedImages: number } {
  const database = options?.db ?? db;
  const docsDir = path.resolve(options?.docsDir ?? path.resolve(process.cwd(), "docs"));
  const feedbackPath = path.join(docsDir, "feedback.md");
  const legacyImagesDir = path.join(docsDir, "feedback-images");
  const targetImagesDir = resolveImagesDir(options?.imagesDir);

  if (!fs.existsSync(feedbackPath)) {
    return { imported: 0, skipped: 0, copiedImages: 0 };
  }

  const markdown = fs.readFileSync(feedbackPath, "utf8");
  const entries = parseFeedbackMarkdown(markdown);
  if (entries.length === 0) {
    return { imported: 0, skipped: 0, copiedImages: 0 };
  }

  let imported = 0;
  let skipped = 0;
  let copiedImages = 0;

  const insertStmt = database.prepare(`
    INSERT OR IGNORE INTO feedback_items (
      id, status, category, comment, page_context_json,
      tagged_elements_json, images_json, resolution,
      created_at, resolved_at, updated_at
    ) VALUES (
      @id, @status, @category, @comment, @page_context_json,
      @tagged_elements_json, @images_json, @resolution,
      @created_at, @resolved_at, @updated_at
    )
  `);

  const runImport = database.transaction(() => {
    for (const entry of entries) {
      const pageContext = parseLegacyContext(entry.view, entry.context);
      const imageRecords: FeedbackImageRecord[] = entry.images.map((rawPath) => {
        const filename = path.basename(rawPath);
        return {
          filename,
          originalName: filename,
          relativePath: rawPath,
        };
      });

      const createdAt = entry.timestamp || new Date().toISOString();
      const resolvedAt = entry.status === "resolved" ? createdAt : null;

      const info = insertStmt.run({
        id: entry.id,
        status: entry.status,
        category: entry.category || "suggestion",
        comment: entry.comment || "",
        page_context_json: JSON.stringify(pageContext),
        tagged_elements_json: JSON.stringify(entry.taggedElements),
        images_json: JSON.stringify(imageRecords),
        resolution: entry.resolution ? entry.resolution : null,
        created_at: createdAt,
        resolved_at: resolvedAt,
        updated_at: createdAt,
      });

      if (info.changes > 0) {
        imported += 1;
      } else {
        skipped += 1;
      }

      for (const img of imageRecords) {
        const sourcePath = path.join(legacyImagesDir, img.filename);
        const destPath = path.join(targetImagesDir, img.filename);
        if (fs.existsSync(sourcePath) && !fs.existsSync(destPath)) {
          fs.mkdirSync(targetImagesDir, { recursive: true });
          fs.copyFileSync(sourcePath, destPath);
          copiedImages += 1;
        }
      }
    }
  });

  runImport();

  return { imported, skipped, copiedImages };
}
