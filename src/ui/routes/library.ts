import { Router, Request, Response } from "express";
import { db, parseContentRecord } from "../../db";
import { getActivePromptVersions } from "../../agent/prompt_versioning";

export const libraryRouter = Router();

/**
 * POST /api/library/triage-restore
 * Restores a triage-discarded article back to pending for re-evaluation.
 */
libraryRouter.post("/triage-restore", (req: Request, res: Response) => {
  try {
    const id = Number(req.body?.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: "Invalid article id" });
      return;
    }
    const result = db.prepare(`
      UPDATE content
      SET status = 'pending',
          scout_status = 'passed',
          scout_reason = 'Manually restored by user',
          updated_at = datetime('now')
      WHERE id = ?
    `).run(id);
    if (result.changes === 0) {
      res.status(404).json({ error: "Article not found" });
      return;
    }
    res.json({ success: true, id });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    res.status(500).json({ error: message });
  }
});

/**
 * POST /api/library/reprocess-scout
 * Resets outdated, discarded, or un-triaged articles to 'pending' to trigger Scout re-evaluation.
 */
libraryRouter.post("/reprocess-scout", (req: Request, res: Response) => {
  try {
    const { onlyOutdated = true, forceAll = false } = req.body || {};
    const { getActivePromptVersions } = require("../../agent/prompt_versioning");
    const activeVersion = getActivePromptVersions().scout.version;

    let result;
    if (forceAll) {
      result = db.prepare(`
        UPDATE content
        SET status = 'pending',
            scout_status = 'pending',
            updated_at = datetime('now')
        WHERE source_id IS NULL OR source_id NOT IN (SELECT id FROM sources WHERE type = 'system')
      `).run();
    } else if (onlyOutdated) {
      result = db.prepare(`
        UPDATE content
        SET status = 'pending',
            scout_status = 'pending',
            updated_at = datetime('now')
        WHERE (scout_version != ? OR scout_version IS NULL OR scout_status = 'failed' OR status = 'triage_discarded')
          AND (source_id IS NULL OR source_id NOT IN (SELECT id FROM sources WHERE type = 'system'))
      `).run(activeVersion);
    } else {
      result = db.prepare(`
        UPDATE content
        SET status = 'pending',
            scout_status = 'pending',
            updated_at = datetime('now')
        WHERE source_id IS NULL OR source_id NOT IN (SELECT id FROM sources WHERE type = 'system')
      `).run();
    }

    // Trigger agent polling loop in background
    setTimeout(async () => {
      try {
        const { pollPendingContentOnce } = require("../../agent");
        await pollPendingContentOnce();
      } catch {}
    }, 100);

    res.json({ success: true, updatedCount: result.changes });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    res.status(500).json({ error: message });
  }
});

/**
 * POST /api/library/reprocess-reader
 * Resets outdated or failed articles to 'pending' to trigger re-analysis with current prompt.
 */
libraryRouter.post("/reprocess-reader", (req: Request, res: Response) => {
  try {
    const { onlyOutdated = true, forceAll = false } = req.body || {};
    const { getActivePromptVersions } = require("../../agent/prompt_versioning");
    const activeVersion = getActivePromptVersions().reader.version;

    let result;
    if (forceAll) {
      result = db.prepare(`
        UPDATE content
        SET status = 'pending',
            reader_status = 'pending',
            updated_at = datetime('now')
        WHERE source_id IS NULL OR source_id NOT IN (SELECT id FROM sources WHERE type = 'system')
      `).run();
    } else if (onlyOutdated) {
      result = db.prepare(`
        UPDATE content
        SET status = 'pending',
            reader_status = 'pending',
            updated_at = datetime('now')
        WHERE (reader_version != ? OR reader_version IS NULL OR status = 'failed')
          AND (source_id IS NULL OR source_id NOT IN (SELECT id FROM sources WHERE type = 'system'))
      `).run(activeVersion);
    } else {
      result = db.prepare(`
        UPDATE content
        SET status = 'pending',
            reader_status = 'pending',
            updated_at = datetime('now')
        WHERE source_id IS NULL OR source_id NOT IN (SELECT id FROM sources WHERE type = 'system')
      `).run();
    }

    // Trigger agent polling loop in background
    setTimeout(async () => {
      try {
        const { pollPendingContentOnce } = require("../../agent");
        await pollPendingContentOnce();
      } catch {}
    }, 100);

    res.json({ success: true, updatedCount: result.changes });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    res.status(500).json({ error: message });
  }
});

/**
 * POST /api/library/reprocess-organiser
 * Re-clusters stories with the current Story Organiser version.
 */
