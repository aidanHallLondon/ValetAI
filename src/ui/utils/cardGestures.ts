/**
 * Gesture directions that commit a card swipe or flick.
 */
export type CardGestureDirection = "left" | "right" | "down" | "up";

/**
 * Directions that dismiss a card visually, including button-triggered read.
 */
export type CardDismissDirection = CardGestureDirection | "read";

/**
 * User action triggered when committing a card gesture.
 */
export type CardGestureAction = "downvote" | "upvote" | "open" | "mark_read";

/**
 * Swipe directions supported inside the overlay article reader.
 */
export type ReaderSwipeDirection = "left" | "right" | "down";

export const GESTURE_HINT_STORAGE_KEY = "valet-card-gesture-usage-v1";
export const DEFAULT_HINT_BASE_DELAY_MS = 900;
export const DEFAULT_HINT_SHORT_DELAY_MS = 150;

/**
 * Counts of committed swipe gestures per axis (L/R joint vs U/D joint).
 */
export interface GestureAxisUsage {
  horizontal: number;
  vertical: number;
}

/**
 * Parse a CSS duration token string ("900ms" or "0.9s") into milliseconds.
 */
export function parseCssDurationMs(
  rawValue: string | null | undefined,
  fallbackMs: number
): number {
  const trimmed = (rawValue || "").trim();
  if (!trimmed) return fallbackMs;
  const match = trimmed.match(/^(-?\d+(?:\.\d+)?)(ms|s)?$/i);
  if (!match) return fallbackMs;
  const num = Number(match[1]);
  if (!Number.isFinite(num) || num < 0) return fallbackMs;
  return match[2]?.toLowerCase() === "s" ? Math.round(num * 1000) : Math.round(num);
}

/**
 * Read design-system delay tokens used to time the card gesture hint overlay.
 */
export function readHintDelayTokens(): { baseDelayMs: number; shortDelayMs: number } {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return {
      baseDelayMs: DEFAULT_HINT_BASE_DELAY_MS,
      shortDelayMs: DEFAULT_HINT_SHORT_DELAY_MS,
    };
  }
  try {
    const styles = window.getComputedStyle(document.documentElement);
    return {
      baseDelayMs: parseCssDurationMs(
        styles.getPropertyValue("--motion-delay-hint-base"),
        DEFAULT_HINT_BASE_DELAY_MS
      ),
      shortDelayMs: parseCssDurationMs(
        styles.getPropertyValue("--motion-delay-short"),
        DEFAULT_HINT_SHORT_DELAY_MS
      ),
    };
  } catch {
    return {
      baseDelayMs: DEFAULT_HINT_BASE_DELAY_MS,
      shortDelayMs: DEFAULT_HINT_SHORT_DELAY_MS,
    };
  }
}

/**
 * Compute overlay reveal delay for an axis: baseDelay + usageCount * shortDelay.
 */
export function computeAxisHintDelayMs(
  usageCount: number,
  baseDelayMs = DEFAULT_HINT_BASE_DELAY_MS,
  shortDelayMs = DEFAULT_HINT_SHORT_DELAY_MS
): number {
  const count = Math.max(0, Math.floor(Number.isFinite(usageCount) ? usageCount : 0));
  return Math.max(0, baseDelayMs) + count * Math.max(0, shortDelayMs);
}

