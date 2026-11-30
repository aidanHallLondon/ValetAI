import { describe, it, expect, beforeEach, afterEach } from "vitest";
import {
  CARD_GESTURE_THRESHOLDS,
  GESTURE_HINT_STORAGE_KEY,
  applyFrozenOrder,
  buildGridRows,
  compactGridRows,
  computeAxisHintDelayMs,
  computeFlipDeltas,
  computeGridColumnCount,
  findCardSlotHint,
  loadGestureAxisUsage,
  parseCssDurationMs,
  reconcileGridRows,
  recordGestureAxisUsage,
  restoreCardToGridRows,
  resolveCardGestureAction,
  resolveCardGestureCommit,
  resolveReaderSwipeCommit,
  resolveVoteSwipeDirection,
  type CardRectSnapshot,
} from "../src/ui/utils/cardGestures";

describe("resolveVoteSwipeDirection", () => {
  it("maps upvotes to right and downvotes to left", () => {
    expect(resolveVoteSwipeDirection("hot")).toBe("right");
    expect(resolveVoteSwipeDirection("not")).toBe("left");
  });
});

describe("resolveCardGestureAction", () => {
  it("maps card gesture directions to upvote, downvote, open, and mark_read actions", () => {
    expect(resolveCardGestureAction("left")).toBe("downvote");
    expect(resolveCardGestureAction("right")).toBe("upvote");
    expect(resolveCardGestureAction("up")).toBe("open");
    expect(resolveCardGestureAction("down")).toBe("mark_read");
  });
});

describe("resolveReaderSwipeCommit", () => {
  it("commits left, right, and downward dismiss gestures when allowDown is enabled", () => {
    expect(resolveReaderSwipeCommit(-80, 0, 200, "horizontal", false)).toBe("left");
    expect(resolveReaderSwipeCommit(80, 0, 200, "horizontal", false)).toBe("right");
    expect(resolveReaderSwipeCommit(0, 70, 200, "vertical", true)).toBe("down");
    expect(resolveReaderSwipeCommit(0, 40, 60, "vertical", true)).toBe("down");
  });

  it("ignores upward vertical gestures and blocks downward dismiss when allowDown is false", () => {
    expect(resolveReaderSwipeCommit(0, -80, 120, "vertical", true)).toBeNull();
    expect(resolveReaderSwipeCommit(0, 80, 120, "vertical", false)).toBeNull();
    expect(resolveReaderSwipeCommit(0, 80, 120, null, true)).toBeNull();
  });
});

describe("resolveCardGestureCommit", () => {
  it("returns null when lockedAxis is null even for large deltas", () => {
    expect(resolveCardGestureCommit(120, 0, 100, null)).toBeNull();
    expect(resolveCardGestureCommit(0, -120, 100, null)).toBeNull();
  });

  it("commits horizontal right and left swipes beyond commit distance", () => {
    expect(
      resolveCardGestureCommit(
        CARD_GESTURE_THRESHOLDS.horizontalCommitPx + 1,
        0,
        500,
        "horizontal"
      )
    ).toBe("right");

    expect(
      resolveCardGestureCommit(
        -(CARD_GESTURE_THRESHOLDS.horizontalCommitPx + 1),
        0,
        500,
        "horizontal"
      )
    ).toBe("left");
  });

  it("commits fast horizontal flicks past flick minimum distance", () => {
    expect(resolveCardGestureCommit(45, 0, 80, "horizontal")).toBe("right");
    expect(resolveCardGestureCommit(-45, 0, 80, "horizontal")).toBe("left");
  });

  it("returns null for slow sub-threshold horizontal drags", () => {
    expect(resolveCardGestureCommit(75, 0, 1000, "horizontal")).toBeNull();
    expect(resolveCardGestureCommit(-45, 0, 300, "horizontal")).toBeNull();
    expect(resolveCardGestureCommit(10, 0, 40, "horizontal")).toBeNull();
  });

  it("commits vertical down and up swipes beyond commit distance", () => {
    expect(
      resolveCardGestureCommit(
        0,
        CARD_GESTURE_THRESHOLDS.downCommitPx + 1,
        500,
        "vertical"
      )
    ).toBe("down");

    expect(
      resolveCardGestureCommit(
        0,
        CARD_GESTURE_THRESHOLDS.upCommitPx - 1,
        500,
        "vertical"
      )
    ).toBe("up");
  });

  it("commits fast vertical flicks past flick minimum distances", () => {
    expect(resolveCardGestureCommit(0, 40, 60, "vertical")).toBe("down");
    expect(resolveCardGestureCommit(0, -32, 60, "vertical")).toBe("up");
  });

  it("returns null for slow sub-threshold vertical drags and small nudges", () => {
    expect(resolveCardGestureCommit(0, 30, 500, "vertical")).toBeNull();
    expect(resolveCardGestureCommit(0, -45, 500, "vertical")).toBeNull();
    expect(resolveCardGestureCommit(0, -20, 20, "vertical")).toBeNull();
  });

  it("clamps elapsedMs safely when elapsedMs is zero or negative", () => {
    expect(resolveCardGestureCommit(45, 0, 0, "horizontal")).toBe("right");
    expect(resolveCardGestureCommit(-32, 0, -5, "horizontal")).toBeNull();
    expect(resolveCardGestureCommit(0, -32, 0, "vertical")).toBe("up");
    expect(resolveCardGestureCommit(0, 10, 0, "vertical")).toBeNull();
  });
});

