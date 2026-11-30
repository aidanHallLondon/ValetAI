import type { HydratedContentRecord } from "../../db/schema";
import { parseUtcTimestampMs } from "./time";

export type TokenType = "source" | "category" | "entity";

/**
 * Stores token metrics, weight offsets, and mute status.
 */
export interface TokenInfo {
  key: string;
  name: string;
  type: TokenType;
  count: number;
  weight: number; // -3 (suppressed) to +3 (max priority), 0 = neutral
  isMuted: boolean;
}

/**
 * Stores composite weights for pairs of paired tokens.
 */
export interface TokenSetInfo {
  id: string; // e.g. "bbc news+sport"
  tokens: [string, string];
  weight: number; // -3 to +3
  count: number;
}

/**
 * Stores learned user preference weights for tag clusters.
 */
export interface VotedVector {
  id: string; // sorted tag keys joined by "|"
  tags: string[]; // sorted normalized tag keys
  weight: number; // offset: -3 to +3 (0 = neutral)
  label?: string; // human-readable summary of tags
  voteCount?: number;
  updatedAt: number;
}

/**
 * Stores user ranking weights, muted tags, and article votes.
 */
export interface AlgorithmPreferences {
  tokenWeights: Record<string, number>;
  tokenMuted: Record<string, boolean>;
  tokenSetWeights: Record<string, number>;
  articleVotes: Record<number, "up" | "down">;
  votedVectors?: Record<string, VotedVector>;
  // Legacy aliases
  tagTemperatures?: Record<string, number>;
  tagMuted?: Record<string, boolean>;
  comboTemperatures?: Record<string, number>;
  articleRatings?: Record<number, "hot" | "not">;
  boostedTopics?: string[];
  mutedTopics?: string[];
}

export type TagInfo = TokenInfo;
export type TagComboInfo = TokenSetInfo;

export const DEFAULT_ALGORITHM_PREFERENCES: AlgorithmPreferences = {
  tokenWeights: {},
  tokenMuted: {},
  tokenSetWeights: {},
  articleVotes: {},
  votedVectors: {},
};

// Aliases for compatibility
export type TagPreferencesState = AlgorithmPreferences;
export const DEFAULT_PREFERENCES = DEFAULT_ALGORITHM_PREFERENCES;

/**
 * Normalizes a token string for dictionary key lookup.
 */
export function normalizeTokenKey(token: string): string {
  return token.trim().toLowerCase();
}

export const normalizeTagKey = normalizeTokenKey;

/**
 * Legacy category labels mapped to current canonical IPTC labels.
 */
export const LEGACY_TOKEN_ALIASES: Record<string, string> = {
  "football & soccer": "football",
  "tennis, golf & athletics": "tennis & golf",
  "celebrity & royals": "celebrity",
  "music & concerts": "music",
  "science & technology": "science & tech",
  "artificial intelligence": "ai",
  sports: "sport",
};

const CANONICAL_TO_LEGACY: Record<string, string[]> = {};
for (const [legacyKey, canonicalKey] of Object.entries(LEGACY_TOKEN_ALIASES)) {
  if (!CANONICAL_TO_LEGACY[canonicalKey]) {
    CANONICAL_TO_LEGACY[canonicalKey] = [];
  }
  CANONICAL_TO_LEGACY[canonicalKey].push(legacyKey);
}

/**
 * Canonical parent-to-child topic map used when full category paths are absent.
 */
export const IPTC_PARENT_CHILDREN: Record<string, string[]> = {
  sport: [
    "football",
    "rugby",
    "cricket",
    "motorsport",
    "tennis & golf",
    "other sports",
    "f1",
    "formula 1",
  ],
  "science & tech": ["ai", "hardware", "software & cloud", "cybersecurity", "space & science"],
  culture: ["film & tv", "music", "gaming", "celebrity"],
  politics: ["public policy", "elections"],
  economic: ["markets", "retail", "macroeconomy"],
  "crime & law": ["policing", "courts & trials"],
  war: ["armed conflict", "geopolitics"],
  society: ["local life", "education", "obituaries"],
};

/**
 * Maps legacy renamed topic keys to their canonical lowercase keys.
 */