function getStorage(): Storage | null {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      return window.localStorage;
    }
    if (typeof globalThis !== "undefined" && "localStorage" in globalThis) {
      return (globalThis as { localStorage?: Storage }).localStorage ?? null;
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Load persisted per-axis card swipe usage counts from localStorage.
 */
export function loadGestureAxisUsage(): GestureAxisUsage {
  const storage = getStorage();
  if (!storage) return { horizontal: 0, vertical: 0 };
  try {
    const raw = storage.getItem(GESTURE_HINT_STORAGE_KEY);
    if (!raw) return { horizontal: 0, vertical: 0 };
    const parsed = JSON.parse(raw) as Partial<GestureAxisUsage>;
    const horizontal =
      typeof parsed.horizontal === "number" && Number.isFinite(parsed.horizontal) && parsed.horizontal > 0
        ? Math.floor(parsed.horizontal)
        : 0;
    const vertical =
      typeof parsed.vertical === "number" && Number.isFinite(parsed.vertical) && parsed.vertical > 0
        ? Math.floor(parsed.vertical)
        : 0;
    return { horizontal, vertical };
  } catch {
    return { horizontal: 0, vertical: 0 };
  }
}

/**
 * Record one committed swipe direction, jointly incrementing its axis usage counter.
 */
export function recordGestureAxisUsage(direction: CardGestureDirection): GestureAxisUsage {
  const current = loadGestureAxisUsage();
  const next: GestureAxisUsage =
    direction === "left" || direction === "right"
      ? { horizontal: current.horizontal + 1, vertical: current.vertical }
      : { horizontal: current.horizontal, vertical: current.vertical + 1 };
  const storage = getStorage();
  if (storage) {
    try {
      storage.setItem(GESTURE_HINT_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota errors
    }
  }
  return next;
}

/**
 * Map a card vote rating to its corresponding horizontal swipe dismissal direction.
 */
export function resolveVoteSwipeDirection(rating: "hot" | "not"): "left" | "right" {
  return rating === "hot" ? "right" : "left";
}

/**
 * Map a committed card gesture direction to its corresponding feed action.
 */
export function resolveCardGestureAction(direction: CardGestureDirection): CardGestureAction {
  if (direction === "left") return "downvote";
  if (direction === "right") return "upvote";
  if (direction === "up") return "open";
  return "mark_read";
}

/**
 * Locked gesture axis after pointer movement passes the deadzone.
 */
export type CardGestureAxis = "horizontal" | "vertical";

/**
 * Distance, velocity, and timing thresholds for feed card gestures.
 */
export const CARD_GESTURE_THRESHOLDS = {
  lockDistancePx: 8,
  horizontalCommitPx: 75,
  horizontalFlickMinPx: 40,
  horizontalFlickVelocity: 0.45,
  horizontalMaxDragPx: 240,
  downCommitPx: 65,
  downFlickMinPx: 35,
  downFlickVelocity: 0.45,
  upCommitPx: -55,
  upFlickMinPx: -28,
  upFlickVelocity: -0.4,
  verticalMaxDragPx: 180,
  gapFillPauseMs: 1500,
  collapseAnimMs: 450,
} as const;

/**
 * Resolve whether a completed card drag commits an action.
 */
export function resolveCardGestureCommit(
  dx: number,
  dy: number,
  elapsedMs: number,
  lockedAxis: CardGestureAxis | null
): CardGestureDirection | null {
  if (!lockedAxis) return null;

  const safeElapsedMs = Math.max(1, elapsedMs);

  if (lockedAxis === "horizontal") {
    const vx = dx / safeElapsedMs;
    if (
      dx > CARD_GESTURE_THRESHOLDS.horizontalCommitPx ||
      (dx > CARD_GESTURE_THRESHOLDS.horizontalFlickMinPx &&
        vx > CARD_GESTURE_THRESHOLDS.horizontalFlickVelocity)
    ) {
      return "right";
    }
    if (
      dx < -CARD_GESTURE_THRESHOLDS.horizontalCommitPx ||
      (dx < -CARD_GESTURE_THRESHOLDS.horizontalFlickMinPx &&
        vx < -CARD_GESTURE_THRESHOLDS.horizontalFlickVelocity)
    ) {
      return "left";
    }
    return null;
  }

  const vy = dy / safeElapsedMs;
  if (
    dy > CARD_GESTURE_THRESHOLDS.downCommitPx ||
    (dy > CARD_GESTURE_THRESHOLDS.downFlickMinPx &&
      vy > CARD_GESTURE_THRESHOLDS.downFlickVelocity)
  ) {
    return "down";
  }
  if (
    dy < CARD_GESTURE_THRESHOLDS.upCommitPx ||
    (dy < CARD_GESTURE_THRESHOLDS.upFlickMinPx &&
      vy < CARD_GESTURE_THRESHOLDS.upFlickVelocity)
  ) {
    return "up";
  }

  return null;
}

/**
 * Resolve whether a swipe inside the reader overlay commits downvote, upvote, or close.
 */
export function resolveReaderSwipeCommit(
  dx: number,
  dy: number,
  elapsedMs: number,
  lockedAxis: CardGestureAxis | null,
  allowDown: boolean
): ReaderSwipeDirection | null {
  if (!lockedAxis) return null;

  if (lockedAxis === "horizontal") {
    const horizontalCommit = resolveCardGestureCommit(dx, 0, elapsedMs, "horizontal");
    return horizontalCommit === "left" || horizontalCommit === "right"
      ? horizontalCommit
      : null;
  }

  if (!allowDown || dy <= 0) return null;
  return resolveCardGestureCommit(0, dy, elapsedMs, "vertical") === "down" ? "down" : null;
}

/**
 * Bounding-box coordinates captured for card FLIP transitions.
 */
export interface CardRectSnapshot {
  left: number;
  top: number;
  bottom: number;
}

/**
 * Planned transform delta and stagger delay for a relocated card.
 */
export interface CardFlipMove {
  id: number;
  dx: number;
  dy: number;
  delayMs: number;
}

/**
 * Computed FLIP animation plan for moved and newly entered cards.
 */
export interface CardFlipPlan {
  moved: CardFlipMove[];
  entered: number[];
}

/**
 * Grid row slot representing either a rendered article card or a trailing empty gap.
 */
export type FeedGridRowSlot =
  | { type: "card"; id: number }
  | { type: "gap"; key: string };

/**
 * Explicit visual row inside a responsive multi-column card stream.
 */
export interface FeedGridRow {
  rowId: string;
  slots: FeedGridRowSlot[];
}

/**
 * Saved slot position used when restoring an undone card back into its row.
 */
export interface CardSlotHint {
  rowId: string;
  rowIndex: number;
  colIndex: number;
}

function padRowTrailingGaps(
  rowId: string,
  cardIds: number[],
  totalSlots: number
): FeedGridRowSlot[] {
  const slots: FeedGridRowSlot[] = cardIds.map((id) => ({ type: "card", id }));
  for (let gapIdx = 0; slots.length < totalSlots; gapIdx += 1) {
    slots.push({ type: "gap", key: `${rowId}-gap-${gapIdx}` });
  }
  return slots;
}

/**
 * Compute grid column count from layout mode and container width using CSS breakpoints.
 */
export function computeGridColumnCount(
  layoutMode: "list" | "grid" | "compact",
  containerWidth: number
): number {
  if (layoutMode === "list" || containerWidth <= 0) return 1;
  const minCardWidth = layoutMode === "compact" ? 220 : 320;
  const gapPx = layoutMode === "compact" ? 12 : 16;
  return Math.max(1, Math.floor((containerWidth + gapPx) / (minCardWidth + gapPx)));
}

/**
 * Chunk a flat list of card IDs into visual rows for the active column count.
 */
export function buildGridRows(
  cardIds: number[],
  columnCount: number,
  rowPrefix = "row"
): FeedGridRow[] {
  const cols = Math.max(1, columnCount);
  const rows: FeedGridRow[] = [];
  for (let i = 0; i < cardIds.length; i += cols) {
    const chunk = cardIds.slice(i, i + cols);
    const rowId = `${rowPrefix}-${rows.length}`;
    rows.push({
      rowId,
      slots: chunk.map((id) => ({ type: "card" as const, id })),
    });
  }
  return rows;
}

/**
 * Compact each row toward the left edge, keep trailing gaps, and drop fully emptied rows.
 */
export function compactGridRows(
  rows: FeedGridRow[],
  hiddenIds: ReadonlySet<number>,
  columnCount: number
): FeedGridRow[] {
  const cols = Math.max(1, columnCount);
  const nextRows: FeedGridRow[] = [];

  rows.forEach((row, rowIdx) => {
    const survivingCards: number[] = [];
    let hadGap = false;
    let hadHiddenCard = false;

    for (const slot of row.slots) {
      if (slot.type === "gap") {
        hadGap = true;
      } else if (hiddenIds.has(slot.id)) {
        hadHiddenCard = true;
      } else {
        survivingCards.push(slot.id);
      }
    }

    if (survivingCards.length === 0) return;

    const shouldPad =
      cols > 1 &&
      survivingCards.length < cols &&
      (hadGap || hadHiddenCard || rowIdx < rows.length - 1);

    nextRows.push({
      rowId: row.rowId,
      slots: padRowTrailingGaps(
        row.rowId,
        survivingCards,
        shouldPad ? cols : survivingCards.length
      ),
    });
  });

  return nextRows;
}

/**
 * Keep placed rows stable while updating from live feed items, appending new items at bottom.
 */
export function reconcileGridRows(
  rows: FeedGridRow[],
  visibleItemIds: number[],
  hiddenIds: ReadonlySet<number>,
  columnCount: number
): FeedGridRow[] {
  const cols = Math.max(1, columnCount);
  const visibleSet = new Set(visibleItemIds.filter((id) => !hiddenIds.has(id)));
  const seenIds = new Set<number>();
  const nextRows: FeedGridRow[] = [];

  rows.forEach((row, rowIdx) => {
    const survivingCards: number[] = [];
    let hadGap = false;
    let hadRemovedCard = false;

    for (const slot of row.slots) {
      if (slot.type === "gap") {
        hadGap = true;
      } else if (visibleSet.has(slot.id) && !seenIds.has(slot.id)) {
        seenIds.add(slot.id);
        survivingCards.push(slot.id);
      } else {
        hadRemovedCard = true;
      }
    }

    if (survivingCards.length === 0) return;

    const shouldPad =
      cols > 1 &&
      survivingCards.length < cols &&
      (hadGap || hadRemovedCard || rowIdx < rows.length - 1);

    nextRows.push({
      rowId: row.rowId,
      slots: padRowTrailingGaps(
        row.rowId,
        survivingCards,
        shouldPad ? cols : survivingCards.length
      ),
    });
  });

  const newIds = visibleItemIds.filter(
    (id) => !hiddenIds.has(id) && !seenIds.has(id)
  );
  if (newIds.length > 0) {
    const usedRowIds = new Set(nextRows.map((row) => row.rowId));
    let seq = 0;
    for (let i = 0; i < newIds.length; i += cols) {
      while (usedRowIds.has(`row-ext-${seq}`)) {
        seq += 1;
      }
      const rowId = `row-ext-${seq}`;
      usedRowIds.add(rowId);
      seq += 1;
      const chunk = newIds.slice(i, i + cols);
      nextRows.push({
        rowId,
        slots: chunk.map((id) => ({ type: "card" as const, id })),
      });
    }
  }

  return nextRows;
}

/**
 * Find the visual row and column slot currently holding a card ID.
 */
export function findCardSlotHint(
  rows: FeedGridRow[],
  cardId: number
): CardSlotHint | undefined {
  for (let rowIndex = 0; rowIndex < rows.length; rowIndex += 1) {
    const row = rows[rowIndex];
    for (let colIndex = 0; colIndex < row.slots.length; colIndex += 1) {
      const slot = row.slots[colIndex];
      if (slot.type === "card" && slot.id === cardId) {
        return { rowId: row.rowId, rowIndex, colIndex };
      }
    }
  }
  return undefined;
}

/**
 * Restore an undone card into its original gapped row or re-insert a new row.
 */
export function restoreCardToGridRows(
  rows: FeedGridRow[],
  cardId: number,
  columnCount: number,
  hint?: CardSlotHint
): FeedGridRow[] {
  const alreadyPresent = rows.some((row) =>
    row.slots.some((slot) => slot.type === "card" && slot.id === cardId)
  );
  if (alreadyPresent) return rows;

  const cols = Math.max(1, columnCount);

  if (hint) {
    const targetIdx = rows.findIndex((row) => row.rowId === hint.rowId);
    if (targetIdx !== -1 && rows[targetIdx].slots.some((slot) => slot.type === "gap")) {
      const targetRow = rows[targetIdx];
      const existingCards = targetRow.slots
        .filter((slot): slot is { type: "card"; id: number } => slot.type === "card")
        .map((slot) => slot.id);
      const insertAt = Math.min(hint.colIndex, existingCards.length);
      existingCards.splice(insertAt, 0, cardId);

      const nextRows = [...rows];
      nextRows[targetIdx] = {
        rowId: targetRow.rowId,
        slots: padRowTrailingGaps(targetRow.rowId, existingCards, cols),
      };
      return nextRows;
    }
  }

  const usedRowIds = new Set(rows.map((row) => row.rowId));
  let restoredRowId = hint?.rowId || `row-undo-${cardId}`;
  if (usedRowIds.has(restoredRowId)) {
    restoredRowId = `row-undo-${cardId}`;
  }
  let suffix = 0;
  while (usedRowIds.has(restoredRowId)) {
    suffix += 1;
    restoredRowId = `row-undo-${cardId}-${suffix}`;
  }

  const insertRowIdx = Math.min(Math.max(0, hint?.rowIndex ?? 0), rows.length);
  const newRow: FeedGridRow = {
    rowId: restoredRowId,
    slots: padRowTrailingGaps(restoredRowId, [cardId], cols),
  };

  const nextRows = [...rows];
  nextRows.splice(insertRowIdx, 0, newRow);
  return nextRows;
}

/**
 * Compute GPU FLIP translation deltas with row-grouped vertical and per-card horizontal stagger.
 */
export function computeFlipDeltas(
  firstRects: Map<number, CardRectSnapshot>,
  lastRects: Map<number, CardRectSnapshot>,
  viewportHeight: number,
  marginPx = 300
): CardFlipPlan {
  const moved: CardFlipMove[] = [];
  const entered: number[] = [];
  const minY = -marginPx;
  const maxY = viewportHeight + marginPx;

  let horizIndex = 0;
  const rowGroupByTop = new Map<number, number>();

  for (const [id, lastRect] of lastRects.entries()) {
    const firstRect = firstRects.get(id);
    const lastVisible = lastRect.bottom >= minY && lastRect.top <= maxY;
    const firstVisible =
      firstRect !== undefined &&
      firstRect.bottom >= minY &&
      firstRect.top <= maxY;

    if (!lastVisible && !firstVisible) continue;

    if (firstRect) {
      const dx = firstRect.left - lastRect.left;
      const dy = firstRect.top - lastRect.top;
      const hasHorizMove = Math.abs(dx) > 0.5;
      const hasVertMove = Math.abs(dy) > 0.5;

      if (hasVertMove) {
        const rowKey = Math.round(lastRect.top / 4);
        let rowGroupIdx = rowGroupByTop.get(rowKey);
        if (rowGroupIdx === undefined) {
          rowGroupIdx = rowGroupByTop.size;
          rowGroupByTop.set(rowKey, rowGroupIdx);
        }
        moved.push({
          id,
          dx,
          dy,
          delayMs: Math.min(rowGroupIdx * 28, 84),
        });
      } else if (hasHorizMove) {
        moved.push({
          id,
          dx,
          dy,
          delayMs: Math.min(horizIndex * 24, 72),
        });
        horizIndex += 1;
      }
    } else if (lastVisible) {
      entered.push(id);
    }
  }

  return { moved, entered };
}

/**
 * Keep rendered cards in frozen order while dismissals are pausing, appending new items last.
 */
export function applyFrozenOrder<T extends { item: { id: number } }>(
  items: T[],
  frozenIds: number[] | null
): T[] {
  if (!frozenIds || frozenIds.length === 0) return items;

  const orderIndex = new Map<number, number>();
  frozenIds.forEach((id, idx) => orderIndex.set(id, idx));

  return [...items].sort((a, b) => {
    const idxA = orderIndex.get(a.item.id);
    const idxB = orderIndex.get(b.item.id);
    if (idxA !== undefined && idxB !== undefined) return idxA - idxB;
    if (idxA !== undefined) return -1;
    if (idxB !== undefined) return 1;
    return 0;
  });
}
