import React, { useState, useEffect, useLayoutEffect, useCallback, useMemo, useRef } from "react";
import { createPortal } from "react-dom";
import type { HydratedContentRecord } from "../../../db/schema";
import type {
  ClassifierNode,
  ClassifierPublicState,
} from "../../../agent/hierarchical_classifier";
import { FeedCard, type FeedCardExtraTag } from "./FeedCard";
import { EmptyState } from "../common/EmptyState";
import { Icon } from "../common/Icon";
import { FeedSkeleton } from "../common/AppSkeletons";
import { SuggestionTopicBar } from "../sources/SuggestionTopicBar";
import { LayoutSwitcher, FeedLayoutMode } from "../common/LayoutSwitcher";
import { Toast } from "../common/Toast";
import { FeedFilterBar } from "./FeedFilterBar";
import { compareReadOrderDesc, parseUtcTimestampMs } from "../../utils/time";
import { getFeedStatusPriority } from "../../utils/statusAlertPriority";
import type { SettingsTab } from "../../utils/settingsNavigation";
import {
  CARD_GESTURE_THRESHOLDS,
  buildGridRows,
  compactGridRows,
  computeFlipDeltas,
  computeGridColumnCount,
  findCardSlotHint,
  reconcileGridRows,
  restoreCardToGridRows,
  resolveVoteSwipeDirection,
  type CardDismissDirection,
  type CardGestureDirection,
  type CardSlotHint,
  type FeedGridRow,
} from "../../utils/cardGestures";
import {
  TagPreferencesState,
  DEFAULT_PREFERENCES,
  calculateArticleEffectiveScore,
  extractArticleTags,
  extractTypedArticleTokens,
  findRuleForToken,
  getArticleVote,
  moveRuleInGroup,
  normalizeTagKey,
  removeRule,
  setArticleVote,
  upsertRule,
  type ArticleTagToken,
  type RuleAction,
  type RuleKind,
} from "../../utils/algorithm";
import { VoteChipPicker } from "./VoteChipPicker";
import {
  UI_STORAGE_KEYS,
  readStoredString,
  writeStoredString,
  parseFeedViewFilterMode,
  readStoredFeedViewFilter,
  writeStoredFeedViewFilter,
  type FeedViewFilterMode,
} from "../../utils/uiStorage";

export interface DynamicFilterTag {
  id: string;
  type: "source" | "entity" | "tokenset" | "category";
  value: string;
  label: string;
  tokens?: string[];
}

interface ToastMessage {
  id: number;
  message: string;
  onUndo: () => void;
}

export type { FeedLayoutMode };

interface DismissedCardState {
  direction: CardDismissDirection;
  isHidden: boolean;
}

interface SwipedUndoItem {
  id: number;
  title: string;
  direction: CardDismissDirection;
  previousPrefs: TagPreferencesState;
  wasRead: boolean;
  slotHint?: CardSlotHint;
}

export interface FeedExternalDismiss {
  ids: number[];
  primaryId: number;
  direction: CardDismissDirection;
  seq: number;
  previousPrefs?: TagPreferencesState;
  wasRead?: boolean;
  title?: string;
  onlyWhenHidingRead?: boolean;
}

export interface FeedViewProps {
  items: HydratedContentRecord[];
  preferences: TagPreferencesState;
  onUpdatePreferences: (newPrefs: TagPreferencesState) => void;
  onSelectItem: (item: HydratedContentRecord, orderedItems?: HydratedContentRecord[]) => void;
  onMarkRead?: (id: number, isRead?: boolean) => void;
  onRefreshItems?: () => void;
  activeMode: string;
  onChangeMode: (mode: string) => void;
  onOpenSettings: () => void;
  onOpenSettingsTab?: (tab: SettingsTab) => void;
  initialTagFilter?: {
    type: "source" | "category" | "entity" | "tokenset";
    value: string;
    tokens?: string[];
    unreadOnly?: boolean;
    additive?: boolean;
  } | null;
  classifierState?: ClassifierPublicState | null;
  activeCategoryIds?: string[];
  onCategoryTagClick?: (nodeId: string, label: string, event?: React.MouseEvent) => void;
  isCategoriesMode?: boolean;
  tasteScores?: Record<number, number>;
  onClearExternalTagFilter?: () => void;
  onNavigateToFeedFilter?: (
    type: "source" | "entity" | "category",
    value: string,
    additive: boolean
  ) => void;
  activeReaderItemIds?: number[];
  externalDismiss?: FeedExternalDismiss | null;
  searchQuery?: string;
  onSearchChange?: (query: string) => void;
  hideInlineSearch?: boolean;
  feedViewFilter?: FeedViewFilterMode;
  onChangeFeedViewFilter?: (mode: FeedViewFilterMode) => void;
  hideViewFilterPill?: boolean;
}

function findClassifierNodeAncestry(
  nodes: ClassifierNode[],
  targetId: string,
  ancestors: ClassifierNode[] = []
): ClassifierNode[] | null {
  for (const n of nodes) {
    const chain = [...ancestors, n];
    if (n.id === targetId) return chain;
    const found = findClassifierNodeAncestry(n.children, targetId, chain);
    if (found) return found;
  }
  return null;
}

