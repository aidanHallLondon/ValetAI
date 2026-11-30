import { z } from "zod";

export type RuleKind = "topic" | "entity" | "source";
export type RuleAction = "more" | "less" | "block";
export type MuteDuration = "24h" | "7d" | "30d" | "forever";

export const RuleKindSchema = z.enum(["topic", "entity", "source"]);
export const RuleActionSchema = z.enum(["more", "less", "block"]);

/**
 * Validates one persisted user preference rule in SQLite.
 */
export const ContentRuleSchema = z.object({
  key: z.string().min(1),
  kind: RuleKindSchema,
  label: z.string().min(1),
  action: RuleActionSchema,
  rank: z.number().int().min(0).default(0),
  expiresAt: z.string().optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type ContentRule = z.infer<typeof ContentRuleSchema>;

/**
 * Validates the V2 feedPreferences payload stored in SQLite settings.
 */
export const PreferencesV2Schema = z.object({
  version: z.literal(2),
  rules: z.record(ContentRuleSchema).default({}),
  articleVotes: z.record(z.enum(["up", "down"])).default({}),
});
export type PreferencesV2 = z.infer<typeof PreferencesV2Schema>;

export const DEFAULT_PREFERENCES_V2: PreferencesV2 = {
  version: 2,
  rules: {},
  articleVotes: {},
};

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
 * Normalizes a token string for dictionary key lookup.
 */
export function normalizeTokenKey(token: string): string {
  return token.trim().toLowerCase();
}

export const normalizeTagKey = normalizeTokenKey;

/**
 * Maps legacy renamed topic keys to their canonical lowercase keys.
 */
export function canonicalizeTokenKey(token: string): string {
  const norm = normalizeTokenKey(token);
  return LEGACY_TOKEN_ALIASES[norm] ?? norm;
}

/**
 * Builds a canonical rule key combining kind and normalized name.
 */
export function makeRuleKey(kind: RuleKind, rawName: string): string {
  return `${kind}:${canonicalizeTokenKey(rawName)}`;
}

/**
 * Formats a human-readable label from a raw token name.
 */
export function formatRuleLabel(rawName: string): string {
  const trimmed = rawName.trim();
  if (!trimmed) return "Unknown";
  return trimmed.charAt(0).toUpperCase() + trimmed.slice(1);
}

/**
 * Returns true if a rule is active and not an expired timed mute.
 */
export function isRuleActive(rule: ContentRule | undefined, nowMs = Date.now()): boolean {
  if (!rule) return false;
  if (!rule.expiresAt) return true;
  const expMs = Date.parse(rule.expiresAt);
  if (!Number.isFinite(expMs)) return true;
  return expMs > nowMs;
}

/**
 * Formats remaining mute duration for display in the UI.
 */
export function formatRemainingMute(expiresAt?: string, nowMs = Date.now()): string {
  if (!expiresAt) return "Forever";
  const expMs = Date.parse(expiresAt);
  if (!Number.isFinite(expMs)) return "Forever";
  const diffMs = expMs - nowMs;
  if (diffMs <= 0) return "Expired";
  const hours = Math.ceil(diffMs / (1000 * 60 * 60));
  if (hours < 24) return `${hours}h left`;
  const days = Math.ceil(hours / 24);
  return `${days}d left`;
}

/**
 * Computes an ISO expiration timestamp for a temporary mute duration.
 */
export function computeMuteExpiresAt(duration: MuteDuration, nowMs = Date.now()): string | undefined {
  switch (duration) {
    case "24h":
      return new Date(nowMs + 24 * 60 * 60 * 1000).toISOString();
    case "7d":
      return new Date(nowMs + 7 * 24 * 60 * 60 * 1000).toISOString();
    case "30d":
      return new Date(nowMs + 30 * 24 * 60 * 60 * 1000).toISOString();
    case "forever":
      return undefined;
  }
}

/**
 * Returns active rules for a specific action sorted by relative rank ascending.
 */
export function getRulesByAction(
  prefs: PreferencesV2 | undefined,
  action: RuleAction,
  nowMs = Date.now()
): ContentRule[] {
  if (!prefs?.rules) return [];
  return Object.values(prefs.rules)
    .filter((r) => r.action === action && isRuleActive(r, nowMs))
    .sort((a, b) => a.rank - b.rank || a.label.localeCompare(b.label));
}

/**
 * Finds an active rule matching a token name across kinds or for an explicit kind.
 */
export function findRuleForToken(
  prefs: PreferencesV2 | undefined,
  rawName: string,
  preferredKind?: RuleKind,
  nowMs = Date.now()
): ContentRule | undefined {
  if (!prefs?.rules) return undefined;
  const canon = canonicalizeTokenKey(rawName);
  if (!canon) return undefined;

  if (preferredKind) {
    const exact = prefs.rules[`${preferredKind}:${canon}`];
    if (isRuleActive(exact, nowMs)) return exact;
  }

  for (const kind of ["topic", "entity", "source"] as const) {
    const candidate = prefs.rules[`${kind}:${canon}`];
    if (isRuleActive(candidate, nowMs)) return candidate;
  }

  return undefined;
}

/**
 * Removes expired temporary mutes and normalizes rank indices within each action group.
 */
export function normalizeRuleRanks(prefs: PreferencesV2, nowMs = Date.now()): PreferencesV2 {
  const nextRules: Record<string, ContentRule> = {};
  for (const action of ["more", "less", "block"] as const) {
    const group = Object.values(prefs.rules)
      .filter((r) => r.action === action && isRuleActive(r, nowMs))
      .sort((a, b) => a.rank - b.rank || a.label.localeCompare(b.label));
    group.forEach((rule, idx) => {
      nextRules[rule.key] = { ...rule, rank: idx };
    });
  }
  return {
    ...prefs,
    rules: nextRules,
  };
}

/**
 * Creates or updates a rule, placing new entries at the top or end of the target group.
 */
export function upsertRule(
  prefs: PreferencesV2,
  params: {
    kind: RuleKind;
    label: string;
    action: RuleAction;
    expiresAt?: string;
    insertAtTop?: boolean;
  },
  nowMs = Date.now()
): PreferencesV2 {
  const key = makeRuleKey(params.kind, params.label);
  const existing = prefs.rules[key];
  const nowIso = new Date(nowMs).toISOString();
  const groupCount = getRulesByAction(prefs, params.action, nowMs).length;

  const nextRules = { ...prefs.rules };
  if (params.insertAtTop && (!existing || existing.action !== params.action)) {
    for (const r of Object.values(nextRules)) {
      if (r.action === params.action && r.key !== key) {
        nextRules[r.key] = { ...r, rank: r.rank + 1 };
      }
    }
  }

  const nextRank =
    existing && existing.action === params.action
      ? existing.rank
      : params.insertAtTop
        ? 0
        : groupCount;

  nextRules[key] = {
    key,
    kind: params.kind,
    label: existing?.label || formatRuleLabel(params.label),
    action: params.action,
    rank: nextRank,
    ...(params.action === "block" && params.expiresAt ? { expiresAt: params.expiresAt } : {}),
    createdAt: existing?.createdAt || nowIso,
    updatedAt: nowIso,
  };

  return normalizeRuleRanks({ ...prefs, rules: nextRules }, nowMs);
}

/**
 * Removes a rule from preferences.
 */
export function removeRule(prefs: PreferencesV2, key: string, nowMs = Date.now()): PreferencesV2 {
  if (!prefs.rules[key]) return prefs;
  const nextRules = { ...prefs.rules };
  delete nextRules[key];
  return normalizeRuleRanks({ ...prefs, rules: nextRules }, nowMs);
}

/**
 * Reorders rules within one action group according to the supplied key array.
 */
export function reorderRulesInGroup(
  prefs: PreferencesV2,
  action: RuleAction,
  orderedKeys: string[],
  nowMs = Date.now()
): PreferencesV2 {
  const nowIso = new Date(nowMs).toISOString();
  const nextRules = { ...prefs.rules };
  const seen = new Set<string>();

  let rank = 0;
  for (const key of orderedKeys) {
    const rule = nextRules[key];
    if (rule && rule.action === action && isRuleActive(rule, nowMs)) {
      nextRules[key] = { ...rule, rank, updatedAt: nowIso };
      seen.add(key);
      rank += 1;
    }
  }

  // Append any remaining active rules in the group that were not in orderedKeys.
  for (const rule of getRulesByAction(prefs, action, nowMs)) {
    if (!seen.has(rule.key)) {
      nextRules[rule.key] = { ...rule, rank, updatedAt: nowIso };
      rank += 1;
    }
  }

  return {
    ...prefs,
    rules: nextRules,
  };
}

/**
 * Nudges a rule one step up or down in priority, crossing the Normal boundary between More and Less.
 */
export function moveRuleInGroup(
  prefs: PreferencesV2,
  key: string,
  direction: "up" | "down",
  nowMs = Date.now()
): PreferencesV2 {
  const target = prefs.rules[key];
  if (!target || target.action === "block") return prefs;

  const moreGroup = getRulesByAction(prefs, "more", nowMs);
  const lessGroup = getRulesByAction(prefs, "less", nowMs);

  if (target.action === "more") {
    const idx = moreGroup.findIndex((r) => r.key === key);
    if (idx === -1) return prefs;
    if (direction === "up") {
      if (idx === 0) return prefs;
      const keys = moreGroup.map((r) => r.key);
      [keys[idx], keys[idx - 1]] = [keys[idx - 1], keys[idx]];
      return reorderRulesInGroup(prefs, "more", keys, nowMs);
    }
    // direction === "down"
    if (idx < moreGroup.length - 1) {
      const keys = moreGroup.map((r) => r.key);
      [keys[idx], keys[idx + 1]] = [keys[idx + 1], keys[idx]];
      return reorderRulesInGroup(prefs, "more", keys, nowMs);
    }
    // Cross Normal divider into top of Less
    const nextPrefs = upsertRule(
      prefs,
      { kind: target.kind, label: target.label, action: "less", insertAtTop: true },
      nowMs
    );
    return nextPrefs;
  }

  // target.action === "less"
  const idx = lessGroup.findIndex((r) => r.key === key);
  if (idx === -1) return prefs;
  if (direction === "down") {
    if (idx >= lessGroup.length - 1) return prefs;
    const keys = lessGroup.map((r) => r.key);
    [keys[idx], keys[idx + 1]] = [keys[idx + 1], keys[idx]];
    return reorderRulesInGroup(prefs, "less", keys, nowMs);
  }
  // direction === "up"
  if (idx > 0) {
    const keys = lessGroup.map((r) => r.key);
    [keys[idx], keys[idx - 1]] = [keys[idx - 1], keys[idx]];
    return reorderRulesInGroup(prefs, "less", keys, nowMs);
  }
  // Cross Normal divider into bottom of More
  return upsertRule(
    prefs,
    { kind: target.kind, label: target.label, action: "more", insertAtTop: false },
    nowMs
  );
}

/**
 * Checks if a raw preferences object is already V2 without legacy V1 fields.
 */
export function isPreferencesV2(raw: unknown): raw is PreferencesV2 {
  if (!raw || typeof raw !== "object") return false;
  const obj = raw as Record<string, unknown>;
  if ("tokenWeights" in obj || "tagTemperatures" in obj || "tokenMuted" in obj || "votedVectors" in obj) {
    return false;
  }
  return PreferencesV2Schema.safeParse(raw).success;
}

/**
 * Migrates legacy V1 feedPreferences into V2 rules and articleVotes.
 */
export function migratePreferencesToV2(
  raw: unknown,
  knownSourceNames: string[] = [],
  nowMs = Date.now()
): { preferences: PreferencesV2; migratedFromV1: boolean } {
  const parsedV2 = PreferencesV2Schema.safeParse(raw);
  if (parsedV2.success) {
    return {
      preferences: normalizeRuleRanks(parsedV2.data, nowMs),
      migratedFromV1: false,
    };
  }

  const obj = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const nowIso = new Date(nowMs).toISOString();

  const rawWeights = (obj.tokenWeights || obj.tagTemperatures || {}) as Record<string, number>;
  const rawMuted = (obj.tokenMuted || obj.tagMuted || {}) as Record<string, boolean>;
  const rawVotes = (obj.articleVotes || {}) as Record<string, "up" | "down">;
  const rawRatings = (obj.articleRatings || {}) as Record<string, "hot" | "not">;
  const rawVectors = (obj.votedVectors || {}) as Record<
    string,
    { tags?: string[]; weight?: number; label?: string }
  >;

  const sourceSet = new Set(knownSourceNames.map((n) => canonicalizeTokenKey(n)));

  // Fold single-tag votedVectors into weights if missing from tokenWeights.
  const mergedWeights: Record<string, number> = {};
  for (const [k, w] of Object.entries(rawWeights)) {
    if (typeof w === "number" && Number.isFinite(w) && w !== 0) {
      mergedWeights[canonicalizeTokenKey(k)] = w;
    }
  }
  for (const vec of Object.values(rawVectors)) {
    if (!vec || !Array.isArray(vec.tags) || vec.tags.length !== 1) continue;
    if (typeof vec.weight !== "number" || vec.weight === 0) continue;
    const canon = canonicalizeTokenKey(vec.tags[0]);
    if (mergedWeights[canon] === undefined) {
      mergedWeights[canon] = vec.weight;
    }
  }

  const rules: Record<string, ContentRule> = {};
  const inferKind = (canonKey: string): RuleKind =>
    sourceSet.has(canonKey) ? "source" : "topic";

  // 1. Migrate blocked tokens
  let blockRank = 0;
  for (const [k, isMuted] of Object.entries(rawMuted)) {
    if (!isMuted) continue;
    const canon = canonicalizeTokenKey(k);
    if (!canon) continue;
    const kind = inferKind(canon);
    const key = `${kind}:${canon}`;
    if (!rules[key]) {
      rules[key] = {
        key,
        kind,
        label: formatRuleLabel(k),
        action: "block",
        rank: blockRank++,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
    }
  }

  // 2. Migrate positive weights sorted highest first
  const moreEntries = Object.entries(mergedWeights)
    .filter(([, w]) => w > 0)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));

  let moreRank = 0;
  for (const [canon] of moreEntries) {
    if (!canon) continue;
    const kind = inferKind(canon);
    const key = `${kind}:${canon}`;
    if (!rules[key]) {
      rules[key] = {
        key,
        kind,
        label: formatRuleLabel(canon),
        action: "more",
        rank: moreRank++,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
    }
  }

  // 3. Migrate negative weights sorted lightest (-1 just below Normal) to strongest (-3 at bottom)
  const lessEntries = Object.entries(mergedWeights)
    .filter(([, w]) => w < 0)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));

  let lessRank = 0;
  for (const [canon] of lessEntries) {
    if (!canon) continue;
    const kind = inferKind(canon);
    const key = `${kind}:${canon}`;
    if (!rules[key]) {
      rules[key] = {
        key,
        kind,
        label: formatRuleLabel(canon),
        action: "less",
        rank: lessRank++,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
    }
  }

  // 4. Preserve article votes (converting legacy articleRatings if needed)
  const articleVotes: Record<number, "up" | "down"> = {};
  for (const [idStr, dir] of Object.entries(rawVotes)) {
    const id = Number(idStr);
    if (Number.isFinite(id) && (dir === "up" || dir === "down")) {
      articleVotes[id] = dir;
    }
  }
  for (const [idStr, rating] of Object.entries(rawRatings)) {
    const id = Number(idStr);
    if (Number.isFinite(id) && articleVotes[id] === undefined) {
      if (rating === "hot") articleVotes[id] = "up";
      if (rating === "not") articleVotes[id] = "down";
    }
  }

  const hadLegacyKeys =
    Object.keys(rawWeights).length > 0 ||
    Object.keys(rawMuted).length > 0 ||
    Object.keys(rawVectors).length > 0 ||
    Object.keys(articleVotes).length > 0 ||
    "tokenWeights" in obj ||
    "tagTemperatures" in obj;

  return {
    preferences: normalizeRuleRanks({ version: 2, rules, articleVotes }, nowMs),
    migratedFromV1: hadLegacyKeys,
  };
}

/**
 * Ensures any raw preferences payload is returned as normalized PreferencesV2.
 */
export function ensurePreferencesV2(
  raw: unknown,
  knownSourceNames: string[] = []
): PreferencesV2 {
  return migratePreferencesToV2(raw, knownSourceNames).preferences;
}

/**
 * Returns a relative numeric weight (-3..+3 equivalent) for legacy agent/taste consumers.
 */
export function getRelativeRuleWeight(
  prefs: PreferencesV2 | undefined,
  rawToken: string,
  preferredKind?: RuleKind,
  nowMs = Date.now()
): number {
  const rule = findRuleForToken(prefs, rawToken, preferredKind, nowMs);
  if (!rule) return 0;
  if (rule.action === "block") return -3;
  const group = getRulesByAction(prefs, rule.action, nowMs);
  const idx = group.findIndex((r) => r.key === rule.key);
  const n = group.length;
  if (n <= 1 || idx === -1) return rule.action === "more" ? 2 : -2;
  const ratio = 1 - idx / (n - 1);
  if (rule.action === "more") {
    return Number((1 + ratio * 2).toFixed(2));
  }
  return Number((-1 - ratio * 2).toFixed(2));
}
