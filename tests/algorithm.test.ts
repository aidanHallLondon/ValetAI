import { describe, it, expect } from "vitest";
import {
  normalizeTokenKey,
  normalizeTagKey,
  weightToSourceMultiplier,
  weightToTopicMultiplier,
  calculateArticleEffectiveScore,
  filterCleanEntities,
  extractArticleTags,
  canonicalizeTokenKey,
  migrateLegacyPreferenceKeys,
  recordVectorVote,
  DEFAULT_ALGORITHM_PREFERENCES,
  type AlgorithmPreferences,
} from "../src/ui/utils/algorithm";
import type { HydratedContentRecord } from "../src/db/schema";

describe("Algorithm Normalization & Weights", () => {
  it("normalizes token keys by trimming and lowercasing", () => {
    expect(normalizeTokenKey("  Artificial Intelligence  ")).toBe("artificial intelligence");
    expect(normalizeTagKey("TECH")).toBe("tech");
  });

  it("converts positive weights into multiplier boosts", () => {
    expect(weightToSourceMultiplier(0)).toBe(1.0);
    expect(weightToSourceMultiplier(1)).toBe(1.3);
    expect(weightToSourceMultiplier(2)).toBe(1.8);
    expect(weightToSourceMultiplier(3)).toBe(2.5);
  });

  it("converts negative weights into demotions", () => {
    expect(weightToSourceMultiplier(-1)).toBe(0.7);
    expect(weightToSourceMultiplier(-2)).toBe(0.4);
    expect(weightToSourceMultiplier(-3)).toBe(0.1);
  });

  it("caps source multipliers above +3 and applies strong topic suppression", () => {
    expect(weightToSourceMultiplier(9)).toBeLessThanOrEqual(2.8);
    expect(weightToTopicMultiplier(-3)).toBe(0.05);
    expect(weightToTopicMultiplier(3)).toBe(2.1);
    expect(canonicalizeTokenKey("Football & Soccer")).toBe("football");
  });
});

