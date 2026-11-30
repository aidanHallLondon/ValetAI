import React, { useState, useEffect, useRef, useCallback } from "react";
import type { SourceRecord, HydratedContentRecord } from "../../db/schema";
import { CONFIG } from "../../config";
import { formatHumanAge } from "../utils/time";
import {
  DEFAULT_PREFERENCES,
  ensurePreferencesV2,
  findRuleForToken,
  getRelativeRuleWeight,
  getRulesByAction,
  makeRuleKey,
  reorderRulesInGroup,
  upsertRule,
  type TagPreferencesState,
} from "../utils/algorithm";
import { SourceItemRow } from "./sources/SourceItemRow";
import { AddSourceModal } from "./sources/AddSourceModal";
import { SuggestedSourcesList } from "./sources/SuggestedSourcesList";
import { DurationPicker } from "./common/DurationPicker";
import { EmptyState } from "./common/EmptyState";
import { ContextualStatusBanner } from "./common/ContextualStatusBanner";
import { useToast } from "../context/ToastContext";
import type { SettingsTab } from "../utils/settingsNavigation";
import {
  DEFAULT_MAX_ARTICLE_AGE_DAYS,
  formatAgeDuration,
} from "../../utils/articleAge";

export interface GathererSectionProps {
  sources: SourceRecord[];
  items?: HydratedContentRecord[];
  onRefreshSources: () => Promise<void>;
  onRefreshItems?: () => Promise<void>;
  onTriggerRestart: () => Promise<void>;
  onNavigateToDb?: () => void;
  onNavigateToSettingsTab?: (tab: SettingsTab) => void;
  preferences?: TagPreferencesState;
  onUpdatePreferences?: (newPrefs: TagPreferencesState) => void;
  onNavigateToFeedWithTag?: (
    sourceName: string,
    type: "source" | "category" | "entity",
    filterMode?: "all" | "unread"
  ) => void;
  onNavigateToTags?: (sourceName: string) => void;
}

export interface SuggestedSource {
  id: string;
  name: string;
  url: string;
  site_url?: string;
  type: string;
  description: string;
  category: string;
  matchReason: string;
  suitabilityScore: number;
}

interface ActiveDragState {
  draggedId: number;
  startIndex: number;
  currentIndex: number;
  startY: number;
  offsetY: number;
  initialRowHeight: number;
}

/**
 * Ensures weights are strictly descending for the given order:
 * w(order[0]) > w(order[1]) > ... > w(order[N-1])
 * Guarantees no two sources ever have the same weight.
 */
function ensureStrictlyDescendingWeights(
  order: number[],
  weights: Record<number, number>
): Record<number, number> {
  const result = { ...weights };
  const N = order.length;
  if (N <= 1) return result;

  for (let i = 1; i < N; i++) {
    const prevId = order[i - 1];
    const currId = order[i];
    const prevW = result[prevId] ?? (N - (i - 1));
    const currW = result[currId] ?? (N - i);
    if (currW >= prevW) {
      result[currId] = prevW - 1;
    }
  }

  return result;
}

/**
 * Initializes order and unique descending weights from sources and existing preferences.
 * By default: top source #1 has weight N, counting down to 1 for the lowest.
 */
