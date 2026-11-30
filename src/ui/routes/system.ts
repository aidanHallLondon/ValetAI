import { Router, Request, Response } from "express";
import { z } from "zod";
import {
  db,
  getSetting,
  setSetting,
  DEFAULT_PRICING,
  type PricingSettings,
  type ModelSettings,
  getDatabaseSchema,
  getDatabaseSummary,
  executeReadOnlyQuery,
  cleanupOrphanEmbeddings,
  createDatabaseBackup,
  listDatabaseBackups,
  getLatestBackup,
} from "../../db";
import {
  MIN_ARTICLE_AGE_DAYS,
  MAX_ARTICLE_AGE_DAYS,
  DEFAULT_MAX_ARTICLE_AGE_DAYS,
  clampMaxArticleAgeDays,
  daysToSmartDuration,
  formatAgeDuration,
} from "../../utils/articleAge";
import {
  evaluateEngineHealth,
  type SystemEngineHealthResponse,
} from "../../utils/engineHealth";
import {
  renderStatusCardSvg,
  syncStatusSystemSource,
} from "../../utils/systemSources";
import { fetchServerModelMetadata } from "../../agent/model_resolver";
import { DEFAULT_MODEL_SETTINGS } from "./ai";
import fs from "node:fs";
import path from "node:path";
import { exec } from "node:child_process";
import { promisify } from "node:util";
import { triggerGathererRestart } from "./sources";

const execAsync = promisify(exec);

export const systemRouter = Router();

const normalizeServerUrl = (url: string) => url.trim().replace(/\/+$/, "").toLowerCase();

let cachedProcessHealth: {
  ts: number;
  verifiedAt: string | null;
  payload: SystemEngineHealthResponse;
} | null = null;

/**
 * Collects live PM2/dev telemetry and evaluates engine health.
 */