describe("computeFlipDeltas", () => {
  it("groups vertical moves by target row while staggering pure horizontal left slides", () => {
    const first = new Map<number, CardRectSnapshot>([
      [2, { left: 360, top: 100, bottom: 320 }],
      [3, { left: 700, top: 100, bottom: 320 }],
      [4, { left: 20, top: 340, bottom: 560 }],
      [5, { left: 360, top: 340, bottom: 560 }],
      [6, { left: 700, top: 340, bottom: 560 }],
      [7, { left: 20, top: 580, bottom: 800 }],
      [8, { left: 360, top: 580, bottom: 800 }],
      [9, { left: 700, top: 580, bottom: 800 }],
    ]);

    const last = new Map<number, CardRectSnapshot>([
      // Row 0 horizontal left slides
      [2, { left: 20, top: 100, bottom: 320 }],
      [3, { left: 360, top: 100, bottom: 320 }],
      // Row 1 rising straight up together
      [4, { left: 20, top: 100, bottom: 320 }],
      [5, { left: 360, top: 100, bottom: 320 }],
      [6, { left: 700, top: 100, bottom: 320 }],
      // Row 2 rising straight up together
      [7, { left: 20, top: 340, bottom: 560 }],
      [8, { left: 360, top: 340, bottom: 560 }],
      [9, { left: 700, top: 340, bottom: 560 }],
    ]);

    const plan = computeFlipDeltas(first, last, 900);
    expect(plan.entered).toEqual([]);
    expect(plan.moved).toEqual([
      { id: 2, dx: 340, dy: 0, delayMs: 0 },
      { id: 3, dx: 340, dy: 0, delayMs: 24 },
      { id: 4, dx: 0, dy: 240, delayMs: 0 },
      { id: 5, dx: 0, dy: 240, delayMs: 0 },
      { id: 6, dx: 0, dy: 240, delayMs: 0 },
      { id: 7, dx: 0, dy: 240, delayMs: 28 },
      { id: 8, dx: 0, dy: 240, delayMs: 28 },
      { id: 9, dx: 0, dy: 240, delayMs: 28 },
    ]);
  });

  it("ignores sub-pixel shifts and off-screen cards, and tracks entered visible cards", () => {
    const first = new Map<number, CardRectSnapshot>([
      [1, { left: 20, top: 100, bottom: 300 }],
      [2, { left: 20, top: 1600, bottom: 1850 }],
    ]);
    const last = new Map<number, CardRectSnapshot>([
      [1, { left: 20.3, top: 99.6, bottom: 299.6 }],
      [2, { left: 20, top: 1350, bottom: 1600 }],
      [3, { left: 20, top: 320, bottom: 540 }],
      [4, { left: 20, top: 1700, bottom: 1920 }],
    ]);

    const plan = computeFlipDeltas(first, last, 900, 300);
    expect(plan.moved).toEqual([]);
    expect(plan.entered).toEqual([3]);
  });
});

