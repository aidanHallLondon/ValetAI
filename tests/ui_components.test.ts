import { describe, it, expect } from "vitest";
import * as CommonComponents from "../src/ui/components/common";
import {
  UI_STORAGE_KEYS,
  readStoredBoolean,
  writeStoredBoolean,
  readStoredString,
  writeStoredString,
} from "../src/ui/utils/uiStorage";

describe("Normalized UI Component Library", () => {
  it("exports all core design primitives", () => {
    expect(CommonComponents.Button).toBeDefined();
    expect(CommonComponents.Badge).toBeDefined();
    expect(CommonComponents.Card).toBeDefined();
    expect(CommonComponents.CardHeader).toBeDefined();
    expect(CommonComponents.CardTitle).toBeDefined();
    expect(CommonComponents.CardDescription).toBeDefined();
    expect(CommonComponents.CardContent).toBeDefined();
    expect(CommonComponents.CardFooter).toBeDefined();
    expect(CommonComponents.Modal).toBeDefined();
    expect(CommonComponents.Input).toBeDefined();
    expect(CommonComponents.Textarea).toBeDefined();
    expect(CommonComponents.Select).toBeDefined();
    expect(CommonComponents.Toggle).toBeDefined();
    expect(CommonComponents.MetricCard).toBeDefined();
    expect(CommonComponents.EmptyState).toBeDefined();
    expect(CommonComponents.NotificationBanner).toBeDefined();
  });
});

describe("UI Storage Persistence Utilities", () => {
  function createMemoryStorage() {
    const store = new Map<string, string>();
    return {
      getItem: (key: string) => (store.has(key) ? store.get(key)! : null),
      setItem: (key: string, value: string) => {
        store.set(key, value);
      },
    };
  }

  it("returns default booleans when keys are missing or invalid", () => {
    const storage = createMemoryStorage();
    expect(readStoredBoolean(UI_STORAGE_KEYS.INCLUDE_READ, true, storage)).toBe(true);
    expect(readStoredBoolean(UI_STORAGE_KEYS.INCLUDE_RAW, false, storage)).toBe(false);

    storage.setItem(UI_STORAGE_KEYS.INCLUDE_READ, "not-a-boolean");
    expect(readStoredBoolean(UI_STORAGE_KEYS.INCLUDE_READ, true, storage)).toBe(true);
  });

  it("round-trips true and false values for Read and Raw toggles", () => {
    const storage = createMemoryStorage();

    writeStoredBoolean(UI_STORAGE_KEYS.INCLUDE_READ, false, storage);
    writeStoredBoolean(UI_STORAGE_KEYS.INCLUDE_RAW, false, storage);
    expect(readStoredBoolean(UI_STORAGE_KEYS.INCLUDE_READ, true, storage)).toBe(false);
    expect(readStoredBoolean(UI_STORAGE_KEYS.INCLUDE_RAW, true, storage)).toBe(false);

    writeStoredBoolean(UI_STORAGE_KEYS.INCLUDE_READ, true, storage);
    writeStoredBoolean(UI_STORAGE_KEYS.INCLUDE_RAW, true, storage);
    expect(readStoredBoolean(UI_STORAGE_KEYS.INCLUDE_READ, false, storage)).toBe(true);
    expect(readStoredBoolean(UI_STORAGE_KEYS.INCLUDE_RAW, false, storage)).toBe(true);
  });

  it("round-trips string preferences cleanly", () => {
    const storage = createMemoryStorage();
    expect(readStoredString(UI_STORAGE_KEYS.READING_LAYOUT, storage)).toBeNull();
    writeStoredString(UI_STORAGE_KEYS.READING_LAYOUT, "grid", storage);
    expect(readStoredString(UI_STORAGE_KEYS.READING_LAYOUT, storage)).toBe("grid");
  });

  it("handles storage errors and null storage safely", () => {
    const throwingStorage = {
      getItem: () => {
        throw new Error("SecurityError");
      },
      setItem: () => {
        throw new Error("QuotaExceededError");
      },
    };

    expect(() => writeStoredBoolean(UI_STORAGE_KEYS.INCLUDE_READ, false, throwingStorage)).not.toThrow();
    expect(() => writeStoredString(UI_STORAGE_KEYS.READING_LAYOUT, "grid", throwingStorage)).not.toThrow();
    expect(readStoredBoolean(UI_STORAGE_KEYS.INCLUDE_READ, true, throwingStorage)).toBe(true);
    expect(readStoredString(UI_STORAGE_KEYS.READING_LAYOUT, throwingStorage)).toBeNull();
    expect(readStoredBoolean(UI_STORAGE_KEYS.INCLUDE_RAW, true, null)).toBe(true);
  });
});

