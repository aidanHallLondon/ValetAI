import { describe, it, expect } from "vitest";
import {
  DEFAULT_PREFERENCES_V2,
  canonicalizeTokenKey,
  computeMuteExpiresAt,
  isPreferencesV2,
  isRuleActive,
  migratePreferencesToV2,
  moveRuleInGroup,
  normalizeTokenKey,
  removeRule,
  reorderRulesInGroup,
  upsertRule,
  type PreferencesV2,
} from "../src/utils/preferences";
import {
  calculateArticleEffectiveScore,
  extractArticleTags,
  extractTypedArticleTokens,
  filterCleanEntities,
} from "../src/utils/ranking";
import type { HydratedContentRecord } from "../src/db/schema";

const makeBaseItem = (overrides?: Partial<HydratedContentRecord>): HydratedContentRecord => ({
  id: 1,
  source_id: 10,
  source_name: "TechCrunch",
  source_url: "https://techcrunch.com/article-1",
  canonical_url: "https://techcrunch.com/article-1",
  raw_text: "Sample article text about artificial intelligence and robotics breakthroughs.",
  content_hash: "abcd1234abcd1234abcd1234abcd1234abcd1234abcd1234abcd1234abcd1234",
  image_url: null,
  published_at: new Date().toISOString(),
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
  status: "completed",
  is_read: false,
  analysis_json: null,
  error_message: null,
  analysis: {
    title: "AI Breakthrough Announced",
    summary: "Significant advancement in neural networks.",
    category: "technology",
    sentiment: "positive",
    keyEntities: ["OpenAI", "Robotics"],
    actionItems: [],
    relevanceScore: 80,
  },
  ...overrides,
});

describe("Preferences V2 & Migration", () => {
  it("normalizes and canonicalizes legacy category aliases", () => {
    expect(normalizeTokenKey("  Artificial Intelligence  ")).toBe("artificial intelligence");
    expect(canonicalizeTokenKey("Artificial Intelligence")).toBe("ai");
    expect(canonicalizeTokenKey("Football & Soccer")).toBe("football");
  });

  it("migrates V1 weights, mutes, single-tag vectors, and votes into V2 rules while dropping compound rules", () => {
    const legacyV1 = {
      tokenWeights: {
        techcrunch: 3,
        ai: 2,
        politics: -2,
      },
      tokenMuted: {
        celebrity: true,
      },
      tokenSetWeights: {
        "ai+robotics": 2,
      },
      votedVectors: {
        wrexham: { id: "wrexham", tags: ["wrexham"], weight: 1 },
        "techcrunch|ai": { id: "techcrunch|ai", tags: ["techcrunch", "ai"], weight: 2 },
      },
      articleVotes: {
        1: "up",
        2: "down",
      },
    };

    const { preferences, migratedFromV1 } = migratePreferencesToV2(legacyV1, ["TechCrunch"]);
    expect(isPreferencesV2({ version: 2, ...legacyV1 })).toBe(false);
    expect(isPreferencesV2(preferences)).toBe(true);
    expect(migratedFromV1).toBe(true);
    expect(preferences.version).toBe(2);
    expect(preferences.rules["source:techcrunch"]?.action).toBe("more");
    expect(preferences.rules["topic:ai"]?.action).toBe("more");
    expect(preferences.rules["topic:wrexham"]?.action).toBe("more");
    expect(preferences.rules["topic:politics"]?.action).toBe("less");
    expect(preferences.rules["topic:celebrity"]?.action).toBe("block");
    expect(preferences.articleVotes).toEqual({ 1: "up", 2: "down" });
    // Rank ordering preserved: techcrunch (3) -> ai (2) -> wrexham (1)
    expect(preferences.rules["source:techcrunch"].rank).toBeLessThan(
      preferences.rules["topic:ai"].rank
    );
    expect(preferences.rules["topic:ai"].rank).toBeLessThan(
      preferences.rules["topic:wrexham"].rank
    );
  });

  it("supports drag-to-reorder priority and temporary Mute-for durations", () => {
    let prefs: PreferencesV2 = { ...DEFAULT_PREFERENCES_V2 };
    prefs = upsertRule(prefs, { kind: "topic", label: "AI", action: "more" });
    prefs = upsertRule(prefs, { kind: "entity", label: "Wrexham", action: "more" });
    expect(prefs.rules["topic:ai"].rank).toBe(0);
    expect(prefs.rules["entity:wrexham"].rank).toBe(1);

    prefs = moveRuleInGroup(prefs, "entity:wrexham", "up");
    expect(prefs.rules["entity:wrexham"].rank).toBe(0);
    expect(prefs.rules["topic:ai"].rank).toBe(1);

    prefs = reorderRulesInGroup(prefs, "more", ["topic:ai", "entity:wrexham"]);
    expect(prefs.rules["topic:ai"].rank).toBe(0);

    const nowMs = Date.parse("2026-11-30T12:00:00.000Z");
    const expiresAt = computeMuteExpiresAt("24h", nowMs);
    prefs = upsertRule(
      prefs,
      { kind: "topic", label: "Politics", action: "block", expiresAt },
      nowMs
    );
    expect(isRuleActive(prefs.rules["topic:politics"], nowMs + 1000)).toBe(true);
    expect(isRuleActive(prefs.rules["topic:politics"], nowMs + 25 * 3600_000)).toBe(false);

    prefs = removeRule(prefs, "topic:ai");
    expect(prefs.rules["topic:ai"]).toBeUndefined();
  });
});