export function canonicalizeTokenKey(token: string): string {
  const norm = normalizeTokenKey(token);
  return LEGACY_TOKEN_ALIASES[norm] ?? norm;
}

function getLookupCandidateKeys(key: string): string[] {
  const norm = normalizeTokenKey(key);
  const canon = canonicalizeTokenKey(norm);
  const candidates = new Set<string>([key, norm, canon]);
  const legacyList = CANONICAL_TO_LEGACY[canon];
  if (legacyList) {
    for (const legacyKey of legacyList) {
      candidates.add(legacyKey);
    }
  }
  return Array.from(candidates);
}

/**
 * Creates an alphabetically sorted composite key for two tokens.
 */
export function createTokenSetKey(tokenA: string, tokenB: string): string {
  const a = normalizeTokenKey(tokenA);
  const b = normalizeTokenKey(tokenB);
  return a < b ? `${a}+${b}` : `${b}+${a}`;
}

export const createComboKey = createTokenSetKey;

/**
 * Semantic human label for a token weight.
 */
export function formatWeightLabel(weight: number, isMuted = false): string {
  if (isMuted) return "Blocked";
  if (weight >= 3) return "Top Priority";
  if (weight === 2) return "High Affinity";
  if (weight === 1) return "Boosted";
  if (weight === 0) return "Neutral";
  if (weight === -1) return "Deprioritized";
  if (weight === -2) return "Low Affinity";
  return "Suppressed";
}

export const formatTemperature = (w: number) => formatWeightLabel(w);
export const getTemperatureLabel = (w: number, muted = false) => formatWeightLabel(w, muted);

/**
 * Returns the current integer weight for a token key.
 */
export function getTokenWeight(prefs: AlgorithmPreferences | undefined, key: string): number {
  if (!prefs) return 0;
  const weights = prefs.tokenWeights || prefs.tagTemperatures || {};
  for (const candidate of getLookupCandidateKeys(key)) {
    if (typeof weights[candidate] === "number") {
      return weights[candidate];
    }
  }
  return 0;
}

/**
 * Checks whether a token key is explicitly blocked or muted.
 */
export function isTokenMuted(prefs: AlgorithmPreferences | undefined, key: string): boolean {
  if (!prefs) return false;
  const muted = prefs.tokenMuted || prefs.tagMuted || {};
  for (const candidate of getLookupCandidateKeys(key)) {
    if (muted[candidate] === true) {
      return true;
    }
  }
  return false;
}

/**
 * Migrates legacy renamed category keys into canonical lowercase keys.
 */
export function migrateLegacyPreferenceKeys(prefs: AlgorithmPreferences): AlgorithmPreferences {
  const migrateNumericRecord = (raw: Record<string, number> | undefined): Record<string, number> => {
    const out: Record<string, number> = {};
    if (!raw) return out;
    // Preserve explicit canonical entries first, then fold legacy keys if canonical is absent.
    for (const [k, v] of Object.entries(raw)) {
      const norm = normalizeTokenKey(k);
      if (LEGACY_TOKEN_ALIASES[norm] === undefined && typeof v === "number") {
        out[norm] = v;
      }
    }
    for (const [k, v] of Object.entries(raw)) {
      const canon = canonicalizeTokenKey(k);
      if (typeof v === "number" && out[canon] === undefined) {
        out[canon] = v;
      }
    }
    return out;
  };

  const migrateBooleanRecord = (raw: Record<string, boolean> | undefined): Record<string, boolean> => {
    const out: Record<string, boolean> = {};
    if (!raw) return out;
    for (const [k, v] of Object.entries(raw)) {
      if (!v) continue;
      const canon = canonicalizeTokenKey(k);
      out[canon] = true;
    }
    return out;
  };

  const nextWeights = migrateNumericRecord(prefs.tokenWeights || prefs.tagTemperatures);
  const nextMuted = migrateBooleanRecord(prefs.tokenMuted || prefs.tagMuted);
  const nextVectors: Record<string, VotedVector> = { ...(prefs.votedVectors || {}) };

  for (const [k, vec] of Object.entries(prefs.votedVectors || {})) {
    if (!vec || !Array.isArray(vec.tags) || vec.tags.length !== 1) continue;
    const normSingle = normalizeTokenKey(vec.tags[0]);
    const canonSingle = canonicalizeTokenKey(normSingle);
    if (canonSingle !== normSingle) {
      if (!nextVectors[canonSingle]) {
        nextVectors[canonSingle] = {
          ...vec,
          id: canonSingle,
          tags: [canonSingle],
        };
      }
      delete nextVectors[k];
    }
  }

  return {
    ...prefs,
    tokenWeights: nextWeights,
    tagTemperatures: nextWeights,
    tokenMuted: nextMuted,
    tagMuted: nextMuted,
    votedVectors: nextVectors,
  };
}