libraryRouter.post("/reprocess-organiser", (req: Request, res: Response) => {
  try {
    const { forceAll = false } = req.body || {};
    if (forceAll) {
      db.prepare(`UPDATE content SET story_id = NULL, organiser_version = NULL, organiser_status = 'pending'`).run();
      db.prepare(`DELETE FROM stories`).run();
    }
    const { clusterAllContent } = require("../../agent/story_clusterer");
    const stats = clusterAllContent();
    res.json({ success: true, stats });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    res.status(500).json({ error: message });
  }
});

/**
 * POST /api/library/reprocess-curator
 * Re-curates taxonomy shelves with the current Taxonomy Curator version.
 */
libraryRouter.post("/reprocess-curator", (_req: Request, res: Response) => {
  try {
    const { curateTaxonomy } = require("../../agent/taxonomy_curator");
    const result = curateTaxonomy();
    res.json({ success: true, result });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    res.status(500).json({ error: message });
  }
});

/**
 * POST /api/library/rerun-stage
 * Re-runs a specific agent stage ('reader' | 'organiser' | 'curator') on a single content item.
 */
libraryRouter.post("/rerun-stage", async (req: Request, res: Response) => {
  try {
    const { contentId, stage } = req.body || {};
    if (!contentId || !stage) {
      res.status(400).json({ error: "Missing contentId or stage" });
      return;
    }
    const id = Number(contentId);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: "Invalid contentId" });
      return;
    }

    const activeVersions = getActivePromptVersions();

    if (stage === "scout") {
      const itemRow = db.prepare("SELECT * FROM content WHERE id = ?").get(id);
      if (!itemRow) {
        res.status(404).json({ error: "Item not found" });
        return;
      }

      const { triageSingleContentItem } = require("../../agent");

      try {
        const triageResult = await triageSingleContentItem(id);
        res.json({ success: true, stage: "scout", id, result: triageResult });
        return;
      } catch (err) {
        const errorMsg = err instanceof Error ? err.message : String(err);
        db.prepare(`
          UPDATE content
          SET scout_status = 'failed',
              error_message = ?,
              updated_at = datetime('now')
          WHERE id = ?
        `).run(errorMsg, id);
        res.status(500).json({ error: errorMsg });
        return;
      }
    }

    if (stage === "reader") {
      db.prepare(`
        UPDATE content
        SET status = 'processing',
            reader_status = 'processing',
            updated_at = datetime('now')
        WHERE id = ?
      `).run(id);

      const itemRow = db.prepare("SELECT * FROM content WHERE id = ?").get(id);
      if (!itemRow) {
        res.status(404).json({ error: "Item not found" });
        return;
      }

      const { processSingleContentItem } = require("../../agent");
      const itemRecord = parseContentRecord(itemRow);

      try {
        await processSingleContentItem(itemRecord);
        res.json({ success: true, stage: "reader", id });
        return;
      } catch (err) {
        const errorMsg = err instanceof Error ? err.message : String(err);
        db.prepare(`
          UPDATE content
          SET status = 'failed',
              reader_status = 'failed',
              error_message = ?,
              updated_at = datetime('now')
          WHERE id = ?
        `).run(errorMsg, id);
        res.status(500).json({ error: errorMsg });
        return;
      }
    }

    if (stage === "organiser") {
      const existingRow = db.prepare("SELECT id FROM content WHERE id = ?").get(id);
      if (!existingRow) {
        res.status(404).json({ error: "Item not found" });
        return;
      }

      db.prepare(`
        UPDATE content
        SET story_id = NULL,
            organiser_status = 'processing',
            updated_at = datetime('now')
        WHERE id = ?
      `).run(id);

      try {
        const tOrganiserStart = Date.now();
        const { clusterArticleIntoStory } = require("../../agent/story_clusterer");
        const storyId = clusterArticleIntoStory(id);
        const organiserTimeMs = Date.now() - tOrganiserStart;

        const existingTimings = (() => {
          try {
            const row = db.prepare("SELECT stage_timings FROM content WHERE id = ?").get(id) as any;
            return row?.stage_timings ? JSON.parse(row.stage_timings) : {};
          } catch { return {}; }
        })();
        existingTimings.organiser = organiserTimeMs;

        db.prepare(`
          UPDATE content
          SET organiser_status = 'completed',
              organiser_version = ?,
              stage_timings = ?,
              updated_at = datetime('now')
          WHERE id = ?
        `).run(activeVersions.organiser.version, JSON.stringify(existingTimings), id);

        console.log(`[API] Organiser completed content #${id} in ${(organiserTimeMs / 1000).toFixed(2)}s`);
        res.json({ success: true, stage: "organiser", id, storyId, timeMs: organiserTimeMs });
      } catch (err) {
        const errorMsg = err instanceof Error ? err.message : String(err);
        db.prepare(`
          UPDATE content
          SET organiser_status = 'failed',
              error_message = ?,
              updated_at = datetime('now')
          WHERE id = ?
        `).run(errorMsg, id);
        res.status(500).json({ error: errorMsg });
      }
      return;
    }

    if (stage === "curator") {
      const existingRow = db.prepare("SELECT id FROM content WHERE id = ?").get(id);
      if (!existingRow) {
        res.status(404).json({ error: "Item not found" });
        return;
      }

      db.prepare(`
        UPDATE content
        SET curator_status = 'processing',
            updated_at = datetime('now')
        WHERE id = ?
      `).run(id);

      try {
        const tCuratorStart = Date.now();
        const { curateTaxonomy } = require("../../agent/taxonomy_curator");
        curateTaxonomy();
        const curatorTimeMs = Date.now() - tCuratorStart;

        const existingTimings = (() => {
          try {
            const row = db.prepare("SELECT stage_timings FROM content WHERE id = ?").get(id) as any;
            return row?.stage_timings ? JSON.parse(row.stage_timings) : {};
          } catch { return {}; }
        })();
        existingTimings.curator = curatorTimeMs;

        db.prepare(`
          UPDATE content
          SET curator_status = 'completed',
              curator_version = ?,
              stage_timings = ?,
              updated_at = datetime('now')
          WHERE id = ?
        `).run(activeVersions.curator.version, JSON.stringify(existingTimings), id);

        console.log(`[API] Curator completed pass for content #${id} in ${(curatorTimeMs / 1000).toFixed(2)}s`);
        res.json({ success: true, stage: "curator", id, timeMs: curatorTimeMs });
      } catch (err) {
        const errorMsg = err instanceof Error ? err.message : String(err);
        db.prepare(`
          UPDATE content
          SET curator_status = 'failed',
              error_message = ?,
              updated_at = datetime('now')
          WHERE id = ?
        `).run(errorMsg, id);
        res.status(500).json({ error: errorMsg });
      }
      return;
    }

    res.status(400).json({ error: "Invalid stage specified" });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[API] Failed to rerun stage: ${message}`);
    res.status(500).json({ error: message });
  }
});

/**
 * POST /api/library/stop-item
 * Gracefully stops processing or cancels a queued content item.
 */
libraryRouter.post("/stop-item", (req: Request, res: Response) => {
  try {
    const { contentId } = req.body || {};
    const id = Number(contentId);
    if (!id || id <= 0) {
      res.status(400).json({ error: "Invalid content ID" });
      return;
    }

    const existing = db.prepare("SELECT * FROM content WHERE id = ?").get(id) as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({ error: "Content item not found" });
      return;
    }

    const hasAnalysis = Boolean(existing.analysis_json);
    const targetStatus = hasAnalysis ? "completed" : "failed";
    const targetReaderStatus = hasAnalysis ? "completed" : "failed";

    db.prepare(`
      UPDATE content
      SET status = @targetStatus,
          scout_status = CASE WHEN scout_status IN ('pending', 'processing') THEN @targetStatus ELSE scout_status END,
          reader_status = CASE WHEN reader_status IN ('pending', 'processing') THEN @targetReaderStatus ELSE reader_status END,
          organiser_status = CASE WHEN organiser_status IN ('pending', 'processing') THEN @targetStatus ELSE organiser_status END,
          curator_status = CASE WHEN curator_status IN ('pending', 'processing') THEN @targetStatus ELSE curator_status END,
          error_message = @errMsg,
          updated_at = datetime('now')
      WHERE id = @id
    `).run({
      id,
      targetStatus,
      targetReaderStatus,
      errMsg: hasAnalysis ? null : "Processing stopped by user",
    });

    console.log(`[API] Gracefully stopped content #${id} (reverted to ${targetStatus})`);
    res.json({ success: true, id, status: targetStatus });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    res.status(500).json({ error: message });
  }
});