export function computeInitialOrderAndWeights(
  sourcesList: SourceRecord[],
  preferences?: TagPreferencesState
): { order: number[]; weights: Record<number, number> } {
  const N = sourcesList.length;
  if (N === 0) return { order: [], weights: {} };

  const isFeedbackSys = (s: SourceRecord) => s.url === "valet://system/feedback";

  const prefs = ensurePreferencesV2(
    preferences,
    sourcesList.map((s) => s.name)
  );
  const existingWList = sourcesList.map((s) => {
    const rule = findRuleForToken(prefs, s.name, "source");
    const w = rule ? getRelativeRuleWeight(prefs, s.name, "source") : null;
    return {
      id: s.id,
      isFeedback: isFeedbackSys(s),
      weight: typeof w === "number" && w !== 0 ? w : null,
      rank: rule ? rule.rank : null,
    };
  });

  const hasAnyPreference = existingWList.some((item) => item.weight !== null);
  const explicitWeights = existingWList
    .map((item) => item.weight)
    .filter((w): w is number => typeof w === "number");
  const maxExplicitWeight = explicitWeights.length > 0 ? Math.max(...explicitWeights) : N;

  let sortedSources: SourceRecord[];
  if (hasAnyPreference) {
    sortedSources = [...sourcesList].sort((a, b) => {
      const ruleA = findRuleForToken(prefs, a.name, "source");
      const ruleB = findRuleForToken(prefs, b.name, "source");
      const wA = ruleA
        ? getRelativeRuleWeight(prefs, a.name, "source")
        : isFeedbackSys(a)
          ? maxExplicitWeight + 1
          : 0;
      const wB = ruleB
        ? getRelativeRuleWeight(prefs, b.name, "source")
        : isFeedbackSys(b)
          ? maxExplicitWeight + 1
          : 0;
      if (wB !== wA) return wB - wA;
      return a.id - b.id;
    });
  } else {
    // Place built-in Valet Feedback at rank #1 by default when no explicit ordering is saved
    sortedSources = [...sourcesList].sort((a, b) => {
      const aFb = isFeedbackSys(a) ? 1 : 0;
      const bFb = isFeedbackSys(b) ? 1 : 0;
      if (bFb !== aFb) return bFb - aFb;
      return 0;
    });
  }

  const order = sortedSources.map((s) => s.id);
  const weights: Record<number, number> = {};

  if (hasAnyPreference) {
    order.forEach((id, idx) => {
      const s = sourcesList.find((src) => src.id === id);
      const rule = s ? findRuleForToken(prefs, s.name, "source") : undefined;
      if (rule) {
        weights[id] = N - idx;
      } else if (s && isFeedbackSys(s)) {
        weights[id] = maxExplicitWeight + 1;
      } else {
        weights[id] = N - idx;
      }
    });
    const sanitized = ensureStrictlyDescendingWeights(order, weights);
    return { order, weights: sanitized };
  } else {
    order.forEach((id, idx) => {
      weights[id] = N - idx;
    });
    return { order, weights };
  }
}

/**
 * Syncs the source order to V2 source rules for article scoring.
 */
function syncWeightsToPreferences(
  weights: Record<number, number>,
  sourcesList: SourceRecord[],
  prevPrefs?: TagPreferencesState,
  onUpdate?: (newPrefs: TagPreferencesState) => void
) {
  if (!onUpdate) return;
  let nextPrefs = ensurePreferencesV2(prevPrefs || DEFAULT_PREFERENCES);
  const sortedByWeight = [...sourcesList].sort(
    (a, b) => (weights[b.id] ?? 0) - (weights[a.id] ?? 0)
  );

  const orderedSourceKeys: string[] = [];
  for (const src of sortedByWeight) {
    const existing = findRuleForToken(nextPrefs, src.name, "source");
    if (existing?.action === "block" || existing?.action === "less") {
      continue;
    }
    nextPrefs = upsertRule(nextPrefs, {
      kind: "source",
      label: src.name,
      action: "more",
    });
    orderedSourceKeys.push(makeRuleKey("source", src.name));
  }

  const existingMoreNonSource = getRulesByAction(nextPrefs, "more")
    .filter((r) => r.kind !== "source")
    .map((r) => r.key);

  nextPrefs = reorderRulesInGroup(nextPrefs, "more", [
    ...orderedSourceKeys,
    ...existingMoreNonSource,
  ]);
  onUpdate(nextPrefs);
}