export async function inspectSystemEngineHealth(
  forceRefresh = false
): Promise<SystemEngineHealthResponse> {
  const now = Date.now();
  const modelSettings = getSetting<ModelSettings>("modelSettings", DEFAULT_MODEL_SETTINGS);
  const lastVerified = getSetting<{ verifiedAt?: string; url?: string } | null>(
    "aiServerLastVerified",
    null
  );
  const aiServerVerifiedAt =
    lastVerified?.verifiedAt &&
    (!lastVerified.url ||
      normalizeServerUrl(lastVerified.url) === normalizeServerUrl(modelSettings.llmBaseUrl))
      ? lastVerified.verifiedAt
      : null;

  if (
    !forceRefresh &&
    cachedProcessHealth &&
    now - cachedProcessHealth.ts < 5_000 &&
    cachedProcessHealth.verifiedAt === aiServerVerifiedAt
  ) {
    return cachedProcessHealth.payload;
  }

  let pm2Apps: Array<{
    name?: string;
    pm2_env?: {
      status?: string;
      cron_restart?: string;
      exit_code?: number;
      unstable_restarts?: number;
    };
  }> = [];
  try {
    const { stdout } = await execAsync("pm2 jlist", { timeout: 1500 });
    const parsed = JSON.parse(stdout);
    if (Array.isArray(parsed)) pm2Apps = parsed;
  } catch {
    // PM2 not running or unavailable
  }

  let psOutput = "";
  try {
    const { stdout } = await execAsync("ps -eo args", { timeout: 1500 });
    psOutput = stdout;
  } catch {
    // Ignore ps failure
  }

  const inspectProc = (
    name: "agent" | "gatherer",
    scriptPattern: string,
    allowCronStopped = false
  ) => {
    const pm2Entry = pm2Apps.find((a) => a.name === name);
    if (pm2Entry) {
      const pm2Status = pm2Entry.pm2_env?.status || "unknown";
      const isScheduledCron =
        allowCronStopped &&
        pm2Status === "stopped" &&
        Boolean(pm2Entry.pm2_env?.cron_restart);
      const running = pm2Status === "online" || isScheduledCron;
      return {
        running,
        status: isScheduledCron ? "scheduled (cron)" : pm2Status,
        mode: "pm2" as const,
        exitCode: pm2Entry.pm2_env?.exit_code,
        unstableRestarts: pm2Entry.pm2_env?.unstable_restarts,
        isCronScheduled: isScheduledCron,
      };
    }

    if (psOutput.includes(scriptPattern)) {
      return {
        running: true,
        status: "online (dev)",
        mode: "dev" as const,
      };
    }

    return {
      running: false,
      status: "not running",
      mode: "none" as const,
    };
  };

  const uiMode: "pm2" | "dev" = pm2Apps.some((a) => a.name === "ui") ? "pm2" : "dev";
  const agentProc = inspectProc("agent", "src/agent/index.ts", false);
  const gathererProc = inspectProc("gatherer", "src/gatherer/index.ts", true);

  let recentContent: Array<{
    id: number;
    status: string;
    error_message: string | null;
    updated_at: string;
  }> = [];
  let pendingQueue: { count: number; oldestCreatedAt: string | null } = {
    count: 0,
    oldestCreatedAt: null,
  };
  let sourcesSummary: {
    enabledCount: number;
    failingCount: number;
    persistentFailingCount: number;
    lastFetchedAt: string | null;
    sampleError: string | null;
  } = {
    enabledCount: 0,
    failingCount: 0,
    persistentFailingCount: 0,
    lastFetchedAt: null,
    sampleError: null,
  };

  try {
    recentContent = db
      .prepare(
        `SELECT c.id, c.status, c.error_message, c.updated_at
         FROM content c
         LEFT JOIN sources s ON s.id = c.source_id
         WHERE c.status IN ('completed', 'failed')
           AND (s.type IS NULL OR s.type != 'system')
         ORDER BY c.updated_at DESC, c.id DESC
         LIMIT 10`
      )
      .all() as typeof recentContent;

    const pendingRow = db
      .prepare(
        `SELECT COUNT(*) as count, MIN(c.created_at) as oldestCreatedAt
         FROM content c
         LEFT JOIN sources s ON s.id = c.source_id
         WHERE c.status = 'pending'
           AND (s.type IS NULL OR s.type != 'system')`
      )
      .get() as { count?: number; oldestCreatedAt?: string | null } | undefined;
    pendingQueue = {
      count: pendingRow?.count ?? 0,
      oldestCreatedAt: pendingRow?.oldestCreatedAt ?? null,
    };

    const srcAgg = db
      .prepare(
        `SELECT
           COUNT(*) as enabledCount,
           SUM(CASE WHEN fetch_error_count > 0 THEN 1 ELSE 0 END) as failingCount,
           SUM(CASE WHEN fetch_error_count >= 3 THEN 1 ELSE 0 END) as persistentFailingCount,
           MAX(last_fetched_at) as lastFetchedAt
         FROM sources
         WHERE enabled = 1 AND type != 'system'`
      )
      .get() as
      | {
          enabledCount?: number;
          failingCount?: number | null;
          persistentFailingCount?: number | null;
          lastFetchedAt?: string | null;
        }
      | undefined;

    const errSample = db
      .prepare(
        `SELECT name, last_error_message
         FROM sources
         WHERE enabled = 1 AND type != 'system' AND fetch_error_count > 0 AND last_error_message IS NOT NULL
         ORDER BY fetch_error_count DESC, id ASC
         LIMIT 1`
      )
      .get() as { name?: string; last_error_message?: string } | undefined;

    sourcesSummary = {
      enabledCount: srcAgg?.enabledCount ?? 0,
      failingCount: srcAgg?.failingCount ?? 0,
      persistentFailingCount: srcAgg?.persistentFailingCount ?? 0,
      lastFetchedAt: srcAgg?.lastFetchedAt ?? null,
      sampleError: errSample?.last_error_message
        ? `${errSample.name}: ${errSample.last_error_message}`
        : null,
    };
  } catch {
    // Ignore SQLite read issues during shutdown or isolated unit setup
  }

  const isPaused = getSetting<boolean>("backgroundProcessingPaused", false);
  const metaResult = await fetchServerModelMetadata(modelSettings.llmBaseUrl);

  const payload = evaluateEngineHealth({
    uiMode,
    agentProc,
    gathererProc,
    recentContent,
    pendingQueue,
    sourcesSummary,
    aiServer: {
      online: metaResult.online,
      url: modelSettings.llmBaseUrl,
      ...(metaResult.error ? { error: metaResult.error } : {}),
    },
    aiServerVerifiedAt,
    isPaused,
    nowMs: now,
  });

  try {
    syncStatusSystemSource(payload);
  } catch {
    // Non-fatal: system status feed sync failure must not block health telemetry
  }

  cachedProcessHealth = { ts: now, verifiedAt: aiServerVerifiedAt, payload };
  return payload;
}