/**
 * POST /api/library/stop-all
 * Gracefully clears all queued and pending processing items.
 */
libraryRouter.post("/stop-all", (_req: Request, res: Response) => {
  try {
    const result = db.prepare(`
      UPDATE content
      SET status = CASE WHEN analysis_json IS NOT NULL THEN 'completed' ELSE 'failed' END,
          scout_status = CASE WHEN scout_status IN ('pending', 'processing') THEN (CASE WHEN analysis_json IS NOT NULL THEN 'passed' ELSE 'failed' END) ELSE scout_status END,
          reader_status = CASE WHEN analysis_json IS NOT NULL THEN 'completed' ELSE 'failed' END,
          organiser_status = CASE WHEN organiser_status IN ('pending', 'processing') THEN (CASE WHEN analysis_json IS NOT NULL THEN 'completed' ELSE 'failed' END) ELSE organiser_status END,
          curator_status = CASE WHEN curator_status IN ('pending', 'processing') THEN (CASE WHEN analysis_json IS NOT NULL THEN 'completed' ELSE 'failed' END) ELSE curator_status END,
          error_message = CASE WHEN analysis_json IS NOT NULL THEN NULL ELSE 'Processing stopped by user' END,
          updated_at = datetime('now')
      WHERE status IN ('pending', 'processing') OR reader_status IN ('pending', 'processing') OR scout_status IN ('pending', 'processing')
    `).run();

    console.log(`[API] Gracefully stopped all queued items (${result.changes} items affected)`);
    res.json({ success: true, stoppedCount: result.changes });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    res.status(500).json({ error: message });
  }
});

