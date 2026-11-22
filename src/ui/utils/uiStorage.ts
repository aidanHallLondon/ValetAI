export const UI_STORAGE_KEYS = {
  READING_LAYOUT: "valet-reading-layout",
  INCLUDE_RAW: "valet-include-raw-content",
  INCLUDE_READ: "valet-include-read-content",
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
