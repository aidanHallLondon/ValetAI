import React, { useState, useEffect, useMemo, useCallback } from "react";
import type { HydratedContentRecord } from "../../../db/schema";
import type {
  ClassifierNode,
  ClassifierPublicState,
} from "../../../agent/hierarchical_classifier";
import { FeedView } from "../feed/FeedView";
import { formatHumanAge } from "../../utils/time";
import { extractArticleNarrative } from "../../utils/articleNarrative";
import {
  DEFAULT_PREFERENCES,
  extractArticleTags,
  getArticleVote,
  getTokenWeight,
  normalizeTokenKey,
  recordVectorVote,
  type TagPreferencesState,
} from "../../utils/algorithm";

export interface CategoriesViewProps {
  items: HydratedContentRecord[];
  preferences: TagPreferencesState;
  tasteScores?: Record<number, number>;
  onUpdatePreferences: (newPrefs: TagPreferencesState) => void;
  onSelectItem: (item: HydratedContentRecord, orderedItems?: HydratedContentRecord[]) => void;
  onMarkRead?: (id: number, isRead?: boolean) => void;
  onRefreshItems?: () => void;
  activeMode: string;
  onChangeMode: (mode: string) => void;
  onOpenSettings: () => void;
  onOpenClassifierSettings?: () => void;
  onNavigateToFeedFilter?: (
    type: "source" | "entity" | "category",
    value: string,
    additive: boolean
  ) => void;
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

export function CategoriesView({
  items,
  preferences,
  tasteScores = {},
  onUpdatePreferences,
  onSelectItem,
  onMarkRead,
  onRefreshItems,
  activeMode,
  onChangeMode,
  onOpenSettings,
  onOpenClassifierSettings,
  onNavigateToFeedFilter,
}: CategoriesViewProps) {
  const [runState, setRunState] = useState<ClassifierPublicState | null>(null);
  const [selectedNodeIds, setSelectedNodeIds] = useState<string[]>([]);
  const [recentFilter, setRecentFilter] = useState<"all" | "read" | "up" | "down">("all");
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());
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
  const [isDrawerOpen, setIsDrawerOpen] = useState(() => {
    if (typeof window !== "undefined") {
      return window.innerWidth >= 1024;
    }
    return false;
  });

  const fetchClassifierState = useCallback(async () => {
    try {
      const res = await fetch("/api/classifier/state");
      if (!res.ok) return;
      const data = (await res.json()) as ClassifierPublicState;
      setRunState(data);
      if (data.tree.length > 0) {
        setExpandedIds((prev) =>
          prev.size === 0 ? new Set(data.tree.map((n) => n.id)) : prev
        );
      }
    } catch {}
  }, []);

  useEffect(() => {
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
  }, [fetchClassifierState]);

  // Poll while the classifier is building in the background so the tree appears automatically
  useEffect(() => {
    if (runState?.status !== "running" && runState?.status !== "paused") return;
    const timer = setInterval(fetchClassifierState, 1500);
    return () => clearInterval(timer);
  }, [runState?.status, fetchClassifierState]);