function cleanSiteHostname(urlStr?: string | null): string {
  if (!urlStr) return "";
  try {
    const u = new URL(urlStr);
    return u.hostname.replace(/^www\./, "");
  } catch {
    return urlStr.replace(/^https?:\/\//, "").replace(/^www\./, "").split("/")[0];
  }
}

export function GathererSection({
  sources,
  items = [],
  onRefreshSources,
  onRefreshItems,
  onTriggerRestart,
  onNavigateToDb,
  onNavigateToSettingsTab,
  preferences,
  onUpdatePreferences,
  onNavigateToFeedWithTag,
  onNavigateToTags,
}: GathererSectionProps) {
  const toast = useToast();
  // Modal toggle state for adding a source
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);

  // Per-source refreshing state
  const [refreshingId, setRefreshingId] = useState<number | null>(null);
  const [globalHarvesting, setGlobalHarvesting] = useState(false);
  const [retaggingAll, setRetaggingAll] = useState(false);
  const [retagProgress, setRetagProgress] = useState<{ current: number; total: number } | null>(null);
  const [retaggingIds, setRetaggingIds] = useState<Set<number>>(new Set());

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isImportingOpml, setIsImportingOpml] = useState(false);

  // Mandatory max article age setting (stored internally in days)
  const [maxArticleAgeDays, setMaxArticleAgeDays] = useState<number>(
    DEFAULT_MAX_ARTICLE_AGE_DAYS
  );
  const [isSavingMaxAge, setIsSavingMaxAge] = useState(false);
  const [maxAgeStatus, setMaxAgeStatus] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/settings/gatherer")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && typeof data?.maxArticleAgeDays === "number") {
          setMaxArticleAgeDays(data.maxArticleAgeDays);
        }
      })
      .catch(() => {
        // Ignore fetch errors in Storybook or offline sandboxes
      });
    return () => {
      active = false;
    };
  }, []);

  const handleMaxAgeChange = async (nextDays: number) => {
    const previousDays = maxArticleAgeDays;
    setMaxArticleAgeDays(nextDays);
    setIsSavingMaxAge(true);
    setMaxAgeStatus("Saving…");
    try {
      const res = await fetch("/api/settings/gatherer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ maxArticleAgeDays: nextDays }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || "Failed to update max article age");
      }
      const savedDays = data.maxArticleAgeDays ?? nextDays;
      setMaxArticleAgeDays(savedDays);
      setMaxAgeStatus(`Saved (${formatAgeDuration(savedDays)})`);
    } catch (err) {
      setMaxArticleAgeDays(previousDays);
      setMaxAgeStatus(null);
      toast.error(err instanceof Error ? err.message : "Failed to save max article age");
    } finally {
      setIsSavingMaxAge(false);
    }
  };

  const handleExportOpml = () => {
    window.open("/api/sources/opml/export", "_blank");
  };

  const handleImportOpmlFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsImportingOpml(true);
    try {
      const text = await file.text();
      const res = await fetch("/api/sources/opml/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ opml: text }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to import OPML");
      }
      toast.success(`Imported ${data.imported} feeds (${data.updated} updated) from OPML!`);
      await onRefreshSources();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      toast.error(`OPML Import failed: ${msg}`);
    } finally {
      setIsImportingOpml(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  // Initial order & unique descending weights computation
  const initialDataRef = useRef<{ order: number[]; weights: Record<number, number> } | null>(null);
  if (!initialDataRef.current) {
    initialDataRef.current = computeInitialOrderAndWeights(sources, preferences);
  }

  // Active state
  const [orderedSourceIds, setOrderedSourceIds] = useState<number[]>(initialDataRef.current.order);
  const [sourceWeights, setSourceWeights] = useState<Record<number, number>>(initialDataRef.current.weights);

  // Active pointer drag state for real-time card motion
  const [activeDrag, setActiveDrag] = useState<ActiveDragState | null>(null);
  const activeDragRef = useRef<ActiveDragState | null>(null);

  // Hysteresis refs: tracks target order & weights during rapid in-place clicks
  const targetOrderRef = useRef<number[]>(orderedSourceIds);
  const targetWeightsRef = useRef<Record<number, number>>(sourceWeights);
  const hysteresisTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sourceRowRefs = useRef<Map<number, HTMLDivElement>>(new Map());
  const [pendingScrollId, setPendingScrollId] = useState<number | null>(null);

  // Synchronize when sources are added/removed from parent
  useEffect(() => {
    const incomingIds = sources.map((s) => s.id);
    if (orderedSourceIds.length === 0 && incomingIds.length > 0) {
      const initialized = computeInitialOrderAndWeights(sources, preferences);
      setOrderedSourceIds(initialized.order);
      setSourceWeights(initialized.weights);
      targetOrderRef.current = initialized.order;
      targetWeightsRef.current = initialized.weights;
      return;
    }

    const currentIdSet = new Set(orderedSourceIds);
    const hasNew = incomingIds.some((id) => !currentIdSet.has(id));
    const hasRemoved = orderedSourceIds.some((id) => !incomingIds.includes(id));

    if (hasNew || hasRemoved) {
      const preserved = orderedSourceIds.filter((id) => incomingIds.includes(id));
      const newlyAdded = incomingIds.filter((id) => !currentIdSet.has(id));
      const nextOrder = [...preserved, ...newlyAdded];

      // New feeds go low down in the list
      const minCurrentWeight =
        preserved.length > 0
          ? Math.min(...preserved.map((id) => sourceWeights[id] ?? 1))
          : 1;

      const nextWeights = { ...sourceWeights };
      newlyAdded.forEach((id, idx) => {
        nextWeights[id] = minCurrentWeight - (idx + 1);
      });

      const sanitized = ensureStrictlyDescendingWeights(nextOrder, nextWeights);
      setOrderedSourceIds(nextOrder);
      setSourceWeights(sanitized);
      targetOrderRef.current = nextOrder;
      targetWeightsRef.current = sanitized;
      syncWeightsToPreferences(sanitized, sources, preferences, onUpdatePreferences);
    }
  }, [sources]);

  // Clean up hysteresis timer on unmount
  useEffect(() => {
    return () => {
      if (hysteresisTimerRef.current) {
        clearTimeout(hysteresisTimerRef.current);
      }
    };
  }, []);

  // Scroll into view & pulse animation for newly added feeds
  useEffect(() => {
    if (pendingScrollId) {
      const el = sourceRowRefs.current.get(pendingScrollId);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
        el.classList.add("new-source-pulse");
        const timer = setTimeout(() => {
          el.classList.remove("new-source-pulse");
          setPendingScrollId(null);
        }, 2500);
        return () => clearTimeout(timer);
      }
    }
  }, [pendingScrollId, orderedSourceIds]);

  /**
   * Commits hysteresis reorder after the debounce window (650ms).
   * Runs FLIP animation so cards smoothly glide to their new positions.
   */
  const commitHysteresisReorder = useCallback(() => {
    if (hysteresisTimerRef.current) {
      clearTimeout(hysteresisTimerRef.current);
      hysteresisTimerRef.current = null;
    }

    const newOrder = [...targetOrderRef.current];
    const newWeights = { ...targetWeightsRef.current };

    // Persist new weights to algorithm preferences
    syncWeightsToPreferences(newWeights, sources, preferences, onUpdatePreferences);

    const orderChanged =
      newOrder.length !== orderedSourceIds.length ||
      newOrder.some((id, idx) => id !== orderedSourceIds[idx]);

    if (!orderChanged) return;

    toast.info("Source priority updated — this stays in sync with My Rules.");

    // 1. FIRST: Record bounding box top positions
    const firstTops = new Map<number, number>();
    orderedSourceIds.forEach((id) => {
      const el = sourceRowRefs.current.get(id);
      if (el) firstTops.set(id, el.getBoundingClientRect().top);
    });

    // 2. State update
    setOrderedSourceIds(newOrder);

    // 3. LAST, INVERT, PLAY on next animation frame
    requestAnimationFrame(() => {
      newOrder.forEach((id) => {
        const el = sourceRowRefs.current.get(id);
        const firstTop = firstTops.get(id);
        if (el && firstTop !== undefined) {
          const lastTop = el.getBoundingClientRect().top;
          const deltaY = firstTop - lastTop;
          if (deltaY !== 0) {
            el.style.transform = `translateY(${deltaY}px)`;
            el.style.transition = "none";
            void el.offsetHeight; // Force layout reflow
            el.style.transition = "transform 0.45s cubic-bezier(0.2, 0.8, 0.25, 1)";
            el.style.transform = "translateY(0)";

            setTimeout(() => {
              if (el) {
                el.style.transform = "";
                el.style.transition = "";
              }
            }, 470);
          }
        }
      });
    });
  }, [orderedSourceIds, sources, preferences, onUpdatePreferences]);

  /**
   * Upvote: Moves source UP by ONE place only (or increments if at top).
   * Holds position during rapid clicking via 650ms hysteresis debounce.
   */
  const handleVoteUp = (sourceId: number) => {
    const currentOrder = [...targetOrderRef.current];
    const currentWeights = { ...targetWeightsRef.current };
    const n = currentOrder.indexOf(sourceId);
    if (n === -1) return;

    if (n === 0) {
      // Top element: increment weight
      currentWeights[sourceId] = (currentWeights[sourceId] ?? 1) + 1;
    } else {
      // Inbetween/bottom element: move up by ONE place only!
      // s(n).weight = s(n-1).weight
      // s(n-1).weight = s(n-1).weight - 1
      const prevId = currentOrder[n - 1];
      const prevWeight = currentWeights[prevId] ?? 1;
      currentWeights[sourceId] = prevWeight;
      currentWeights[prevId] = prevWeight - 1;

      // Swap in target order
      currentOrder[n - 1] = sourceId;
      currentOrder[n] = prevId;
    }

    const sanitizedWeights = ensureStrictlyDescendingWeights(currentOrder, currentWeights);
    targetOrderRef.current = currentOrder;
    targetWeightsRef.current = sanitizedWeights;

    // Instant visual feedback: weight badge and vote count update immediately!
    setSourceWeights(sanitizedWeights);

    // Debounce reordering with hysteresis (650ms)
    if (hysteresisTimerRef.current) {
      clearTimeout(hysteresisTimerRef.current);
    }
    hysteresisTimerRef.current = setTimeout(() => {
      commitHysteresisReorder();
    }, 650);
  };

  /**
   * Downvote: Moves source DOWN by ONE place only (or decrements if at bottom).
   * Holds position during rapid clicking via 650ms hysteresis debounce.
   */
  const handleVoteDown = (sourceId: number) => {
    const currentOrder = [...targetOrderRef.current];
    const currentWeights = { ...targetWeightsRef.current };
    const n = currentOrder.indexOf(sourceId);
    if (n === -1) return;

    const maxIndex = currentOrder.length - 1;
    if (n === maxIndex) {
      // Bottom element: decrement weight
      currentWeights[sourceId] = (currentWeights[sourceId] ?? 1) - 1;
    } else {
      // Inbetween/top element: move down by ONE place only!
      // s(n).weight = s(n+1).weight
      // s(n+1).weight = s(n+1).weight + 1
      const nextId = currentOrder[n + 1];
      const nextWeight = currentWeights[nextId] ?? 1;
      currentWeights[sourceId] = nextWeight;
      currentWeights[nextId] = nextWeight + 1;

      // Swap in target order
      currentOrder[n + 1] = sourceId;
      currentOrder[n] = nextId;
    }

    const sanitizedWeights = ensureStrictlyDescendingWeights(currentOrder, currentWeights);
    targetOrderRef.current = currentOrder;
    targetWeightsRef.current = sanitizedWeights;

    // Instant visual feedback: weight badge and vote count update immediately!
    setSourceWeights(sanitizedWeights);

    // Debounce reordering with hysteresis (650ms)
    if (hysteresisTimerRef.current) {
      clearTimeout(hysteresisTimerRef.current);
    }
    hysteresisTimerRef.current = setTimeout(() => {
      commitHysteresisReorder();
    }, 650);
  };

  /**
   * Pointer Drag & Drop:
   * Moves the actual card in real-time, other cards fluidly slide out of the way.
   */
  const handleDragStart = (e: React.PointerEvent<HTMLDivElement>, sourceId: number) => {
    if (e.button !== 0) return; // Only primary mouse button / touch

    // Flush any pending hysteresis votes
    if (hysteresisTimerRef.current) {
      clearTimeout(hysteresisTimerRef.current);
      commitHysteresisReorder();
    }

    const startIndex = orderedSourceIds.indexOf(sourceId);
    if (startIndex === -1) return;

    const rowEl = sourceRowRefs.current.get(sourceId);
    const rect = rowEl?.getBoundingClientRect();
    const rowHeight = (rect?.height || 64) + 12;

    const dragInfo: ActiveDragState = {
      draggedId: sourceId,
      startIndex,
      currentIndex: startIndex,
      startY: e.clientY,
      offsetY: 0,
      initialRowHeight: rowHeight,
    };

    activeDragRef.current = dragInfo;
    setActiveDrag(dragInfo);

    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch { }
  };

  const handleDragMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!activeDragRef.current) return;
    const { startY, startIndex, initialRowHeight } = activeDragRef.current;
    const deltaY = e.clientY - startY;

    const slotShift = Math.round(deltaY / initialRowHeight);
    const targetIndex = Math.max(0, Math.min(orderedSourceIds.length - 1, startIndex + slotShift));

    const updated: ActiveDragState = {
      ...activeDragRef.current,
      offsetY: deltaY,
      currentIndex: targetIndex,
    };
    activeDragRef.current = updated;
    setActiveDrag(updated);
  };

  const handleDragEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!activeDragRef.current) return;
    try {
      (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
    } catch { }

    const { startIndex, currentIndex } = activeDragRef.current;
    activeDragRef.current = null;
    setActiveDrag(null);

    if (startIndex === currentIndex) return;

    const newOrder = [...orderedSourceIds];
    const [moved] = newOrder.splice(startIndex, 1);
    newOrder.splice(currentIndex, 0, moved);

    // Reweight all sources: positive votes counting from 1 (lowest) up to N (#1)
    const N = newOrder.length;
    const newWeights: Record<number, number> = {};
    newOrder.forEach((id, idx) => {
      newWeights[id] = N - idx;
    });

    setOrderedSourceIds(newOrder);
    setSourceWeights(newWeights);
    targetOrderRef.current = newOrder;
    targetWeightsRef.current = newWeights;

    syncWeightsToPreferences(newWeights, sources, preferences, onUpdatePreferences);
  };

  const handleSourceAdded = async (createdSource: SourceRecord) => {
    setPendingScrollId(createdSource.id);
    const currentVals = Object.values(sourceWeights);
    const isFeedbackSystem = createdSource.url === "valet://system/feedback";
    const maxWeight = currentVals.length > 0 ? Math.max(...currentVals) : 0;
    const minWeight = currentVals.length > 0 ? Math.min(...currentVals) : 1;
    const initialNewWeight = isFeedbackSystem ? maxWeight + 1 : minWeight - 1;

    const nextOrder = isFeedbackSystem
      ? [createdSource.id, ...orderedSourceIds.filter((id) => id !== createdSource.id)]
      : [...orderedSourceIds, createdSource.id];
    const nextWeights = {
      ...sourceWeights,
      [createdSource.id]: initialNewWeight,
    };

    setOrderedSourceIds(nextOrder);
    setSourceWeights(nextWeights);
    targetOrderRef.current = nextOrder;
    targetWeightsRef.current = nextWeights;

    syncWeightsToPreferences(nextWeights, [...sources, createdSource], preferences, onUpdatePreferences);
    await onRefreshSources();
    await onRefreshItems?.();

    if (createdSource.type !== "system") {
      void handleRefreshSingleSource(createdSource.id);
    }
  };

  const handleRefreshSingleSource = async (id: number) => {
    setRefreshingId(id);
    try {
      const res = await fetch(`/api/sources/${id}/refresh`, { method: "POST" });
      if (!res.ok) {
        const data = await res.json();
        toast.error(`Refresh failed: ${data.error || "Unknown error"}`);
      } else {
        await onRefreshSources();
        await onRefreshItems?.();
        toast.success("Source refreshed successfully");
      }
    } catch (err) {
      toast.error(`Refresh error: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setRefreshingId(null);
    }
  };

  const handleTriggerGlobalHarvest = async () => {
    setGlobalHarvesting(true);
    try {
      await onTriggerRestart();
      await onRefreshSources();
    } finally {
      setGlobalHarvesting(false);
    }
  };

  const handleRetagAll = async () => {
    const idsToTag = orderedSourceIds.length > 0 ? orderedSourceIds : sources.map((s) => s.id);
    if (idsToTag.length === 0) return;

    setRetaggingAll(true);
    setRetagProgress({ current: 0, total: idsToTag.length });
    let successCount = 0;

    try {
      for (let i = 0; i < idsToTag.length; i++) {
        const id = idsToTag[i];
        setRetagProgress({ current: i + 1, total: idsToTag.length });
        setRetaggingIds(new Set([id]));
        try {
          const res = await fetch(`/api/sources/${id}/retag`, { method: "POST" });
          if (res.ok) {
            successCount += 1;
            await onRefreshSources();
          }
        } catch {
          // Continue tagging remaining sources
        }
      }
      toast.success(`Retagged ${successCount}/${idsToTag.length} sources`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Retag all failed");
    } finally {
      setRetaggingIds(new Set());
      setRetagProgress(null);
      setRetaggingAll(false);
    }
  };

  const handleRetagSource = async (id: number) => {
    setRetaggingIds((prev) => new Set(prev).add(id));
    try {
      const res = await fetch(`/api/sources/${id}/retag`, { method: "POST" });
      if (!res.ok) throw new Error("Failed to retag source");
      toast.success("Source retagged (manual tags preserved)");
      await onRefreshSources();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Retag failed");
    } finally {
      setRetaggingIds((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    }
  };

  const handleAddSourceTag = async (id: number, tag: string) => {
    try {
      const res = await fetch(`/api/sources/${id}/tags`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tag }),
      });
      if (!res.ok) throw new Error("Failed to add tag");
      await onRefreshSources();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Add tag failed");
    }
  };

  const handleRemoveSourceTag = async (id: number, tag: string) => {
    try {
      const res = await fetch(`/api/sources/${id}/tags/${encodeURIComponent(tag)}`, {
        method: "DELETE",
      });
      if (!res.ok) throw new Error("Failed to remove tag");
      await onRefreshSources();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Remove tag failed");
    }
  };

  const handleUnpauseAll = async () => {
    const paused = sources.filter((s) => !s.enabled);
    if (paused.length === 0) return;
    try {
      let succeeded = 0;
      for (const s of paused) {
        const res = await fetch(`/api/sources/${s.id}/toggle`, { method: "PATCH" });
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        succeeded++;
      }
      toast.success(`Unpaused ${succeeded} ${succeeded === 1 ? "source" : "sources"}`);
      await onRefreshSources();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to unpause sources");
    }
  };

  const handleToggle = async (id: number) => {
    try {
      const res = await fetch(`/api/sources/${id}/toggle`, { method: "PATCH" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      await onRefreshSources();
      await onRefreshItems?.();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to toggle source");
    }
  };

  const handleDelete = async (id: number) => {
    if (!confirm("Are you sure you want to remove this source?")) return;
    try {
      const res = await fetch(`/api/sources/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      await onRefreshSources();
      await onRefreshItems?.();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to remove source");
    }
  };

  return (
    <div className="gatherer-section admin-pane">
      <ContextualStatusBanner tab="gatherer" onNavigateToTab={onNavigateToSettingsTab} />

      {/* Top Header Strip: Sources title, PM2 Schedule, and Actions directly on background */}
      <div className="gatherer-header-strip">
        <div className="gatherer-header-text">
          <h3 className="sources-page-title">
            Sources <span className="sources-count-diminished">({sources.length})</span>
          </h3>
          <p className="muted">
            Managed feeds and system sources • Adding, reordering, or removing applies immediately • Background schedule: <code>*/15 * * * *</code>
          </p>
        </div>
        <div className="sources-header-actions-stack">
          {/* Hidden OPML file input */}
          <input
            type="file"
            ref={fileInputRef}
            accept=".opml,.xml"
            style={{ display: "none" }}
            onChange={handleImportOpmlFile}
          />

          {/* Row 1: Primary Actions in consistent order: Retag / Reload / Add */}
          <div className="sources-header-actions">
            <button
              type="button"
              className={`secondary-btn icon-header-btn ${retaggingAll ? "is-busy" : ""}`}
              onClick={handleRetagAll}
              disabled={retaggingAll || sources.length === 0}
              title={
                retaggingAll && retagProgress
                  ? `Retagging ${retagProgress.current}/${retagProgress.total} sources…`
                  : "Retag all sources using Source Bot (preserves manual tags)"
              }
              aria-label="Retag All Sources"
            >
              {retaggingAll ? (
                <svg
                  className="svg-icon-sm spin-icon"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  aria-hidden="true"
                >
                  <path d="M21 12a9 9 0 1 1-6.219-8.56" />
                </svg>
              ) : (
                <svg
                  className="svg-icon-sm"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z" />
                  <line x1="7" y1="7" x2="7.01" y2="7" />
                </svg>
              )}
            </button>

            <button
              type="button"
              className="secondary-btn icon-header-btn"
              onClick={handleTriggerGlobalHarvest}
              disabled={globalHarvesting}
              title="Run full PM2 harvest"
              aria-label="Refresh All Sources"
            >
              <svg
                className={`svg-icon-sm ${globalHarvesting ? "spin-icon" : ""}`}
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
                <path d="M3 3v5h5" />
                <path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16" />
                <path d="M16 21h5v-5" />
              </svg>
            </button>

            <button
              type="button"
              className="secondary-btn icon-header-btn"
              onClick={handleUnpauseAll}
              disabled={!sources.some((s) => !s.enabled)}
              title={
                sources.some((s) => !s.enabled)
                  ? "Unpause all paused sources"
                  : "No paused sources"
              }
              aria-label="Unpause All Sources"
            >
              <svg
                className="svg-icon-sm"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <rect x="6" y="4" width="4" height="16" />
                <rect x="14" y="4" width="4" height="16" />
              </svg>
            </button>

            <button
              type="button"
              className="primary-btn header-add-btn"
              onClick={() => setIsAddModalOpen(true)}
              aria-label="Add new source"
            >
              <svg
                className="svg-icon-sm"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <line x1="12" y1="5" x2="12" y2="19" />
                <line x1="5" y1="12" x2="19" y2="12" />
              </svg>
              <span>Add</span>
            </button>
          </div>

          {/* Row 2: Clean OPML Export & Import */}
          <div className="sources-header-opml-row">
            {retaggingAll && retagProgress && (
              <span className="sources-retag-progress-text">
                Retagging {retagProgress.current}/{retagProgress.total}…
              </span>
            )}
            <button
              type="button"
              className="secondary-btn header-opml-btn"
              onClick={handleExportOpml}
              title="Export all feeds as OPML XML"
              aria-label="Export OPML"
            >
              <svg
                className="svg-icon-xs"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                <polyline points="17 8 12 3 7 8" />
                <line x1="12" y1="3" x2="12" y2="15" />
              </svg>
              <span>Export OPML</span>
            </button>

            <button
              type="button"
              className="secondary-btn header-opml-btn"
              onClick={() => fileInputRef.current?.click()}
              disabled={isImportingOpml}
              title="Import feeds from an OPML XML file"
              aria-label="Import OPML"
            >
              <svg
                className="svg-icon-xs"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                <polyline points="7 10 12 15 17 10" />
                <line x1="12" y1="15" x2="12" y2="3" />
              </svg>
              <span>{isImportingOpml ? "Importing…" : "Import OPML"}</span>
            </button>
          </div>
        </div>
      </div>

      <div className="gatherer-policy-bar">
        <DurationPicker
          days={maxArticleAgeDays}
          onChange={handleMaxAgeChange}
          disabled={isSavingMaxAge}
          label="Max Article Age (Mandatory)"
          helperText="Gatherer skips feed items published older than this window."
        />
        {maxAgeStatus && (
          <span className="gatherer-policy-status" aria-live="polite">
            {maxAgeStatus}
          </span>
        )}
      </div>

      <div className="sources-list">
        {sources.length === 0 ? (
          <EmptyState
            className="sources-empty-state"
            title="No sources added yet."
            action={
              <button
                type="button"
                className="secondary-btn"
                onClick={() => setIsAddModalOpen(true)}
              >
                Add your first source
              </button>
            }
          />
        ) : (
          orderedSourceIds.map((sourceId, index) => {
            const src = sources.find((s) => s.id === sourceId);
            if (!src) return null;

            const weight = sourceWeights[src.id] ?? (orderedSourceIds.length - index);
            const isDragging = activeDrag?.draggedId === src.id;

            // Compute real-time motion and space-making transforms
            let transformStyle: string | undefined;
            let transitionStyle: string | undefined;
            let zIndexStyle: number | undefined;

            if (activeDrag) {
              if (isDragging) {
                transformStyle = `translateY(${activeDrag.offsetY}px) scale(1.02)`;
                transitionStyle = "none";
                zIndexStyle = 50;
              } else {
                let shiftY = 0;
                if (activeDrag.startIndex < activeDrag.currentIndex) {
                  if (index > activeDrag.startIndex && index <= activeDrag.currentIndex) {
                    shiftY = -activeDrag.initialRowHeight;
                  }
                } else if (activeDrag.startIndex > activeDrag.currentIndex) {
                  if (index >= activeDrag.currentIndex && index < activeDrag.startIndex) {
                    shiftY = activeDrag.initialRowHeight;
                  }
                }
                transformStyle = `translateY(${shiftY}px)`;
                transitionStyle = "transform 0.25s cubic-bezier(0.2, 0, 0, 1)";
              }
            }

            return (
              <SourceItemRow
                key={src.id}
                source={src}
                items={items}
                weight={weight}
                isDragging={isDragging}
                isPulse={pendingScrollId === src.id}
                transformStyle={transformStyle}
                transitionStyle={transitionStyle}
                zIndexStyle={zIndexStyle}
                rowRef={(el) => {
                  if (el) sourceRowRefs.current.set(src.id, el);
                  else sourceRowRefs.current.delete(src.id);
                }}
                onDragStart={handleDragStart}
                onDragMove={handleDragMove}
                onDragEnd={handleDragEnd}
                onVoteUp={handleVoteUp}
                onVoteDown={handleVoteDown}
                onRefresh={handleRefreshSingleSource}
                isRefreshing={refreshingId === src.id}
                onRetag={handleRetagSource}
                isRetagging={retaggingIds.has(src.id)}
                onAddTag={handleAddSourceTag}
                onRemoveTag={handleRemoveSourceTag}
                onToggle={handleToggle}
                onDelete={handleDelete}
                onNavigateToFeedWithTag={onNavigateToFeedWithTag}
                onNavigateToDb={onNavigateToDb}
              />
            );
          })
        )}
      </div>

      {/* Suggested Sources Section */}
      <SuggestedSourcesList
        sources={sources}
        onSourceAdded={handleSourceAdded}
      />

      {/* Add New Source Modal Overlay */}
      <AddSourceModal
        isOpen={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
        onSourceAdded={handleSourceAdded}
      />
    </div>
  );
}
