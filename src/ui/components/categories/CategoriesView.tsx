import React, { useState, useEffect, useMemo, useCallback, useRef } from "react";
import type { HydratedContentRecord } from "../../../db/schema";
import type {
  ClassifierNode,
  ClassifierPublicState,
} from "../../../agent/hierarchical_classifier";
import { FeedView, type FeedExternalDismiss, type FeedViewProps } from "../feed/FeedView";
import { EmptyState } from "../common/EmptyState";
import { Icon } from "../common/Icon";
import { SearchInput } from "../common/SearchInput";
import { FeedSkeleton, SidebarTreeSkeleton } from "../common/AppSkeletons";
import { SteerableChip } from "../common/SteerableChip";
import { VoteControl } from "../common/VoteControl";
import {
  PageCheckIcon,
  RawSparkleIcon,
  StarIcon,
  ThumbDownIcon,
  ThumbUpIcon,
} from "../common/VoteIcons";
import {
  readStoredBoolean,
  readStoredFeedViewFilter,
  readStoredStringArray,
  UI_STORAGE_KEYS,
  writeStoredBoolean,
  writeStoredFeedViewFilter,
  writeStoredStringArray,
  type FeedViewFilterMode,
} from "../../utils/uiStorage";
import { formatHumanAge, compareReadOrderDesc } from "../../utils/time";
import { extractArticleNarrative } from "../../utils/articleNarrative";
import {
  DEFAULT_PREFERENCES,
  findRuleForToken,
  getArticleVote,
  getTokenWeight,
  isTokenMuted,
  moveRuleInGroup,
  removeRule,
  setArticleVote,
  upsertRule,
  type RuleKind,
  type TagPreferencesState,
} from "../../utils/algorithm";
import {
  buildVirtualTreeBranches,
  ENTITIES_BRANCH_ID,
  getRuleKindForTreeNode,
  isVirtualTreeNodeId,
  SOURCES_BRANCH_ID,
} from "../../utils/virtualTreeBranches";
import type { SettingsTab } from "../../utils/settingsNavigation";

export interface CategoriesViewProps {
  items: HydratedContentRecord[];
  preferences: TagPreferencesState;
  tasteScores?: Record<number, number>;
  initialState?: ClassifierPublicState | null;
  onUpdatePreferences: (newPrefs: TagPreferencesState) => void;
  onSelectItem: (item: HydratedContentRecord, orderedItems?: HydratedContentRecord[]) => void;
  onMarkRead?: (id: number, isRead?: boolean) => void;
  onRefreshItems?: () => void;
  activeMode: string;
  onChangeMode: (mode: string) => void;
  onOpenSettings: () => void;
  onOpenSettingsTab?: (tab: SettingsTab) => void;
  onOpenClassifierSettings?: () => void;
  onNavigateToFeedFilter?: (
    type: "source" | "entity" | "category",
    value: string,
    additive: boolean
  ) => void;
  initialTagFilter?: FeedViewProps["initialTagFilter"];
  onClearExternalTagFilter?: () => void;
  isDrawerOpen?: boolean;
  defaultDrawerOpen?: boolean;
  onDrawerOpenChange?: (open: boolean) => void;
  onActiveCategoryCountChange?: (count: number) => void;
  activeReaderItemIds?: number[];
  externalDismiss?: FeedExternalDismiss | null;
  searchQuery?: string;
  onSearchChange?: (query: string) => void;
  isLoading?: boolean;
}

function collectSubtreeNodeIds(node: ClassifierNode): string[] {
  const ids = [node.id];
  for (const child of node.children) {
    ids.push(...collectSubtreeNodeIds(child));
  }
  return ids;
}

function findNodeAncestry(
  nodes: ClassifierNode[],
  targetId: string,
  ancestors: ClassifierNode[] = []
): ClassifierNode[] | null {
  for (const n of nodes) {
    const chain = [...ancestors, n];
    if (n.id === targetId) return chain;
    const found = findNodeAncestry(n.children, targetId, chain);
    if (found) return found;
  }
  return null;
}

/**
 * Renders the hierarchical category explorer and recent reading history view.
 */