describe("row-scoped grid compaction helpers", () => {
  it("computes CSS breakpoint column counts for list, grid, and compact layouts", () => {
    expect(computeGridColumnCount("list", 1280)).toBe(1);
    expect(computeGridColumnCount("grid", 0)).toBe(1);
    expect(computeGridColumnCount("grid", 656)).toBe(2);
    expect(computeGridColumnCount("grid", 992)).toBe(3);
    expect(computeGridColumnCount("compact", 700)).toBe(3);
    expect(computeGridColumnCount("compact", 920)).toBe(4);
    expect(computeGridColumnCount("compact", 1150)).toBe(5);
  });

  it("compacts surviving cards left with right gaps and drops emptied rows", () => {
    const initial = buildGridRows([1, 2, 3, 4, 5, 6], 3);
    const afterOneRemoved = compactGridRows(initial, new Set([2]), 3);

    expect(afterOneRemoved).toEqual([
      {
        rowId: "row-0",
        slots: [
          { type: "card", id: 1 },
          { type: "card", id: 3 },
          { type: "gap", key: "row-0-gap-0" },
        ],
      },
      {
        rowId: "row-1",
        slots: [
          { type: "card", id: 4 },
          { type: "card", id: 5 },
          { type: "card", id: 6 },
        ],
      },
    ]);

    const afterTwoRemoved = compactGridRows(afterOneRemoved, new Set([1]), 3);
    expect(afterTwoRemoved[0].slots).toEqual([
      { type: "card", id: 3 },
      { type: "gap", key: "row-0-gap-0" },
      { type: "gap", key: "row-0-gap-1" },
    ]);

    // Also test preserving partial gaps in row 1 when row 0 empties
    const withPartialSecondRow = compactGridRows(afterTwoRemoved, new Set([5]), 3);
    const afterRow0Emptied = compactGridRows(withPartialSecondRow, new Set([3]), 3);
    expect(afterRow0Emptied).toEqual([
      {
        rowId: "row-1",
        slots: [
          { type: "card", id: 4 },
          { type: "card", id: 6 },
          { type: "gap", key: "row-1-gap-0" },
        ],
      },
    ]);
  });

  it("restores undone cards into gapped rows or re-inserts emptied rows", () => {
    const rows = buildGridRows([1, 2, 3, 4, 5, 6], 3);
    const hintCard2 = findCardSlotHint(rows, 2);
    const compacted1 = compactGridRows(rows, new Set([2]), 3);
    const restoredSameRow = restoreCardToGridRows(compacted1, 2, 3, hintCard2);

    expect(restoredSameRow[0].slots).toEqual([
      { type: "card", id: 1 },
      { type: "card", id: 2 },
      { type: "card", id: 3 },
    ]);

    const hintCard1 = findCardSlotHint(rows, 1);
    const emptiedRow0 = compactGridRows(rows, new Set([1, 2, 3]), 3);
    const restoredEmptiedRow = restoreCardToGridRows(emptiedRow0, 1, 3, hintCard1);
    expect(restoredEmptiedRow[0]).toEqual({
      rowId: "row-0",
      slots: [
        { type: "card", id: 1 },
        { type: "gap", key: "row-0-gap-0" },
        { type: "gap", key: "row-0-gap-1" },
      ],
    });
    expect(restoredEmptiedRow[1].rowId).toBe("row-1");
  });

  it("keeps existing rows stable on score reorder and appends new cards at the bottom", () => {
    const rows = compactGridRows(buildGridRows([1, 2, 3, 4, 5, 6], 3), new Set([2]), 3);
    const reconciled = reconcileGridRows(
      rows,
      [6, 4, 1, 5, 3, 99, 100],
      new Set([2]),
      3
    );

    expect(reconciled).toEqual([
      {
        rowId: "row-0",
        slots: [
          { type: "card", id: 1 },
          { type: "card", id: 3 },
          { type: "gap", key: "row-0-gap-0" },
        ],
      },
      {
        rowId: "row-1",
        slots: [
          { type: "card", id: 4 },
          { type: "card", id: 5 },
          { type: "card", id: 6 },
        ],
      },
      {
        rowId: "row-ext-0",
        slots: [
          { type: "card", id: 99 },
          { type: "card", id: 100 },
        ],
      },
    ]);
  });
});