/**
 * POST /api/library/process-all
 * Master command to process everything and bring the entire library up to date.
 */
libraryRouter.post("/process-all", async (req: Request, res: Response) => {
  try {
    const { forceAll = false } = req.body || {};
    const { getActivePromptVersions } = require("../../agent/prompt_versioning");
    const versions = getActivePromptVersions();

    let readerReset;
    if (forceAll) {
      readerReset = db.prepare(`
        UPDATE content
        SET status = 'pending',
            reader_status = 'pending',
            updated_at = datetime('now')
      `).run();
      db.prepare(`UPDATE content SET story_id = NULL, organiser_version = NULL, organiser_status = 'pending'`).run();
      db.prepare(`DELETE FROM stories`).run();
    } else {
      readerReset = db.prepare(`
        UPDATE content
        SET status = 'pending',
            reader_status = 'pending',
            updated_at = datetime('now')
        WHERE reader_version != ? OR reader_version IS NULL OR status = 'failed'
      `).run(versions.reader.version);
    }

    const { clusterAllContent } = require("../../agent/story_clusterer");
    const clusterStats = clusterAllContent();

    const { curateTaxonomy } = require("../../agent/taxonomy_curator");
    const curatorStats = curateTaxonomy();

    setTimeout(async () => {
      try {
        const { pollPendingContentOnce } = require("../../agent");
        await pollPendingContentOnce();
      } catch {}
    }, 100);

    res.json({
      success: true,
      readerOutdatedQueued: readerReset.changes,
      clusterStats,
      curatorStats,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    res.status(500).json({ error: message });
  }
});

/**
 * GET /api/library/vectors-status
 * Returns live sqlite-vec index progress for UI polling.
 */
libraryRouter.get("/vectors-status", (_req: Request, res: Response) => {
  try {
    let vectorsCount = 0;
    try {
      vectorsCount = Number(
        (db.prepare("SELECT COUNT(*) as count FROM content_embeddings").get() as { count: number }).count
      );
    } catch {
      vectorsCount = 0;
    }
    const eligibleRow = db.prepare(`
      SELECT COUNT(*) as count
      FROM content
      WHERE status != 'triage_discarded'
        AND (source_id IS NULL OR source_id NOT IN (SELECT id FROM sources WHERE type = 'system'))
    `).get() as { count: number };
    const pendingRow = db.prepare(`
      SELECT COUNT(*) as count
      FROM content
      WHERE status IN ('pending', 'processing')
        AND (source_id IS NULL OR source_id NOT IN (SELECT id FROM sources WHERE type = 'system'))
    `).get() as { count: number };

    res.json({
      vectorsCount,
      totalEligible: Number(eligibleRow?.count ?? 0),
      pendingCount: Number(pendingRow?.count ?? 0),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    res.status(500).json({ error: message });
  }
});

/**
 * POST /api/library/rebuild-vectors
 * Wipes the sqlite-vec index and re-queues library items so all vectors are rebuilt in the new embedding space.
 */
libraryRouter.post("/rebuild-vectors", (_req: Request, res: Response) => {
  try {
    let wipedVectors = 0;
    try {
      const before = db.prepare("SELECT COUNT(*) as count FROM content_embeddings").get() as { count: number };
      wipedVectors = Number(before?.count ?? 0);
      db.prepare("DELETE FROM content_embeddings").run();
    } catch {
      wipedVectors = 0;
    }

    const result = db.prepare(`
      UPDATE content
      SET status = 'pending',
          reader_status = 'pending',
          updated_at = datetime('now')
      WHERE status != 'triage_discarded'
        AND (source_id IS NULL OR source_id NOT IN (SELECT id FROM sources WHERE type = 'system'))
    `).run();

    setTimeout(async () => {
      try {
        const { pollPendingContentOnce } = require("../../agent");
        await pollPendingContentOnce();
      } catch {}
    }, 100);

    res.json({
      success: true,
      wipedVectors,
      queuedCount: result.changes,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    res.status(500).json({ error: message });
  }
});

