import { describe, it, expect } from "vitest";
import type { HydratedContentRecord } from "../src/db/schema";
import {
  classifyAppStatusItem,
  getFeedStatusPriority,
} from "../src/ui/utils/statusAlertPriority";

function makeRecord(overrides: Partial<HydratedContentRecord>): HydratedContentRecord {
  return {
    id: 1,
    source_id: 1,
    source_url: "https://example.com/feed.xml",
    raw_text: "Sample headline\n\nSample body",
    status: "completed",
    analysis_json: null,
    error_message: null,
    created_at: "2026-11-29 12:00:00",
    updated_at: "2026-11-29 12:00:00",
    is_read: false,
    analysis: {
      title: "Sample article",
      summary: "Normal article summary.",
      category: "technology",
      sentiment: "neutral",
      keyEntities: ["AI"],
      actionItems: [],
      relevanceScore: 75,
    },
    ...overrides,
  };
}

describe("App Status Feed Priority & Alert Classification", () => {
  it("prioritizes App Status errors (3) and warnings/paused (2) above regular articles (0) and general status info (-1)", () => {
    const errorAlert = makeRecord({
      id: 10,
      source_name: "App Status",
      source_url: "valet://system/status",
      canonical_url: "valet://system/status/ai",
      image_url: "/api/system/status-card-image/error",
      analysis: {
        title: "[Error] AI server unreachable",
        summary: "Cannot reach http://localhost:1234/v1",
        category: "system-status",
        sentiment: "critical",
        keyEntities: ["App Status", "AI"],
        actionItems: [],
        relevanceScore: 99,
      },
    });

    const pausedAlert = makeRecord({
      id: 11,
      source_name: "App Status",
      source_url: "valet://system/status",
      canonical_url: "valet://system/status/paused",
      image_url: "/api/system/status-card-image/paused",
      analysis: {
        title: "Warning: Background processing is paused",
        summary: "Suspended until resumed.",
        category: "system-status",
        sentiment: "negative",
        keyEntities: ["App Status", "Paused"],
        actionItems: [],
        relevanceScore: 95,
      },
    });

    const regularArticle = makeRecord({
      id: 12,
      source_name: "Ars Technica",
      is_followed: true,
    });

    const nominalInfo = makeRecord({
      id: 13,
      source_name: "App Status",
      source_url: "valet://system/status",
      canonical_url: "valet://system/status/nominal",
      image_url: "/api/system/status-card-image/healthy",
      analysis: {
        title: "System Status: All engines nominal",
        summary: "Operating normally.",
        category: "system-status",
        sentiment: "positive",
        keyEntities: ["App Status", "System"],
        actionItems: [],
        relevanceScore: 25,
      },
    });

    const feedbackItem = makeRecord({
      id: 14,
      source_name: "Valet Feedback",
      source_url: "valet://system/feedback",
      canonical_url: "valet://system/feedback/fb-1",
    });

    expect(classifyAppStatusItem(errorAlert)).toMatchObject({
      kind: "error",
      priority: 3,
      targetTab: "ai-models",
    });
    expect(classifyAppStatusItem(pausedAlert)).toMatchObject({
      kind: "warning",
      priority: 2,
      isPaused: true,
      targetTab: "status",
    });
    expect(classifyAppStatusItem(nominalInfo)).toMatchObject({
      kind: "info",
      priority: -1,
    });
    expect(classifyAppStatusItem(regularArticle)).toBeNull();
    expect(classifyAppStatusItem(feedbackItem)).toBeNull();

    const sorted = [nominalInfo, regularArticle, pausedAlert, errorAlert].sort(
      (a, b) => getFeedStatusPriority(b) - getFeedStatusPriority(a)
    );
    expect(sorted.map((i) => i.id)).toEqual([10, 11, 12, 13]);
  });
});