describe("applyFrozenOrder", () => {
  it("returns original items when frozenIds is null or empty", () => {
    const items = [{ item: { id: 10 } }, { item: { id: 20 } }];
    expect(applyFrozenOrder(items, null)).toBe(items);
    expect(applyFrozenOrder(items, [])).toBe(items);
  });

  it("preserves frozen order after rank changes and appends newly arrived items", () => {
    const reordered = [
      { item: { id: 99 }, rank: 99 },
      { item: { id: 3 }, rank: 10 },
      { item: { id: 1 }, rank: 5 },
      { item: { id: 100 }, rank: 4 },
      { item: { id: 2 }, rank: 1 },
    ];

    const frozenResult = applyFrozenOrder(reordered, [1, 2, 3]);
    expect(frozenResult.map((entry) => entry.item.id)).toEqual([1, 2, 3, 99, 100]);
  });
});

describe("progressive gesture hint delay helpers", () => {
  const originalLocalStorageDescriptor = Object.getOwnPropertyDescriptor(
    globalThis,
    "localStorage"
  );
  let storeMap: Map<string, string>;

  beforeEach(() => {
    storeMap = new Map<string, string>();
    const memoryStorage: Storage = {
      get length() {
        return storeMap.size;
      },
      clear: () => storeMap.clear(),
      getItem: (key: string) => storeMap.get(key) ?? null,
      key: (index: number) => Array.from(storeMap.keys())[index] ?? null,
      removeItem: (key: string) => {
        storeMap.delete(key);
      },
      setItem: (key: string, value: string) => {
        storeMap.set(key, String(value));
      },
    };
    Object.defineProperty(globalThis, "localStorage", {
      value: memoryStorage,
      configurable: true,
    });
  });

  afterEach(() => {
    if (originalLocalStorageDescriptor) {
      Object.defineProperty(globalThis, "localStorage", originalLocalStorageDescriptor);
    } else {
      delete (globalThis as { localStorage?: Storage }).localStorage;
    }
  });

  it("parses CSS duration values in ms and s with safe fallbacks", () => {
    expect(parseCssDurationMs("900ms", 500)).toBe(900);
    expect(parseCssDurationMs("0.15s", 100)).toBe(150);
    expect(parseCssDurationMs("invalid", 900)).toBe(900);
    expect(parseCssDurationMs("", 150)).toBe(150);
  });

  it("computes axis delay as baseDelay + n * shortDelay", () => {
    expect(computeAxisHintDelayMs(0, 900, 150)).toBe(900);
    expect(computeAxisHintDelayMs(1, 900, 150)).toBe(1050);
    expect(computeAxisHintDelayMs(4, 900, 150)).toBe(1500);
    expect(computeAxisHintDelayMs(-2, 900, 150)).toBe(900);
  });

  it("tracks L/R jointly on horizontal axis and Up/Down jointly on vertical axis", () => {
    expect(loadGestureAxisUsage()).toEqual({ horizontal: 0, vertical: 0 });

    recordGestureAxisUsage("left");
    recordGestureAxisUsage("right");
    expect(loadGestureAxisUsage()).toEqual({ horizontal: 2, vertical: 0 });

    recordGestureAxisUsage("down");
    expect(loadGestureAxisUsage()).toEqual({ horizontal: 2, vertical: 1 });

    recordGestureAxisUsage("up");
    expect(loadGestureAxisUsage()).toEqual({ horizontal: 2, vertical: 2 });

    storeMap.set(GESTURE_HINT_STORAGE_KEY, "{corrupt");
    expect(loadGestureAxisUsage()).toEqual({ horizontal: 0, vertical: 0 });
  });
});