const StatusImageVariantSchema = z.enum(["paused", "warning", "error", "healthy"]);

/**
 * GET /api/system/status-card-image/:variant
 * Renders a Valet-branded SVG status image for the App Status feed cards.
 */
systemRouter.get("/system/status-card-image/:variant", (req: Request, res: Response) => {
  const parsed = StatusImageVariantSchema.safeParse(req.params.variant);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid status card variant" });
    return;
  }

  res.setHeader("Content-Type", "image/svg+xml; charset=utf-8");
  res.setHeader("Cache-Control", "public, max-age=3600");
  res.send(renderStatusCardSvg(parsed.data));
});

/**
 * GET /api/system/processes
 * Checks live process status, Agent/Gatherer failure rates, and AI server reachability.
 */
systemRouter.get("/system/processes", async (req: Request, res: Response) => {
  try {
    const forceRefresh = req.query.refresh === "1";
    const payload = await inspectSystemEngineHealth(forceRefresh);
    res.json(payload);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    res.status(500).json({ error: "Failed to inspect process status", details: message });
  }
});

const RetryFailedSchema = z.object({
  limit: z.number().int().min(1).max(100).optional().default(10),
});

/**
 * POST /api/system/retry-failed
 * Re-queues the most recent failed articles back to pending status for background processing.
 */
systemRouter.post("/system/retry-failed", (req: Request, res: Response) => {
  try {
    const parsed = RetryFailedSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.errors.map((e) => e.message).join(", ") });
      return;
    }

    const result = db
      .prepare(
        `UPDATE content
         SET status = 'pending',
             error_message = NULL,
             reader_status = 'pending',
             scout_status = CASE WHEN scout_status = 'failed' THEN 'pending' ELSE scout_status END,
             updated_at = datetime('now')
         WHERE id IN (
           SELECT id FROM content
           WHERE status = 'failed'
             AND (source_id IS NULL OR source_id NOT IN (SELECT id FROM sources WHERE type = 'system'))
           ORDER BY updated_at DESC, id DESC
           LIMIT ?
         )`
      )
      .run(parsed.data.limit);

    cachedProcessHealth = null;
    res.json({ success: true, requeuedCount: result.changes });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    res.status(500).json({ error: "Failed to re-queue failed articles", details: message });
  }
});

/**
 * POST /api/system/maintenance/clean-orphans
 * Cleans up orphan vector embeddings that have no matching content row.
 */
systemRouter.post("/system/maintenance/clean-orphans", (_req: Request, res: Response) => {
  try {
    const cleaned = cleanupOrphanEmbeddings();
    res.json({ success: true, cleanedEmbeddings: cleaned });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    res.status(500).json({ error: "Failed to clean orphan embeddings", details: message });
  }
});

/**
 * GET /api/system/pause or /api/pause
 * Returns whether background processing is paused.
 */