export function CategoriesView({
  items,
  preferences,
  tasteScores = {},
  initialState,
  onUpdatePreferences,
  onSelectItem,
  onMarkRead,
  onRefreshItems,
  activeMode,
  onChangeMode,
  onOpenSettings,
  onOpenSettingsTab,
  onOpenClassifierSettings,
  onNavigateToFeedFilter,
  initialTagFilter = null,
  onClearExternalTagFilter,
  isDrawerOpen: controlledDrawerOpen,
  defaultDrawerOpen = false,
  onDrawerOpenChange,
  onActiveCategoryCountChange,
  activeReaderItemIds,
  externalDismiss,
  searchQuery,
  onSearchChange,
  isLoading = false,
}: CategoriesViewProps) {
  const isControlledState = initialState !== undefined;
  const [runState, setRunState] = useState<ClassifierPublicState | null>(initialState ?? null);
  const [selectedNodeIds, setSelectedNodeIds] = useState<string[]>(() => {
    const stored = readStoredStringArray(UI_STORAGE_KEYS.CATEGORIES_SELECTED_IDS);
    return stored ?? [];
  });
  const [feedViewFilter, setFeedViewFilter] = useState<FeedViewFilterMode>(() =>
    readStoredFeedViewFilter("all")
  );
  const handleChangeFeedViewFilter = useCallback((mode: FeedViewFilterMode) => {
    setFeedViewFilter(mode);
    writeStoredFeedViewFilter(mode);
  }, []);
  const [recentFilter, setRecentFilter] = useState<"all" | "read" | "up" | "down">("all");
  const storedExpandedIds = useMemo(
    () => readStoredStringArray(UI_STORAGE_KEYS.CATEGORIES_EXPANDED_IDS),
    []
  );
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() =>
    new Set(storedExpandedIds ?? [initialState?.tree?.[0]?.id || SOURCES_BRANCH_ID])
  );
  const hasUserToggledExpandRef = useRef(storedExpandedIds !== null);
  const [treeFilter, setTreeFilter] = useState<string>("");
  const [customOrder, setCustomOrder] = useState<Record<string, string[]>>(() => {
    try {
      const saved = localStorage.getItem("valet-category-order");
      return saved ? JSON.parse(saved) : {};
    } catch {
      return {};
    }
  });
  const [dragState, setDragState] = useState<{
    nodeId: string;
    parentKey: string;
  } | null>(null);
  const [dropIndicator, setDropIndicator] = useState<{
    nodeId: string;
    position: "before" | "after";
  } | null>(null);
  const [internalDrawerOpen, setInternalDrawerOpen] = useState<boolean>(() =>
    readStoredBoolean(UI_STORAGE_KEYS.CATEGORIES_DRAWER_OPEN, defaultDrawerOpen)
  );
  const isDrawerOpen =
    controlledDrawerOpen !== undefined ? controlledDrawerOpen : internalDrawerOpen;
  const isDrawerOpenRef = useRef<boolean>(isDrawerOpen);
  isDrawerOpenRef.current = isDrawerOpen;

  const setIsDrawerOpen = useCallback(
    (next: boolean | ((prev: boolean) => boolean)) => {
      const resolved =
        typeof next === "function" ? next(isDrawerOpenRef.current) : next;
      if (controlledDrawerOpen === undefined) {
        setInternalDrawerOpen(resolved);
      }
      onDrawerOpenChange?.(resolved);
    },
    [controlledDrawerOpen, onDrawerOpenChange]
  );

  useEffect(() => {
    writeStoredStringArray(UI_STORAGE_KEYS.CATEGORIES_SELECTED_IDS, selectedNodeIds);
  }, [selectedNodeIds]);

  useEffect(() => {
    if (hasUserToggledExpandRef.current) {
      writeStoredStringArray(UI_STORAGE_KEYS.CATEGORIES_EXPANDED_IDS, Array.from(expandedIds));
    }
  }, [expandedIds]);

  useEffect(() => {
    if (controlledDrawerOpen === undefined) {
      writeStoredBoolean(UI_STORAGE_KEYS.CATEGORIES_DRAWER_OPEN, internalDrawerOpen);
    }
  }, [controlledDrawerOpen, internalDrawerOpen]);

  const fetchClassifierState = useCallback(async () => {
    try {
      const res = await fetch("/api/classifier/state");
      if (!res.ok) return;
      const data = (await res.json()) as ClassifierPublicState;
      setRunState(data);
      if (data.tree.length > 0 && !hasUserToggledExpandRef.current) {
        setExpandedIds(new Set([data.tree[0].id]));
      }
    } catch { }
  }, []);

  useEffect(() => {
    if (isControlledState) return;
    fetchClassifierState();
    const handleUpdated = (e: Event) => {
      const custom = e as CustomEvent<ClassifierPublicState>;
      if (custom.detail) {
        setRunState(custom.detail);
      } else {
        fetchClassifierState();
      }
    };
    window.addEventListener("valet-classifier-updated", handleUpdated);
    return () => window.removeEventListener("valet-classifier-updated", handleUpdated);
  }, [fetchClassifierState, isControlledState]);

  // Poll while the classifier is building in the background so the tree appears automatically
  useEffect(() => {
    if (isControlledState) return;
    if (runState?.status !== "running" && runState?.status !== "paused") return;
    const timer = setInterval(fetchClassifierState, 1500);
    return () => clearInterval(timer);
  }, [runState?.status, fetchClassifierState, isControlledState]);

  // Responsive drawer resize (skip auto-open when drawer is controlled by Feed header)
  useEffect(() => {
    let lastWidth = window.innerWidth;
    const handleResize = () => {
      const currentWidth = window.innerWidth;
      if (lastWidth >= 1024 && currentWidth < 1024) {
        setIsDrawerOpen(false);
      } else if (
        controlledDrawerOpen === undefined &&
        lastWidth < 1024 &&
        currentWidth >= 1024
      ) {
        setIsDrawerOpen(true);
      }
      lastWidth = currentWidth;
    };
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, [controlledDrawerOpen, setIsDrawerOpen]);

  useEffect(() => {
    if (controlledDrawerOpen !== undefined) return;
    const handleToggleDrawer = () => setIsDrawerOpen((prev) => !prev);
    const handleOpenDrawer = () => setIsDrawerOpen(true);
    window.addEventListener("valet-toggle-drawer", handleToggleDrawer);
    window.addEventListener("valet-open-drawer", handleOpenDrawer);
    return () => {
      window.removeEventListener("valet-toggle-drawer", handleToggleDrawer);
      window.removeEventListener("valet-open-drawer", handleOpenDrawer);
    };
  }, [controlledDrawerOpen, setIsDrawerOpen]);

  useEffect(() => {
    if (controlledDrawerOpen !== undefined) return;
    window.dispatchEvent(
      new CustomEvent("valet-drawer-change", { detail: { open: isDrawerOpen } })
    );
  }, [controlledDrawerOpen, isDrawerOpen]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === "Escape" &&
        isDrawerOpen &&
        window.innerWidth < 1024 &&
        !document.querySelector(".valet-modal-overlay, dialog[open]")
      ) {
        setIsDrawerOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isDrawerOpen, setIsDrawerOpen]);

  const readArticleIds = useMemo(() => {
    const set = new Set<number>();
    for (const item of items) {
      if (item.is_read) set.add(item.id);
    }
    return set;
  }, [items]);

  const getNodeReadCount = useCallback(
    (node: ClassifierNode): number => {
      if (isVirtualTreeNodeId(node.id)) {
        let count = 0;
        for (const id of node.directArticleIds || []) {
          if (readArticleIds.has(id)) count += 1;
        }
        return count;
      }
      if (!runState) return 0;
      const subtreeIds = new Set(collectSubtreeNodeIds(node));
      let count = 0;
      for (const [idStr, paths] of Object.entries(runState.assignments || {})) {
        const id = Number(idStr);
        if (!readArticleIds.has(id)) continue;
        if (paths.some((p) => subtreeIds.has(p.nodeId))) {
          count += 1;
        }
      }
      return count;
    },
    [runState, readArticleIds]
  );

  const itemsById = useMemo(() => {
    const map = new Map<number, HydratedContentRecord>();
    for (const it of items) map.set(it.id, it);
    return map;
  }, [items]);

  const getNodeRelevanceScore = useCallback(
    (node: ClassifierNode): number => {
      const voteWeight = getTokenWeight(preferences, node.label);
      if (!runState) return voteWeight * 100;
      const subtreeIds = new Set(collectSubtreeNodeIds(node));
      let totalTaste = 0;
      let count = 0;
      for (const [idStr, paths] of Object.entries(runState.assignments || {})) {
        if (!paths.some((p) => subtreeIds.has(p.nodeId))) continue;
        const id = Number(idStr);
        const it = itemsById.get(id);
        const ai = it?.analysis?.relevanceScore ?? 50;
        const taste = (tasteScores[id] ?? 0) * 50;
        totalTaste += ai + taste;
        count += 1;
      }
      const meanArticleRelevance = count > 0 ? totalTaste / count : 0;
      const readBoost = Math.min(20, getNodeReadCount(node) * 2);
      return voteWeight * 100 + meanArticleRelevance + readBoost;
    },
    [preferences, runState, itemsById, tasteScores, getNodeReadCount]
  );

  const sortNodes = useCallback(
    (nodes: ClassifierNode[], parentKey = "__root__"): ClassifierNode[] => {
      const savedOrder = customOrder[parentKey];
      const orderIndex = savedOrder
        ? new Map(savedOrder.map((id, idx) => [id, idx]))
        : null;

      return [...nodes].sort((a, b) => {
        if (parentKey === "__root__") {
          const isVirtualA = a.id === SOURCES_BRANCH_ID || a.id === ENTITIES_BRANCH_ID;
          const isVirtualB = b.id === SOURCES_BRANCH_ID || b.id === ENTITIES_BRANCH_ID;
          const hasExplicitVirtualOrder =
            orderIndex?.has(SOURCES_BRANCH_ID) || orderIndex?.has(ENTITIES_BRANCH_ID);
          if (!hasExplicitVirtualOrder && (isVirtualA || isVirtualB)) {
            const rank = (id: string) =>
              id === SOURCES_BRANCH_ID ? 0 : id === ENTITIES_BRANCH_ID ? 1 : 2;
            const rA = rank(a.id);
            const rB = rank(b.id);
            if (rA !== rB) return rA - rB;
          }
        }
        if (parentKey === SOURCES_BRANCH_ID) {
          const sugId = "__source__:suggested subscriptions";
          const hasExplicitSugOrder = Boolean(orderIndex?.has(sugId));
          if (!hasExplicitSugOrder) {
            if (a.id === sugId && b.id !== sugId) return -1;
            if (b.id === sugId && a.id !== sugId) return 1;
          }
        }
        if (orderIndex) {
          const idxA = orderIndex.get(a.id);
          const idxB = orderIndex.get(b.id);
          if (idxA !== undefined && idxB !== undefined) return idxA - idxB;
          if (idxA !== undefined) return -1;
          if (idxB !== undefined) return 1;
        }
        const sA = getNodeRelevanceScore(a);
        const sB = getNodeRelevanceScore(b);
        if (Math.abs(sB - sA) > 0.01) return sB - sA;
        return b.subtreeUniqueArticleCount - a.subtreeUniqueArticleCount;
      });
    },
    [getNodeRelevanceScore, customOrder]
  );

  const handleReorderSiblings = useCallback(
    (
      siblings: ClassifierNode[],
      parentKey: string,
      sourceId: string,
      targetId: string,
      position: "before" | "after"
    ) => {
      if (sourceId === targetId) return;
      const ordered = sortNodes(siblings, parentKey).map((n) => n.id);
      const fromIdx = ordered.indexOf(sourceId);
      if (fromIdx === -1 || !ordered.includes(targetId)) return;

      ordered.splice(fromIdx, 1);
      const newTargetIdx = ordered.indexOf(targetId);
      const insertIdx = position === "before" ? newTargetIdx : newTargetIdx + 1;
      ordered.splice(insertIdx, 0, sourceId);

      setCustomOrder((prev) => {
        const next = { ...prev, [parentKey]: ordered };
        try {
          localStorage.setItem("valet-category-order", JSON.stringify(next));
        } catch { }
        return next;
      });
    },
    [sortNodes]
  );

  const handleVoteTopic = (topicLabel: string, delta: 1 | -1, kind: RuleKind = "topic") => {
    const existing = findRuleForToken(preferences, topicLabel, kind);
    let nextPrefs = preferences;
    if (delta > 0) {
      if (existing?.action === "less" || existing?.action === "block") {
        nextPrefs = removeRule(preferences, existing.key);
      } else if (existing?.action === "more") {
        nextPrefs = moveRuleInGroup(preferences, existing.key, "up");
      } else {
        nextPrefs = upsertRule(preferences, {
          kind,
          label: topicLabel,
          action: "more",
          insertAtTop: true,
        });
      }
    } else {
      if (existing?.action === "more") {
        nextPrefs = removeRule(preferences, existing.key);
      } else if (existing?.action === "less") {
        nextPrefs = moveRuleInGroup(preferences, existing.key, "up");
      } else {
        nextPrefs = upsertRule(preferences, {
          kind,
          label: topicLabel,
          action: "less",
          insertAtTop: true,
        });
      }
    }
    onUpdatePreferences(nextPrefs);
  };

  const handleToggleMuteTopic = (topicLabel: string) => {
    const existing = findRuleForToken(preferences, topicLabel, "topic");
    if (existing?.action === "block") {
      onUpdatePreferences(removeRule(preferences, existing.key));
    } else {
      onUpdatePreferences(
        upsertRule(preferences, {
          kind: "topic",
          label: topicLabel,
          action: "block",
        })
      );
    }
  };

  const virtualBranches = useMemo(
    () => buildVirtualTreeBranches(items, runState?.tree || [], preferences),
    [items, runState?.tree, preferences]
  );

  const fullTree = useMemo(
    () => [...virtualBranches, ...(runState?.tree || [])],
    [runState?.tree, virtualBranches]
  );

  const applyCategorySelection = useCallback(
    (
      nodeId: string | null,
      options?: { additive?: boolean; toggleIfSole?: boolean; viewFilter?: FeedViewFilterMode }
    ) => {
      if (options?.viewFilter) {
        handleChangeFeedViewFilter(options.viewFilter);
      } else if (nodeId !== null && nodeId !== "__recent__") {
        handleChangeFeedViewFilter("all");
      }
      if (nodeId === null) {
        setSelectedNodeIds([]);
      } else {
        const additive = Boolean(options?.additive);
        const toggleIfSole = Boolean(options?.toggleIfSole);
        setSelectedNodeIds((prev) => {
          const cleanPrev = prev.filter((id) => id !== "__recent__");
          const exists = cleanPrev.includes(nodeId);
          if (additive && nodeId !== "__recent__" && nodeId !== "__uncategorized__") {
            return exists ? cleanPrev.filter((id) => id !== nodeId) : [...cleanPrev, nodeId];
          }
          if (toggleIfSole && exists && cleanPrev.length === 1) {
            return [];
          }
          return [nodeId];
        });

        if (nodeId !== "__uncategorized__" && nodeId !== "__recent__") {
          const chain = findNodeAncestry(fullTree, nodeId);
          if (chain && chain.length > 0) {
            hasUserToggledExpandRef.current = true;
            setExpandedIds(new Set(chain.map((c) => c.id)));
          }
        }
      }

      if (typeof window !== "undefined" && window.innerWidth < 1024) {
        setIsDrawerOpen(false);
      }
    },
    [fullTree, setIsDrawerOpen, handleChangeFeedViewFilter]
  );

  useEffect(() => {
    const handleSelectCategoryNode = (e: Event) => {
      const custom = e as CustomEvent<{ nodeId?: string }>;
      const nodeId = custom.detail?.nodeId;
      if (nodeId) {
        applyCategorySelection(nodeId, { viewFilter: "all" });
      }
    };
    window.addEventListener("valet-select-category-node", handleSelectCategoryNode);
    return () => {
      window.removeEventListener("valet-select-category-node", handleSelectCategoryNode);
    };
  }, [applyCategorySelection]);

  const handleCategoryTagClick = useCallback(
    (nodeId: string, _label: string, event?: React.MouseEvent) => {
      const additive = Boolean(event?.shiftKey || event?.ctrlKey || event?.metaKey);
      applyCategorySelection(nodeId, { additive, toggleIfSole: true });
    },
    [applyCategorySelection]
  );

  const toggleExpand = (nodeId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    hasUserToggledExpandRef.current = true;
    setExpandedIds((prev) => {
      if (prev.has(nodeId)) {
        const next = new Set(prev);
        next.delete(nodeId);
        return next;
      }
      const chain = findNodeAncestry(fullTree, nodeId);
      return new Set(chain ? chain.map((c) => c.id) : [nodeId]);
    });
  };

  const filteredItems = useMemo(() => {
    if (selectedNodeIds.length === 0) {
      return items;
    }

    const matchedIds = new Set<number>();
    for (const id of selectedNodeIds) {
      if (id === "__uncategorized__") {
        for (const uid of runState?.uncategorizedIds || []) {
          matchedIds.add(uid);
        }
        continue;
      }
      const chain = findNodeAncestry(fullTree, id);
      const target = chain?.[chain.length - 1];
      if (!target) continue;
      if (isVirtualTreeNodeId(target.id)) {
        for (const vid of target.directArticleIds || []) {
          matchedIds.add(vid);
        }
        continue;
      }
      const subtreeIds = new Set(collectSubtreeNodeIds(target));
      for (const [idStr, paths] of Object.entries(runState?.assignments || {})) {
        if (paths.some((p) => subtreeIds.has(p.nodeId))) {
          matchedIds.add(Number(idStr));
        }
      }
    }

    return items.filter((it) => matchedIds.has(it.id));
  }, [items, runState, fullTree, selectedNodeIds]);

  const isRecentSelected =
    selectedNodeIds.length === 1 && selectedNodeIds[0] === "__recent__";

  const recentItems = useMemo(() => {
    return items
      .filter((it) => Boolean(it.is_read) || getArticleVote(preferences, it.id) !== null)
      .sort((a, b) => compareReadOrderDesc(a, b));
  }, [items, preferences]);

  const filteredRecentItems = useMemo(() => {
    if (recentFilter === "read") return recentItems.filter((it) => Boolean(it.is_read));
    if (recentFilter === "up") return recentItems.filter((it) => getArticleVote(preferences, it.id) === "up");
    if (recentFilter === "down") return recentItems.filter((it) => getArticleVote(preferences, it.id) === "down");
    return recentItems;
  }, [recentItems, recentFilter, preferences]);

  const handleVoteRecentItem = useCallback(
    (item: HydratedContentRecord, action: "up" | "down" | "clear") => {
      if (action === "clear") {
        onUpdatePreferences(setArticleVote(preferences, item.id, null));
        return;
      }

      const currentVote = getArticleVote(preferences, item.id);
      if (currentVote === action) {
        onUpdatePreferences(setArticleVote(preferences, item.id, null));
        return;
      }

      onUpdatePreferences(setArticleVote(preferences, item.id, action));
    },
    [preferences, onUpdatePreferences, runState]
  );

  const selectedAncestries = useMemo(() => {
    return selectedNodeIds
      .filter((id) => id !== "__uncategorized__" && id !== "__recent__")
      .map((id) => findNodeAncestry(fullTree, id))
      .filter((chain): chain is ClassifierNode[] => Boolean(chain && chain.length > 0));
  }, [fullTree, selectedNodeIds]);

  const activeSelectedCount = useMemo(() => {
    const hasUncat = selectedNodeIds.includes("__uncategorized__") ? 1 : 0;
    const hasRecent = selectedNodeIds.includes("__recent__") ? 1 : 0;
    return selectedAncestries.length + hasUncat + hasRecent;
  }, [selectedAncestries.length, selectedNodeIds]);

  useEffect(() => {
    onActiveCategoryCountChange?.(activeSelectedCount);
  }, [activeSelectedCount, onActiveCategoryCountChange]);

  useEffect(() => {
    if (fullTree.length > 0 && selectedNodeIds.length > 0 && activeSelectedCount === 0) {
      setSelectedNodeIds([]);
      writeStoredStringArray(UI_STORAGE_KEYS.CATEGORIES_SELECTED_IDS, []);
    }
  }, [fullTree.length, selectedNodeIds.length, activeSelectedCount]);

  const primaryChain = selectedAncestries[0] || null;
  const primaryNode = primaryChain ? primaryChain[primaryChain.length - 1] : null;
  const isUncatSelected =
    selectedNodeIds.length === 1 && selectedNodeIds[0] === "__uncategorized__";

  const filterLower = treeFilter.trim().toLowerCase();

  const nodeMatchesFilter = (node: ClassifierNode): boolean => {
    if (!filterLower) return true;
    if (node.label.toLowerCase().includes(filterLower)) return true;
    return node.children.some(nodeMatchesFilter);
  };

  const renderCategoryNode = (
    node: ClassifierNode,
    siblings: ClassifierNode[],
    parentKey: string,
    depth = 0
  ): React.ReactNode => {
    if (!nodeMatchesFilter(node)) return null;
    if (node.subtreeUniqueArticleCount === 0 && !filterLower) return null;

    const hasChildren = node.children.some(
      (c) => c.subtreeUniqueArticleCount > 0 || Boolean(filterLower)
    );
    const isExpanded = expandedIds.has(node.id) || Boolean(filterLower);
    const isSelected = selectedNodeIds.includes(node.id);
    const isDraggingThis = dragState?.nodeId === node.id;
    const nodeRule =
      node.id !== SOURCES_BRANCH_ID && node.id !== ENTITIES_BRANCH_ID
        ? findRuleForToken(preferences, node.label, getRuleKindForTreeNode(node.id))
        : undefined;
    const ruleStateClass =
      nodeRule?.action === "more"
        ? "is-promoted"
        : nodeRule?.action === "less"
          ? "is-diminished"
          : nodeRule?.action === "block"
            ? "is-blocked"
            : "";
    const isValidDropTarget =
      Boolean(dragState) &&
      dragState!.parentKey === parentKey &&
      dragState!.nodeId !== node.id &&
      dropIndicator?.nodeId === node.id;
    const dropPos = isValidDropTarget ? dropIndicator?.position : null;

    return (
      <div key={node.id} className="cat-tree-branch">
        {dropPos === "before" && (
          <div aria-hidden="true" className="cat-drop-line cat-drop-line-before">
            <span className="cat-drop-dot" />
          </div>
        )}
        <div
          draggable={!filterLower}
          onDragStart={(e) => {
            e.stopPropagation();
            e.dataTransfer.effectAllowed = "move";
            e.dataTransfer.setData("text/plain", node.id);
            setDragState({ nodeId: node.id, parentKey });
          }}
          onDragOver={(e) => {
            if (!dragState || dragState.parentKey !== parentKey || dragState.nodeId === node.id) {
              return;
            }
            e.preventDefault();
            e.stopPropagation();
            e.dataTransfer.dropEffect = "move";
            const rect = e.currentTarget.getBoundingClientRect();
            const pos: "before" | "after" =
              e.clientY < rect.top + rect.height / 2 ? "before" : "after";
            if (dropIndicator?.nodeId !== node.id || dropIndicator?.position !== pos) {
              setDropIndicator({ nodeId: node.id, position: pos });
            }
          }}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node) && dropIndicator?.nodeId === node.id) {
              setDropIndicator(null);
            }
          }}
          onDrop={(e) => {
            e.preventDefault();
            e.stopPropagation();
            if (dragState && dragState.parentKey === parentKey && dragState.nodeId !== node.id) {
              const rect = e.currentTarget.getBoundingClientRect();
              const pos: "before" | "after" =
                e.clientY < rect.top + rect.height / 2 ? "before" : "after";
              handleReorderSiblings(siblings, parentKey, dragState.nodeId, node.id, pos);
            }
            setDragState(null);
            setDropIndicator(null);
          }}
          onDragEnd={() => {
            setDragState(null);
            setDropIndicator(null);
          }}
          className={`nav-item cat-tree-item ${depth > 0 ? "nav-sub-item" : ""} ${isSelected ? "active" : ""} ${ruleStateClass} ${isDraggingThis ? "is-dragging" : ""}`.trim()}
          title={`${node.label} (${node.subtreeUniqueArticleCount} ${node.subtreeUniqueArticleCount === 1 ? "article" : "articles"
            })${node.description ? ` — ${node.description}` : ""} (Drag to reorder; Shift/Ctrl+click to multi-select)`}
        >
          {hasChildren && (
            <button
              type="button"
              className="cat-tree-chevron"
              onClick={(e) => toggleExpand(node.id, e)}
              aria-expanded={isExpanded}
              aria-label={isExpanded ? `Collapse ${node.label}` : `Expand ${node.label}`}
            >
              <Icon name={isExpanded ? "chevron-down" : "chevron-right"} size="xs" />
            </button>
          )}
          <button
            type="button"
            className="cat-tree-select-btn"
            onClick={(e) =>
              applyCategorySelection(node.id, {
                additive: Boolean(e.shiftKey || e.ctrlKey || e.metaKey),
              })
            }
          >
            <span className="cat-tree-label">{node.label}</span>
          </button>
          {!filterLower && (
            <span className="cat-tree-drag-handle" aria-hidden="true">
              ⋮⋮
            </span>
          )}
        </div>
        {dropPos === "after" && (
          <div
            aria-hidden="true"
            className={`cat-drop-line ${hasChildren && isExpanded ? "cat-drop-line-after-expanded" : "cat-drop-line-after"}`}
          >
            <span className="cat-drop-dot" />
          </div>
        )}

        {hasChildren && isExpanded && (
          <div className="nav-sub-group cat-tree-children">
            {sortNodes(node.children, node.id).map((child) =>
              renderCategoryNode(child, node.children, node.id, depth + 1)
            )}
          </div>
        )}
      </div>
    );
  };

  const { unreadAllCount, followedCount, readCount, rawCount, suggestedSourcesCount } = useMemo(() => {
    let unread = 0;
    let followed = 0;
    let read = 0;
    let raw = 0;
    let suggested = 0;
    for (const it of items) {
      const isRaw = !it.analysis || it.status === "pending";
      if (isRaw) raw += 1;
      else if (!it.is_read) unread += 1;
      if (it.is_followed) followed += 1;
      if (it.is_read) read += 1;
      if (it.source_url === "valet://system/suggestions" && !it.is_read) suggested += 1;
    }
    return {
      unreadAllCount: unread,
      followedCount: followed,
      readCount: read,
      rawCount: raw,
      suggestedSourcesCount: suggested,
    };
  }, [items]);

  const tree = fullTree;
  const showCategoryTitleRow = true;
  const isCompactFeed = false;

  return (
    <div
      className={`categories-view command-center command-center-layout ${isDrawerOpen ? "drawer-open" : "drawer-closed"
        } ${isCompactFeed ? "is-feed-compact" : ""}`.trim()}
    >
      <div
        className={`lhs-drawer-backdrop ${isDrawerOpen ? "open" : ""}`}
        onClick={() => setIsDrawerOpen(false)}
        aria-hidden="true"
      />

      <aside
        className={`navigation-sidebar command-sidebar lhs-drawer ${isDrawerOpen ? "open" : ""
          }`}
        aria-label="Category Tree Navigation"
        inert={!isDrawerOpen}
      >
        <nav className="sidebar-nav">
          <div className="hc-tree-toolbar cat-tree-toolbar">
            <SearchInput
              value={treeFilter}
              onChange={setTreeFilter}
              placeholder="Search categories..."
              ariaLabel="Search categories"
              size="sm"
              fullWidth
            />
          </div>

          <button
            type="button"
            className={
              selectedNodeIds.length === 0 && feedViewFilter === "all"
                ? "nav-item active"
                : "nav-item"
            }
            onClick={() => applyCategorySelection(null, { viewFilter: "all" })}
          >
            <span className="nav-icon" aria-hidden="true">
              <Icon name="folder" size="sm" />
            </span>
            <span>All</span>
            <span className="nav-counter">{unreadAllCount}</span>
          </button>

          <button
            type="button"
            className={
              selectedNodeIds.length === 0 && feedViewFilter === "favourites"
                ? "nav-item active"
                : "nav-item"
            }
            onClick={() => applyCategorySelection(null, { viewFilter: "favourites" })}
            disabled={followedCount === 0 && feedViewFilter !== "favourites"}
          >
            <span className="nav-icon" aria-hidden="true">
              <StarIcon />
            </span>
            <span>Favourites</span>
            <span className="nav-counter">{followedCount}</span>
          </button>

          <button
            type="button"
            className={
              selectedNodeIds.length === 0 && feedViewFilter === "read"
                ? "nav-item active"
                : "nav-item"
            }
            onClick={() => applyCategorySelection(null, { viewFilter: "read" })}
            disabled={readCount === 0 && feedViewFilter !== "read"}
          >
            <span className="nav-icon" aria-hidden="true">
              <PageCheckIcon />
            </span>
            <span>Read</span>
            <span className="nav-counter">{readCount}</span>
          </button>

          <button
            type="button"
            className={
              selectedNodeIds.length === 0 && feedViewFilter === "raw"
                ? "nav-item active"
                : "nav-item"
            }
            onClick={() => applyCategorySelection(null, { viewFilter: "raw" })}
            disabled={rawCount === 0 && feedViewFilter !== "raw"}
          >
            <span className="nav-icon" aria-hidden="true">
              <RawSparkleIcon />
            </span>
            <span>New / Raw</span>
            <span className="nav-counter">{rawCount}</span>
          </button>

          {suggestedSourcesCount > 0 && (
            <button
              type="button"
              className={
                selectedNodeIds.includes("__source__:suggested subscriptions")
                  ? "nav-item active"
                  : "nav-item"
              }
              onClick={() =>
                applyCategorySelection("__source__:suggested subscriptions", { viewFilter: "all" })
              }
            >
              <span className="nav-icon" aria-hidden="true">
                <Icon name="antenna" size="sm" />
              </span>
              <span>Suggested Subscriptions</span>
              <span className="nav-counter">{suggestedSourcesCount}</span>
            </button>
          )}

          <div className="cat-sidebar-divider" role="separator" />

          {tree.length > 0 && (
            <button
              type="button"
              className={
                selectedNodeIds.includes("__uncategorized__")
                  ? "nav-item active"
                  : "nav-item"
              }
              onClick={(e) =>
                applyCategorySelection("__uncategorized__", {
                  additive: Boolean(e.shiftKey || e.ctrlKey || e.metaKey),
                })
              }
            >
              <span className="nav-icon" aria-hidden="true">
                <Icon name="circle" size="xs" />
              </span>
              <span>Uncategorized</span>
              <span className="nav-counter muted-counter">
                {runState?.uncategorizedIds.length || 0}
              </span>
            </button>
          )}

          {tree.length === 0 ? (
            isLoading ? (
              <SidebarTreeSkeleton rows={8} />
            ) : (
              <EmptyState
                className="cat-empty-state"
                title="No categories yet"
                description={
                  runState?.status === "running"
                    ? runState.progress?.message || "Building categories in background…"
                    : "Waiting for vectorized articles to build categories…"
                }
                action={
                  <button
                    type="button"
                    className="secondary-btn cat-empty-state-btn"
                    onClick={onOpenClassifierSettings || onOpenSettings}
                  >
                    Open Classifier Settings
                  </button>
                }
              />
            )
          ) : (
            sortNodes(tree, "__root__").map((node) =>
              renderCategoryNode(node, tree, "__root__", 0)
            )
          )}
        </nav>
      </aside>

      <main className="command-main">
        {/* Animated Category Header (reveals when Categories drawer is open or a category is selected) */}
        <div
          className={`cat-header-reveal ${showCategoryTitleRow ? "is-revealed" : ""}`}
        >
          <div className="cat-header-reveal-inner">
            <header className="hc-cards-header cat-header">
              <div className="hc-cards-title-group">
                {isRecentSelected ? (
                  <>
                    <h3>
                      <button
                        type="button"
                        className="cat-header-title-btn"
                        onClick={() => setIsDrawerOpen((prev) => !prev)}
                        aria-expanded={isDrawerOpen}
                        title={isDrawerOpen ? "Hide categories menu" : "Show categories menu"}
                      >
                        <span>Recent — Read &amp; Vote History</span>
                        <Icon
                          name="chevron-down"
                          size="xs"
                          className={`cat-header-title-chevron ${isDrawerOpen ? "is-open" : ""}`}
                        />
                      </button>
                    </h3>
                    <p className="hc-node-desc">
                      Review articles you have read or voted on, mark unread, or adjust your votes.
                    </p>
                  </>
                ) : selectedNodeIds.length === 0 ? (
                  <h3>
                    <button
                      type="button"
                      className="cat-header-title-btn"
                      onClick={() => setIsDrawerOpen((prev) => !prev)}
                      aria-expanded={isDrawerOpen}
                      title={isDrawerOpen ? "Hide categories menu" : "Show categories menu"}
                    >
                      <span>
                        {feedViewFilter === "favourites"
                          ? "Favourites"
                          : feedViewFilter === "read"
                            ? "Read"
                            : feedViewFilter === "raw"
                              ? "New / Raw"
                              : "All"}
                      </span>
                      <Icon
                        name="chevron-down"
                        size="xs"
                        className={`cat-header-title-chevron ${isDrawerOpen ? "is-open" : ""}`}
                      />
                    </button>
                  </h3>
                ) : isUncatSelected ? (
                  <h3>
                    <button
                      type="button"
                      className="cat-header-title-btn"
                      onClick={() => setIsDrawerOpen((prev) => !prev)}
                      aria-expanded={isDrawerOpen}
                      title={isDrawerOpen ? "Hide categories menu" : "Show categories menu"}
                    >
                      <span>Uncategorized / Outliers</span>
                      <Icon
                        name="chevron-down"
                        size="xs"
                        className={`cat-header-title-chevron ${isDrawerOpen ? "is-open" : ""}`}
                      />
                    </button>
                  </h3>
                ) : selectedNodeIds.length === 1 && primaryChain ? (
                  <>
                    <h3 className="cat-breadcrumb-title">
                      {primaryChain.map((node, idx) => (
                        <React.Fragment key={node.id}>
                          {idx > 0 && (
                            <span className="cat-breadcrumb-sep" aria-hidden="true">
                              ›
                            </span>
                          )}
                          {idx < primaryChain.length - 1 ? (
                            <button
                              type="button"
                              className="hc-btn hc-btn-ghost cat-breadcrumb-btn"
                              onClick={() => applyCategorySelection(node.id)}
                              title={`View ${node.label}`}
                            >
                              {node.label}
                            </button>
                          ) : (
                            <button
                              type="button"
                              className="cat-header-title-btn"
                              onClick={() => setIsDrawerOpen((prev) => !prev)}
                              aria-expanded={isDrawerOpen}
                              title={isDrawerOpen ? "Hide categories menu" : "Show categories menu"}
                            >
                              <span>{node.label}</span>
                              <Icon
                          name="chevron-down"
                          size="xs"
                          className={`cat-header-title-chevron ${isDrawerOpen ? "is-open" : ""}`}
                        />
                            </button>
                          )}
                        </React.Fragment>
                      ))}
                    </h3>
                    {primaryNode?.description && (
                      <p className="hc-node-desc">{primaryNode.description}</p>
                    )}
                  </>
                ) : (
                  <div className="cat-multi-header">
                    <h3 className="cat-multi-title">Categories:</h3>
                    {selectedAncestries.map((chain) => {
                      const node = chain[chain.length - 1];
                      const topicWeight = getTokenWeight(preferences, node.label);
                      return (
                        <SteerableChip
                          key={node.id}
                          label={node.label}
                          labelTitle={chain.map((c) => c.label).join(" › ")}
                          weight={topicWeight}
                          onDownvote={() => handleVoteTopic(node.label, -1, getRuleKindForTreeNode(node.id))}
                          onUpvote={() => handleVoteTopic(node.label, 1, getRuleKindForTreeNode(node.id))}
                          onRemove={() => applyCategorySelection(node.id, { additive: true })}
                          downvoteTitle={`Downvote category "${node.label}"`}
                          upvoteTitle={`Upvote category "${node.label}"`}
                          removeTitle={`Remove ${node.label} from filter`}
                          removeAriaLabel={`Remove ${node.label}`}
                        />
                      );
                    })}
                    <button
                      type="button"
                      className="hc-btn hc-btn-ghost cat-clear-btn"
                      onClick={() => applyCategorySelection(null)}
                    >
                      Clear
                    </button>
                  </div>
                )}
              </div>

              <div className="hc-cards-controls">
                {isRecentSelected && (
                  <div className="feed-filter-bar cat-recent-filters">
                    {(["all", "read", "up", "down"] as const).map((f) => (
                      <button
                        key={f}
                        type="button"
                        className={`filter-pill-btn ${recentFilter === f ? "pill-primary" : "pill-secondary"}`}
                        onClick={() => setRecentFilter(f)}
                      >
                        {f === "all"
                          ? `All (${recentItems.length})`
                          : f === "read"
                            ? "Read"
                            : f === "up"
                              ? <><ThumbUpIcon /> Upvoted</>
                              : <><ThumbDownIcon /> Downvoted</>}
                      </button>
                    ))}
                  </div>
                )}
                {primaryNode && selectedNodeIds.length === 1 && (() => {
                  const ruleKind = getRuleKindForTreeNode(primaryNode.id);
                  const activeRule = findRuleForToken(preferences, primaryNode.label, ruleKind);
                  const isPrimaryMuted = activeRule?.action === "block" || isTokenMuted(preferences, primaryNode.label);
                  const ruleBadgeLabel =
                    activeRule?.action === "more"
                      ? `↑ #${activeRule.rank + 1}`
                      : activeRule?.action === "less"
                        ? "↓ Less"
                        : isPrimaryMuted
                          ? "Blocked"
                          : "Normal";
                  return (
                    <>
                      <VoteControl
                        className="source-vote-group"
                        vote={
                          activeRule?.action === "less" || isPrimaryMuted
                            ? "down"
                            : activeRule?.action === "more"
                              ? "up"
                              : null
                        }
                        onVote={(dir) =>
                          handleVoteTopic(
                            primaryNode.label,
                            dir === "hot" ? 1 : -1,
                            ruleKind
                          )
                        }
                        downTitle={`See less "${primaryNode.label}"`}
                        upTitle={`See more "${primaryNode.label}"`}
                        downAriaLabel={`Downvote ${primaryNode.label}`}
                        upAriaLabel={`Upvote ${primaryNode.label}`}
                        ariaLabel={`Vote on ${primaryNode.label}`}
                        stopPropagation={false}
                        centerSlot={
                          <span
                            className={`source-weight-badge ${activeRule?.action === "more"
                              ? "weight-positive"
                              : activeRule?.action === "less" || isPrimaryMuted
                                ? "weight-negative"
                                : "weight-neutral"
                              }`}
                            title={`My Algorithm rule: ${ruleBadgeLabel}`}
                          >
                            {ruleBadgeLabel}
                          </span>
                        }
                      />
                      <button
                        type="button"
                        className={`hc-btn hc-btn-small cat-block-btn ${isPrimaryMuted ? "is-blocked" : ""}`}
                        aria-pressed={isPrimaryMuted}
                        title={
                          isPrimaryMuted
                            ? `Unblock category "${primaryNode.label}"`
                            : `Block "${primaryNode.label}" in feed (boosted subtopics still pass through)`
                        }
                        onClick={() => handleToggleMuteTopic(primaryNode.label)}
                      >
                        {isPrimaryMuted ? "🚫 Blocked" : "Block"}
                      </button>
                      <button
                        type="button"
                        className="hc-btn hc-btn-ghost cat-clear-btn"
                        onClick={() => applyCategorySelection(null)}
                        title="Clear category filter"
                      >
                        Clear
                      </button>
                    </>
                  );
                })()}
                <span className="hc-result-count">
                  {isRecentSelected
                    ? `${filteredRecentItems.length} ${filteredRecentItems.length === 1 ? "article" : "articles"}`
                    : `${filteredItems.length} ${filteredItems.length === 1 ? "article" : "articles"}`}
                </span>
              </div>
            </header>
          </div>
        </div>

        {isRecentSelected ? (
          <div className="table-wrapper library-table-wrapper">
            <table className="admin-table library-pipeline-table">
              <thead>
                <tr>
                  <th className="merged-article-header">
                    <span className="header-label">Article &amp; Source</span>
                  </th>
                  <th className="cat-recent-col-status">
                    <span className="header-label">Read Status</span>
                  </th>
                  <th className="cat-recent-col-vote">
                    <span className="header-label">Vote</span>
                  </th>
                  <th className="cat-recent-col-actions">
                    <span className="header-label">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {filteredRecentItems.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="muted text-center cat-recent-empty">
                      No read or voted articles match this filter yet.
                    </td>
                  </tr>
                ) : (
                  filteredRecentItems.map((item) => {
                    const narrative = extractArticleNarrative(item);
                    const vote = getArticleVote(preferences, item.id);
                    const directUrl = item.canonical_url || item.source_url;
                    const age = formatHumanAge(item.published_at || item.created_at);

                    return (
                      <tr key={item.id}>
                        <td>
                          <div className="cat-recent-article-cell">
                            <button
                              type="button"
                              className="cat-recent-title-btn"
                              onClick={() => onSelectItem(item, filteredRecentItems)}
                              title="Open article in Reader"
                            >
                              {narrative.headline}
                            </button>
                            <div className="cat-recent-meta">
                              <span>{item.source_name || "Direct Ingestion"}</span>
                              <span>·</span>
                              <span>{age}</span>
                            </div>
                          </div>
                        </td>
                        <td className="cat-recent-cell-center">
                          <button
                            type="button"
                            className={`filter-pill-btn ${item.is_read ? "pill-primary" : "pill-secondary"}`}
                            onClick={() => onMarkRead?.(item.id, !item.is_read)}
                            title={item.is_read ? "Mark as unread" : "Mark as read"}
                          >
                            {item.is_read ? "✓ Read" : "● Unread"}
                          </button>
                        </td>
                        <td className="cat-recent-cell-center">
                          <div
                            className="vote-buttons-group cat-recent-votes"
                            role="group"
                            aria-label={`Change vote for ${narrative.headline}`}
                          >
                            <VoteControl
                              vote={vote}
                              onVote={(dir) => handleVoteRecentItem(item, dir === "hot" ? "up" : "down")}
                              downTitle={vote === "down" ? "Clear downvote" : "Downvote article"}
                              upTitle={vote === "up" ? "Clear upvote" : "Upvote article"}
                              stopPropagation={false}
                              ariaLabel={`Vote on ${narrative.headline}`}
                            />
                            {vote !== null && (
                              <button
                                type="button"
                                className="hc-btn hc-btn-ghost cat-recent-clear-vote"
                                onClick={() => handleVoteRecentItem(item, "clear")}
                                title="Clear vote"
                                aria-label="Clear vote"
                              >
                                ✕
                              </button>
                            )}
                          </div>
                        </td>
                        <td className="cat-recent-cell-center">
                          <div className="cat-recent-actions">
                            <button
                              type="button"
                              className="secondary-btn cat-recent-action-btn"
                              onClick={() => onSelectItem(item, filteredRecentItems)}
                              title="Open in Reader"
                            >
                              Read
                            </button>
                            {directUrl && (
                              <a
                                href={directUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="secondary-btn cat-recent-action-btn"
                                title="Open original article in new tab"
                              >
                                ↗
                              </a>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        ) : isLoading && filteredItems.length === 0 ? (
          <FeedSkeleton count={6} />
        ) : (
          <FeedView
            items={filteredItems}
            preferences={preferences || DEFAULT_PREFERENCES}
            tasteScores={tasteScores}
            onUpdatePreferences={onUpdatePreferences}
            onSelectItem={onSelectItem}
            onMarkRead={onMarkRead}
            activeMode={activeMode}
            onChangeMode={onChangeMode}
            onOpenSettings={onOpenSettings}
            onOpenSettingsTab={onOpenSettingsTab}
            initialTagFilter={initialTagFilter}
            onClearExternalTagFilter={onClearExternalTagFilter}
            onRefreshItems={onRefreshItems}
            classifierState={runState}
            activeCategoryIds={selectedNodeIds}
            onCategoryTagClick={handleCategoryTagClick}
            isCategoriesMode={false}
            onNavigateToFeedFilter={onNavigateToFeedFilter}
            activeReaderItemIds={activeReaderItemIds}
            externalDismiss={externalDismiss}
            searchQuery={searchQuery}
            onSearchChange={onSearchChange}
            hideInlineSearch={typeof onSearchChange === "function"}
            feedViewFilter={feedViewFilter}
            onChangeFeedViewFilter={handleChangeFeedViewFilter}
            hideViewFilterPill={true}
          />
        )}
      </main>
    </div>
  );
}
