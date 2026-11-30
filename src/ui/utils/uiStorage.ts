export type TriStateFilterMode = "off" | "include" | "only";
export type FeedViewFilterMode = "all" | "favourites" | "read" | "raw";

export const UI_STORAGE_KEYS = {
  READING_LAYOUT: "valet-reading-layout",
  INCLUDE_RAW: "valet-include-raw-content",
  INCLUDE_READ: "valet-include-read-content",
  READ_FILTER_MODE: "valet-read-filter-mode",
  RAW_FILTER_MODE: "valet-raw-filter-mode",
  FAVOURITES_FILTER_MODE: "valet-favourites-filter-mode",
  FEED_VIEW_FILTER: "valet-feed-view-filter",
  CATEGORIES_DRAWER_OPEN: "valet-categories-drawer-open",
  CATEGORIES_EXPANDED_IDS: "valet-categories-expanded-ids",
  CATEGORIES_SELECTED_IDS: "valet-categories-selected-ids",
} as const;

type StorageReader = Pick<Storage, "getItem">;
type StorageWriter = Pick<Storage, "setItem">;

function getDefaultStorage(): Storage | null {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Reads a boolean flag from persistent UI storage.
 */
export function readStoredBoolean(
  key: string,
  defaultValue: boolean,
  storage?: StorageReader | null
): boolean {
  const target = storage === undefined ? getDefaultStorage() : storage;
  if (!target) return defaultValue;
  try {
    const raw = target.getItem(key);
    if (raw === "true") return true;
    if (raw === "false") return false;
    return defaultValue;
  } catch {
    return defaultValue;
  }
}

/**
 * Writes a boolean flag to persistent UI storage.
 */
export function writeStoredBoolean(
  key: string,
  value: boolean,
  storage?: StorageWriter | null
): void {
  const target = storage === undefined ? getDefaultStorage() : storage;
  if (!target) return;
  try {
    target.setItem(key, String(value));
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

/**
 * Reads a string value from persistent UI storage.
 */
export function readStoredString(
  key: string,
  storage?: StorageReader | null
): string | null {
  const target = storage === undefined ? getDefaultStorage() : storage;
  if (!target) return null;
  try {
    return target.getItem(key);
  } catch {
    return null;
  }
}

/**
 * Writes a string value to persistent UI storage.
 */
export function writeStoredString(
  key: string,
  value: string,
  storage?: StorageWriter | null
): void {
  const target = storage === undefined ? getDefaultStorage() : storage;
  if (!target) return;
  try {
    target.setItem(key, value);
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

/**
 * Reads a string array from persistent JSON storage; returns null if unset or invalid.
 */
export function readStoredStringArray(
  key: string,
  storage?: StorageReader | null
): string[] | null {
  const raw = readStoredString(key, storage);
  if (raw === null) return null;
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.every((item) => typeof item === "string")) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Writes a string array to persistent JSON storage.
 */
export function writeStoredStringArray(
  key: string,
  values: string[],
  storage?: StorageWriter | null
): void {
  try {
    writeStoredString(key, JSON.stringify(values), storage);
  } catch {
    // Ignore serialization errors
  }
}

/**
 * Parses a stored tri-state filter value or legacy boolean flag.
 */
export function parseTriStateFilterMode(
  raw: string | null | undefined,
  defaultValue: TriStateFilterMode
): TriStateFilterMode {
  if (raw === "off" || raw === "include" || raw === "only") {
    return raw;
  }
  if (raw === "true") return "include";
  if (raw === "false") return "off";
  return defaultValue;
}

/**
 * Reads a tri-state filter mode from storage with legacy boolean fallback.
 */
export function readStoredTriState(
  key: string,
  defaultValue: TriStateFilterMode,
  legacyBoolKey?: string,
  storage?: StorageReader | null
): TriStateFilterMode {
  const target = storage === undefined ? getDefaultStorage() : storage;
  if (!target) return defaultValue;
  try {
    const raw = target.getItem(key);
    if (raw === "off" || raw === "include" || raw === "only") {
      return raw;
    }
    if (legacyBoolKey) {
      const legacyRaw = target.getItem(legacyBoolKey);
      if (legacyRaw === "true") return "include";
      if (legacyRaw === "false") return "off";
    }
    return parseTriStateFilterMode(raw, defaultValue);
  } catch {
    return defaultValue;
  }
}

/**
 * Writes a tri-state filter mode to persistent UI storage.
 */
export function writeStoredTriState(
  key: string,
  value: TriStateFilterMode,
  storage?: StorageWriter | null
): void {
  writeStoredString(key, value, storage);
}

/**
 * Parses a stored feed view filter value.
 */
export function parseFeedViewFilterMode(
  raw: string | null | undefined,
  defaultValue: FeedViewFilterMode = "all"
): FeedViewFilterMode {
  if (raw === "all" || raw === "favourites" || raw === "read" || raw === "raw") {
    return raw;
  }
  return defaultValue;
}

/**
 * Reads the feed view filter mode from persistent storage.
 */
export function readStoredFeedViewFilter(
  defaultValue: FeedViewFilterMode = "all",
  storage?: StorageReader | null
): FeedViewFilterMode {
  const raw = readStoredString(UI_STORAGE_KEYS.FEED_VIEW_FILTER, storage);
  return parseFeedViewFilterMode(raw, defaultValue);
}

/**
 * Writes the feed view filter mode to persistent storage.
 */
export function writeStoredFeedViewFilter(
  value: FeedViewFilterMode,
  storage?: StorageWriter | null
): void {
  writeStoredString(UI_STORAGE_KEYS.FEED_VIEW_FILTER, value, storage);
}
