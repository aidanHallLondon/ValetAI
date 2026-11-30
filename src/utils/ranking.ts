import type { HydratedContentRecord } from "../db/schema";
import { parseUtcTimestampMs } from "./time";
import {
  IPTC_PARENT_CHILDREN,
  canonicalizeTokenKey,
  ensurePreferencesV2,
  findRuleForToken,
  getRulesByAction,
  normalizeTokenKey,
  type ContentRule,
  type PreferencesV2,
  type RuleKind,
} from "./preferences";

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
    if (
      srcLower &&
      (lower === srcLower ||
        srcLower.startsWith(`${lower} `) ||
        lower === `${srcLower} news`)
    ) {
      continue;
    }
    if (seen.has(lower)) continue;
    seen.add(lower);
    cleaned.push(trimmed);
  }
  return cleaned;
}

/**
 * Extracts normalized, deduplicated tags for an article (source, category, entities).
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

export interface ArticleTagToken {
  kind: RuleKind;
  key: string;
  label: string;
}

/**
 * Extracts typed tokens (source, topic, entity) for card vote pickers and rule matching.
 */
export function extractTypedArticleTokens(
  item: HydratedContentRecord,
  extraCategoryLabels: string[] = []
): ArticleTagToken[] {
  const out: ArticleTagToken[] = [];
  const seen = new Set<string>();

  const pushToken = (kind: RuleKind, rawLabel: string) => {
    const canon = canonicalizeTokenKey(rawLabel);
    if (!canon || canon === "general") return;
    const dedupKey = `${kind}:${canon}`;
    if (seen.has(dedupKey)) return;
    seen.add(dedupKey);
    out.push({
      kind,
      key: canon,
      label: rawLabel.trim(),
    });
  };

  if (item.source_name && item.source_name.trim()) {
    pushToken("source", item.source_name);
  }
  for (const cat of extraCategoryLabels) {
    if (cat && cat.trim()) {
      pushToken("topic", cat);
    }
  }
  if (item.analysis?.category && item.analysis.category.trim()) {
    pushToken("topic", item.analysis.category);
  }
  for (const ent of filterCleanEntities(item.analysis?.keyEntities, item.source_name)) {
    pushToken("entity", ent);
  }

  return out;
}

/**
 * Computes a relative multiplier from a rule's rank within its More or Less group.
 */
export function computeRuleMultiplier(
  rule: ContentRule,
  groupSize: number,
  indexInGroup: number
): number {
  if (rule.action === "block") return 0;
  if (rule.action === "more") {
    if (groupSize <= 1 || indexInGroup < 0) return 1.75;
    const ratio = 1 - indexInGroup / (groupSize - 1);
    return Number((1.25 + ratio * 1.15).toFixed(2));
  }
  if (groupSize <= 1 || indexInGroup < 0) return 0.45;
  const ratio = indexInGroup / (groupSize - 1);
  return Number((0.65 - ratio * 0.4).toFixed(2));
}

export interface ArticleScoreResult {
  rankScore: number;
  effectiveScore: number;
  isMuted: boolean;
  aiScore: number;
  sourceMultiplier: number;
  ruleMultiplier: number;
  tasteMultiplier: number;
  baseValue: number;
  ageHours: number;
  decayFactor: number;
  matchedRules: Array<{
    key: string;
    kind: RuleKind;
    label: string;
    action: ContentRule["action"];
  }>;
  reasons: string[];
}

function formatAgeReason(ageHours: number): string {
  if (ageHours < 1) {
    const mins = Math.max(1, Math.round(ageHours * 60));
    return `Published ${mins}m ago`;
  }
  if (ageHours < 24) {
    return `Published ${Math.round(ageHours)}h ago`;
  }
  return `Published ${Math.round(ageHours / 24)}d ago`;
}

/**
 * Calculates article ranking score and plain-language reasons using V2 rules and semantic taste.
 */
