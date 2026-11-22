import React, { useState, useEffect, useCallback, useMemo } from "react";
import { createPortal } from "react-dom";
import type { HydratedContentRecord } from "../../../db/schema";
import type {
  ClassifierNode,
  ClassifierPublicState,
} from "../../../agent/hierarchical_classifier";
import { FeedCard, type FeedCardExtraTag } from "./FeedCard";
import { LayoutSwitcher, FeedLayoutMode } from "../common/LayoutSwitcher";
import { FeedFilterBar } from "./FeedFilterBar";
import {
  TagPreferencesState,
  DEFAULT_PREFERENCES,
  calculateArticleEffectiveScore,
  formatTemperature,
  formatWeightLabel,
  getTokenWeight,
  isTokenMuted,
  getArticleVote,
  normalizeTagKey,
  extractArticleTags,
  recordVectorVote,
  DEBUG,
} from "../../utils/algorithm";
import {
  UI_STORAGE_KEYS,
  readStoredBoolean,
  writeStoredBoolean,
  readStoredString,
  writeStoredString,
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
  direction: "left" | "right";
  isCollapsing: boolean;
  isHidden: boolean;
  collapseTimer: ReturnType<typeof setTimeout>;
  hideTimer: ReturnType<typeof setTimeout>;
}

interface SwipedUndoItem {
  id: number;
  title: string;
  direction: "left" | "right";
  previousPrefs: TagPreferencesState;
  wasRead: boolean;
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
  onNavigateToFeedFilter?: (
    type: "source" | "entity" | "category",
    value: string,
    additive: boolean
  ) => void;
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
  initialTagFilter = null,
  classifierState: propClassifierState,
  activeCategoryIds = [],
  onCategoryTagClick,
  isCategoriesMode = false,
  tasteScores = {},
  onNavigateToFeedFilter,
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
      } catch {}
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

  // Persistent toggles for unprocessed raw items and already-read articles
  const [includeRawContent, setIncludeRawContent] = useState<boolean>(() =>
    readStoredBoolean(UI_STORAGE_KEYS.INCLUDE_RAW, true)
  );

  const handleToggleIncludeRaw = () => {
    setIncludeRawContent((prev) => {
      const next = !prev;
      writeStoredBoolean(UI_STORAGE_KEYS.INCLUDE_RAW, next);
      return next;
    });
  };

  const handleSetLayoutMode = (mode: FeedLayoutMode) => {
    setLayoutMode(mode);
    writeStoredString(UI_STORAGE_KEYS.READING_LAYOUT, mode);
  };

  // Dynamic filter tags clicked from cards (unified into the single filter bar)
  const [dynamicTags, setDynamicTags] = useState<DynamicFilterTag[]>([]);
  const [unreadOnly, setUnreadOnly] = useState<boolean>(false);
  const [includeReadContent, setIncludeReadContent] = useState<boolean>(() =>
    readStoredBoolean(UI_STORAGE_KEYS.INCLUDE_READ, true)
  );
  const [searchQuery, setSearchQuery] = useState<string>("");

  const handleToggleIncludeRead = useCallback(() => {
    if (unreadOnly) {
      setUnreadOnly(false);
      setIncludeReadContent(true);
      writeStoredBoolean(UI_STORAGE_KEYS.INCLUDE_READ, true);
      return;
    }
    setIncludeReadContent((prev) => {
      const next = !prev;
      writeStoredBoolean(UI_STORAGE_KEYS.INCLUDE_READ, next);
      return next;
    });
  }, [unreadOnly]);

  // Sync persistent Read, Raw, and layout preferences across browser tabs
  useEffect(() => {
    const handleStorage = (e: StorageEvent) => {
      if (e.key === UI_STORAGE_KEYS.INCLUDE_READ) {
        setIncludeReadContent(
          e.newValue === "true" ? true : e.newValue === "false" ? false : true
        );
      } else if (e.key === UI_STORAGE_KEYS.INCLUDE_RAW) {
        setIncludeRawContent(
          e.newValue === "true" ? true : e.newValue === "false" ? false : true
        );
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

  // Swipe dismiss state with delayed gap collapse
  const [dismissedMap, setDismissedMap] = useState<Map<number, DismissedCardState>>(new Map());
  const [undoStack, setUndoStack] = useState<SwipedUndoItem[]>([]);

  // Cleanup active collapse timers on unmount
  useEffect(() => {
    return () => {
      dismissedMap.forEach((entry) => {
        clearTimeout(entry.collapseTimer);
        clearTimeout(entry.hideTimer);
      });
    };
  }, [dismissedMap]);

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

  // Adjust weight for any token (category, entity, or source)
  const handleAdjustTagTemperature = useCallback(
    (tagName: string, delta: number, description?: string) => {
      const key = normalizeTagKey(tagName);
      const current = getTokenWeight(preferences, key);
      const nextWeight = Math.max(-3, Math.min(3, current + delta));
      const previous = { ...preferences };

      const existingWeights = { ...(preferences.tokenWeights || preferences.tagTemperatures || {}) };
      if (nextWeight === 0) {
        delete existingWeights[key];
      } else {
        existingWeights[key] = nextWeight;
      }

      // Also mirror to votedVectors as a 1-tag vector so vector scoring includes it directly
      const existingVectors = { ...(preferences.votedVectors || {}) };
      if (nextWeight === 0) {
        delete existingVectors[key];
      } else {
        existingVectors[key] = {
          id: key,
          tags: [key],
          weight: nextWeight,
          label: description || tagName,
          updatedAt: Date.now(),
        };
      }

      const nextPrefs: TagPreferencesState = {
        ...preferences,
        tokenWeights: existingWeights,
        tagTemperatures: existingWeights,
        votedVectors: existingVectors,
      };

      onUpdatePreferences(nextPrefs);

      const symbol = delta > 0 ? "▲" : "▼";
      const actionName = delta > 0 ? "Upvoted" : "Downvoted";
      const label = description || tagName;
      showToast(`${symbol} Valet tuned: ${actionName} "${label}" (${formatWeightLabel(nextWeight)})`, () => {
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
      setUnreadOnly(true);
    }
  }, [initialTagFilter, handleFilterByTokenSet]);

  const handleRemoveDynamicTag = (tagToRemove: DynamicFilterTag) => {
    setDynamicTags((prev) => prev.filter((t) => t.id !== tagToRemove.id));
  };

  const handleUnmuteTag = (tagKey: string) => {
    const previous = { ...preferences };
    const nextMuted = { ...(preferences.tokenMuted || preferences.tagMuted || {}) };
    delete nextMuted[tagKey];

    const nextPrefs: TagPreferencesState = {
      ...preferences,
      tokenMuted: nextMuted,
      tagMuted: nextMuted,
    };
    onUpdatePreferences(nextPrefs);
    showToast(`Unblocked "${tagKey}"`, () => {
      onUpdatePreferences(previous);
    });
  };

  // 'All Briefs' resets temporary filters while keeping persistent Read/Raw toggles
  const handleClearAll = () => {
    onChangeMode("all");
    setDynamicTags([]);
    setUnreadOnly(false);
    setSearchQuery("");
  };

  // Toggle or select a preset mode
  const handleToggleMode = (modeId: string) => {
    if (activeMode === modeId) {
      onChangeMode("all");
    } else {
      onChangeMode(modeId);
    }
  };

  // Content Steering on Article Cards: Up/downvoting an article records its combination of tags as a vector
  const handleRateCard = (item: HydratedContentRecord, rating: "hot" | "not") => {
    const previousPrefs = { ...preferences };
    const direction = rating === "hot" ? "up" : "down";
    const tags = extractArticleTags(item);

    const { nextPrefs, newWeight } = recordVectorVote(
      preferences,
      tags,
      direction,
      item.id
    );

    onUpdatePreferences(nextPrefs);

    const symbol = direction === "up" ? "▲" : "▼";
    const actionDesc =
      newWeight === 0
        ? "Reset vector to neutral"
        : newWeight > 0
        ? `Upvoted vector (offset: +${newWeight})`
        : `Downvoted vector (offset: ${newWeight})`;

    // Human-readable summary of tags in this vector
    const displayTags = (item.analysis?.keyEntities && item.analysis.keyEntities.length > 0)
      ? item.analysis.keyEntities.slice(0, 3)
      : tags.slice(0, 3);
    const tagSummary = displayTags.join(", ");

    showToast(
      `${symbol} Valet vector tuned: ${actionDesc} [${tagSummary}].`,
      () => {
        onUpdatePreferences(previousPrefs);
      }
    );
  };

  // Helper to undo any swiped entry from undo stack
  const handleUndoEntry = useCallback(
    (entry: SwipedUndoItem) => {
      setDismissedMap((curr) => {
        const existing = curr.get(entry.id);
        if (existing) {
          clearTimeout(existing.collapseTimer);
          clearTimeout(existing.hideTimer);
          const next = new Map(curr);
          next.delete(entry.id);
          return next;
        }
        return curr;
      });

      onMarkRead?.(entry.id, entry.wasRead);
      onUpdatePreferences(entry.previousPrefs);

      setUndoStack((stack) => {
        const remaining = stack.filter((u) => u.id !== entry.id);
        if (remaining.length > 0) {
          const prevEntry = remaining[remaining.length - 1];
          const prevSymbol = prevEntry.direction === "right" ? "▲" : "▼";
          const prevVerb = prevEntry.direction === "right" ? "Upvoted" : "Downvoted";
          showToast(
            `${prevSymbol} Marked read & ${prevVerb} "${prevEntry.title}"`,
            () => handleUndoEntry(prevEntry)
          );
        } else {
          setToast(null);
        }
        return remaining;
      });
    },
    [onMarkRead, onUpdatePreferences, showToast]
  );

  // Swipe Dismiss Gesture Handler (Touch / Pointer drag deliberate swipe)
  // Left: Downvote vector + Mark as Read + Tumble left off screen
  // Right: Upvote vector + Mark as Read + Tumble right off screen
  // Gap is held open for 2.2 seconds before slowly collapsing so user can swipe multiple cards without layout shift!
  const handleSwipeDismiss = useCallback(
    (item: HydratedContentRecord, swipeDirection: "left" | "right") => {
      const id = item.id;
      const title = item.analysis?.title || item.source_name || `Brief #${id}`;
      const previousPrefs = { ...preferences };
      const wasRead = Boolean(item.is_read);

      // 1. Mark article as read immediately in database & state
      onMarkRead?.(id, true);

      // 2. Adjust personal vector weights
      const direction = swipeDirection === "right" ? "up" : "down";
      const tags = extractArticleTags(item);
      const { nextPrefs } = recordVectorVote(preferences, tags, direction, id);
      onUpdatePreferences(nextPrefs);

      // 3. Clear existing timers if any
      setDismissedMap((prev) => {
        const existing = prev.get(id);
        if (existing) {
          clearTimeout(existing.collapseTimer);
          clearTimeout(existing.hideTimer);
        }

        // Schedule delayed gap collapse:
        // Keep card gap open for 2200ms so user can swipe subsequent cards without layout shift
        const collapseTimer = setTimeout(() => {
          setDismissedMap((curr) => {
            const entry = curr.get(id);
            if (!entry) return curr;
            const next = new Map(curr);
            next.set(id, { ...entry, isCollapsing: true });
            return next;
          });
        }, 2200);

        // Once collapsed (2200ms + 500ms = 2700ms), hide completely
        const hideTimer = setTimeout(() => {
          setDismissedMap((curr) => {
            const entry = curr.get(id);
            if (!entry) return curr;
            const next = new Map(curr);
            next.set(id, { ...entry, isHidden: true });
            return next;
          });
        }, 2700);

        const next = new Map(prev);
        next.set(id, {
          direction: swipeDirection,
          isCollapsing: false,
          isHidden: false,
          collapseTimer,
          hideTimer,
        });
        return next;
      });

      // 4. Update Undo Stack & Show Undo Toast
      const undoItem: SwipedUndoItem = {
        id,
        title,
        direction: swipeDirection,
        previousPrefs,
        wasRead,
      };

      setUndoStack((prev) => [...prev, undoItem]);

      const symbol = swipeDirection === "right" ? "▲" : "▼";
      const verb = swipeDirection === "right" ? "Upvoted" : "Downvoted";
      const toastMsg = `${symbol} Marked read & ${verb} "${title}"`;

      showToast(toastMsg, () => handleUndoEntry(undoItem));
    },
    [preferences, onMarkRead, onUpdatePreferences, showToast, handleUndoEntry]
  );

  const candidateItems = useMemo(() => {
    return items.filter((item) => {
      const isRaw = item.status === "pending" || item.status === "processing";
      if (isRaw && !includeRawContent) return false;
      return true;
    });
  }, [items, includeRawContent]);

  const rawCount = items.filter(
    (item) => item.status === "pending" || item.status === "processing"
  ).length;

  const followedCount = candidateItems.filter((i) => i.is_followed).length;
  const urgentCount = candidateItems.filter(
    (i) => (i.analysis?.relevanceScore && i.analysis.relevanceScore >= 75) || (i.scout_score && i.scout_score >= 75)
  ).length;
  const readCount = candidateItems.filter((i) => i.is_read).length;

  // Calculate effective scores and filter items
  const processedItems = useMemo(() => {
    const scored = candidateItems.map((item) => {
      const paths = effectiveClassifierState?.assignments?.[item.id] || [];
      const categoryLabels = Array.from(
        new Set(paths.flatMap((p) => p.pathLabels))
      );
      const tasteScore = tasteScores[item.id] ?? 0;
      const scoreData = calculateArticleEffectiveScore(item, preferences, {
        categoryLabels,
        tasteScore,
      });
      return { item, scoreData };
    });

    const filtered = scored.filter(({ item, scoreData }) => {
      // 0. Read Filter: exclude read items if read toggle is off or unreadOnly is active
      if ((!includeReadContent || unreadOnly) && item.is_read) return false;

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

    // Sort by:
    // 1. Followed stories first
    // 2. Rank score descending (multiplicative formula with HN decay)
    // 3. Publication / creation time
    return filtered.sort((a, b) => {
      const followA = a.item.is_followed ? 1 : 0;
      const followB = b.item.is_followed ? 1 : 0;
      if (followB !== followA) {
        return followB - followA;
      }

      if (b.scoreData.rankScore !== a.scoreData.rankScore) {
        return b.scoreData.rankScore - a.scoreData.rankScore;
      }
      const timeA = new Date(a.item.published_at || a.item.created_at).getTime();
      const timeB = new Date(b.item.published_at || b.item.created_at).getTime();
      return timeB - timeA;
    });
  }, [
    candidateItems,
    preferences,
    dynamicTags,
    activeMode,
    unreadOnly,
    includeReadContent,
    searchQuery,
    effectiveClassifierState,
    tasteScores,
  ]);

  // Active visible card order as displayed to the user for sequential reader navigation
  const orderedItems = useMemo(() => {
    return processedItems
      .filter(({ item }) => !dismissedMap.get(item.id)?.isHidden)
      .map(({ item }) => item);
  }, [processedItems, dismissedMap]);

  // Console output for feed ranking debug data
  useEffect(() => {
    if (!DEBUG || processedItems.length === 0) return;
    console.group(`[Valet Feed Debug] ${processedItems.length} Articles Ranked`);
    console.table(
      processedItems.slice(0, 15).map(({ item, scoreData }, idx) => ({
        Rank: idx + 1,
        Score: scoreData.rankScore.toFixed(2),
        Base: scoreData.baseValue,
        AI: scoreData.aiScore,
        Source: `${item.source_name || "Unknown"} (${scoreData.sourceWeight >= 0 ? "+" : ""}${scoreData.sourceWeight})`,
        SrcMult: `${scoreData.sourceMultiplier?.toFixed(2)}×`,
        VecMult: `${scoreData.vectorMultiplier?.toFixed(2)}×`,
        Age:
          scoreData.ageHours < 1
            ? `${Math.round(scoreData.ageHours * 60)}m`
            : `${scoreData.ageHours.toFixed(1)}h`,
        Decay: `${scoreData.decayFactor.toFixed(2)}×`,
        Title: (item.analysis?.title || item.source_name || `#${item.id}`).slice(0, 50),
      }))
    );
    console.log(
      "--- TOP 5 RANKED ARTICLES DEBUG DUMPS (COPY/PASTEABLE) ---\n" +
        processedItems
          .slice(0, 5)
          .map(
            ({ item, scoreData }, idx) =>
              `=== #${idx + 1} "${item.analysis?.title || item.source_name}" (Score: ${scoreData.rankScore.toFixed(2)}) ===\n` +
              scoreData.debugTooltip
          )
          .join("\n\n")
    );
    console.groupEnd();
  }, [processedItems]);

  const isAllActive = activeMode === "all" && dynamicTags.length === 0 && !unreadOnly;
  const isFavouritesActive = activeMode === "following" || activeMode === "favourites";
  const isUrgentActive = activeMode === "urgent" || activeMode === "high-relevance";
  const mutedDict = preferences.tokenMuted || preferences.tagMuted || {};
  const mutedTagKeys = Object.keys(mutedDict).filter(
    (k) => mutedDict[k]
  );
  const hasAnyFiltersActive =
    activeMode !== "all" ||
    dynamicTags.length > 0 ||
    mutedTagKeys.length > 0 ||
    unreadOnly ||
    Boolean(searchQuery.trim());

  const unifiedBar = (
    <section
      className={`feed-unified-bar ${portalTarget ? "in-header-row-2" : ""}`}
      aria-label="Unified feed controls and filters"
    >
      {/* Compact 3-Mode Layout Switcher */}
      <LayoutSwitcher
        layoutMode={layoutMode}
        onChangeLayoutMode={handleSetLayoutMode}
      />

      <span className="controls-divider" aria-hidden="true" />

      {/* Unified Filter Pills Container */}
      <FeedFilterBar
        isAllActive={isAllActive}
        isFavouritesActive={isFavouritesActive}
        isUrgentActive={isUrgentActive}
        followedCount={followedCount}
        urgentCount={urgentCount}
        rawCount={rawCount}
        readCount={readCount}
        includeRawContent={includeRawContent}
        includeReadContent={includeReadContent && !unreadOnly}
        unreadOnly={unreadOnly}
        dynamicTags={dynamicTags}
        mutedTagKeys={mutedTagKeys}
        preferences={preferences}
        hasAnyFiltersActive={hasAnyFiltersActive}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        onClearAll={handleClearAll}
        onToggleMode={handleToggleMode}
        onToggleIncludeRaw={handleToggleIncludeRaw}
        onToggleIncludeRead={handleToggleIncludeRead}
        onRemoveDynamicTag={handleRemoveDynamicTag}
        onUnsetUnreadOnly={() => setUnreadOnly(false)}
        onUnmuteTag={handleUnmuteTag}
        onAdjustTagTemperature={handleAdjustTagTemperature}
        onRecordVectorVote={(tokens, dir) => {
          const { nextPrefs } = recordVectorVote(preferences, tokens, dir);
          onUpdatePreferences(nextPrefs);
        }}
        isCategoriesMode={isCategoriesMode}
      />
    </section>
  );

  return (
    <div className="feed-view feed-container">
      {portalTarget ? createPortal(unifiedBar, portalTarget) : unifiedBar}

      {/* Main Stream of Articles (Stream or Grid layout) */}
      <main className={`feed-stream feed-stream-${layoutMode}`} aria-label="Feed">
        {processedItems.length === 0 ? (
          <div className="feed-empty-state">
            <div className="empty-icon" aria-hidden="true">
              📰
            </div>
            <h3>No articles matched</h3>
            <p>
              {candidateItems.length === 0
                ? "No articles found. Add your favorite RSS or Web feeds in Settings or enable raw content."
                : "No items match your active filters or preferences."}
            </p>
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
          </div>
        ) : (
          processedItems.map(({ item, scoreData }) => {
            const dismissedState = dismissedMap.get(item.id);
            if (dismissedState?.isHidden) {
              return null;
            }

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
                onRate={handleRateCard}
                onAdjustTagTemperature={handleAdjustTagTemperature}
                onSwipeDismiss={handleSwipeDismiss}
                isDismissed={Boolean(dismissedState)}
                tumblingDirection={dismissedState?.direction || null}
                isCollapsing={Boolean(dismissedState?.isCollapsing)}
              />
            );
          })
        )}
      </main>

      {/* Floating Undo Toast Notification */}
      {toast && (
        <aside className="undo-toast" role="status" aria-live="polite">
          <div className="toast-content">
            <span className="toast-message">{toast.message}</span>
            <button
              type="button"
              className="toast-undo-btn"
              onClick={() => {
                toast.onUndo();
                setToast(null);
              }}
            >
              Undo
            </button>
          </div>
          <button
            type="button"
            className="toast-dismiss-btn"
            onClick={() => setToast(null)}
            aria-label="Dismiss toast"
          >
            ✕
          </button>
        </aside>
      )}
    </div>
  );
}