systemRouter.get(["/pause", "/system/pause"], (_req: Request, res: Response) => {
  try {
    const paused = getSetting<boolean>("backgroundProcessingPaused", false);
    res.json({ paused });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    res.status(500).json({ error: message });
  }
});

/**
 * POST /api/system/pause or /api/pause
 * Toggles or explicitly sets background processing paused state.
 */
systemRouter.post(["/pause", "/system/pause"], async (req: Request, res: Response) => {
  try {
    const current = getSetting<boolean>("backgroundProcessingPaused", false);
    const next = typeof req.body?.paused === "boolean" ? req.body.paused : !current;
    setSetting("backgroundProcessingPaused", next);
    cachedProcessHealth = null;
    console.log(`[System] Background processing paused state changed to: ${next}`);

    try {
      await inspectSystemEngineHealth(true);
    } catch {
      // Non-fatal: pause update still succeeds even if telemetry inspection fails
    }

    if (!next) {
      void triggerGathererRestart();
    }

    res.json({ paused: next });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    res.status(500).json({ error: message });
  }
});

/**
 * POST /api/gatherer/trigger
 * Triggers an immediate, out-of-schedule Gatherer harvest across all active sources.
 */
systemRouter.post("/gatherer/trigger", async (_req: Request, res: Response) => {
  try {
    console.log("[UI Server] Manual gatherer trigger requested");
    const result = await triggerGathererRestart();
    res.json({ success: result.triggered, output: result.output });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    res.status(500).json({ error: message });
  }
});

/**
 * POST /api/settings/pricing
 * Updates pricing per million tokens configuration.
 */