  // Responsive drawer resize & toggle listeners (matching CommandCenter)
  useEffect(() => {
    let lastWidth = window.innerWidth;
    const handleResize = () => {
      const currentWidth = window.innerWidth;
      if (lastWidth >= 1024 && currentWidth < 1024) {
        setIsDrawerOpen(false);
      } else if (lastWidth < 1024 && currentWidth >= 1024) {
        setIsDrawerOpen(true);
      }
      lastWidth = currentWidth;
    };
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  useEffect(() => {
    const handleToggleDrawer = () => setIsDrawerOpen((prev) => !prev);
    const handleOpenDrawer = () => setIsDrawerOpen(true);
    window.addEventListener("valet-toggle-drawer", handleToggleDrawer);
    window.addEventListener("valet-open-drawer", handleOpenDrawer);
    return () => {
      window.removeEventListener("valet-toggle-drawer", handleToggleDrawer);
      window.removeEventListener("valet-open-drawer", handleOpenDrawer);
    };
  }, []);

  useEffect(() => {
    window.dispatchEvent(
      new CustomEvent("valet-drawer-change", { detail: { open: isDrawerOpen } })
    );
  }, [isDrawerOpen]);

  const readArticleIds = useMemo(() => {
    const set = new Set<number>();
    for (const item of items) {
      if (item.is_read) set.add(item.id);
    }
    return set;
  }, [items]);

  const getNodeReadCount = useCallback(
    (node: ClassifierNode): number => {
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
        } catch {}
        return next;
      });
    },
    [sortNodes]
  );

  const handleVoteTopic = (topicLabel: string, delta: 1 | -1) => {
    const key = normalizeTokenKey(topicLabel);
    const current = getTokenWeight(preferences, key);
    const nextWeight = Math.max(-3, Math.min(3, current + delta));
    const nextWeights = { ...(preferences.tokenWeights || {}) };
    if (nextWeight === 0) {
      delete nextWeights[key];
    } else {
      nextWeights[key] = nextWeight;
    }
    onUpdatePreferences({
      ...preferences,
      tokenWeights: nextWeights,
      tagTemperatures: nextWeights,
    });
  };

  const applyCategorySelection = useCallback(
    (
      nodeId: string | null,
      options?: { additive?: boolean; toggleIfSole?: boolean }
    ) => {
      if (nodeId === null) {
        setSelectedNodeIds([]);
      } else {
        const additive = Boolean(options?.additive);
        const toggleIfSole = Boolean(options?.toggleIfSole);
        setSelectedNodeIds((prev) => {
          const exists = prev.includes(nodeId);
          if (additive) {
            return exists ? prev.filter((id) => id !== nodeId) : [...prev, nodeId];
          }
          if (toggleIfSole && exists && prev.length === 1) {
            return [];
          }
          return [nodeId];
        });

        if (runState && nodeId !== "__uncategorized__") {
          const chain = findNodeAncestry(runState.tree, nodeId);
          if (chain && chain.length > 0) {
            setExpandedIds((prev) => new Set([...prev, ...chain.map((c) => c.id)]));
          }
        }
      }

      if (window.innerWidth < 1024) {
        setIsDrawerOpen(false);
      }
    },
    [runState]
  );

  const handleCategoryTagClick = useCallback(
    (nodeId: string, _label: string, event?: React.MouseEvent) => {
      const additive = Boolean(event?.shiftKey || event?.ctrlKey || event?.metaKey);
      applyCategorySelection(nodeId, { additive, toggleIfSole: true });
    },
    [applyCategorySelection]
  );

  const toggleExpand = (nodeId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(nodeId)) next.delete(nodeId);
      else next.add(nodeId);
      return next;
    });
  };

  const filteredItems = useMemo(() => {
    if (selectedNodeIds.length === 0 || !runState) {
      return items;
    }

    const matchedIds = new Set<number>();
    for (const id of selectedNodeIds) {
      if (id === "__uncategorized__") {
        for (const uid of runState.uncategorizedIds || []) {
          matchedIds.add(uid);
        }
        continue;
      }
      const chain = findNodeAncestry(runState.tree, id);
      const target = chain?.[chain.length - 1];
      if (!target) continue;
      const subtreeIds = new Set(collectSubtreeNodeIds(target));
      for (const [idStr, paths] of Object.entries(runState.assignments || {})) {
        if (paths.some((p) => subtreeIds.has(p.nodeId))) {
          matchedIds.add(Number(idStr));
        }
      }
    }

    return items.filter((it) => matchedIds.has(it.id));
  }, [items, runState, selectedNodeIds]);

  const isRecentSelected =
    selectedNodeIds.length === 1 && selectedNodeIds[0] === "__recent__";

  const recentItems = useMemo(() => {
    return items
      .filter((it) => Boolean(it.is_read) || getArticleVote(preferences, it.id) !== null)
      .sort((a, b) => {
        const tA = new Date(a.updated_at || a.published_at || a.created_at).getTime();
        const tB = new Date(b.updated_at || b.published_at || b.created_at).getTime();
        return tB - tA;
      });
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
        const nextVotes = { ...(preferences.articleVotes || {}) };
        delete nextVotes[item.id];
        const nextRatings = { ...(preferences.articleRatings || {}) };
        delete nextRatings[item.id];
        onUpdatePreferences({
          ...preferences,
          articleVotes: nextVotes,
          articleRatings: nextRatings,
        });
        return;
      }

      const currentVote = getArticleVote(preferences, item.id);
      if (currentVote === action) {
        const nextVotes = { ...(preferences.articleVotes || {}) };
        delete nextVotes[item.id];
        const nextRatings = { ...(preferences.articleRatings || {}) };
        delete nextRatings[item.id];
        onUpdatePreferences({
          ...preferences,
          articleVotes: nextVotes,
          articleRatings: nextRatings,
        });
        return;
      }

      const tags = extractArticleTags(item);
      const { nextPrefs } = recordVectorVote(preferences, tags, action, item.id);
      onUpdatePreferences(nextPrefs);
    },
    [preferences, onUpdatePreferences]
  );

  const selectedAncestries = useMemo(() => {
    if (!runState) return [];
    return selectedNodeIds
      .filter((id) => id !== "__uncategorized__" && id !== "__recent__")
      .map((id) => findNodeAncestry(runState.tree, id))
      .filter((chain): chain is ClassifierNode[] => Boolean(chain && chain.length > 0));
  }, [runState, selectedNodeIds]);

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
    const isValidDropTarget =
      Boolean(dragState) &&
      dragState!.parentKey === parentKey &&
      dragState!.nodeId !== node.id &&
      dropIndicator?.nodeId === node.id;
    const dropPos = isValidDropTarget ? dropIndicator?.position : null;

    return (
      <div key={node.id} className="cat-tree-branch" style={{ position: "relative" }}>
        {dropPos === "before" && (
          <div
            aria-hidden="true"
            style={{
              position: "absolute",
              top: "-1px",
              left: "6px",
              right: "8px",
              height: "2px",
              background: "var(--color-accent-default)",
              borderRadius: "2px",
              pointerEvents: "none",
              zIndex: 5,
            }}
          >
            <span
              style={{
                position: "absolute",
                left: "-3px",
                top: "-3px",
                width: "8px",
                height: "8px",
                borderRadius: "50%",
                background: "var(--color-accent-default)",
              }}
            />
          </div>
        )}
        <button
          type="button"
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
          className={`nav-item ${depth > 0 ? "nav-sub-item" : ""} ${isSelected ? "active" : ""}`}
          style={{
            paddingLeft: "10px",
            position: "relative",
            ...(isDraggingThis ? { opacity: 0.35 } : {}),
          }}
          onClick={(e) =>
            applyCategorySelection(node.id, {
              additive: Boolean(e.shiftKey || e.ctrlKey || e.metaKey),
            })
          }
          title={`${node.label} (${node.subtreeUniqueArticleCount} ${
            node.subtreeUniqueArticleCount === 1 ? "article" : "articles"
          })${node.description ? ` — ${node.description}` : ""} (Drag to reorder; Shift/Ctrl+click to multi-select)`}
        >
          {hasChildren ? (
            <span
              className="cat-tree-chevron"
              onClick={(e) => toggleExpand(node.id, e)}
              aria-label={isExpanded ? "Collapse category" : "Expand category"}
            >
              {isExpanded ? "▾" : "▸"}
            </span>
          ) : (
            <span className="cat-tree-dot" aria-hidden="true">
              •
            </span>
          )}
          <span className="cat-tree-label" style={{ flex: 1, textAlign: "left" }}>
            {node.label}
          </span>
          {!filterLower && (
            <span
              aria-hidden="true"
              style={{
                opacity: 0.3,
                fontSize: "0.75rem",
                letterSpacing: "-1px",
                cursor: "grab",
                marginLeft: "4px",
              }}
            >
              ⋮⋮
            </span>
          )}
        </button>
        {dropPos === "after" && (
          <div
            aria-hidden="true"
            style={{
              position: "absolute",
              bottom: hasChildren && isExpanded ? undefined : "-1px",
              top: hasChildren && isExpanded ? "34px" : undefined,
              left: "6px",
              right: "8px",
              height: "2px",
              background: "var(--color-accent-default)",
              borderRadius: "2px",
              pointerEvents: "none",
              zIndex: 5,
            }}
          >
            <span
              style={{
                position: "absolute",
                left: "-3px",
                top: "-3px",
                width: "8px",
                height: "8px",
                borderRadius: "50%",
                background: "var(--color-accent-default)",
              }}
            />
          </div>
        )}

        {hasChildren && isExpanded && (
          <div
            className="nav-sub-group"
            style={{
              borderLeft: "1px solid var(--border-subtle)",
              marginLeft: "16px",
              paddingLeft: "6px",
            }}
          >
            {sortNodes(node.children, node.id).map((child) =>
              renderCategoryNode(child, node.children, node.id, depth + 1)
            )}
          </div>
        )}
      </div>
    );
  };

  const tree = runState?.tree || [];

  return (
    <div
      className={`command-center command-center-layout ${
        isDrawerOpen ? "drawer-open" : "drawer-closed"
      }`}
    >
      <div
        className={`lhs-drawer-backdrop ${isDrawerOpen ? "open" : ""}`}
        onClick={() => setIsDrawerOpen(false)}
        aria-hidden="true"
      />

      <aside
        className={`navigation-sidebar command-sidebar lhs-drawer ${
          isDrawerOpen ? "open" : ""
        }`}
        aria-label="Category Tree Navigation"
      >
        <nav className="sidebar-nav">
          <div className="hc-tree-toolbar" style={{ padding: "8px 10px" }}>
            <input
              type="search"
              className="hc-tree-search"
              placeholder="Search categories..."
              value={treeFilter}
              onChange={(e) => setTreeFilter(e.target.value)}
            />
          </div>

          <button
            type="button"
            className={isRecentSelected ? "nav-item active" : "nav-item"}
            onClick={() => applyCategorySelection("__recent__")}
          >
            <span className="nav-icon" aria-hidden="true">
              🕘
            </span>
            <span>Recent</span>
            <span className="nav-counter">{recentItems.length}</span>
          </button>

          <button
            type="button"
            className={selectedNodeIds.length === 0 ? "nav-item active" : "nav-item"}
            onClick={() => applyCategorySelection(null)}
          >
            <span className="nav-icon" aria-hidden="true">
              🗂️
            </span>
            <span>All Categories</span>
            <span className="nav-counter">{items.length}</span>
          </button>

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
                ○
              </span>
              <span>Uncategorized</span>
              <span className="nav-counter muted-counter">
                {runState?.uncategorizedIds.length || 0}
              </span>
            </button>
          )}

          {tree.length === 0 ? (
            <div
              style={{
                padding: "12px 14px",
                fontSize: "0.82rem",
                color: "var(--color-foreground-muted)",
              }}
            >
              <p style={{ margin: "0 0 8px 0" }}>
                {runState?.status === "running"
                  ? runState.progress?.message || "Building categories in background…"
                  : "Waiting for vectorized articles to build categories…"}
              </p>
              <button
                type="button"
                className="secondary-btn"
                style={{ width: "100%" }}
                onClick={onOpenClassifierSettings || onOpenSettings}
              >
                Open Classifier Settings
              </button>
            </div>
          ) : (
            sortNodes(tree, "__root__").map((node) =>
              renderCategoryNode(node, tree, "__root__", 0)
            )
          )}
        </nav>
      </aside>

      <main className="command-main">
        {/* Category Header with Path/Name and Topic Voting */}
        <header className="hc-cards-header" style={{ marginBottom: "12px" }}>
          <div className="hc-cards-title-group">
            {isRecentSelected ? (
              <>
                <h3>Recent — Read &amp; Vote History</h3>
                <p className="hc-node-desc">
                  Review articles you have read or voted on, mark unread, or adjust your votes.
                </p>
              </>
            ) : selectedNodeIds.length === 0 ? (
              <h3>All Categories</h3>
            ) : isUncatSelected ? (
              <h3>Uncategorized / Outliers</h3>
            ) : selectedNodeIds.length === 1 && primaryChain ? (
              <>
                <h3 style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: "6px" }}>
                  {primaryChain.map((node, idx) => (
                    <React.Fragment key={node.id}>
                      {idx > 0 && (
                        <span style={{ opacity: 0.45, fontWeight: 400 }} aria-hidden="true">
                          ›
                        </span>
                      )}
                      {idx < primaryChain.length - 1 ? (
                        <button
                          type="button"
                          className="hc-btn hc-btn-ghost"
                          style={{ padding: "2px 6px", fontSize: "inherit", fontWeight: 600 }}
                          onClick={() => applyCategorySelection(node.id)}
                          title={`View ${node.label}`}
                        >
                          {node.label}
                        </button>
                      ) : (
                        <span>{node.label}</span>
                      )}
                    </React.Fragment>
                  ))}
                </h3>
                {primaryNode?.description && (
                  <p className="hc-node-desc">{primaryNode.description}</p>
                )}
              </>
            ) : (
              <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "6px" }}>
                <h3 style={{ marginRight: "4px" }}>Categories:</h3>
                {selectedAncestries.map((chain) => {
                  const node = chain[chain.length - 1];
                  const topicWeight = getTokenWeight(preferences, node.label);
                  return (
                    <span
                      key={node.id}
                      className={`filter-pill-btn pill-primary pill-dynamic ${
                        topicWeight > 0 ? "pill-temp-warm" : topicWeight < 0 ? "pill-temp-cool" : ""
                      }`}
                    >
                      <span
                        className="pill-tag-label"
                        title={chain.map((c) => c.label).join(" › ")}
                      >
                        <strong>{node.label}</strong>
                        {topicWeight !== 0 && (
                          <span className="pill-temp-indicator">
                            {topicWeight > 0 ? `+${topicWeight}` : topicWeight}
                          </span>
                        )}
                      </span>
                      <span className="pill-inline-steer">
                        <button
                          type="button"
                          className="pill-steer-btn cool"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleVoteTopic(node.label, -1);
                          }}
                          title={`Downvote category "${node.label}"`}
                          aria-label={`Downvote ${node.label}`}
                        >
                          ▼
                        </button>
                        <button
                          type="button"
                          className="pill-steer-btn hot"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleVoteTopic(node.label, 1);
                          }}
                          title={`Upvote category "${node.label}"`}
                          aria-label={`Upvote ${node.label}`}
                        >
                          ▲
                        </button>
                      </span>
                      <button
                        type="button"
                        className="pill-remove-btn"
                        onClick={() => applyCategorySelection(node.id, { additive: true })}
                        title={`Remove ${node.label} from filter`}
                        aria-label={`Remove ${node.label}`}
                      >
                        ✕
                      </button>
                    </span>
                  );
                })}
                <button
                  type="button"
                  className="hc-btn hc-btn-ghost"
                  style={{ padding: "2px 8px", fontSize: "0.78rem" }}
                  onClick={() => applyCategorySelection(null)}
                >
                  Clear
                </button>
              </div>
            )}
          </div>

          <div className="hc-cards-controls">
            {isRecentSelected && (
              <div className="feed-filter-bar" style={{ gap: "6px" }}>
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
                      ? "▲ Upvoted"
                      : "▼ Downvoted"}
                  </button>
                ))}
              </div>
            )}
            {primaryNode && selectedNodeIds.length === 1 && (() => {
              const topicWeight = getTokenWeight(preferences, primaryNode.label);
              return (
                <div
                  className="source-vote-group"
                  role="group"
                  aria-label={`Vote on topic ${primaryNode.label}`}
                >
                  <button
                    type="button"
                    className={`vote-circle-btn vote-btn-down ${topicWeight < 0 ? "is-active" : ""}`}
                    onClick={() => handleVoteTopic(primaryNode.label, -1)}
                    title={`Downvote topic "${primaryNode.label}"`}
                    aria-label={`Downvote ${primaryNode.label}`}
                  >
                    ▼
                  </button>
                  <span
                    className={`source-weight-badge ${
                      topicWeight > 0
                        ? "weight-positive"
                        : topicWeight < 0
                        ? "weight-negative"
                        : "weight-neutral"
                    }`}
                    title={`Topic weighting score: ${topicWeight > 0 ? `+${topicWeight}` : topicWeight}`}
                  >
                    {topicWeight > 0 ? `+${topicWeight}` : topicWeight}
                  </span>
                  <button
                    type="button"
                    className={`vote-circle-btn vote-btn-up ${topicWeight > 0 ? "is-active" : ""}`}
                    onClick={() => handleVoteTopic(primaryNode.label, 1)}
                    title={`Upvote topic "${primaryNode.label}"`}
                    aria-label={`Upvote ${primaryNode.label}`}
                  >
                    ▲
                  </button>
                </div>
              );
            })()}
            <span className="hc-result-count">
              {isRecentSelected
                ? `${filteredRecentItems.length} ${filteredRecentItems.length === 1 ? "article" : "articles"}`
                : `${filteredItems.length} ${filteredItems.length === 1 ? "article" : "articles"}`}
            </span>
          </div>
        </header>

        {isRecentSelected ? (
          <div className="table-wrapper library-table-wrapper">
            <table className="admin-table library-pipeline-table">
              <thead>
                <tr>
                  <th className="merged-article-header">
                    <span className="header-label">Article &amp; Source</span>
                  </th>
                  <th style={{ width: "120px", textAlign: "center" }}>
                    <span className="header-label">Read Status</span>
                  </th>
                  <th style={{ width: "160px", textAlign: "center" }}>
                    <span className="header-label">Vote</span>
                  </th>
                  <th style={{ width: "90px", textAlign: "center" }}>
                    <span className="header-label">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {filteredRecentItems.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="muted text-center" style={{ padding: "3rem" }}>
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
                          <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                            <button
                              type="button"
                              onClick={() => onSelectItem(item, filteredRecentItems)}
                              style={{
                                background: "none",
                                border: "none",
                                padding: 0,
                                textAlign: "left",
                                color: "var(--color-foreground-primary)",
                                fontWeight: 600,
                                fontSize: "0.9rem",
                                cursor: "pointer",
                              }}
                              title="Open article in Reader"
                            >
                              {narrative.headline}
                            </button>
                            <div
                              style={{
                                display: "flex",
                                alignItems: "center",
                                gap: "6px",
                                fontSize: "0.78rem",
                                color: "var(--color-foreground-muted)",
                              }}
                            >
                              <span>{item.source_name || "Direct Ingestion"}</span>
                              <span>·</span>
                              <span>{age}</span>
                            </div>
                          </div>
                        </td>
                        <td style={{ textAlign: "center" }}>
                          <button
                            type="button"
                            className={`filter-pill-btn ${item.is_read ? "pill-primary" : "pill-secondary"}`}
                            onClick={() => onMarkRead?.(item.id, !item.is_read)}
                            title={item.is_read ? "Mark as unread" : "Mark as read"}
                          >
                            {item.is_read ? "✓ Read" : "● Unread"}
                          </button>
                        </td>
                        <td style={{ textAlign: "center" }}>
                          <div
                            className="vote-buttons-group"
                            style={{ justifyContent: "center" }}
                            role="group"
                            aria-label={`Change vote for ${narrative.headline}`}
                          >
                            <button
                              type="button"
                              className={`vote-circle-btn vote-btn-down ${vote === "down" ? "is-active" : ""}`}
                              onClick={() => handleVoteRecentItem(item, "down")}
                              title={vote === "down" ? "Clear downvote" : "Downvote article"}
                              aria-pressed={vote === "down"}
                            >
                              ▼
                            </button>
                            <button
                              type="button"
                              className={`vote-circle-btn vote-btn-up ${vote === "up" ? "is-active" : ""}`}
                              onClick={() => handleVoteRecentItem(item, "up")}
                              title={vote === "up" ? "Clear upvote" : "Upvote article"}
                              aria-pressed={vote === "up"}
                            >
                              ▲
                            </button>
                            {vote !== null && (
                              <button
                                type="button"
                                className="hc-btn hc-btn-ghost"
                                style={{ padding: "2px 6px", fontSize: "0.75rem" }}
                                onClick={() => handleVoteRecentItem(item, "clear")}
                                title="Clear vote"
                                aria-label="Clear vote"
                              >
                                ✕
                              </button>
                            )}
                          </div>
                        </td>
                        <td style={{ textAlign: "center" }}>
                          <div style={{ display: "inline-flex", gap: "6px" }}>
                            <button
                              type="button"
                              className="secondary-btn"
                              style={{ padding: "4px 8px", fontSize: "0.78rem" }}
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
                                className="secondary-btn"
                                style={{
                                  padding: "4px 8px",
                                  fontSize: "0.78rem",
                                  textDecoration: "none",
                                }}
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
            onRefreshItems={onRefreshItems}
            classifierState={runState}
            activeCategoryIds={selectedNodeIds}
            isCategoriesMode
            onNavigateToFeedFilter={onNavigateToFeedFilter}
          />
        )}
      </main>
    </div>
  );
}
