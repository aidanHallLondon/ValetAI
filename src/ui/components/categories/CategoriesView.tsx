import React, { useState, useEffect, useMemo, useCallback } from "react";
import type { HydratedContentRecord } from "../../../db/schema";
import type {
  ClassifierNode,
  ClassifierPublicState,
} from "../../../agent/hierarchical_classifier";
import { FeedView } from "../feed/FeedView";
import {
  DEFAULT_PREFERENCES,
  getTokenWeight,
  normalizeTokenKey,
  type TagPreferencesState,
} from "../../utils/algorithm";

export interface CategoriesViewProps {
  items: HydratedContentRecord[];
  preferences: TagPreferencesState;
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
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());
  const [treeFilter, setTreeFilter] = useState<string>("");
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

  const sortNodes = useCallback(
    (nodes: ClassifierNode[]): ClassifierNode[] => {
      return [...nodes].sort((a, b) => {
        const wA = getTokenWeight(preferences, a.label);
        const wB = getTokenWeight(preferences, b.label);
        if (wB !== wA) return wB - wA;
        const rA = getNodeReadCount(a);
        const rB = getNodeReadCount(b);
        if (rB !== rA) return rB - rA;
        return b.subtreeUniqueArticleCount - a.subtreeUniqueArticleCount;
      });
    },
    [preferences, getNodeReadCount]
  );

  const handleVoteTopic = (topicLabel: string, delta: 1 | -1) => {
    const key = normalizeTokenKey(topicLabel);
    const current = getTokenWeight(preferences, topicLabel);
    const nextWeights = {
      ...(preferences.tokenWeights || {}),
      [key]: current + delta,
    };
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

  const selectedAncestries = useMemo(() => {
    if (!runState) return [];
    return selectedNodeIds
      .filter((id) => id !== "__uncategorized__")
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

  const renderCategoryNode = (node: ClassifierNode, depth = 0): React.ReactNode => {
    if (!nodeMatchesFilter(node)) return null;
    if (node.subtreeUniqueArticleCount === 0 && !filterLower) return null;

    const hasChildren = node.children.some(
      (c) => c.subtreeUniqueArticleCount > 0 || Boolean(filterLower)
    );
    const isExpanded = expandedIds.has(node.id) || Boolean(filterLower);
    const isSelected = selectedNodeIds.includes(node.id);

    return (
      <div key={node.id} className="cat-tree-branch">
        <button
          type="button"
          className={`nav-item ${depth > 0 ? "nav-sub-item" : ""} ${isSelected ? "active" : ""}`}
          style={depth > 1 ? { paddingLeft: `${12 + depth * 12}px` } : undefined}
          onClick={(e) =>
            applyCategorySelection(node.id, {
              additive: Boolean(e.shiftKey || e.ctrlKey || e.metaKey),
            })
          }
          title={`${node.description || node.label} (Shift/Ctrl+click to multi-select)`}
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
          <span className="cat-tree-label">{node.label}</span>
          <span className="nav-counter">{node.subtreeUniqueArticleCount}</span>
        </button>

        {hasChildren && isExpanded && (
          <div className="nav-sub-group">
            {sortNodes(node.children).map((child) => renderCategoryNode(child, depth + 1))}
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
            sortNodes(tree).map((node) => renderCategoryNode(node, 0))
          )}
        </nav>
      </aside>

      <main className="command-main">
        {/* Category Header with Path/Name and Topic Voting */}
        <header className="hc-cards-header" style={{ marginBottom: "12px" }}>
          <div className="hc-cards-title-group">
            {selectedNodeIds.length === 0 ? (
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
                  return (
                    <button
                      key={node.id}
                      type="button"
                      className="entity-chip-btn is-active"
                      style={{ cursor: "pointer" }}
                      onClick={() => applyCategorySelection(node.id, { additive: true })}
                      title={`${chain.map((c) => c.label).join(" › ")} (click to remove)`}
                    >
                      {node.label} ×
                    </button>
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
              {filteredItems.length} {filteredItems.length === 1 ? "article" : "articles"}
            </span>
          </div>
        </header>

        <FeedView
          items={filteredItems}
          preferences={preferences || DEFAULT_PREFERENCES}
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
      </main>
    </div>
  );
}