export function FeedView({
  items,
  preferences,
  onUpdatePreferences,
  onSelectItem,
  onMarkRead,
  onRefreshItems,
  activeMode,
  onChangeMode,
  onOpenSettings,
  onOpenSettingsTab,
  initialTagFilter = null,
  classifierState: propClassifierState,
  activeCategoryIds = [],
  onCategoryTagClick,
  isCategoriesMode = false,
  tasteScores = {},
  onClearExternalTagFilter,
  onNavigateToFeedFilter,
  activeReaderItemIds,
  externalDismiss = null,
  searchQuery: controlledSearchQuery,
  onSearchChange: onControlledSearchChange,
  hideInlineSearch = false,
  feedViewFilter: controlledFeedViewFilter,
  onChangeFeedViewFilter: onControlledChangeFeedViewFilter,
  hideViewFilterPill = false,
}: FeedViewProps) {
  const [internalClassifierState, setInternalClassifierState] =
    useState<ClassifierPublicState | null>(null);

  useEffect(() => {
    if (propClassifierState !== undefined) return;
    let active = true;
    const loadState = async () => {
      try {
        const res = await fetch("/api/classifier/state");
        if (!res.ok) return;
        const data = (await res.json()) as ClassifierPublicState;
        if (active) setInternalClassifierState(data);
      } catch { }
    };
    loadState();
    const handleUpdated = (e: Event) => {
      const custom = e as CustomEvent<ClassifierPublicState>;
      if (custom.detail) setInternalClassifierState(custom.detail);
      else loadState();
    };
    window.addEventListener("valet-classifier-updated", handleUpdated);
    return () => {
      active = false;
      window.removeEventListener("valet-classifier-updated", handleUpdated);
    };
  }, [propClassifierState]);

  const effectiveClassifierState = propClassifierState ?? internalClassifierState;
  const [portalTarget, setPortalTarget] = useState<HTMLElement | null>(() => {
    if (typeof document !== "undefined") {
      return document.getElementById("header-feed-toolbar-portal");
    }
    return null;
  });

  useEffect(() => {
    const el = document.getElementById("header-feed-toolbar-portal");
    if (el && el !== portalTarget) {
      setPortalTarget(el);
    }
  });

  // Reading layout mode: "list" (stream) vs "grid" (scanning) vs "compact" (dense title-only)
  const [layoutMode, setLayoutMode] = useState<FeedLayoutMode>(() => {
    const stored = readStoredString(UI_STORAGE_KEYS.READING_LAYOUT);
    if (stored === "grid" || stored === "list" || stored === "compact") return stored;
    return "list";
  });

  // Persistent segmented radio filter for All, Favourites, Read, and Raw views
  const [internalFeedViewFilter, setInternalFeedViewFilter] = useState<FeedViewFilterMode>(() =>
    readStoredFeedViewFilter("all")
  );
  const feedViewFilter =
    controlledFeedViewFilter !== undefined ? controlledFeedViewFilter : internalFeedViewFilter;

  const handleChangeFeedViewFilter = useCallback(
    (mode: FeedViewFilterMode) => {
      if (controlledFeedViewFilter === undefined) {
        setInternalFeedViewFilter(mode);
        writeStoredFeedViewFilter(mode);
      }
      onControlledChangeFeedViewFilter?.(mode);
    },
    [controlledFeedViewFilter, onControlledChangeFeedViewFilter]
  );

  const handleSetLayoutMode = (mode: FeedLayoutMode) => {
    setLayoutMode(mode);
    writeStoredString(UI_STORAGE_KEYS.READING_LAYOUT, mode);
  };

  // Dynamic filter tags clicked from cards (unified into the single filter bar)
  const [dynamicTags, setDynamicTags] = useState<DynamicFilterTag[]>([]);
  const [localSearchQuery, setLocalSearchQuery] = useState<string>("");
  const searchQuery =
    controlledSearchQuery !== undefined ? controlledSearchQuery : localSearchQuery;
  const setSearchQuery = onControlledSearchChange ?? setLocalSearchQuery;

  // Sync external navigation modes (following / favourites) into radio filter
  useEffect(() => {
    if (activeMode === "following" || activeMode === "favourites") {
      handleChangeFeedViewFilter("favourites");
      onChangeMode("all");
    }
  }, [activeMode, handleChangeFeedViewFilter, onChangeMode]);

  // Sync persistent view filter and layout preferences across browser tabs
  useEffect(() => {
    const handleStorage = (e: StorageEvent) => {
      if (e.key === UI_STORAGE_KEYS.FEED_VIEW_FILTER) {
        setInternalFeedViewFilter(parseFeedViewFilterMode(e.newValue, "all"));
      } else if (e.key === UI_STORAGE_KEYS.READING_LAYOUT) {
        const stored = e.newValue;
        if (stored === "grid" || stored === "list" || stored === "compact") {
          setLayoutMode(stored);
        } else if (stored === null) {
          setLayoutMode("list");
        }
      }
    };
    window.addEventListener("storage", handleStorage);
    return () => window.removeEventListener("storage", handleStorage);
  }, []);

  // Toast notification state with Undo
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [votePicker, setVotePicker] = useState<{
    articleTitle: string;
    direction: "up" | "down";
    tokens: ArticleTagToken[];
    undoItem: SwipedUndoItem;
  } | null>(null);

  // Swipe & Read dismiss state with batched pause, row compaction, and FLIP gap fill
  const [dismissedMap, setDismissedMap] = useState<Map<number, DismissedCardState>>(new Map());
  const [optimisticUnreadIds, setOptimisticUnreadIds] = useState<Set<number>>(new Set());
  const [undoStack, setUndoStack] = useState<SwipedUndoItem[]>([]);
  const [flipTick, setFlipTick] = useState<number>(0);
  const [gridCols, setGridCols] = useState<number>(() => {
    if (layoutMode === "list") return 1;
    const approxWidth =
      typeof window !== "undefined" ? Math.min(window.innerWidth - 32, 1288) : 1288;
    return computeGridColumnCount(layoutMode, approxWidth);
  });
  const [rowLayout, setRowLayout] = useState<{ resetKey: string; rows: FeedGridRow[] }>({
    resetKey: "",
    rows: [],
  });
  const streamRef = useRef<HTMLElement | null>(null);
  const batchCollapseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingFlipRectsRef = useRef<Map<number, DOMRect> | null>(null);
  const activeFlipAnimsRef = useRef<Map<HTMLElement, Animation>>(new Map());
  const activeRowsRef = useRef<FeedGridRow[]>([]);
  const dismissedMapRef = useRef<Map<number, DismissedCardState>>(dismissedMap);
  const gridColsRef = useRef<number>(gridCols);
  const layoutResetKeyRef = useRef<string>("");

  dismissedMapRef.current = dismissedMap;
  gridColsRef.current = gridCols;

  // Measure actual stream container width so JS grid rows match CSS Grid columns 1:1
  useLayoutEffect(() => {
    if (layoutMode === "list") {
      setGridCols(1);
      return;
    }
    const el = streamRef.current;
    if (!el) return;

    const updateCols = () => {
      const width = el.clientWidth;
      if (width > 0) {
        const nextCols = computeGridColumnCount(layoutMode, width);
        setGridCols((prev) => (prev === nextCols ? prev : nextCols));
      }
    };

    updateCols();

    if (typeof ResizeObserver !== "undefined") {
      const observer = new ResizeObserver(updateCols);
      observer.observe(el);
      return () => observer.disconnect();
    }
    window.addEventListener("resize", updateCols);
    return () => window.removeEventListener("resize", updateCols);
  }, [layoutMode]);

  // Clear optimistic unread overrides once items reflect is_read = false
  useEffect(() => {
    setOptimisticUnreadIds((prev) => {
      if (prev.size === 0) return prev;
      let changed = false;
      const next = new Set(prev);
      prev.forEach((id) => {
        const found = items.find((it) => it.id === id);
        if (!found || !found.is_read) {
          next.delete(id);
          changed = true;
        }
      });
      return changed ? next : prev;
    });
  }, [items]);

  const clearBatchGapTimers = useCallback(() => {
    if (batchCollapseTimerRef.current) {
      clearTimeout(batchCollapseTimerRef.current);
      batchCollapseTimerRef.current = null;
    }
  }, []);

  // Cleanup active batch timers and in-flight FLIP animations on unmount
  useEffect(() => {
    return () => {
      clearBatchGapTimers();
      activeFlipAnimsRef.current.forEach((anim) => anim.cancel());
      activeFlipAnimsRef.current.clear();
    };
  }, [clearBatchGapTimers]);

  const captureFlipSnapshot = useCallback(() => {
    if (!streamRef.current) return;
    const snapshot = new Map<number, DOMRect>();
    const wrappers = streamRef.current.querySelectorAll<HTMLElement>(
      ".feed-card-wrapper[data-card-id]"
    );
    wrappers.forEach((el) => {
      const cardId = Number(el.dataset.cardId);
      if (Number.isFinite(cardId)) {
        snapshot.set(cardId, el.getBoundingClientRect());
      }
    });
    if (snapshot.size > 0) {
      pendingFlipRectsRef.current = snapshot;
    }
  }, []);

  const markAllDismissedHidden = useCallback(() => {
    setDismissedMap((curr) => {
      let changed = false;
      const next = new Map(curr);
      next.forEach((entry, entryId) => {
        if (!entry.isHidden) {
          next.set(entryId, { ...entry, isHidden: true });
          changed = true;
        }
      });
      return changed ? next : curr;
    });
  }, []);

  const flushGapFill = useCallback(() => {
    batchCollapseTimerRef.current = null;
    captureFlipSnapshot();

    const nextHiddenIds = new Set<number>();
    dismissedMapRef.current.forEach((_entry, entryId) => {
      nextHiddenIds.add(entryId);
    });

    const compacted = compactGridRows(
      activeRowsRef.current,
      nextHiddenIds,
      gridColsRef.current
    );
    setRowLayout({
      resetKey: layoutResetKeyRef.current,
      rows: compacted,
    });
    markAllDismissedHidden();
    setFlipTick((n) => n + 1);
  }, [captureFlipSnapshot, markAllDismissedHidden]);

  const scheduleBatchGapFill = useCallback(() => {
    clearBatchGapTimers();
    batchCollapseTimerRef.current = setTimeout(
      flushGapFill,
      CARD_GESTURE_THRESHOLDS.gapFillPauseMs
    );
  }, [clearBatchGapTimers, flushGapFill]);

  const enqueueCardDismiss = useCallback(
    (id: number, direction: CardDismissDirection) => {
      setRowLayout({
        resetKey: layoutResetKeyRef.current,
        rows: activeRowsRef.current,
      });
      setDismissedMap((curr) => {
        const next = new Map(curr);
        next.set(id, {
          direction,
          isHidden: false,
        });
        return next;
      });
      scheduleBatchGapFill();
    },
    [scheduleBatchGapFill]
  );

  // Keep dismissed cards visible when viewing Favourites, Read, or Raw modes
  const showReadItems = feedViewFilter !== "all";
  const activeReaderIdSet = useMemo(
    () => new Set(activeReaderItemIds || []),
    [activeReaderItemIds]
  );
  const lastExternalSeqRef = useRef<number>(0);
  const prevShowReadRef = useRef<boolean>(showReadItems);
  useEffect(() => {
    if (!prevShowReadRef.current && showReadItems) {
      clearBatchGapTimers();
      captureFlipSnapshot();
      setDismissedMap((curr) => (curr.size > 0 ? new Map() : curr));
      setRowLayout({ resetKey: "", rows: [] });
      setFlipTick((n) => n + 1);
    }
    prevShowReadRef.current = showReadItems;
  }, [showReadItems, clearBatchGapTimers, captureFlipSnapshot]);

  const showToast = useCallback((message: string, onUndo: () => void) => {
    const id = Date.now();
    setToast({ id, message, onUndo });
  }, []);

  const handleToggleFollowStory = useCallback(
    async (storyId: number) => {
      try {
        const res = await fetch(`/api/stories/${storyId}/follow`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
        });
        if (res.ok) {
          onRefreshItems?.();
        }
      } catch (err) {
        console.error("Failed to toggle follow story:", err);
      }
    },
    [onRefreshItems]
  );

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => {
      setToast((cur) => (cur?.id === toast.id ? null : cur));
    }, 6000);
    return () => clearTimeout(timer);
  }, [toast]);

  // Adjust rule for any token (topic, entity, or source)
  const handleAdjustTagTemperature = useCallback(
    (tagName: string, delta: number, description?: string, kind: RuleKind = "topic") => {
      const previous = { ...preferences };
      const existing = findRuleForToken(preferences, tagName, kind);
      const label = description || tagName;
      let nextPrefs = preferences;
      let statusLabel = "Normal";

      if (delta > 0) {
        if (existing?.action === "less" || existing?.action === "block") {
          nextPrefs = removeRule(preferences, existing.key);
          statusLabel = "Normal";
        } else if (existing?.action === "more") {
          nextPrefs = moveRuleInGroup(preferences, existing.key, "up");
          statusLabel = "More (higher priority)";
        } else {
          nextPrefs = upsertRule(preferences, {
            kind,
            label,
            action: "more",
            insertAtTop: true,
          });
          statusLabel = "More";
        }
      } else {
        if (existing?.action === "more") {
          nextPrefs = removeRule(preferences, existing.key);
          statusLabel = "Normal";
        } else if (existing?.action === "less") {
          nextPrefs = moveRuleInGroup(preferences, existing.key, "up");
          statusLabel = "Less (stronger reduction)";
        } else {
          nextPrefs = upsertRule(preferences, {
            kind,
            label,
            action: "less",
            insertAtTop: true,
          });
          statusLabel = "Less";
        }
      }

      onUpdatePreferences(nextPrefs);

      const symbol = delta > 0 ? "👍" : "👎";
      showToast(`${symbol} Rule updated: "${label}" → ${statusLabel}`, () => {
        onUpdatePreferences(previous);
      });
    },
    [preferences, onUpdatePreferences, showToast]
  );

  // Tag click handlers from cards:
  // On Categories page, navigate to Feed and set/add the filter instead of filtering in-place.
  const handleFilterBySource = useCallback(
    (sourceName: string, event?: React.MouseEvent, forceAdditive?: boolean) => {
      const additive =
        forceAdditive ?? Boolean(event?.shiftKey || event?.ctrlKey || event?.metaKey);
      if (isCategoriesMode && onNavigateToFeedFilter) {
        onNavigateToFeedFilter("source", sourceName, additive);
        return;
      }
      setDynamicTags((prev) => {
        const lower = sourceName.toLowerCase();
        const sameType = prev.filter((t) => t.type === "source");
        const otherType = prev.filter((t) => t.type !== "source");
        const exists = sameType.some((t) => t.value.toLowerCase() === lower);

        if (additive) {
          if (exists) {
            return prev.filter(
              (t) => !(t.type === "source" && t.value.toLowerCase() === lower)
            );
          }
          return [
            ...prev,
            {
              id: `source-${sourceName}`,
              type: "source",
              value: sourceName,
              label: sourceName,
            },
          ];
        }

        if (exists && sameType.length === 1) {
          return otherType;
        }
        return [
          ...otherType,
          {
            id: `source-${sourceName}`,
            type: "source",
            value: sourceName,
            label: sourceName,
          },
        ];
      });
    },
    [isCategoriesMode, onNavigateToFeedFilter]
  );

  const handleFilterByEntity = useCallback(
    (entity: string, event?: React.MouseEvent, forceAdditive?: boolean) => {
      const additive =
        forceAdditive ?? Boolean(event?.shiftKey || event?.ctrlKey || event?.metaKey);
      if (isCategoriesMode && onNavigateToFeedFilter) {
        onNavigateToFeedFilter("entity", entity, additive);
        return;
      }
      setDynamicTags((prev) => {
        const lower = entity.toLowerCase();
        const sameType = prev.filter((t) => t.type === "entity");
        const otherType = prev.filter((t) => t.type !== "entity");
        const exists = sameType.some((t) => t.value.toLowerCase() === lower);

        if (additive) {
          if (exists) {
            return prev.filter(
              (t) => !(t.type === "entity" && t.value.toLowerCase() === lower)
            );
          }
          return [
            ...prev,
            {
              id: `entity-${entity}`,
              type: "entity",
              value: entity,
              label: entity,
            },
          ];
        }

        if (exists && sameType.length === 1) {
          return otherType;
        }
        return [
          ...otherType,
          {
            id: `entity-${entity}`,
            type: "entity",
            value: entity,
            label: entity,
          },
        ];
      });
    },
    [isCategoriesMode, onNavigateToFeedFilter]
  );

  const handleFilterByCategory = useCallback(
    (categoryLabel: string, additive: boolean) => {
      if (isCategoriesMode && onNavigateToFeedFilter) {
        onNavigateToFeedFilter("category", categoryLabel, additive);
        return;
      }
      const lower = categoryLabel.toLowerCase();
      setDynamicTags((prev) => {
        const catTags = prev.filter((t) => t.type === "category");
        const nonCatTags = prev.filter((t) => t.type !== "category");
        const exists = catTags.some((t) => t.value.toLowerCase() === lower);

        if (additive) {
          if (exists) {
            return prev.filter(
              (t) => !(t.type === "category" && t.value.toLowerCase() === lower)
            );
          }
          return [
            ...prev,
            {
              id: `category-${categoryLabel}`,
              type: "category",
              value: categoryLabel,
              label: categoryLabel,
            },
          ];
        }

        // Normal tap: if this is already the sole active category filter, remove it; otherwise set it alone
        if (exists && catTags.length === 1) {
          return nonCatTags;
        }
        return [
          ...nonCatTags,
          {
            id: `category-${categoryLabel}`,
            type: "category",
            value: categoryLabel,
            label: categoryLabel,
          },
        ];
      });
    },
    [isCategoriesMode, onNavigateToFeedFilter]
  );

  const handleFilterByTokenSet = useCallback((tokens: string[], label?: string) => {
    const normTokens = tokens.map((t) => t.trim()).filter(Boolean);
    if (normTokens.length === 0) return;
    const tagId = `tokenset-${normTokens.map(normalizeTagKey).sort().join("+")}`;
    const displayLabel = label || normTokens.join(" + ");

    setDynamicTags((prev) => {
      const exists = prev.some((t) => t.id === tagId);
      if (exists) {
        return prev;
      }
      return [
        ...prev,
        {
          id: tagId,
          type: "tokenset",
          value: normTokens.join("+"),
          label: displayLabel,
          tokens: normTokens,
        },
      ];
    });
  }, []);

  useEffect(() => {
    if (!initialTagFilter) return;
    const additive = Boolean(initialTagFilter.additive);
    const applyFilterTag = (newTag: DynamicFilterTag) => {
      setDynamicTags((prev) => {
        const lower = newTag.value.toLowerCase();
        const exists = prev.some(
          (t) => t.type === newTag.type && t.value.toLowerCase() === lower
        );
        if (additive) {
          return exists ? prev : [...prev, newTag];
        }
        const otherTypes = prev.filter((t) => t.type !== newTag.type);
        return [...otherTypes, newTag];
      });
    };

    if (initialTagFilter.type === "source") {
      applyFilterTag({
        id: `source-${initialTagFilter.value}`,
        type: "source",
        value: initialTagFilter.value,
        label: initialTagFilter.value,
      });
    } else if (initialTagFilter.type === "entity") {
      applyFilterTag({
        id: `entity-${initialTagFilter.value}`,
        type: "entity",
        value: initialTagFilter.value,
        label: initialTagFilter.value,
      });
    } else if (initialTagFilter.type === "category") {
      applyFilterTag({
        id: `category-${initialTagFilter.value}`,
        type: "category",
        value: initialTagFilter.value,
        label: initialTagFilter.value,
      });
    } else if (initialTagFilter.type === "tokenset") {
      handleFilterByTokenSet(
        initialTagFilter.tokens || initialTagFilter.value.split("+"),
        initialTagFilter.value
      );
    }
    if (initialTagFilter.unreadOnly) {
      handleChangeFeedViewFilter("all");
    }
  }, [initialTagFilter, handleFilterByTokenSet, handleChangeFeedViewFilter]);

  const handleRemoveDynamicTag = (tagToRemove: DynamicFilterTag) => {
    setDynamicTags((prev) => prev.filter((t) => t.id !== tagToRemove.id));
  };

  // 'All Briefs' resets filters and returns to default All view
  const handleClearAll = () => {
    onChangeMode("all");
    setDynamicTags([]);
    onClearExternalTagFilter?.();
    setSearchQuery("");
    if (feedViewFilter !== "all") {
      handleChangeFeedViewFilter("all");
    }
  };

  const formatDismissToastMessage = (
    direction: CardDismissDirection,
    title: string
  ): string => {
    if (direction === "right") return `👍 Marked read & Upvoted "${title}"`;
    if (direction === "left") return `👎 Marked read & Downvoted "${title}"`;
    return `✓ Marked read "${title}"`;
  };

  // Helper to undo any swiped or marked-read dismissal from the undo stack
  const handleUndoEntry = useCallback(
    (entry: SwipedUndoItem) => {
      captureFlipSnapshot();
      const wasHidden = Boolean(dismissedMapRef.current.get(entry.id)?.isHidden);

      if (!entry.wasRead) {
        setOptimisticUnreadIds((prev) => {
          const next = new Set(prev);
          next.add(entry.id);
          return next;
        });
      }

      if (wasHidden) {
        const restored = restoreCardToGridRows(
          activeRowsRef.current,
          entry.id,
          gridColsRef.current,
          entry.slotHint
        );
        setRowLayout({
          resetKey: layoutResetKeyRef.current,
          rows: restored,
        });
      }

      setDismissedMap((curr) => {
        if (!curr.has(entry.id)) return curr;
        const next = new Map(curr);
        next.delete(entry.id);
        const hasPending = Array.from(next.values()).some((item) => !item.isHidden);
        if (!hasPending) {
          clearBatchGapTimers();
        }
        return next;
      });
      setFlipTick((n) => n + 1);

      onMarkRead?.(entry.id, entry.wasRead);
      if (entry.direction === "left" || entry.direction === "right") {
        onUpdatePreferences(entry.previousPrefs);
      }

      setUndoStack((stack) => {
        const remaining = stack.filter((u) => u.id !== entry.id);
        if (remaining.length > 0) {
          const prevEntry = remaining[remaining.length - 1];
          showToast(
            formatDismissToastMessage(prevEntry.direction, prevEntry.title),
            () => handleUndoEntry(prevEntry)
          );
        } else {
          setToast(null);
        }
        return remaining;
      });
    },
    [
      captureFlipSnapshot,
      clearBatchGapTimers,
      onMarkRead,
      onUpdatePreferences,
      showToast,
    ]
  );

  // 4-way card swipe or flick dismissal (horizontal vote + read, vertical read only)
  const handleSwipeDismiss = useCallback(
    (item: HydratedContentRecord, swipeDirection: CardGestureDirection) => {
      const id = item.id;
      const title = item.analysis?.title || item.source_name || `Brief #${id}`;
      const previousPrefs = { ...preferences };
      const wasRead = Boolean(item.is_read);
      const slotHint = findCardSlotHint(activeRowsRef.current, id);

      // 1. Mark article as read immediately in database & state
      onMarkRead?.(id, true);

      // 2. Record article vote for semantic taste without altering topic rules yet
      let voteDirection: "up" | "down" | null = null;
      let articleTokens: ArticleTagToken[] = [];
      if (swipeDirection === "left" || swipeDirection === "right") {
        voteDirection = swipeDirection === "right" ? "up" : "down";
        const paths = effectiveClassifierState?.assignments?.[id] || [];
        const categoryLabels = Array.from(new Set(paths.flatMap((p) => p.pathLabels)));
        articleTokens = extractTypedArticleTokens(item, categoryLabels);
        onUpdatePreferences(setArticleVote(preferences, id, voteDirection));
      }

      // 3. Queue shared batch pause before row-scoped FLIP compaction
      enqueueCardDismiss(id, swipeDirection);

      // 4. Update Undo Stack & Show Chip Picker (for votes) or Undo Toast (for read)
      const undoItem: SwipedUndoItem = {
        id,
        title,
        direction: swipeDirection,
        previousPrefs,
        wasRead,
        slotHint,
      };

      setUndoStack((prev) => [...prev, undoItem]);
      if (voteDirection) {
        setToast(null);
        setVotePicker({
          articleTitle: title,
          direction: voteDirection,
          tokens: articleTokens,
          undoItem,
        });
      } else {
        showToast(formatDismissToastMessage(swipeDirection, title), () =>
          handleUndoEntry(undoItem)
        );
      }
    },
    [
      preferences,
      onMarkRead,
      onUpdatePreferences,
      enqueueCardDismiss,
      showToast,
      handleUndoEntry,
      effectiveClassifierState,
    ]
  );

  // Content Steering on Article Cards: delegate rating actions to the same swipe dismissal path
  const handleRateCard = useCallback(
    (item: HydratedContentRecord, rating: "hot" | "not") => {
      handleSwipeDismiss(item, resolveVoteSwipeDirection(rating));
    },
    [handleSwipeDismiss]
  );

  // Mark read from the card button with a calm pause before closing the gap when hidden
  const handleToggleReadFromCard = useCallback(
    (id: number, nextRead: boolean) => {
      onMarkRead?.(id, nextRead);

      if (!nextRead) {
        setDismissedMap((curr) => {
          if (!curr.has(id)) return curr;
          const next = new Map(curr);
          next.delete(id);
          return next;
        });
        return;
      }

      if (!showReadItems) {
        const matchedItem = items.find((it) => it.id === id);
        const title =
          matchedItem?.analysis?.title || matchedItem?.source_name || `Brief #${id}`;
        const slotHint = findCardSlotHint(activeRowsRef.current, id);
        const undoItem: SwipedUndoItem = {
          id,
          title,
          direction: "read",
          previousPrefs: { ...preferences },
          wasRead: false,
          slotHint,
        };
        enqueueCardDismiss(id, "read");
        setUndoStack((prev) => [...prev, undoItem]);
        showToast(formatDismissToastMessage("read", title), () =>
          handleUndoEntry(undoItem)
        );
      }
    },
    [
      onMarkRead,
      showReadItems,
      items,
      preferences,
      enqueueCardDismiss,
      showToast,
      handleUndoEntry,
    ]
  );

  useLayoutEffect(() => {
    if (!externalDismiss) return;
    if (externalDismiss.seq === lastExternalSeqRef.current) return;
    lastExternalSeqRef.current = externalDismiss.seq;

    if (externalDismiss.onlyWhenHidingRead && showReadItems) return;

    const visibleIdsInRows = new Set<number>();
    activeRowsRef.current.forEach((row) => {
      row.slots.forEach((slot) => {
        if (slot.type === "card") visibleIdsInRows.add(slot.id);
      });
    });

    const matchingIds = externalDismiss.ids.filter((id) => visibleIdsInRows.has(id));
    if (matchingIds.length === 0) return;

    matchingIds.forEach((id) => {
      const dir = id === externalDismiss.primaryId ? externalDismiss.direction : "read";
      enqueueCardDismiss(id, dir);
    });

    if (matchingIds.includes(externalDismiss.primaryId)) {
      const primaryId = externalDismiss.primaryId;
      const matchedItem = items.find((it) => it.id === primaryId);
      const title =
        externalDismiss.title ||
        matchedItem?.analysis?.title ||
        matchedItem?.source_name ||
        `Brief #${primaryId}`;
      const slotHint = findCardSlotHint(activeRowsRef.current, primaryId);
      const undoItem: SwipedUndoItem = {
        id: primaryId,
        title,
        direction: externalDismiss.direction,
        previousPrefs: externalDismiss.previousPrefs || { ...preferences },
        wasRead: Boolean(externalDismiss.wasRead),
        slotHint,
      };
      setUndoStack((prev) => [...prev, undoItem]);
      showToast(formatDismissToastMessage(externalDismiss.direction, title), () =>
        handleUndoEntry(undoItem)
      );
    }
  }, [
    externalDismiss,
    showReadItems,
    items,
    preferences,
    enqueueCardDismiss,
    showToast,
    handleUndoEntry,
  ]);

  const candidateItems = useMemo(() => {
    return items.filter((item) => {
      const isRaw = item.status === "pending" || item.status === "processing";
      if (feedViewFilter === "raw") return isRaw;
      if (feedViewFilter === "favourites") return Boolean(item.is_followed);
      if (feedViewFilter === "read") return Boolean(item.is_read);
      return !isRaw;
    });
  }, [items, feedViewFilter]);

  const rawCount = items.filter(
    (item) => item.status === "pending" || item.status === "processing"
  ).length;
  const followedCount = items.filter((i) => i.is_followed).length;
  const readCount = items.filter((i) => i.is_read).length;

  // Calculate effective scores and filter items
  const processedItems = useMemo(() => {
    const pendingExternalDismissIdSet =
      externalDismiss &&
      externalDismiss.seq !== lastExternalSeqRef.current &&
      !(externalDismiss.onlyWhenHidingRead && showReadItems)
        ? new Set(externalDismiss.ids)
        : null;

    const scored = candidateItems.map((item) => {
      const paths = effectiveClassifierState?.assignments?.[item.id] || [];
      const categoryLabels = Array.from(
        new Set(paths.flatMap((p) => p.pathLabels))
      );
      const categoryPaths = paths.map((p) => p.pathLabels);
      const tasteScore = tasteScores[item.id] ?? 0;
      const scoreData = calculateArticleEffectiveScore(item, preferences, {
        categoryLabels,
        categoryPaths,
        tasteScore,
      });
      return { item, scoreData };
    });

    const filtered = scored.filter(({ item, scoreData }) => {
      // 0. Read Filter: in All mode, hide read items unless transient; in Read mode, keep read items
      const pendingDismiss = dismissedMap.get(item.id);
      const keepDuringDismissPause = Boolean(pendingDismiss && !pendingDismiss.isHidden);
      const keepDuringUndoRestore = optimisticUnreadIds.has(item.id);
      const keepDuringActiveReader = activeReaderIdSet.has(item.id);
      const keepDuringPendingExternalDismiss = Boolean(
        pendingExternalDismissIdSet?.has(item.id)
      );
      const keepDuringTransient =
        keepDuringDismissPause ||
        keepDuringUndoRestore ||
        keepDuringActiveReader ||
        keepDuringPendingExternalDismiss;

      if (feedViewFilter === "all" && item.is_read && !keepDuringTransient) {
        return false;
      }
      if (feedViewFilter === "read" && !item.is_read) {
        return false;
      }

      // 1. Exclude if explicitly muted via settings
      if (scoreData.isMuted) return false;

      // 2. Dynamic Source filters from single unified bar
      const activeSourceFilters = dynamicTags
        .filter((t) => t.type === "source")
        .map((t) => t.value.toLowerCase());
      if (
        activeSourceFilters.length > 0 &&
        !activeSourceFilters.includes((item.source_name || "").toLowerCase())
      ) {
        return false;
      }

      // 3. Dynamic Entity filters from single unified bar
      const activeEntityFilters = dynamicTags
        .filter((t) => t.type === "entity")
        .map((t) => t.value.toLowerCase());
      if (activeEntityFilters.length > 0) {
        const entities = item.analysis?.keyEntities || [];
        const hasMatchingEntity = entities.some((e) =>
          activeEntityFilters.includes(e.toLowerCase())
        );
        if (!hasMatchingEntity) return false;
      }

      // 3b. Dynamic Token Set filters from single unified bar
      const activeTokenSetFilters = dynamicTags.filter((t) => t.type === "tokenset");
      if (activeTokenSetFilters.length > 0) {
        const articleTags = extractArticleTags(item);
        // An article matches a token set if it contains all tokens in that set
        const matchesAnySet = activeTokenSetFilters.some((ts) => {
          const reqTokens = (ts.tokens && ts.tokens.length > 0
            ? ts.tokens
            : ts.value.split("+")
          ).map(normalizeTagKey);
          return reqTokens.every((req) => articleTags.includes(req));
        });
        if (!matchesAnySet) return false;
      }

      // 3b2. Dynamic Category filters from single unified bar
      const activeCategoryFilters = dynamicTags
        .filter((t) => t.type === "category")
        .map((t) => t.value.toLowerCase());
      if (activeCategoryFilters.length > 0) {
        const paths = effectiveClassifierState?.assignments?.[item.id] || [];
        const matchesCategory = paths.some((p) =>
          p.pathLabels.some((lbl) => activeCategoryFilters.includes(lbl.toLowerCase()))
        );
        if (!matchesCategory) return false;
      }

      // 3c. Keyword Search Query Filter
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const rawTitle = item.raw_text.split("\n")[0] || "";
        const titleMatch = (item.analysis?.title || rawTitle).toLowerCase().includes(q);
        const summaryMatch = (item.analysis?.summary || "").toLowerCase().includes(q);
        const sourceMatch = (item.source_name || "").toLowerCase().includes(q);
        const rawMatch = item.raw_text.toLowerCase().includes(q);
        const entityMatch = (item.analysis?.keyEntities || []).some((e) =>
          e.toLowerCase().includes(q)
        );
        if (!titleMatch && !summaryMatch && !sourceMatch && !rawMatch && !entityMatch) {
          return false;
        }
      }

      // 4. Primary Filter Modes: All | Favourites | Urgent
      if (activeMode === "all") return true;
      if (activeMode === "following" || activeMode === "favourites") {
        return Boolean(item.is_followed);
      }
      if (activeMode === "urgent" || activeMode === "high-relevance") {
        return scoreData.effectiveScore >= 75 || (item.scout_score && item.scout_score >= 75);
      }
      return item.analysis?.category === activeMode;
    });

    // In Read view, sort strictly by most recently read first.
    if (feedViewFilter === "read") {
      return filtered.sort((a, b) => compareReadOrderDesc(a.item, b.item));
    }

    // Sort by:
    // 1. Pinned App Status errors/warnings first (and general App Status info below normal feed)
    // 2. Followed stories first
    // 3. Rank score descending (multiplicative formula with HN decay)
    // 4. Publication / creation time
    return filtered.sort((a, b) => {
      const statusPriorityDiff = getFeedStatusPriority(b.item) - getFeedStatusPriority(a.item);
      if (statusPriorityDiff !== 0) {
        return statusPriorityDiff;
      }

      const followA = a.item.is_followed ? 1 : 0;
      const followB = b.item.is_followed ? 1 : 0;
      if (followB !== followA) {
        return followB - followA;
      }

      if (b.scoreData.rankScore !== a.scoreData.rankScore) {
        return b.scoreData.rankScore - a.scoreData.rankScore;
      }
      const timeA = parseUtcTimestampMs(a.item.published_at || a.item.created_at);
      const timeB = parseUtcTimestampMs(b.item.published_at || b.item.created_at);
      return timeB - timeA;
    });
  }, [
    candidateItems,
    preferences,
    dynamicTags,
    activeMode,
    feedViewFilter,
    searchQuery,
    effectiveClassifierState,
    tasteScores,
    dismissedMap,
    optimisticUnreadIds,
    activeReaderIdSet,
    externalDismiss,
    showReadItems,
  ]);

  const layoutResetKey = useMemo(
    () =>
      [
        layoutMode,
        gridCols,
        activeMode,
        feedViewFilter,
        searchQuery,
        dynamicTags.map((t) => `${t.type}:${t.value}`).join("|"),
        activeCategoryIds.join("|"),
      ].join("::"),
    [
      layoutMode,
      gridCols,
      activeMode,
      feedViewFilter,
      searchQuery,
      dynamicTags,
      activeCategoryIds,
    ]
  );

  layoutResetKeyRef.current = layoutResetKey;

  const hiddenIdSet = useMemo(() => {
    const set = new Set<number>();
    dismissedMap.forEach((entry, id) => {
      if (entry.isHidden) set.add(id);
    });
    return set;
  }, [dismissedMap]);

  const processedById = useMemo(() => {
    const map = new Map<number, (typeof processedItems)[number]>();
    processedItems.forEach((entry) => {
      map.set(entry.item.id, entry);
    });
    return map;
  }, [processedItems]);

  const processedIds = useMemo(
    () => processedItems.map(({ item }) => item.id),
    [processedItems]
  );

  const activeRows = useMemo(() => {
    if (rowLayout.resetKey !== layoutResetKey || rowLayout.rows.length === 0) {
      return buildGridRows(
        processedIds.filter((id) => !hiddenIdSet.has(id)),
        gridCols
      );
    }
    return reconcileGridRows(rowLayout.rows, processedIds, hiddenIdSet, gridCols);
  }, [rowLayout, layoutResetKey, processedIds, hiddenIdSet, gridCols]);

  activeRowsRef.current = activeRows;

  // Active visible card order matching rendered rows for sequential reader navigation
  const orderedItems = useMemo(() => {
    const list: HydratedContentRecord[] = [];
    activeRows.forEach((row) => {
      row.slots.forEach((slot) => {
        if (slot.type !== "card") return;
        const found = processedById.get(slot.id);
        if (found) list.push(found.item);
      });
    });
    return list;
  }, [activeRows, processedById]);

  // Smoothly FLIP visible surviving and newly revealed cards after pause commits
  useLayoutEffect(() => {
    const firstRects = pendingFlipRectsRef.current;
    pendingFlipRectsRef.current = null;
    if (!firstRects) return;

    activeFlipAnimsRef.current.forEach((anim) => anim.cancel());
    activeFlipAnimsRef.current.clear();

    const prefersReducedMotion =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const canAnimate =
      typeof Element !== "undefined" && typeof Element.prototype.animate === "function";

    if (prefersReducedMotion || !canAnimate || !streamRef.current) return;

    const lastRects = new Map<number, DOMRect>();
    const elById = new Map<number, HTMLElement>();
    const wrappers = streamRef.current.querySelectorAll<HTMLElement>(
      ".feed-card-wrapper[data-card-id]"
    );
    wrappers.forEach((el) => {
      const cardId = Number(el.dataset.cardId);
      if (Number.isFinite(cardId)) {
        lastRects.set(cardId, el.getBoundingClientRect());
        elById.set(cardId, el);
      }
    });

    const trackFlipAnimation = (el: HTMLElement, anim: Animation) => {
      activeFlipAnimsRef.current.set(el, anim);
      const cleanup = () => {
        if (activeFlipAnimsRef.current.get(el) === anim) {
          activeFlipAnimsRef.current.delete(el);
        }
      };
      anim.addEventListener("finish", cleanup, { once: true });
      anim.addEventListener("cancel", cleanup, { once: true });
    };

    const plan = computeFlipDeltas(
      firstRects,
      lastRects,
      window.innerHeight || 900,
      300
    );

    plan.moved.forEach(({ id, dx, dy, delayMs }) => {
      const el = elById.get(id);
      if (!el) return;
      const anim = el.animate(
        [
          { transform: `translate3d(${dx}px, ${dy}px, 0)` },
          { transform: "translate3d(0, 0, 0)" },
        ],
        {
          duration: 420,
          delay: delayMs,
          easing: "cubic-bezier(0.22, 1, 0.36, 1)",
          fill: "backwards",
        }
      );
      trackFlipAnimation(el, anim);
    });

    plan.entered.forEach((id) => {
      const el = elById.get(id);
      if (!el) return;
      const anim = el.animate(
        [
          { opacity: 0, transform: "translate3d(0, 20px, 0) scale(0.97)" },
          { opacity: 1, transform: "translate3d(0, 0, 0) scale(1)" },
        ],
        {
          duration: 360,
          easing: "cubic-bezier(0.22, 1, 0.36, 1)",
          fill: "backwards",
        }
      );
      trackFlipAnimation(el, anim);
    });
  }, [activeRows, dismissedMap, flipTick]);

  const hasAnyFiltersActive =
    activeMode !== "all" ||
    dynamicTags.length > 0 ||
    feedViewFilter !== "all" ||
    Boolean(searchQuery.trim());

  const unifiedBar = (
    <section
      className={`feed-unified-bar ${portalTarget ? "in-header-row-2" : ""}`}
      aria-label="Unified feed controls and filters"
    >
      {/* Unified Filter Pills Container & Search */}
      <FeedFilterBar
        feedViewFilter={feedViewFilter}
        onChangeFeedViewFilter={handleChangeFeedViewFilter}
        followedCount={followedCount}
        rawCount={rawCount}
        readCount={readCount}
        dynamicTags={dynamicTags}
        preferences={preferences}
        hasAnyFiltersActive={hasAnyFiltersActive}
        searchQuery={searchQuery}
        onSearchChange={hideInlineSearch ? undefined : setSearchQuery}
        onClearAll={handleClearAll}
        onRemoveDynamicTag={handleRemoveDynamicTag}
        onAdjustTagTemperature={(val, delta, label) => {
          const matchedTag = dynamicTags.find((t) => t.value === val);
          const kind: RuleKind =
            matchedTag?.type === "source"
              ? "source"
              : matchedTag?.type === "entity"
                ? "entity"
                : "topic";
          handleAdjustTagTemperature(val, delta, label, kind);
        }}
        onRecordVectorVote={(tokens, dir) => {
          if (tokens[0]) {
            handleAdjustTagTemperature(tokens[0], dir === "up" ? 1 : -1, tokens[0], "topic");
          }
        }}
        isCategoriesMode={isCategoriesMode}
        hideViewFilterPill={hideViewFilterPill}
      />

      <span className="controls-divider feed-layout-divider" aria-hidden="true" />

      {/* Compact 3-Mode Layout Switcher aligned beneath Display Modifiers */}
      <LayoutSwitcher
        layoutMode={layoutMode}
        onChangeLayoutMode={handleSetLayoutMode}
      />
    </section>
  );

  const isSuggestedSourcesView =
    (orderedItems.length > 0 &&
      orderedItems.every((item) => item.source_url === "valet://system/suggestions")) ||
    dynamicTags.some(
      (f) =>
        f.type === "source" &&
        (f.value.toLowerCase() === "suggested subscriptions" ||
          f.value.toLowerCase() === "suggested sources")
    );

  // Pull-to-refresh space above top of feed (visible only when pulled down at scrollY <= 0)
  const [pullDistance, setPullDistance] = useState<number>(0);
  const [isPullRefreshing, setIsPullRefreshing] = useState<boolean>(false);
  const pullAccumRef = useRef<number>(0);
  const isPullRefreshingRef = useRef<boolean>(false);
  const touchStartYRef = useRef<number | null>(null);
  const pullTimerRef = useRef<number | null>(null);
  const safetyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const finishRefresh = () => {
      if (!isPullRefreshingRef.current) return;
      isPullRefreshingRef.current = false;
      setIsPullRefreshing(false);
      if (safetyTimerRef.current) {
        window.clearTimeout(safetyTimerRef.current);
        safetyTimerRef.current = null;
      }
    };

    const triggerRefresh = () => {
      if (isPullRefreshingRef.current) return;
      isPullRefreshingRef.current = true;
      pullAccumRef.current = 0;
      setPullDistance(0);
      setIsPullRefreshing(true);
      if (pullTimerRef.current) {
        window.clearTimeout(pullTimerRef.current);
        pullTimerRef.current = null;
      }
      window.dispatchEvent(new Event("valet:content-refresh"));
      if (safetyTimerRef.current) window.clearTimeout(safetyTimerRef.current);
      safetyTimerRef.current = window.setTimeout(finishRefresh, 2500);
    };

    const handleWheel = (e: WheelEvent) => {
      if (window.scrollY > 2 || isPullRefreshingRef.current) {
        if (pullAccumRef.current > 0) {
          pullAccumRef.current = 0;
          setPullDistance(0);
        }
        return;
      }
      if (e.deltaY < -3) {
        pullAccumRef.current = Math.min(180, pullAccumRef.current + Math.abs(e.deltaY));
        const nextDist = Math.min(72, Math.round((pullAccumRef.current / 140) * 72));
        setPullDistance(nextDist);
        if (pullAccumRef.current >= 140) {
          triggerRefresh();
          return;
        }
        if (pullTimerRef.current) window.clearTimeout(pullTimerRef.current);
        pullTimerRef.current = window.setTimeout(() => {
          pullAccumRef.current = 0;
          setPullDistance(0);
        }, 260);
      }
    };

    const handleTouchStart = (e: TouchEvent) => {
      if (window.scrollY <= 2 && e.touches.length === 1 && !isPullRefreshingRef.current) {
        touchStartYRef.current = e.touches[0].clientY;
      } else {
        touchStartYRef.current = null;
      }
    };

    const handleTouchMove = (e: TouchEvent) => {
      if (touchStartYRef.current === null || window.scrollY > 2 || isPullRefreshingRef.current) return;
      const delta = Math.max(0, e.touches[0].clientY - touchStartYRef.current);
      pullAccumRef.current = delta;
      setPullDistance(Math.min(72, Math.round(delta * 0.75)));
    };

    const handleTouchEnd = () => {
      if (touchStartYRef.current !== null && pullAccumRef.current >= 80) {
        triggerRefresh();
      } else {
        pullAccumRef.current = 0;
        setPullDistance(0);
      }
      touchStartYRef.current = null;
    };

    window.addEventListener("wheel", handleWheel, { passive: true });
    window.addEventListener("touchstart", handleTouchStart, { passive: true });
    window.addEventListener("touchmove", handleTouchMove, { passive: true });
    window.addEventListener("touchend", handleTouchEnd, { passive: true });
    window.addEventListener("valet:content-refreshed", finishRefresh);
    return () => {
      window.removeEventListener("wheel", handleWheel);
      window.removeEventListener("touchstart", handleTouchStart);
      window.removeEventListener("touchmove", handleTouchMove);
      window.removeEventListener("touchend", handleTouchEnd);
      window.removeEventListener("valet:content-refreshed", finishRefresh);
      if (pullTimerRef.current) window.clearTimeout(pullTimerRef.current);
      if (safetyTimerRef.current) window.clearTimeout(safetyTimerRef.current);
    };
  }, []);

  const pullReady = pullDistance >= 64;

  return (
    <div className="feed-view feed-container">
      {portalTarget ? createPortal(unifiedBar, portalTarget) : unifiedBar}

      <div
        aria-hidden={pullDistance === 0}
        style={{
          height: `${pullDistance}px`,
          overflow: "hidden",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          transition: pullDistance === 0 ? "height 0.18s ease" : "none",
        }}
      >
        {pullDistance > 10 && (
          <div
            style={{
              width: "44px",
              height: "44px",
              borderRadius: "50%",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              background: pullReady ? "var(--color-accent-default)" : "var(--surface-card)",
              color: pullReady ? "#ffffff" : "var(--color-foreground-secondary)",
              border: `1px solid ${pullReady ? "var(--color-accent-default)" : "var(--border-subtle)"}`,
              boxShadow: "0 2px 8px rgba(0, 0, 0, 0.08)",
              transform: `scale(${Math.min(1, 0.65 + (pullDistance / 72) * 0.35)}) rotate(${Math.round((pullDistance / 72) * 180)}deg)`,
              transition: "background 0.15s ease, color 0.15s ease",
            }}
            title={pullReady ? "Release to refresh feed" : "Pull to refresh feed"}
          >
            <Icon name="refresh" size="lg" />
          </div>
        )}
      </div>

      {isSuggestedSourcesView && (
        <SuggestionTopicBar
          preferences={preferences}
          onUpdatePreferences={onUpdatePreferences}
          onTopicAdded={(label) => {
            showToast(`Added "${label}" as a priority tag in My Algorithm`, () => {});
          }}
        />
      )}

      {/* Main Stream of Articles (Stream or Grid layout) */}
      {isPullRefreshing ? (
        <FeedSkeleton count={8} />
      ) : (
      <main
        ref={streamRef}
        tabIndex={-1}
        className={`feed-stream feed-stream-${layoutMode}`}
        style={
          layoutMode !== "list"
            ? ({ "--feed-grid-cols": gridCols } as React.CSSProperties)
            : undefined
        }
        aria-label="Feed"
      >
        {activeRows.length === 0 ? (
          <EmptyState
            className="feed-empty-state"
            icon={<Icon name="newspaper" size="lg" />}
            title="No articles matched"
            description={
              candidateItems.length === 0
                ? "No articles found. Add your favorite RSS or Web feeds in Settings or enable raw content."
                : "No items match your active filters or preferences."
            }
            action={
              (hasAnyFiltersActive || candidateItems.length === 0) ? (
                <div className="feed-empty-actions">
                  {searchQuery.trim() && (
                    <button
                      type="button"
                      className="primary-btn"
                      onClick={() => {
                        const label = searchQuery.trim();
                        const previousPrefs = preferences;
                        const nextPrefs = upsertRule(preferences, {
                          kind: "topic",
                          label,
                          action: "more",
                          insertAtTop: true,
                        });
                        onUpdatePreferences(nextPrefs);
                        showToast(`Added "${label}" as a priority tag in My Algorithm`, () => {
                          onUpdatePreferences(previousPrefs);
                        });
                      }}
                    >
                      + Add &ldquo;{searchQuery.trim()}&rdquo; as priority tag
                    </button>
                  )}
                  {hasAnyFiltersActive && (
                    <button
                      type="button"
                      className="secondary-btn"
                      onClick={handleClearAll}
                    >
                      Reset All Filters
                    </button>
                  )}
                  {candidateItems.length === 0 && (
                    <button
                      type="button"
                      className="primary-btn"
                      onClick={onOpenSettings}
                    >
                      Go to Settings
                    </button>
                  )}
                  {!isSuggestedSourcesView && (
                    <button
                      type="button"
                      className="secondary-btn"
                      onClick={() => {
                        window.dispatchEvent(new CustomEvent("valet-open-suggested-sources"));
                      }}
                    >
                      Find feeds →
                    </button>
                  )}
                </div>
              ) : undefined
            }
          />
        ) : (
          activeRows.flatMap((row) =>
            row.slots.map((slot) => {
              if (slot.type === "gap") {
                return (
                  <div
                    key={slot.key}
                    className="feed-card-gap-slot"
                    aria-hidden="true"
                  />
                );
              }

              const processedEntry = processedById.get(slot.id);
              if (!processedEntry) return null;
              const { item, scoreData } = processedEntry;
              const dismissedState = dismissedMap.get(item.id);

              const activeCategoryTagSet = new Set(
                dynamicTags
                  .filter((t) => t.type === "category")
                  .map((t) => t.value.toLowerCase())
              );
              const activeCategoryIdSet = new Set(activeCategoryIds);

              const extraTags: FeedCardExtraTag[] = [];
              const paths = effectiveClassifierState?.assignments?.[item.id] || [];
              if (paths.length > 0 && effectiveClassifierState) {
                const splitMap = new Map<
                  string,
                  { label: string; nodeId: string; pathTooltip: string; score: number }
                >();
                for (const p of paths) {
                  const chain = findClassifierNodeAncestry(effectiveClassifierState.tree, p.nodeId);
                  if (chain && chain.length > 0) {
                    chain.forEach((node, idx) => {
                      const pathSoFar = chain
                        .slice(0, idx + 1)
                        .map((c) => c.label)
                        .join(" › ");
                      const existing = splitMap.get(node.id);
                      if (!existing || p.score > existing.score) {
                        splitMap.set(node.id, {
                          label: node.label,
                          nodeId: node.id,
                          pathTooltip: `${pathSoFar} — ${Math.round(p.score * 100)}% (${p.score.toFixed(2)})`,
                          score: p.score,
                        });
                      }
                    });
                  } else {
                    p.pathLabels.forEach((lbl, idx) => {
                      const key = `lbl:${lbl.toLowerCase()}`;
                      const pathSoFar = p.pathLabels.slice(0, idx + 1).join(" › ");
                      const existing = splitMap.get(key);
                      if (!existing || p.score > existing.score) {
                        splitMap.set(key, {
                          label: lbl,
                          nodeId: p.nodeId,
                          pathTooltip: `${pathSoFar} — ${Math.round(p.score * 100)}% (${p.score.toFixed(2)})`,
                          score: p.score,
                        });
                      }
                    });
                  }
                }

                for (const t of splitMap.values()) {
                  const isActive = onCategoryTagClick
                    ? activeCategoryIdSet.has(t.nodeId)
                    : activeCategoryTagSet.has(t.label.toLowerCase()) ||
                    (isCategoriesMode && activeCategoryIdSet.has(t.nodeId));
                  extraTags.push({
                    label: t.label,
                    active: isActive,
                    tooltip: isCategoriesMode
                      ? `${t.pathTooltip} (click to filter feed; Shift/Ctrl+click to add/toggle)`
                      : isActive
                        ? `Active filter "${t.label}" — ${t.pathTooltip} (click to clear; Shift/Ctrl+click to toggle)`
                        : `${t.pathTooltip} (click to filter feed; Shift/Ctrl+click to add/toggle)`,
                    onClick: (e) => {
                      if (onCategoryTagClick) {
                        onCategoryTagClick(t.nodeId, t.label, e);
                      } else {
                        handleFilterByCategory(
                          t.label,
                          Boolean(e?.shiftKey || e?.ctrlKey || e?.metaKey)
                        );
                      }
                    },
                  });
                }
              }

              return (
                <FeedCard
                  key={item.id}
                  item={item}
                  preferences={preferences}
                  scoreData={scoreData}
                  layoutMode={layoutMode}
                  extraTags={extraTags}
                  rating={
                    getArticleVote(preferences, item.id) === "up"
                      ? "hot"
                      : getArticleVote(preferences, item.id) === "down"
                        ? "not"
                        : null
                  }
                  onSelect={(it) => onSelectItem(it, orderedItems)}
                  onFilterBySource={handleFilterBySource}
                  onFilterByEntity={handleFilterByEntity}
                  onToggleFollowStory={handleToggleFollowStory}
                  onToggleRead={handleToggleReadFromCard}
                  onRate={handleRateCard}
                  onAdjustTagTemperature={handleAdjustTagTemperature}
                  onSwipeDismiss={handleSwipeDismiss}
                  onOpenSettingsTab={onOpenSettingsTab || (() => onOpenSettings())}
                  isDismissed={Boolean(dismissedState)}
                  tumblingDirection={dismissedState?.direction || null}
                  isCollapsing={false}
                />
              );
            })
          )
        )}
      </main>
      )}

      {!isSuggestedSourcesView && activeRows.length > 0 && (
        <div
          style={{
            display: "flex",
            justifyContent: "center",
            padding: "20px 0 36px",
          }}
        >
          <button
            type="button"
            className="secondary-btn"
            onClick={() => {
              window.dispatchEvent(new CustomEvent("valet-open-suggested-sources"));
            }}
          >
            Looking for more to read? Find feeds →
          </button>
        </div>
      )}

      {/* Floating Vote Chip Picker (post-vote topic/source steering) */}
      {votePicker && (
        <VoteChipPicker
          articleTitle={votePicker.articleTitle}
          direction={votePicker.direction}
          tokens={votePicker.tokens}
          preferences={preferences}
          onApplyTokenRule={(tok: ArticleTagToken, action: RuleAction | null) => {
            const nextPrefs = action
              ? upsertRule(preferences, {
                  kind: tok.kind,
                  label: tok.label,
                  action,
                  insertAtTop: true,
                })
              : removeRule(preferences, `${tok.kind}:${tok.key}`);
            onUpdatePreferences(nextPrefs);
          }}
          onUndo={() => {
            handleUndoEntry(votePicker.undoItem);
            setVotePicker(null);
          }}
          onDismiss={() => setVotePicker(null)}
        />
      )}

      {/* Floating Undo Toast Notification (<Toast> already provides role="status" aria-live="polite") */}
      {toast && (
        <Toast
          message={toast.message}
          actionLabel="Undo"
          onAction={() => {
            toast.onUndo();
            setToast(null);
          }}
          onDismiss={() => setToast(null)}
        />
      )}
    </div>
  );
}
