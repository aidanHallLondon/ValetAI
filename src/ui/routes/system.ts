import { Router, Request, Response } from "express";
import {
  getSetting,
  setSetting,
  DEFAULT_PRICING,
  type PricingSettings,
  getDatabaseSchema,
  getDatabaseSummary,
  executeReadOnlyQuery,
  cleanupOrphanEmbeddings,
  createDatabaseBackup,
  listDatabaseBackups,
  getLatestBackup,
} from "../../db";
import fs from "node:fs";
import path from "node:path";
import { exec } from "node:child_process";
import { promisify } from "node:util";
import { triggerGathererRestart } from "./sources";

const execAsync = promisify(exec);

export const systemRouter = Router();

interface ProcessHealthItem {
  name: "ui" | "agent" | "gatherer";
  running: boolean;
  status: string;
  mode: "pm2" | "dev" | "none";
}

let cachedProcessHealth: {
  ts: number;
  payload: {
    processes: ProcessHealthItem[];
    allHealthy: boolean;
    downProcesses: string[];
  };
} | null = null;

/**
 * GET /api/system/processes
 * Checks whether ui, agent, and gatherer are running via PM2 or direct dev commands.
 */
systemRouter.get("/system/processes", async (_req: Request, res: Response) => {
  try {
    const now = Date.now();
    if (cachedProcessHealth && now - cachedProcessHealth.ts < 5_000) {
      res.json(cachedProcessHealth.payload);
      return;
    }

    let pm2Apps: Array<{
      name?: string;
      pm2_env?: { status?: string; cron_restart?: string };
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

    const checkProc = (
      name: "ui" | "agent" | "gatherer",
      scriptPattern: string,
      allowCronStopped = false
    ): ProcessHealthItem => {
      if (name === "ui") {
        // UI server is responding to this request
        const pm2Ui = pm2Apps.find((a) => a.name === "ui");
        return {
          name: "ui",
          running: true,
          status: "online",
          mode: pm2Ui ? "pm2" : "dev",
        };
      }

      const pm2Entry = pm2Apps.find((a) => a.name === name);
      if (pm2Entry) {
        const pm2Status = pm2Entry.pm2_env?.status || "unknown";
        const isScheduledCron =
          allowCronStopped &&
          pm2Status === "stopped" &&
          Boolean(pm2Entry.pm2_env?.cron_restart);
        const running = pm2Status === "online" || isScheduledCron;
        return {
          name,
          running,
          status: isScheduledCron ? "scheduled (cron)" : pm2Status,
          mode: "pm2",
        };
      }

      if (psOutput.includes(scriptPattern)) {
        return {
          name,
          running: true,
          status: "online (dev)",
          mode: "dev",
        };
      }

      return {
        name,
        running: false,
        status: "not running",
        mode: "none",
      };
    };

    const processes: ProcessHealthItem[] = [
      checkProc("ui", "src/ui/index.ts"),
      checkProc("agent", "src/agent/index.ts"),
      checkProc("gatherer", "src/gatherer/index.ts", true),
    ];

    const downProcesses = processes.filter((p) => !p.running).map((p) => p.name);
    const payload = {
      processes,
      allHealthy: downProcesses.length === 0,
      downProcesses,
    };
    cachedProcessHealth = { ts: now, payload };
    res.json(payload);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    res.status(500).json({ error: "Failed to inspect process status", details: message });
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
    console.log(`[System] Background processing paused state changed to: ${next}`);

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
    const updated: PricingSettings = {
      llmInputPricePerMillion: Number(req.body?.llmInputPricePerMillion ?? current.llmInputPricePerMillion),
      llmOutputPricePerMillion: Number(req.body?.llmOutputPricePerMillion ?? current.llmOutputPricePerMillion),
      embeddingPricePerMillion: Number(req.body?.embeddingPricePerMillion ?? current.embeddingPricePerMillion),
      currencySymbol: req.body?.currencySymbol || current.currencySymbol || "$",
      perModelRates: req.body?.perModelRates ?? current.perModelRates ?? {},
    };
    setSetting("pricingSettings", updated);
    res.json({ pricing: updated, success: true });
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
      fileStream.pipe(res);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      res.status(500).json({ error: "Failed to download backup", details: message });
    }
  }
);