/**
 * Safe accessor for an article's direct user vote.
 */
export function getArticleVote(prefs: AlgorithmPreferences | undefined, id: number): "up" | "down" | null {
  if (!prefs) return null;
  if (prefs.articleVotes && prefs.articleVotes[id]) return prefs.articleVotes[id];
  if (prefs.articleRatings && prefs.articleRatings[id]) {
    return prefs.articleRatings[id] === "hot" ? "up" : "down";
  }
  return null;
}

/**
 * Visual badge display for weight status.
 */
export function getWeightBadgeText(weight: number, isMuted = false): string {
  if (isMuted) return "🚫 Blocked";
  if (weight > 0) return `👍 +${weight}`;
  if (weight < 0) return `👎 ${weight}`;
  return "Neutral";
}

/**
 * CSS styling classification for a weight value.
 */
export function getWeightVisualClass(weight: number, isMuted = false): string {
  if (isMuted) return "weight-muted";
  if (weight >= 2) return "weight-high-boost";
  if (weight === 1) return "weight-mid-boost";
  if (weight === 0) return "weight-neutral";
  if (weight === -1) return "weight-mid-demote";
  return "weight-high-demote";
}

export const getTemperatureThermalClass = getWeightVisualClass;

const JUNK_ENTITY_STOPWORDS = new Set([
  "a", "an", "the", "and", "or", "but", "nor", "for", "yet", "so", "not", "no",
  "if", "then", "else", "when", "where", "while", "why", "how", "what", "which",
  "who", "whom", "whose", "this", "that", "these", "those", "here", "there",
  "i", "you", "he", "she", "it", "we", "they", "me", "him", "her", "us", "them",
  "my", "your", "his", "its", "our", "their", "is", "am", "are", "was", "were",
  "be", "been", "being", "have", "has", "had", "do", "does", "did", "will",
  "would", "could", "should", "can", "may", "might", "must", "shall",
  "in", "on", "at", "to", "from", "by", "with", "about", "against", "between",
  "into", "through", "during", "before", "after", "above", "below", "over",
  "under", "again", "further", "once", "rather", "quite", "very", "too", "just",
  "only", "own", "same", "than", "more", "most", "some", "any", "all", "both",
  "each", "few", "many", "much", "other", "another", "such", "new", "old",
  "first", "last", "says", "said", "told", "also", "still", "even", "now",
  "news", "live", "update", "updates", "watch", "read", "video", "report",
]);

/**
 * Filters out stopword/junk entity tokens and source-name duplicates from keyEntities.
 */
