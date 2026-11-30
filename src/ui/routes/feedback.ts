import type Database from "better-sqlite3";
import { Router, Request, Response } from "express";
import { z } from "zod";
import { db as defaultDb } from "../../db";
import { MAX_FEEDBACK_IMAGES } from "../../utils/feedbackMarkdown";
import {
  DEFAULT_FEEDBACK_IMAGES_DIR,
  createFeedbackItem,
  deleteFeedbackItem,
  getFeedbackCounts,
  getFeedbackImagePath,
  getFeedbackItem,
  listFeedbackItems,
  reopenFeedbackItem,
  resolveFeedbackItem,
} from "../../utils/feedbackStore";
import { syncFeedbackSystemSource } from "../../utils/systemSources";

const TaggedElementSchema = z.object({
  selector: z.string().trim().min(1).max(300),
  tag: z.string().trim().min(1).max(40),
  label: z.string().trim().max(200).optional(),
  textSnippet: z.string().trim().max(200).optional(),
  landmark: z.string().trim().max(120).optional(),
  rect: z
    .object({
      x: z.number(),
      y: z.number(),
      width: z.number(),
      height: z.number(),
    })
    .optional(),
});

const FeedbackSubmissionSchema = z.object({
  category: z.enum(["suggestion", "bug", "ui", "ux"]).default("suggestion"),
  comment: z.string().trim().max(10_000).default(""),
  pageContext: z
    .object({
      view: z.string().trim().max(120).default("unknown"),
      route: z.string().trim().max(500).default("/"),
      breadcrumb: z.string().trim().max(200).optional(),
      viewport: z.string().trim().max(40).optional(),
      theme: z.string().trim().max(20).optional(),
    })
    .default({ view: "unknown", route: "/" }),
  taggedElements: z.array(TaggedElementSchema).max(10).default([]),
  images: z
    .array(
      z.object({
        name: z.string().trim().max(120).default("screenshot.png"),
        dataUrl: z.string().min(1),
      })
    )
    .max(MAX_FEEDBACK_IMAGES)
    .default([]),
});

const FeedbackQuerySchema = z.object({
  status: z.enum(["open", "resolved", "all"]).default("open"),
  limit: z.coerce.number().int().positive().max(500).optional(),
});

const FeedbackPatchSchema = z.object({
  status: z.enum(["open", "resolved"]),
  resolution: z.string().trim().max(10_000).optional(),
});

/**
 * Creates the Express router that persists UI feedback and screenshots in SQLite.
 */
export function createFeedbackRouter(options?: {
  db?: Database.Database;
  imagesDir?: string;
}): Router {
  const router = Router();
  const targetDb = options?.db ?? defaultDb;
  const imagesDir = options?.imagesDir ?? DEFAULT_FEEDBACK_IMAGES_DIR;

  const syncIfPermitted = () => {
    if (!options?.db && process.env.NODE_ENV === "test") {
      return;
    }
    try {
      syncFeedbackSystemSource({ force: true, db: targetDb });
    } catch {
      // Non-fatal: system feedback sync failure must not block API writes
    }
  };

  router.get("/", (req: Request, res: Response) => {
    try {
      const parsedQuery = FeedbackQuerySchema.safeParse({
        status: req.query.status,
        limit: req.query.limit,
      });
      if (!parsedQuery.success) {
        res.status(400).json({
          error: parsedQuery.error.errors.map((e) => e.message).join(", "),
        });
        return;
      }

      const counts = getFeedbackCounts(targetDb);
      const items = listFeedbackItems({
        db: targetDb,
        imagesDir,
        status: parsedQuery.data.status,
        limit: parsedQuery.data.limit,
        order: "asc",
      });

      res.json({
        exists: true,
        storage: "sqlite",
        openCount: counts.openCount,
        resolvedCount: counts.resolvedCount,
        totalCount: counts.totalCount,
        items,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      res.status(500).json({ error: message });
    }
  });

  // Register screenshot route before /:id so Express never matches "images" as an ID.
  router.get("/images/:filename", (req: Request, res: Response) => {
    try {
      const filename = String(req.params.filename || "");
      const resolved = getFeedbackImagePath(filename, imagesDir);
      if (!resolved.valid) {
        res.status(400).json({ error: "Invalid image filename" });
        return;
      }
      if (!resolved.filePath) {
        res.status(404).json({ error: "Feedback image not found" });
        return;
      }
      res.sendFile(resolved.filePath);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      res.status(500).json({ error: message });
    }
  });

  router.get("/:id", (req: Request, res: Response) => {
    try {
      const id = String(req.params.id || "").trim();
      const item = getFeedbackItem(id, { db: targetDb, imagesDir });
      if (!item) {
        res.status(404).json({ error: `Feedback item ${id} not found` });
        return;
      }
      res.json({ item });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      res.status(500).json({ error: message });
    }
  });

  router.post("/", (req: Request, res: Response) => {
    try {
      const parsed = FeedbackSubmissionSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.errors.map((e) => e.message).join(", "),
        });
        return;
      }

      const data = parsed.data;
      if (!data.comment && data.images.length === 0) {
        res.status(400).json({
          error: "Provide a comment or attach at least one screenshot.",
        });
        return;
      }

      let item;
      try {
        item = createFeedbackItem(data, { db: targetDb, imagesDir });
      } catch (validationErr) {
        const msg =
          validationErr instanceof Error ? validationErr.message : String(validationErr);
        res.status(400).json({ error: msg });
        return;
      }

      syncIfPermitted();
      const counts = getFeedbackCounts(targetDb);

      res.status(201).json({
        success: true,
        id: item.id,
        storage: "sqlite",
        savedImages: item.images,
        openCount: counts.openCount,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      res.status(500).json({ error: message });
    }
  });

  router.patch("/:id", (req: Request, res: Response) => {
    try {
      const id = String(req.params.id || "").trim();
      const parsed = FeedbackPatchSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.errors.map((e) => e.message).join(", "),
        });
        return;
      }

      const { status, resolution } = parsed.data;
      if (status === "resolved" && (!resolution || !resolution.trim())) {
        res.status(400).json({
          error: "Provide a non-empty resolution summary when resolving feedback.",
        });
        return;
      }

      const updated =
        status === "resolved"
          ? resolveFeedbackItem(id, resolution!, { db: targetDb, imagesDir })
          : reopenFeedbackItem(id, { db: targetDb, imagesDir });

      if (!updated) {
        res.status(404).json({ error: `Feedback item ${id} not found` });
        return;
      }

      syncIfPermitted();
      const counts = getFeedbackCounts(targetDb);

      res.json({
        success: true,
        item: updated,
        openCount: counts.openCount,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      res.status(500).json({ error: message });
    }
  });

  router.delete("/:id", (req: Request, res: Response) => {
    try {
      const id = String(req.params.id || "").trim();
      const deleted = deleteFeedbackItem(id, { db: targetDb, imagesDir });
      if (!deleted) {
        res.status(404).json({ error: `Feedback item ${id} not found` });
        return;
      }

      syncIfPermitted();
      const counts = getFeedbackCounts(targetDb);

      res.json({
        success: true,
        id,
        openCount: counts.openCount,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      res.status(500).json({ error: message });
    }
  });

  return router;
}

export const feedbackRouter = createFeedbackRouter();