describe("Article Scoring & Ranking", () => {
  const baseItem: HydratedContentRecord = {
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
    status: "completed",
    scout_status: "passed",
    reader_status: "completed",
    organiser_status: "completed",
    curator_status: "completed",
    is_read: 0,
    story_id: null,
    story_title: null,
    story_summary: null,
    story_count: 0,
    analysis_json: JSON.stringify({
      title: "AI Breakthrough Announced",
      summary: "Significant advancement in neural networks.",
      category: "technology",
      sentiment: "positive",
      keyEntities: ["OpenAI", "Robotics"],
      actionItems: [],
      relevanceScore: 80,
    }),
    analysis: {
      title: "AI Breakthrough Announced",
      summary: "Significant advancement in neural networks.",
      category: "technology",
      sentiment: "positive",
      keyEntities: ["OpenAI", "Robotics"],
      actionItems: [],
      relevanceScore: 80,
    },
    tags: [
      { id: 1, content_id: 1, tag_name: "technology", tag_type: "category" },
      { id: 2, content_id: 1, tag_name: "OpenAI", tag_type: "entity" },
      { id: 3, content_id: 1, tag_name: "Robotics", tag_type: "entity" },
    ],
  };

  it("calculates default score based on AI relevance score", () => {
    const result = calculateArticleEffectiveScore(baseItem, DEFAULT_ALGORITHM_PREFERENCES);
    expect(result.isMuted).toBe(false);
    expect(result.effectiveScore).toBeGreaterThan(0);
    expect(result.aiScore).toBe(80);
  });

  it("returns zero and marks isMuted when tag is muted", () => {
    const mutedPrefs: AlgorithmPreferences = {
      ...DEFAULT_ALGORITHM_PREFERENCES,
      tokenMuted: {
        robotics: true,
      },
    };

    const result = calculateArticleEffectiveScore(baseItem, mutedPrefs);
    expect(result.isMuted).toBe(true);
    expect(result.effectiveScore).toBe(0);
    expect(result.rankScore).toBe(0);
  });

  it("boosts score when source has positive weight", () => {
    const boostedSourcePrefs: AlgorithmPreferences = {
      ...DEFAULT_ALGORITHM_PREFERENCES,
      tokenWeights: {
        techcrunch: 2,
      },
    };

    const normal = calculateArticleEffectiveScore(baseItem, DEFAULT_ALGORITHM_PREFERENCES);
    const boosted = calculateArticleEffectiveScore(baseItem, boostedSourcePrefs);
    expect(boosted.effectiveScore).toBeGreaterThan(normal.effectiveScore);
  });

  it("demotes score when source has negative weight", () => {
    const demotedSourcePrefs: AlgorithmPreferences = {
      ...DEFAULT_ALGORITHM_PREFERENCES,
      tokenWeights: {
        techcrunch: -2,
      },
    };

    const normal = calculateArticleEffectiveScore(baseItem, DEFAULT_ALGORITHM_PREFERENCES);
    const demoted = calculateArticleEffectiveScore(baseItem, demotedSourcePrefs);
    expect(demoted.effectiveScore).toBeLessThan(normal.effectiveScore);
  });

  it("filters junk stopwords, pure numbers, source duplicates, and overly long entities", () => {
    const cleaned = filterCleanEntities(
      [
        "and",
        "the",
        "12345",
        "TechCrunch",
        "techcrunch news",
        "  'OpenAI'  ",
        "openai",
        "This Is Way Too Many Words Here",
        "Anthropic",
        "a",
      ],
      "TechCrunch"
    );
    expect(cleaned).toEqual(["OpenAI", "Anthropic"]);
  });

  it("includes extraCategoryLabels when extracting normalized article tags", () => {
    const tags = extractArticleTags(baseItem, ["AI & Robotics", "  Technology "]);
    expect(tags).toContain("ai & robotics");
    expect(tags).toContain("technology");
    expect(tags).toContain("techcrunch");
    expect(tags).toContain("openai");
  });

  it("applies positive and negative tasteScore and categoryLabels weights in ranking", () => {
    const baseline = calculateArticleEffectiveScore(baseItem, DEFAULT_ALGORITHM_PREFERENCES);
    const liked = calculateArticleEffectiveScore(baseItem, DEFAULT_ALGORITHM_PREFERENCES, {
      tasteScore: 0.75,
    });
    const disliked = calculateArticleEffectiveScore(baseItem, DEFAULT_ALGORITHM_PREFERENCES, {
      tasteScore: -0.75,
    });
    expect(liked.effectiveScore).toBeGreaterThan(baseline.effectiveScore);
    expect(disliked.effectiveScore).toBeLessThan(baseline.effectiveScore);

    const categoryBoostPrefs: AlgorithmPreferences = {
      ...DEFAULT_ALGORITHM_PREFERENCES,
      tokenWeights: {
        geopolitics: 2,
      },
    };
    const categoryBoosted = calculateArticleEffectiveScore(baseItem, categoryBoostPrefs, {
      categoryLabels: ["Geopolitics"],
    });
    expect(categoryBoosted.effectiveScore).toBeGreaterThan(baseline.effectiveScore);
  });

  it("prevents high source boosts from outranking suppressed -3 sport topics", () => {
    const sportItem: HydratedContentRecord = {
      ...baseItem,
      id: 901,
      source_name: "BBC News",
      analysis: {
        title: "Helm signs new Middlesex contract",
        summary: "Cricket contract news.",
        category: "general",
        sentiment: "neutral",
        keyEntities: ["Helm", "Middlesex"],
        actionItems: [],
        relevanceScore: 70,
      },
    };
    const techItem: HydratedContentRecord = {
      ...baseItem,
      id: 902,
      source_name: "Independent Tech Blog",
      analysis: {
        title: "New Compiler Optimizations",
        summary: "Systems programming benchmarks.",
        category: "technology",
        sentiment: "neutral",
        keyEntities: ["LLVM"],
        actionItems: [],
        relevanceScore: 70,
      },
    };

    const prefs: AlgorithmPreferences = {
      ...DEFAULT_ALGORITHM_PREFERENCES,
      tokenWeights: {
        "bbc news": 9,
        sport: -3,
        cricket: -3,
      },
    };

    const sportScore = calculateArticleEffectiveScore(sportItem, prefs, {
      categoryLabels: ["Sport", "Cricket"],
      categoryPaths: [["Sport", "Cricket"]],
    });
    const techScore = calculateArticleEffectiveScore(techItem, prefs, {
      categoryLabels: ["Science & Tech", "Software & Cloud"],
      categoryPaths: [["Science & Tech", "Software & Cloud"]],
    });

    expect(sportScore.rankScore).toBeLessThan(techScore.rankScore * 0.1);
    expect(sportScore.vectorMultiplier).toBeLessThanOrEqual(0.05);
  });

  it("supports legacy category aliases and migrates legacy preference keys", () => {
    const prefsWithLegacy: AlgorithmPreferences = {
      ...DEFAULT_ALGORITHM_PREFERENCES,
      tokenWeights: {
        "football & soccer": -3,
        "tennis, golf & athletics": -3,
        "science & technology": 2,
      },
      votedVectors: {
        "football & soccer": {
          id: "football & soccer",
          tags: ["football & soccer"],
          weight: -3,
          updatedAt: 1,
        },
      },
    };

    const footballScore = calculateArticleEffectiveScore(baseItem, prefsWithLegacy, {
      categoryLabels: ["Sport", "Football"],
      categoryPaths: [["Sport", "Football"]],
    });
    const neutralScore = calculateArticleEffectiveScore(baseItem, DEFAULT_ALGORITHM_PREFERENCES, {
      categoryLabels: ["Sport", "Football"],
      categoryPaths: [["Sport", "Football"]],
    });
    expect(footballScore.rankScore).toBeLessThan(neutralScore.rankScore * 0.2);

    const migrated = migrateLegacyPreferenceKeys(prefsWithLegacy);
    expect(migrated.tokenWeights.football).toBe(-3);
    expect(migrated.tokenWeights["tennis & golf"]).toBe(-3);
    expect(migrated.tokenWeights["science & tech"]).toBe(2);
    expect(migrated.votedVectors?.football?.tags).toEqual(["football"]);
  });

  it("rescues a muted parent only via its boosted child subtopic, never via siblings or sources", () => {
    const prefs: AlgorithmPreferences = {
      ...DEFAULT_ALGORITHM_PREFERENCES,
      tokenMuted: { sport: true },
      tokenWeights: {
        sport: -3,
        motorsport: 1,
        "london news": 2,
        "bbc news": 9,
      },
    };

    const f1Score = calculateArticleEffectiveScore(
      { ...baseItem, source_name: "BBC News" },
      prefs,
      {
        categoryLabels: ["Sport", "Motorsport"],
        categoryPaths: [["Sport", "Motorsport"]],
      }
    );
    expect(f1Score.isMuted).toBe(false);
    expect(f1Score.rankScore).toBeGreaterThan(0);

    const footballLondonScore = calculateArticleEffectiveScore(
      { ...baseItem, source_name: "BBC News" },
      prefs,
      {
        categoryLabels: ["Sport", "Football", "Local", "London News"],
        categoryPaths: [
          ["Sport", "Football"],
          ["Local", "London News"],
        ],
      }
    );
    expect(footballLondonScore.isMuted).toBe(true);
    expect(footballLondonScore.rankScore).toBe(0);
  });

  it("omits placeholder general category when rich categoryLabels exist and avoids cross-topic vector bleed", () => {
    const bbcGeneralItem: HydratedContentRecord = {
      ...baseItem,
      source_name: "BBC News",
      analysis: {
        title: "Match Report",
        summary: "Football match",
        category: "general",
        sentiment: "neutral",
        keyEntities: ["Arsenal"],
        actionItems: [],
        relevanceScore: 70,
      },
    };
    const tags = extractArticleTags(bbcGeneralItem, ["Sport", "Football"]);
    expect(tags).not.toContain("general");
    expect(tags).toContain("sport");
    expect(tags).toContain("football");

    const { nextPrefs } = recordVectorVote(
      DEFAULT_ALGORITHM_PREFERENCES,
      ["bbc news", "general", "cricket"],
      "down",
      10
    );
    const techOnBbcScore = calculateArticleEffectiveScore(
      {
        ...bbcGeneralItem,
        id: 999,
        analysis: {
          title: "UK Semiconductor Research",
          summary: "New chip lab opens.",
          category: "general",
          sentiment: "neutral",
          keyEntities: ["ARM"],
          actionItems: [],
          relevanceScore: 70,
        },
      },
      nextPrefs,
      {
        categoryLabels: ["Science & Tech", "Hardware"],
        categoryPaths: [["Science & Tech", "Hardware"]],
      }
    );
    expect(techOnBbcScore.vectorMultiplier).toBe(1);
  });
});