export function filterCleanEntities(
  entities: string[] | undefined,
  sourceName?: string | null
): string[] {
  if (!Array.isArray(entities) || entities.length === 0) return [];
  const srcLower = (sourceName || "").trim().toLowerCase();
  const seen = new Set<string>();
  const cleaned: string[] = [];

  for (const raw of entities) {
    if (typeof raw !== "string") continue;
    const trimmed = raw.trim().replace(/^['"“”‘’]+|['"“”‘’]+$/g, "");
    const lower = trimmed.toLowerCase();
    if (trimmed.length < 2 || trimmed.length > 32 || /^\d+$/.test(trimmed)) continue;
    if (trimmed.split(/\s+/).length > 4) continue;
    if (JUNK_ENTITY_STOPWORDS.has(lower)) continue;
    if (srcLower && (lower === srcLower || srcLower.startsWith(`${lower} `) || lower === `${srcLower} news`)) {
      continue;
    }
    if (seen.has(lower)) continue;
    seen.add(lower);
    cleaned.push(trimmed);
  }
  return cleaned;
}

/**
 * Extracts a normalized, deduplicated list of tags for an article:
 * Source name + Category + Key entities.
 */
export function extractArticleTags(
  item: HydratedContentRecord,
  extraCategoryLabels: string[] = []
): string[] {
  const tags: string[] = [];
  if (item.source_name && item.source_name.trim()) {
    tags.push(normalizeTokenKey(item.source_name));
  }
  const hasRichCategories = extraCategoryLabels.some((cat) => Boolean(cat && cat.trim()));
  if (item.analysis?.category && item.analysis.category.trim()) {
    const analysisCat = normalizeTokenKey(item.analysis.category);
    if (!(hasRichCategories && analysisCat === "general")) {
      tags.push(analysisCat);
    }
  }
  for (const cat of extraCategoryLabels) {
    if (cat && cat.trim()) {
      const norm = normalizeTokenKey(cat);
      if (!tags.includes(norm)) {
        tags.push(norm);
      }
    }
  }
  for (const ent of filterCleanEntities(item.analysis?.keyEntities, item.source_name)) {
    const norm = normalizeTokenKey(ent);
    if (!tags.includes(norm)) {
      tags.push(norm);
    }
  }
  return tags.sort();
}

/**
 * Creates a canonical unique key for a set of tags (joined with "|").
 */
export function createVectorKey(tags: string[]): string {
  const uniqueNormalized = Array.from(new Set(tags.map(normalizeTokenKey))).sort();
  return uniqueNormalized.join("|");
}

/**
 * Computes Cosine Similarity between two sets of tags.
 * Overlap count / sqrt(|A| * |B|)
 */
export function computeTagSimilarity(tagsA: string[], tagsB: string[]): number {
  if (tagsA.length === 0 || tagsB.length === 0) return 0;
  const setB = new Set(tagsB.map(normalizeTokenKey));
  let overlap = 0;
  for (const t of tagsA) {
    if (setB.has(normalizeTokenKey(t))) overlap++;
  }
  if (overlap === 0) return 0;
  return overlap / Math.sqrt(tagsA.length * tagsB.length);
}

/**
 * Records an upvote or downvote for an article's combination of tags as a simple vector.
 * Multiple votes for a vector change its offset; they do not add duplicate vectors.
 */
export function recordVectorVote(
  prefs: AlgorithmPreferences,
  tags: string[],
  direction: "up" | "down",
  articleId?: number
): { nextPrefs: AlgorithmPreferences; newWeight: number; vectorKey: string } {
  const normTags = Array.from(new Set(tags.map(normalizeTokenKey))).sort();
  const vectorKey = normTags.join("|");
  const existingVectors = { ...(prefs.votedVectors || {}) };
  const existing = existingVectors[vectorKey];

  let nextWeight = 0;
  if (!existing || existing.weight === 0) {
    nextWeight = direction === "up" ? 1 : -1;
  } else if (direction === "up") {
    // If currently downvoted, flip directly to +1. If already upvoted, reinforce (+1 to +2 to +3).
    // If clicked again at max +3 or toggling, reset to 0.
    if (existing.weight < 0) {
      nextWeight = 1;
    } else if (existing.weight >= 3) {
      nextWeight = 0; // reset
    } else {
      nextWeight = existing.weight + 1;
    }
  } else {
    // direction === "down"
    if (existing.weight > 0) {
      nextWeight = -1;
    } else if (existing.weight <= -3) {
      nextWeight = 0; // reset
    } else {
      nextWeight = existing.weight - 1;
    }
  }

  if (nextWeight === 0) {
    delete existingVectors[vectorKey];
  } else {
    existingVectors[vectorKey] = {
      id: vectorKey,
      tags: normTags,
      weight: nextWeight,
      label: normTags.join(", "),
      voteCount: (existing?.voteCount || 0) + 1,
      updatedAt: Date.now(),
    };
  }

  const nextArticleVotes = { ...(prefs.articleVotes || {}) };
  if (articleId !== undefined) {
    if (nextWeight === 0) {
      delete nextArticleVotes[articleId];
    } else {
      nextArticleVotes[articleId] = direction;
    }
  }

  const nextPrefs: AlgorithmPreferences = {
    ...prefs,
    votedVectors: existingVectors,
    articleVotes: nextArticleVotes,
    articleRatings: {
      ...(prefs.articleRatings || {}),
      ...(articleId !== undefined
        ? { [articleId]: nextWeight > 0 ? "hot" : nextWeight < 0 ? "not" : undefined }
        : {}),
    } as Record<number, "hot" | "not">,
  };

  return { nextPrefs, newWeight: nextWeight, vectorKey };
}

/**
 * Calculates personal affinity for an article using voted vectors and token weights.
 */
export const DEBUG = true;

/**
 * Stores final calculated article ranking scores and weight adjustments.
 */
export interface ArticleScoreResult {
  rankScore: number;
  effectiveScore: number;
  isMuted: boolean;
  totalAdjustment: number;
  aiScore: number;
  sourceWeight: number;
  sourceBoost: number;
  sourceMultiplier: number;
  vectorMultiplier: number;
  vectorAdjustment: number;
  baseValue: number;
  ageHours: number;
  decayFactor: number;
  matchedTags: Array<{ name: string; delta: number; label: string }>;
  debugTooltip: string;
}

/**
 * Converts integer source weights into scaling multipliers for ranking.
 */
export function weightToSourceMultiplier(weight: number): number {
  switch (weight) {
    case 3:
      return 2.5; // +150% boost
    case 2:
      return 1.8; // +80% boost
    case 1:
      return 1.3; // +30% boost
    case 0:
      return 1.0; // Neutral baseline
    case -1:
      return 0.7; // -30% penalty
    case -2:
      return 0.4; // -60% penalty
    case -3:
      return 0.1; // -90% suppressed
    default:
      if (weight > 3) {
        return Math.min(2.8, Number((2.5 + (weight - 3) * 0.05).toFixed(2)));
      }
      if (weight < -3) return 0.05;
      return 1.0;
  }
}

/**
 * Converts integer topic weights into strong multiplicative factors.
 */
export function weightToTopicMultiplier(weight: number): number {
  if (weight >= 3) return 2.1;
  if (weight === 2) return 1.6;
  if (weight === 1) return 1.25;
  if (weight === 0) return 1.0;
  if (weight === -1) return 0.55;
  if (weight === -2) return 0.25;
  return 0.05;
}

/**
 * Calculates the ranking score using AI relevance, weights, and decay.
 */
export function calculateArticleEffectiveScore(
  item: HydratedContentRecord,
  prefs: AlgorithmPreferences,
  options?: { categoryLabels?: string[]; categoryPaths?: string[][]; tasteScore?: number }
): ArticleScoreResult {
  const tokenSetWeights = prefs.tokenSetWeights || prefs.comboTemperatures || {};
  const votedVectors = prefs.votedVectors || {};

  const analysis = item.analysis;
  const aiScore = Math.max(5, analysis?.relevanceScore ?? 50);

  // Extract all tag keys from this article (including hierarchical classifier categories)
  const allTokenKeys = extractArticleTags(item, options?.categoryLabels || []);
  const sKey = item.source_name ? normalizeTokenKey(item.source_name) : "";
  const normalizedPaths = (options?.categoryPaths || []).map((pathLabels) =>
    pathLabels.map(canonicalizeTokenKey)
  );
  const nonSourceTokenKeys = allTokenKeys.filter((k) => k !== sKey);
  const nonGeneralArticleTags = allTokenKeys.filter((k) => canonicalizeTokenKey(k) !== "general");

  const hasBoostedUnmutedTag = (candidateKey: string): boolean =>
    !isTokenMuted(prefs, candidateKey) && getTokenWeight(prefs, candidateKey) > 0;

  // Rescues a parent topic only when one of its descendant subtopics is boosted.
  const isParentRescuedByBoostedChild = (parentKey: string): boolean => {
    const canonParent = canonicalizeTokenKey(parentKey);
    if (canonParent === sKey) return false;

    for (const pathLabels of normalizedPaths) {
      const parentIdx = pathLabels.indexOf(canonParent);
      if (parentIdx === -1) continue;
      for (let i = parentIdx + 1; i < pathLabels.length; i++) {
        const childCanon = pathLabels[i];
        if (nonSourceTokenKeys.some((k) => canonicalizeTokenKey(k) === childCanon) && hasBoostedUnmutedTag(childCanon)) {
          return true;
        }
      }
    }

    const mappedChildren = IPTC_PARENT_CHILDREN[canonParent];
    if (mappedChildren) {
      for (const key of nonSourceTokenKeys) {
        const canonKey = canonicalizeTokenKey(key);
        if (mappedChildren.includes(canonKey) && hasBoostedUnmutedTag(canonKey)) {
          return true;
        }
      }
    }
    return false;
  };

  // Check if any tag on this article is explicitly blocked/muted (unless rescued by a boosted child).
  const isMuted = allTokenKeys.some(
    (k) => isTokenMuted(prefs, k) && !isParentRescuedByBoostedChild(k)
  );
  if (isMuted) {
    return {
      rankScore: 0,
      effectiveScore: 0,
      isMuted: true,
      totalAdjustment: -100,
      aiScore,
      sourceWeight: 0,
      sourceBoost: 0,
      sourceMultiplier: 0,
      vectorMultiplier: 0,
      vectorAdjustment: 0,
      baseValue: 0,
      ageHours: 0,
      decayFactor: 1,
      matchedTags: [],
      debugTooltip: "Blocked / Muted via Personal Algorithm settings",
    };
  }

  // 1. Source Multiplier
  const sourceWeight = sKey ? getTokenWeight(prefs, sKey) : 0;
  const sourceMultiplier = weightToSourceMultiplier(sourceWeight);

  // 2. Topic, Vector & Compound Concept Multipliers
  const appliedTokens: Array<{ name: string; weight: number }> = [];
  let topicMultiplier = 1.0;
  const seenCanonTopics = new Set<string>();

  for (const key of nonSourceTokenKeys) {
    const canonKey = canonicalizeTokenKey(key);
    if (seenCanonTopics.has(canonKey)) continue;
    seenCanonTopics.add(canonKey);

    let w = getTokenWeight(prefs, key);
    if (w === 0) {
      const vecSingle = votedVectors[key] || votedVectors[canonKey];
      if (vecSingle && vecSingle.tags.length === 1) {
        w = vecSingle.weight;
      }
    }
    if (w === 0) continue;
    if (w < 0 && isParentRescuedByBoostedChild(canonKey)) {
      appliedTokens.push({ name: `${key} (exception active)`, weight: 0 });
      continue;
    }

    topicMultiplier *= weightToTopicMultiplier(w);
    appliedTokens.push({ name: key, weight: w });
  }
  topicMultiplier = Math.max(0.03, Math.min(3.0, topicMultiplier));

  let vectorDelta = 0;

  // Compare against multi-tag voted vectors using Cosine Similarity (ignoring placeholder "general")
  for (const vec of Object.values(votedVectors)) {
    if (!vec || vec.weight === 0 || !vec.tags || vec.tags.length <= 1) continue;
    const filteredVecTags = vec.tags
      .map((t) => normalizeTokenKey(t))
      .filter((t) => canonicalizeTokenKey(t) !== "general");
    if (filteredVecTags.length === 0) continue;

    // Require at least one non-source topic tag to overlap so a source alone never matches unrelated topics.
    const articleNonSourceSet = new Set(nonSourceTokenKeys.map(canonicalizeTokenKey));
    const hasTopicOverlap = filteredVecTags.some(
      (t) => normalizeTokenKey(t) !== sKey && articleNonSourceSet.has(canonicalizeTokenKey(t))
    );
    if (!hasTopicOverlap) continue;

    const sim = computeTagSimilarity(nonGeneralArticleTags, filteredVecTags);
    if (sim > 0.05) {
      const delta = sim * vec.weight * 0.25;
      vectorDelta += delta;
      appliedTokens.push({
        name: vec.label || vec.tags.slice(0, 3).join(" + "),
        weight: vec.weight,
      });
    }
  }

  // Compound pairwise rules
  for (let i = 0; i < allTokenKeys.length; i++) {
    for (let j = i + 1; j < allTokenKeys.length; j++) {
      const setKey = createTokenSetKey(allTokenKeys[i], allTokenKeys[j]);
      if (tokenSetWeights[setKey]) {
        const w = tokenSetWeights[setKey];
        vectorDelta += w * 0.15;
        appliedTokens.push({
          name: `${allTokenKeys[i]} + ${allTokenKeys[j]}`,
          weight: w,
        });
      }
    }
  }

  // Combine direct topic suppression/boost with multi-tag vector delta
  const vectorMultiplier = Number(
    Math.max(0.03, Math.min(3.0, topicMultiplier * Math.max(0.25, 1.0 + vectorDelta))).toFixed(2)
  );

  // Semantic taste multiplier from reads, votes, swipes, and category centroids
  const tasteScore = options?.tasteScore ?? 0;
  const tasteMultiplier = Number(
    Math.max(0.35, Math.min(1.6, 1.0 + tasteScore * 0.6)).toFixed(2)
  );

  // 3. Multiplicative Base Value
  const rawBase = aiScore * sourceMultiplier * vectorMultiplier * tasteMultiplier;
  const baseValue = Number(rawBase.toFixed(1));

  // 4. Time Gravity Decay (Gentle 12-hour half-life curve)
  // Decay = 1 + (AgeInHours / 12)^1.2
  const articleTime = parseUtcTimestampMs(item.published_at || item.created_at);
  const now = Date.now();
  const ageMs = articleTime > 0 ? Math.max(0, now - articleTime) : 0;
  const ageHours = ageMs / (1000 * 60 * 60);
  const decayFactor = Number((1 + Math.pow(ageHours / 12, 1.2)).toFixed(2));
  const rankScore = Number((rawBase / decayFactor).toFixed(2));

  // Clamped affinity score (0-100) for standard visual progress meters
  const clampedScore = Math.max(
    0,
    Math.min(100, Math.round(rawBase / 2.5))
  );

  // Formatted Debug Tooltip
  const debugTooltip = [
    `⚡ Rank Score: ${rankScore.toFixed(2)}`,
    `Formula: (AI × Source × Vectors) / [1 + (AgeHours / 12)^1.2]`,
    `──────────────────────────────────────`,
    `• Multipliers:`,
    `   - AI Relevance: ${aiScore}`,
    `   - Source (${item.source_name || "Unknown"}): ${sourceMultiplier.toFixed(2)}× (Weight: ${sourceWeight >= 0 ? "+" : ""}${sourceWeight})`,
    `   - Concept / Vectors: ${vectorMultiplier.toFixed(2)}× (${vectorMultiplier >= 1 ? "+" : ""}${Math.round((vectorMultiplier - 1) * 100)}%)`,
    ...(tasteScore !== 0
      ? [`   - Semantic Taste: ${tasteMultiplier.toFixed(2)}× (similarity: ${tasteScore >= 0 ? "+" : ""}${tasteScore.toFixed(2)})`]
      : []),
    `• Base Value: ${aiScore} × ${sourceMultiplier.toFixed(2)} × ${vectorMultiplier.toFixed(2)} × ${tasteMultiplier.toFixed(2)} = ${baseValue}`,
    `• Time Gravity (12h Half-Life):`,
    `   - Age: ${ageHours < 1 ? `${Math.round(ageHours * 60)}m` : `${ageHours.toFixed(1)}h`} (decay: ${decayFactor.toFixed(2)}×)`,
    `• Final: ${baseValue} / ${decayFactor.toFixed(2)} = ${rankScore.toFixed(2)}`,
  ].join("\n");

  return {
    rankScore,
    effectiveScore: clampedScore,
    isMuted: false,
    totalAdjustment: Math.round((sourceMultiplier * vectorMultiplier - 1) * 100),
    aiScore,
    sourceWeight,
    sourceBoost: Math.round((sourceMultiplier - 1) * 100),
    sourceMultiplier,
    vectorMultiplier,
    vectorAdjustment: Math.round((vectorMultiplier - 1) * 100),
    baseValue,
    ageHours,
    decayFactor,
    matchedTags: appliedTokens.map((t) => ({
      name: t.name,
      delta: t.weight,
      label: formatWeightLabel(t.weight),
    })),
    debugTooltip,
  };
}

export const calculateArticleAffinity = calculateArticleEffectiveScore;
