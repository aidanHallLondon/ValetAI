export {
  ContentRuleSchema,
  DEFAULT_PREFERENCES_V2,
  IPTC_PARENT_CHILDREN,
  LEGACY_TOKEN_ALIASES,
  PreferencesV2Schema,
  RuleActionSchema,
  RuleKindSchema,
  canonicalizeTokenKey,
  computeMuteExpiresAt,
  ensurePreferencesV2,
  findRuleForToken,
  formatRemainingMute,
  formatRuleLabel,
  getRelativeRuleWeight,
  getRulesByAction,
  isPreferencesV2,
  isRuleActive,
  makeRuleKey,
  migratePreferencesToV2,
  moveRuleInGroup,
  normalizeRuleRanks,
  normalizeTagKey,
  normalizeTokenKey,
  removeRule,
  reorderRulesInGroup,
  upsertRule,
  type ContentRule,
  type MuteDuration,
  type PreferencesV2,
  type RuleAction,
  type RuleKind,
} from "../../utils/preferences";

export {
  calculateArticleEffectiveScore,
  computeRuleMultiplier,
  countRuleMatches,
  extractArticleTags,
  extractTypedArticleTokens,
  filterCleanEntities,
  type ArticleScoreResult,
  type ArticleTagToken,
} from "../../utils/ranking";

import {
  ensurePreferencesV2,
  findRuleForToken,
  getRelativeRuleWeight,
  type PreferencesV2,
} from "../../utils/preferences";

export type AlgorithmPreferences = PreferencesV2;
export type TagPreferencesState = PreferencesV2;
export const DEFAULT_ALGORITHM_PREFERENCES = {
  version: 2 as const,
  rules: {},
  articleVotes: {},
};
export const DEFAULT_PREFERENCES = DEFAULT_ALGORITHM_PREFERENCES;

export function migrateLegacyPreferenceKeys(raw: unknown): PreferencesV2 {
  return ensurePreferencesV2(raw);
}

export function getTokenWeight(
  prefs: PreferencesV2 | undefined,
  key: string
): number {
  return getRelativeRuleWeight(prefs, key);
}

export function isTokenMuted(
  prefs: PreferencesV2 | undefined,
  key: string
): boolean {
  return findRuleForToken(prefs, key)?.action === "block";
}

/**
 * Safe accessor for an article's direct user vote.
 */
export function getArticleVote(
  prefs: PreferencesV2 | undefined,
  id: number
): "up" | "down" | null {
  if (!prefs?.articleVotes) return null;
  return prefs.articleVotes[id] ?? null;
}

/**
 * Records or toggles an upvote/downvote on a single article (for semantic taste).
 */
export function setArticleVote(
  prefs: PreferencesV2,
  articleId: number,
  direction: "up" | "down" | null
): PreferencesV2 {
  const nextVotes = { ...(prefs.articleVotes || {}) };
  if (direction === null) {
    delete nextVotes[articleId];
  } else {
    nextVotes[articleId] = direction;
  }
  return {
    ...prefs,
    articleVotes: nextVotes,
  };
}
