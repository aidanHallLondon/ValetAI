import { Router, Request, Response } from "express";
import { z } from "zod";
import {
  getClassifierState,
  startClassifierRun,
  pauseClassifierRun,
  resumeClassifierRun,
  stopClassifierRun,
  resetClassifierRun,
  rescoreSoftAssignments,
} from "../../agent/hierarchical_classifier";

export const classifierRouter = Router();

const StartParamsSchema = z
  .object({
    maxDepth: z.number().int().min(1).max(4).optional(),
    branchFactor: z.number().int().min(2).max(12).optional(),
    minClusterSize: z.number().int().min(3).max(100).optional(),
    softAssignment: z.boolean().optional(),
    softThreshold: z.number().min(0.1).max(0.95).optional(),
    maxPathsPerArticle: z.number().int().min(1).max(6).optional(),
    labelingMode: z.enum(["llm", "entity"]).optional(),
    includeOnlyCompleted: z.boolean().optional(),
    enableSourceTagging: z.boolean().optional(),
  })
  .optional();

const RescoreSchema = z.object({
  softThreshold: z.number().min(0.1).max(0.95),
  maxPathsPerArticle: z.number().int().min(1).max(6).optional(),
  softAssignment: z.boolean().optional(),
});

function sendError(res: Response, error: unknown): void {
  const message = error instanceof Error ? error.message : String(error);
  res.status(500).json({ error: message });
}

classifierRouter.get("/state", (_req: Request, res: Response) => {
  try {
    res.json(getClassifierState());
  } catch (error) {
    sendError(res, error);
  }
});

classifierRouter.post("/start", (req: Request, res: Response) => {
  try {
    const parsed = StartParamsSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.message });
      return;
    }
    const result = startClassifierRun(parsed.data);
    res.status(202).json(result);
  } catch (error) {
    sendError(res, error);
  }
});

classifierRouter.post("/pause", (_req: Request, res: Response) => {
  try {
    res.json(pauseClassifierRun());
  } catch (error) {
    sendError(res, error);
  }
});

classifierRouter.post("/resume", (_req: Request, res: Response) => {
  try {
    res.json(resumeClassifierRun());
  } catch (error) {
    sendError(res, error);
  }
});

classifierRouter.post("/stop", (_req: Request, res: Response) => {
  try {
    res.json(stopClassifierRun());
  } catch (error) {
    sendError(res, error);
  }
});

classifierRouter.post("/reset", (_req: Request, res: Response) => {
  try {
    res.json(resetClassifierRun());
  } catch (error) {
    sendError(res, error);
  }
});

classifierRouter.post("/rescore", (req: Request, res: Response) => {
  try {
    const parsed = RescoreSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.message });
      return;
    }
    const result = rescoreSoftAssignments(
      parsed.data.softThreshold,
      parsed.data.maxPathsPerArticle,
      parsed.data.softAssignment
    );
    res.json(result);
  } catch (error) {
    sendError(res, error);
  }
});