export function calculateArticleEffectiveScore(
  item: HydratedContentRecord,
  rawPrefs: PreferencesV2 | Record<string, unknown>,
  options?: {
    categoryLabels?: string[];
    categoryPaths?: string[][];
    tasteScore?: number;
    nowMs?: number;
  }
): ArticleScoreResult {
  const nowMs = options?.nowMs ?? Date.now();
  const prefs = ensurePreferencesV2(rawPrefs);
  const aiScore = Math.max(5, item.analysis?.relevanceScore ?? 50);

  const typedTokens = extractTypedArticleTokens(item, options?.categoryLabels || []);
  const sKey = item.source_name ? canonicalizeTokenKey(item.source_name) : "";
  const nonSourceTokens = typedTokens.filter((t) => t.kind !== "source");
  const normalizedPaths = (options?.categoryPaths || []).map((p) => p.map(canonicalizeTokenKey));

  const isParentRescuedByMoreChild = (parentCanon: string): boolean => {
    if (parentCanon === sKey) return false;
    for (const pathLabels of normalizedPaths) {
      const parentIdx = pathLabels.indexOf(parentCanon);
      if (parentIdx === -1) continue;
      for (let i = parentIdx + 1; i < pathLabels.length; i++) {
        const childCanon = pathLabels[i];
        const childMatched = nonSourceTokens.some((t) => t.key === childCanon);
        if (!childMatched) continue;
        const childRule = findRuleForToken(prefs, childCanon, undefined, nowMs);
        if (childRule && childRule.action === "more") return true;
      }
    }
    const mappedChildren = IPTC_PARENT_CHILDREN[parentCanon];
    if (mappedChildren) {
      for (const tok of nonSourceTokens) {
        if (!mappedChildren.includes(tok.key)) continue;
        const childRule = findRuleForToken(prefs, tok.key, tok.kind, nowMs);
        if (childRule && childRule.action === "more") return true;
      }
    }
    return false;
  };

  // Check active Block / Mute-for rules
  const matchedRulesMap = new Map<string, ContentRule>();
  for (const tok of typedTokens) {
    const rule = findRuleForToken(prefs, tok.key, tok.kind, nowMs);
    if (rule) {
      matchedRulesMap.set(rule.key, rule);
    }
  }
  // Also include "general" category only if explicitly blocked by user
  if (item.analysis?.category) {
    const rawCat = canonicalizeTokenKey(item.analysis.category);
    const catRule = findRuleForToken(prefs, rawCat, "topic", nowMs);
    if (catRule) {
      matchedRulesMap.set(catRule.key, catRule);
    }
  }

  for (const rule of matchedRulesMap.values()) {
    if (rule.action === "block") {
      const canon = canonicalizeTokenKey(rule.label);
      if (rule.kind === "source" || !isParentRescuedByMoreChild(canon)) {
        return {
          rankScore: 0,
          effectiveScore: 0,
          isMuted: true,
          aiScore,
          sourceMultiplier: 0,
          ruleMultiplier: 0,
          tasteMultiplier: 1,
          baseValue: 0,
          ageHours: 0,
          decayFactor: 1,
          matchedRules: [
            {
              key: rule.key,
              kind: rule.kind,
              label: rule.label,
              action: rule.action,
            },
          ],
          reasons: [`Blocked by your '${rule.label}' rule`],
        };
      }
    }
  }

  const moreGroup = getRulesByAction(prefs, "more", nowMs);
  const lessGroup = getRulesByAction(prefs, "less", nowMs);
  const moreIndexMap = new Map(moreGroup.map((r, i) => [r.key, i]));
  const lessIndexMap = new Map(lessGroup.map((r, i) => [r.key, i]));

  let sourceMultiplier = 1.0;
  let topicEntityMultiplier = 1.0;
  const reasons: string[] = [];
  const matchedRules: ArticleScoreResult["matchedRules"] = [];

  for (const rule of matchedRulesMap.values()) {
    if (rule.action === "block") continue;
    const canon = canonicalizeTokenKey(rule.label);
    if (rule.action === "less" && rule.kind !== "source" && isParentRescuedByMoreChild(canon)) {
      continue;
    }

    const idx =
      rule.action === "more"
        ? (moreIndexMap.get(rule.key) ?? -1)
        : (lessIndexMap.get(rule.key) ?? -1);
    const groupSize = rule.action === "more" ? moreGroup.length : lessGroup.length;
    const mult = computeRuleMultiplier(rule, groupSize, idx);

    matchedRules.push({
      key: rule.key,
      kind: rule.kind,
      label: rule.label,
      action: rule.action,
    });

    if (rule.kind === "source") {
      sourceMultiplier = mult;
      reasons.push(
        rule.action === "more"
          ? `From prioritized source: ${rule.label}`
          : `From reduced source: ${rule.label}`
      );
    } else {
      topicEntityMultiplier *= mult;
      reasons.push(
        rule.action === "more"
          ? `Matches '${rule.label}' (More)`
          : `Matches '${rule.label}' (Less)`
      );
    }
  }

  const ruleMultiplier = Number(
    Math.max(0.05, Math.min(3.0, topicEntityMultiplier)).toFixed(2)
  );

  const tasteScore = options?.tasteScore ?? 0;
  const tasteMultiplier = Number(
    Math.max(0.35, Math.min(1.6, 1.0 + tasteScore * 0.6)).toFixed(2)
  );
  if (tasteScore >= 0.25) {
    reasons.push("Matches articles you read and upvoted");
  } else if (tasteScore <= -0.25) {
    reasons.push("Similar to articles you downvoted");
  }

  const rawBase = aiScore * sourceMultiplier * ruleMultiplier * tasteMultiplier;
  const baseValue = Number(rawBase.toFixed(1));

  const articleTime = parseUtcTimestampMs(item.published_at || item.created_at);
  const ageMs = articleTime > 0 ? Math.max(0, nowMs - articleTime) : 0;
  const ageHours = ageMs / (1000 * 60 * 60);
  const decayFactor = Number((1 + Math.pow(ageHours / 12, 1.2)).toFixed(2));
  const rankScore = Number((rawBase / decayFactor).toFixed(2));
  const effectiveScore = Math.max(0, Math.min(100, Math.round(rawBase / 2.5)));

  if (aiScore >= 80 && reasons.length < 3) {
    reasons.push("High editorial importance");
  }
  if (reasons.length < 3) {
    reasons.push(formatAgeReason(ageHours));
  }

  return {
    rankScore,
    effectiveScore,
    isMuted: false,
    aiScore,
    sourceMultiplier,
    ruleMultiplier,
    tasteMultiplier,
    baseValue,
    ageHours,
    decayFactor,
    matchedRules,
    reasons: reasons.slice(0, 4),
  };
}

/**
 * Counts how many items in the current library match a given rule.
 */
export function countRuleMatches(
  rule: ContentRule,
  items: HydratedContentRecord[]
): number {
  const targetCanon = canonicalizeTokenKey(rule.label);
  let count = 0;
  for (const item of items) {
    const tokens = extractTypedArticleTokens(item);
    if (
      tokens.some(
        (t) =>
          t.key === targetCanon &&
          (rule.kind === "source" ? t.kind === "source" : t.kind !== "source")
      )
    ) {
      count += 1;
    }
  }
  return count;
}