systemRouter.post("/settings/pricing", (req: Request, res: Response) => {
  try {
    const current = getSetting<PricingSettings>("pricingSettings", DEFAULT_PRICING);
    const nextIn = Number(req.body?.llmInputPricePerMillion ?? current.llmInputPricePerMillion);
    const nextOut = Number(req.body?.llmOutputPricePerMillion ?? current.llmOutputPricePerMillion);
    const nextEmbed = Number(req.body?.embeddingPricePerMillion ?? current.embeddingPricePerMillion);
    if (
      !Number.isFinite(nextIn) || nextIn < 0 ||
      !Number.isFinite(nextOut) || nextOut < 0 ||
      !Number.isFinite(nextEmbed) || nextEmbed < 0
    ) {
      res.status(400).json({ error: "Pricing values must be finite non-negative numbers" });
      return;
    }
    const updated: PricingSettings = {
      llmInputPricePerMillion: nextIn,
      llmOutputPricePerMillion: nextOut,
      embeddingPricePerMillion: nextEmbed,
      currencySymbol:
        typeof req.body?.currencySymbol === "string" && req.body.currencySymbol.trim()
          ? req.body.currencySymbol.trim().slice(0, 4)
          : current.currencySymbol || "$",
      perModelRates: req.body?.perModelRates ?? current.perModelRates ?? {},
    };
    setSetting("pricingSettings", updated);
    res.json({ pricing: updated, success: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    res.status(500).json({ error: message });
  }
});

const GathererSettingsSchema = z.object({
  maxArticleAgeDays: z.number().int().min(MIN_ARTICLE_AGE_DAYS).max(MAX_ARTICLE_AGE_DAYS),
});

/**
 * GET /api/settings/gatherer
 * Returns the active Gatherer max article age configuration.
 */
systemRouter.get("/settings/gatherer", (_req: Request, res: Response) => {
  try {
    const raw = getSetting<{ maxArticleAgeDays?: unknown }>("gathererSettings", {
      maxArticleAgeDays: DEFAULT_MAX_ARTICLE_AGE_DAYS,
    });
    const maxArticleAgeDays = clampMaxArticleAgeDays(
      raw?.maxArticleAgeDays,
      DEFAULT_MAX_ARTICLE_AGE_DAYS
    );
    res.json({
      maxArticleAgeDays,
      formatted: formatAgeDuration(maxArticleAgeDays),
      duration: daysToSmartDuration(maxArticleAgeDays),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    res.status(500).json({ error: message });
  }
});

/**
 * POST /api/settings/gatherer
 * Updates the mandatory Gatherer max article age window in days.
 */
systemRouter.post("/settings/gatherer", (req: Request, res: Response) => {
  try {
    const parsed = GathererSettingsSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.errors.map((e) => e.message).join(", ") });
      return;
    }
    const { maxArticleAgeDays } = parsed.data;
    setSetting("gathererSettings", { maxArticleAgeDays });
    res.json({
      success: true,
      maxArticleAgeDays,
      formatted: formatAgeDuration(maxArticleAgeDays),
      duration: daysToSmartDuration(maxArticleAgeDays),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    res.status(500).json({ error: message });
  }
});

/**
 * GET /api/system/database/schema
 * Returns table definitions and column details across the database.
 */
systemRouter.get("/system/database/schema", (_req: Request, res: Response) => {
  try {
    const schema = getDatabaseSchema();
    res.json({ schema });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    res.status(500).json({ error: message });
  }
});

/**
 * GET /api/system/database/summary
 * Returns table totals, total row count, and database pragma settings.
 */
systemRouter.get("/system/database/summary", (_req: Request, res: Response) => {
  try {
    const summary = getDatabaseSummary();
    res.json(summary);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    res.status(500).json({ error: message });
  }
});

/**
 * POST /api/system/database/query
 * Executes a safe read-only SQL query against the database.
 */
systemRouter.post("/system/database/query", (req: Request, res: Response) => {
  try {
    const { sql, params = [], maxRows = 100 } = req.body || {};
    if (typeof sql !== "string" || !sql.trim()) {
      res.status(400).json({ error: "Missing SQL statement" });
      return;
    }

    const result = executeReadOnlyQuery(sql, Array.isArray(params) ? params : [], Number(maxRows) || 100);
    res.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    res.status(400).json({ error: message });
  }
});

/**
 * GET /api/system/database/backups
 * Returns metadata list of available database backup archives.
 */
systemRouter.get("/system/database/backups", (_req: Request, res: Response) => {
  try {
    const backups = listDatabaseBackups();
    res.json({ backups, count: backups.length });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    res.status(500).json({ error: "Failed to list database backups", details: message });
  }
});

/**
 * POST /api/system/database/backup
 * Creates an immediate compressed SQLite online backup snapshot.
 */
systemRouter.post("/system/database/backup", async (_req: Request, res: Response) => {
  try {
    const backup = await createDatabaseBackup();
    res.status(201).json({ success: true, backup });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    res.status(500).json({ error: "Failed to create database backup", details: message });
  }
});

/**
 * GET /api/system/database/backup/download
 * Streams the compressed SQLite backup file for download.
 */
systemRouter.get(
  ["/system/database/backup/download", "/system/database/backup/:filename/download"],
  (req: Request, res: Response) => {
    try {
      const requestedFilename = req.params.filename;
      let targetBackup = requestedFilename
        ? listDatabaseBackups().find((b) => b.filename === requestedFilename)
        : getLatestBackup();

      if (!targetBackup || !fs.existsSync(targetBackup.filePath)) {
        res.status(404).json({ error: "Backup file not found. Create a backup first." });
        return;
      }

      res.setHeader("Content-Type", "application/gzip");
      res.setHeader("Content-Disposition", `attachment; filename="${targetBackup.filename}"`);
      res.setHeader("Content-Length", targetBackup.sizeBytes);

      const fileStream = fs.createReadStream(targetBackup.filePath);
      fileStream.on("error", (streamErr) => {
        if (!res.headersSent) {
          res.status(500).json({ error: "Failed to stream backup", details: streamErr.message });
        } else {
          res.end();
        }
      });
      fileStream.pipe(res);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      res.status(500).json({ error: "Failed to download backup", details: message });
    }
  }
);



