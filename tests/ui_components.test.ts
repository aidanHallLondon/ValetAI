import { describe, it, expect } from "vitest";
import * as CommonComponents from "../src/ui/components/common";
import * as VoteIcons from "../src/ui/components/common/VoteIcons";
import { ModelEndpointCard } from "../src/ui/components/ai/ModelEndpointCard";
import {
  UI_STORAGE_KEYS,
  readStoredBoolean,
  writeStoredBoolean,
  readStoredString,
  writeStoredString,
  parseTriStateFilterMode,
  readStoredTriState,
  writeStoredTriState,
  parseFeedViewFilterMode,
  readStoredFeedViewFilter,
  writeStoredFeedViewFilter,
} from "../src/ui/utils/uiStorage";
import { parseUtcTimestampMs, compareReadOrderDesc } from "../src/ui/utils/time";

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
    expect(CommonComponents.DurationPicker).toBeDefined();
    expect(CommonComponents.SegmentedRadioGroup).toBeDefined();
    expect(CommonComponents.TriStateFilterMenu).toBeDefined();
    expect(CommonComponents.Toast).toBeDefined();
    expect(CommonComponents.SteerableChip).toBeDefined();
    expect(VoteIcons.ThumbUpIcon).toBeDefined();
    expect(VoteIcons.ThumbDownIcon).toBeDefined();
    expect(VoteIcons.PageCheckIcon).toBeDefined();
    expect(VoteIcons.PageOpenIcon).toBeDefined();
    expect(VoteIcons.StarIcon).toBeDefined();
    expect(VoteIcons.RawSparkleIcon).toBeDefined();
    expect(ModelEndpointCard).toBeDefined();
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

  it("round-trips tri-state filter modes and falls back to legacy boolean keys", () => {
    const storage = createMemoryStorage();

    expect(parseTriStateFilterMode("only", "include")).toBe("only");
    expect(parseTriStateFilterMode("true", "off")).toBe("include");
    expect(parseTriStateFilterMode("false", "include")).toBe("off");
    expect(parseTriStateFilterMode("invalid", "include")).toBe("include");

    storage.setItem(UI_STORAGE_KEYS.INCLUDE_READ, "false");
    expect(
      readStoredTriState(
        UI_STORAGE_KEYS.READ_FILTER_MODE,
        "include",
        UI_STORAGE_KEYS.INCLUDE_READ,
        storage
      )
    ).toBe("off");

    writeStoredTriState(UI_STORAGE_KEYS.READ_FILTER_MODE, "only", storage);
    writeStoredTriState(UI_STORAGE_KEYS.FAVOURITES_FILTER_MODE, "off", storage);
    expect(
      readStoredTriState(
        UI_STORAGE_KEYS.READ_FILTER_MODE,
        "include",
        UI_STORAGE_KEYS.INCLUDE_READ,
        storage
      )
    ).toBe("only");
    expect(
      readStoredTriState(
        UI_STORAGE_KEYS.FAVOURITES_FILTER_MODE,
        "include",
        undefined,
        storage
      )
    ).toBe("off");
  });

  it("round-trips feed view segmented radio filter mode safely", () => {
    const storage = createMemoryStorage();

    expect(parseFeedViewFilterMode("favourites")).toBe("favourites");
    expect(parseFeedViewFilterMode("read")).toBe("read");
    expect(parseFeedViewFilterMode("raw")).toBe("raw");
    expect(parseFeedViewFilterMode("unexpected", "all")).toBe("all");
    expect(readStoredFeedViewFilter("all", storage)).toBe("all");

    writeStoredFeedViewFilter("raw", storage);
    expect(readStoredFeedViewFilter("all", storage)).toBe("raw");

    writeStoredFeedViewFilter("favourites", storage);
    expect(readStoredFeedViewFilter("all", storage)).toBe("favourites");
  });

  it("orders read items newest read first with UTC SQLite fallback", () => {
    const sqliteMs = parseUtcTimestampMs("2026-11-27 09:00:00");
    const isoLaterMs = parseUtcTimestampMs("2026-11-27T09:05:00.250Z");
    const isoEarlierMs = parseUtcTimestampMs("2026-11-27T09:05:00.100Z");

    expect(isoLaterMs).toBeGreaterThan(isoEarlierMs);
    expect(isoEarlierMs).toBeGreaterThan(sqliteMs);

    const ordered = [
      { id: 1, read_at: null, updated_at: "2026-11-27 09:00:00" },
      { id: 2, read_at: "2026-11-27T09:05:00.100Z", updated_at: "2026-11-27 09:05:00" },
      { id: 3, read_at: "2026-11-27T09:05:00.250Z", updated_at: "2026-11-27 09:05:00" },
    ].sort(compareReadOrderDesc);

    expect(ordered.map((x) => x.id)).toEqual([3, 2, 1]);
  });
});