describe("Article Scoring & Plain-Language Reasons", () => {
  it("calculates baseline score and plain-language reasons without raw formulas", () => {
    const item = makeBaseItem();
    const result = calculateArticleEffectiveScore(item, DEFAULT_PREFERENCES_V2);
    expect(result.isMuted).toBe(false);
    expect(result.effectiveScore).toBeGreaterThan(0);
    expect(result.reasons.length).toBeGreaterThan(0);
    expect(result.reasons.some((r) => r.includes("High editorial importance"))).toBe(true);
  });

  it("blocks articles matching an active block rule and explains why", () => {
    const item = makeBaseItem();
    const prefs = upsertRule(DEFAULT_PREFERENCES_V2, {
      kind: "entity",
      label: "Robotics",
      action: "block",
    });

    const result = calculateArticleEffectiveScore(item, prefs);
    expect(result.isMuted).toBe(true);
    expect(result.rankScore).toBe(0);
    expect(result.reasons[0]).toContain("Blocked by your 'Robotics' rule");
  });

  it("gives higher rankScore to higher-priority rules in More via drag order", () => {
    const itemA = makeBaseItem({
      id: 1,
      analysis: {
        title: "AI News",
        summary: "Summary",
        category: "ai",
        sentiment: "positive",
        keyEntities: [],
        actionItems: [],
        relevanceScore: 70,
      },
    });
    const itemB = makeBaseItem({
      id: 2,
      analysis: {
        title: "Finance News",
        summary: "Summary",
        category: "finance",
        sentiment: "positive",
        keyEntities: [],
        actionItems: [],
        relevanceScore: 70,
      },
    });

    let prefs = upsertRule(DEFAULT_PREFERENCES_V2, {
      kind: "topic",
      label: "AI",
      action: "more",
    });
    prefs = upsertRule(prefs, {
      kind: "topic",
      label: "Finance",
      action: "more",
    });

    const scoreA = calculateArticleEffectiveScore(itemA, prefs);
    const scoreB = calculateArticleEffectiveScore(itemB, prefs);
    expect(scoreA.rankScore).toBeGreaterThan(scoreB.rankScore);
    expect(scoreA.reasons).toContain("Matches 'AI' (More)");
  });

  it("rescues a blocked parent topic when a child subtopic has a More rule", () => {
    const sportItem = makeBaseItem({
      id: 3,
      analysis: {
        title: "Wrexham wins",
        summary: "Football match",
        category: "sport",
        sentiment: "positive",
        keyEntities: ["Football"],
        actionItems: [],
        relevanceScore: 60,
      },
    });

    let prefs = upsertRule(DEFAULT_PREFERENCES_V2, {
      kind: "topic",
      label: "Sport",
      action: "block",
    });
    prefs = upsertRule(prefs, {
      kind: "topic",
      label: "Football",
      action: "more",
    });

    const result = calculateArticleEffectiveScore(sportItem, prefs);
    expect(result.isMuted).toBe(false);
    expect(result.rankScore).toBeGreaterThan(0);
  });

  it("extracts typed tokens and filters junk entities", () => {
    const item = makeBaseItem();
    const cleaned = filterCleanEntities(["The", "OpenAI", "TechCrunch", "123"], "TechCrunch");
    expect(cleaned).toEqual(["OpenAI"]);

    const tags = extractArticleTags(item);
    expect(tags).toContain("techcrunch");
    expect(tags).toContain("technology");

    const typed = extractTypedArticleTokens(item);
    expect(typed.some((t) => t.kind === "source" && t.key === "techcrunch")).toBe(true);
    expect(typed.some((t) => t.kind === "topic" && t.key === "technology")).toBe(true);
    expect(typed.some((t) => t.kind === "entity" && t.key === "openai")).toBe(true);
  });
});
