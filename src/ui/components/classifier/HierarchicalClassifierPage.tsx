import React, { useState, useEffect, useMemo, useCallback, useRef } from "react";
import type { HydratedContentRecord } from "../../../db/schema";
import type {
  ClassifierArticleMeta,
  ClassifierNode,
  ClassifierParams,
  ClassifierPublicState,
  SoftPathAssignment,
} from "../../../agent/hierarchical_classifier";
import { FeedCard, type FeedCardExtraTag } from "../feed/FeedCard";
import { EmptyState } from "../common/EmptyState";
import { Icon } from "../common/Icon";
import { VoteControl } from "../common/VoteControl";
import {
  DEFAULT_PREFERENCES,
  findRuleForToken,
  getTokenWeight,
  moveRuleInGroup,
  removeRule,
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

export interface HierarchicalClassifierPageProps {
  items: HydratedContentRecord[];
  onSelectItem: (item: HydratedContentRecord, orderedItems?: HydratedContentRecord[]) => void;
  preferences?: TagPreferencesState;
  onUpdatePreferences?: (nextPrefs: TagPreferencesState) => void;
  onRate?: (item: HydratedContentRecord, rating: "hot" | "not") => void;
  initialState?: ClassifierPublicState;
}

const DEFAULT_PARAMS: ClassifierParams = {
  maxDepth: 3,
  branchFactor: 8,
  minClusterSize: 8,
  softAssignment: true,
  softThreshold: 0.36,
  maxPathsPerArticle: 2,
  labelingMode: "llm",
  includeOnlyCompleted: true,
  enableSourceTagging: true,
};

function collectSubtreeNodeIds(node: ClassifierNode): string[] {
  const ids = [node.id];
  for (const child of node.children) {
    ids.push(...collectSubtreeNodeIds(child));
  }
  return ids;
}

function findNodeAncestry(
  nodes: ClassifierNode[],
  id: string,
  chain: ClassifierNode[] = []
): ClassifierNode[] | null {
  for (const n of nodes) {
    const next = [...chain, n];
    if (n.id === id) return next;
    const found = findNodeAncestry(n.children, id, next);
    if (found) return found;
  }
  return null;
}

function findNodeById(nodes: ClassifierNode[], id: string): ClassifierNode | null {
  for (const n of nodes) {
    if (n.id === id) return n;
    const found = findNodeById(n.children, id);
    if (found) return found;
  }
  return null;
}

function collectAllNodeIds(nodes: ClassifierNode[]): string[] {
  const ids: string[] = [];
  for (const n of nodes) {
    ids.push(n.id);
    ids.push(...collectAllNodeIds(n.children));
  }
  return ids;
}

export function HierarchicalClassifierPage({
  items,
  onSelectItem,
  preferences = DEFAULT_PREFERENCES,
  onUpdatePreferences,
  onRate,
  initialState,
}: HierarchicalClassifierPageProps) {
  const [runState, setRunState] = useState<ClassifierPublicState | null>(initialState ?? null);
  const [params, setParams] = useState<ClassifierParams>(initialState?.params ?? DEFAULT_PARAMS);
  const [selectedNodeId, setSelectedNodeId] = useState<string>(() =>
    initialState?.tree?.[0]?.id || "__uncategorized__"
  );
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() =>
    new Set([initialState?.tree?.[0]?.id || SOURCES_BRANCH_ID])
  );
  const hasUserToggledExpandRef = useRef(false);
  const [includeDescendants, setIncludeDescendants] = useState<boolean>(true);
  const [treeFilter, setTreeFilter] = useState<string>("");
  const [showLogs, setShowLogs] = useState<boolean>(true);
  const [thresholdDraft, setThresholdDraft] = useState<number>(
    initialState?.params.softThreshold ?? DEFAULT_PARAMS.softThreshold
  );
  const [busyAction, setBusyAction] = useState<boolean>(false);
  const [apiError, setApiError] = useState<string | null>(null);

  const parseJsonResponse = async (res: Response, endpoint: string): Promise<ClassifierPublicState> => {
    const contentType = res.headers.get("content-type") || "";
    if (!contentType.includes("application/json")) {
      throw new Error(
        `Endpoint /api/classifier/${endpoint} returned ${contentType || "non-JSON"}. Restart the UI server (npm run dev:ui) to load the classifier routes.`
      );
    }
    const payload = await res.json();
    if (!res.ok) {
      throw new Error(payload?.error || `Request failed (${res.status})`);
    }
    return payload as ClassifierPublicState;
  };

  const lastServerThresholdRef = useRef<number | null>(null);

  const fetchState = useCallback(async () => {
    if (initialState) return;
    try {
      const res = await fetch("/api/classifier/state");
      const data = await parseJsonResponse(res, "state");
      setApiError(null);
      setRunState(data);
      window.dispatchEvent(new CustomEvent("valet-classifier-updated", { detail: data }));
      if (data.status === "idle" && data.tree.length === 0) {
        return;
      }
      if (data.params.softThreshold !== lastServerThresholdRef.current) {
        lastServerThresholdRef.current = data.params.softThreshold;
        setThresholdDraft(data.params.softThreshold);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setApiError(msg);
    }
  }, [initialState]);

  useEffect(() => {
    fetchState();
  }, [fetchState]);

  // Poll every 800ms while running or paused
  useEffect(() => {
    if (initialState) return;
    if (!runState || (runState.status !== "running" && runState.status !== "paused")) {
      return;
    }
    const timer = setInterval(fetchState, 800);
    return () => clearInterval(timer);
  }, [runState?.status, fetchState, initialState]);

  // Auto-expand first top-level node and select first topic when tree first populates
  useEffect(() => {
    if (runState && runState.tree.length > 0) {
      if (!hasUserToggledExpandRef.current) {
        setExpandedIds(new Set([runState.tree[0].id]));
      }
      if (!selectedNodeId || (selectedNodeId !== "__uncategorized__" && !findNodeById(fullTree, selectedNodeId))) {
        setSelectedNodeId(runState.tree[0].id);
      }
    }
  }, [runState?.tree.length]);

  const callAction = async (endpoint: string, body?: unknown) => {
    setBusyAction(true);
    setApiError(null);
    try {
      const res = await fetch(`/api/classifier/${endpoint}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: body ? JSON.stringify(body) : undefined,
      });
      const data = await parseJsonResponse(res, endpoint);
      setRunState(data);
      window.dispatchEvent(new CustomEvent("valet-classifier-updated", { detail: data }));
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setApiError(msg);
    } finally {
      setBusyAction(false);
    }
  };

  const handleStart = () => {
    setExpandedIds(new Set());
    setSelectedNodeId("__uncategorized__");
    callAction("start", { ...params, softThreshold: thresholdDraft });
  };

  const handleApplyThreshold = (nextSoft?: boolean) => {
    const softFlag = nextSoft ?? params.softAssignment;
    setParams((p) => ({ ...p, softThreshold: thresholdDraft, softAssignment: softFlag }));
    callAction("rescore", {
      softThreshold: thresholdDraft,
      maxPathsPerArticle: params.maxPathsPerArticle,
      softAssignment: softFlag,
    });
  };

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

  const itemsById = useMemo(() => {
    const map = new Map<number, HydratedContentRecord>();
    for (const item of items) {
      map.set(item.id, item);
    }
    return map;
  }, [items]);

  const fullTree = useMemo(
    () => [
      ...(runState?.tree || []),
      ...buildVirtualTreeBranches(items, runState?.tree || [], preferences),
    ],
    [runState?.tree, items, preferences]
  );

  const selectedNode = useMemo(() => {
    if (!runState || selectedNodeId === "__uncategorized__") {
      return null;
    }
    return findNodeById(fullTree, selectedNodeId);
  }, [runState, fullTree, selectedNodeId]);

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

  const handleVoteTopic = (topicLabel: string, delta: 1 | -1, kind: RuleKind = "topic") => {
    if (!onUpdatePreferences) return;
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

  // Compute matching articles for the right pane sorted by similarity to selected node
  const displayedArticles = useMemo(() => {
    if (!runState) {
      return [] as Array<{
        id: number;
        hydrated: HydratedContentRecord | null;
        meta: ClassifierArticleMeta | null;
        score: number | null;
        paths: SoftPathAssignment[];
      }>;
    }

    const assignments = runState.assignments || {};
    const articleMeta = runState.articleMeta || {};

    const resolveArticle = (id: number) => ({
      hydrated: itemsById.get(id) || null,
      meta: articleMeta[id] || null,
    });

    if (selectedNodeId === "__uncategorized__" || !selectedNode) {
      return runState.uncategorizedIds
        .map((id) => ({ id, ...resolveArticle(id), score: null, paths: [] }))
        .filter((entry) => entry.hydrated || entry.meta);
    }

    if (isVirtualTreeNodeId(selectedNode.id)) {
      return selectedNode.directArticleIds
        .map((id) => ({ id, ...resolveArticle(id), score: 1, paths: [] as SoftPathAssignment[] }))
        .filter((entry) => entry.hydrated || entry.meta);
    }

    const targetNodeIds = new Set<string>(
      includeDescendants ? collectSubtreeNodeIds(selectedNode) : [selectedNode.id]
    );

    const matched: Array<{
      id: number;
      hydrated: HydratedContentRecord | null;
      meta: ClassifierArticleMeta | null;
      score: number;
      paths: SoftPathAssignment[];
    }> = [];
    for (const [idStr, paths] of Object.entries(assignments)) {
      const matchingPaths = paths.filter((p) => targetNodeIds.has(p.nodeId));
      if (matchingPaths.length === 0) continue;
      const id = Number(idStr);
      const resolved = resolveArticle(id);
      if (!resolved.hydrated && !resolved.meta) continue;
      const bestScore = Math.max(...matchingPaths.map((p) => p.score));
      matched.push({ id, ...resolved, score: bestScore, paths });
    }

    matched.sort((a, b) => b.score - a.score);
    return matched;
  }, [runState, selectedNodeId, selectedNode, includeDescendants, itemsById]);

  const status = runState?.status || "idle";
  const isRunning = status === "running";
  const isPaused = status === "paused";
  const hasResults = Boolean(runState && runState.tree.length > 0);

  const progressPct =
    runState && runState.progress.total > 0
      ? Math.min(100, Math.round((runState.progress.current / runState.progress.total) * 100))
      : 0;

  const filterLower = treeFilter.trim().toLowerCase();

  const nodeMatchesFilter = (node: ClassifierNode): boolean => {
    if (!filterLower) return true;
    if (node.label.toLowerCase().includes(filterLower)) return true;
    if (node.topEntities.some((e) => e.toLowerCase().includes(filterLower))) return true;
    return node.children.some(nodeMatchesFilter);
  };

  const renderTreeNode = (node: ClassifierNode) => {
    if (!nodeMatchesFilter(node)) return null;
    const hasChildren = node.children.length > 0;
    const isExpanded = expandedIds.has(node.id) || Boolean(filterLower);
    const isSelected = selectedNodeId === node.id;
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
    const topicWeight = getTokenWeight(preferences, node.label);
    const readCount = getNodeReadCount(node);
    const weightStr = topicWeight > 0 ? `+${topicWeight}` : `${topicWeight}`;

    return (
      <div key={node.id} className="hc-tree-branch">
        <div
          className={`hc-tree-row ${isSelected ? "selected" : ""} ${ruleStateClass}`.trim()}
          style={{ paddingLeft: `${Math.max(0, node.depth - 1) * 16 + 8}px` }}
          title={`Weight: ${weightStr} · ${readCount} read · ${node.subtreeUniqueArticleCount} articles`}
        >
          {hasChildren ? (
            <button
              type="button"
              className="hc-tree-chevron"
              onClick={(e) => toggleExpand(node.id, e)}
              aria-expanded={isExpanded}
              aria-label={isExpanded ? `Collapse ${node.label}` : `Expand ${node.label}`}
            >
              <Icon name={isExpanded ? "chevron-down" : "chevron-right"} size="xs" />
            </button>
          ) : (
            <span className="hc-tree-leaf-dot" aria-hidden="true">•</span>
          )}

          <button
            type="button"
            className="hc-tree-select-btn"
            onClick={() => {
              setSelectedNodeId(node.id);
              const chain = findNodeAncestry(fullTree, node.id);
              if (chain && chain.length > 0) {
                hasUserToggledExpandRef.current = true;
                setExpandedIds(new Set(chain.map((c) => c.id)));
              }
            }}
          >
            <span className="hc-tree-label">
              {node.label}
            </span>
          </button>

          {nodeRule && (
            <span
              className={`tree-rule-badge ${ruleStateClass}`}
              title={
                nodeRule.action === "more"
                  ? "Promoted in My Algorithm"
                  : nodeRule.action === "less"
                    ? "Diminished in My Algorithm"
                    : "Blocked in My Algorithm"
              }
            >
              {nodeRule.action === "more" ? "↑" : nodeRule.action === "less" ? "↓" : "✕"}
            </span>
          )}

          {node.labelingSource === "pending" && (
            <span className="hc-tree-pending-tag" title="Awaiting LLM label">…</span>
          )}

          <span
            className="hc-tree-count"
            title={`Weight: ${weightStr} · ${readCount} read · ${node.subtreeUniqueArticleCount} unique (${node.subtreeAssignmentCount} path hits)`}
          >
            {node.subtreeUniqueArticleCount}
          </span>
        </div>

        {hasChildren && isExpanded && (
          <div className="hc-tree-children">
            {sortNodes(node.children).map((child) => renderTreeNode(child))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="hierarchical-classifier-page">
      {/* Top Control & Spike Runner Bar */}
      <section className="hc-control-bar">
        {apiError && (
          <div className="hc-error-banner" role="alert">
            {apiError}
          </div>
        )}
        <div className="hc-control-header">
          <div className="hc-title-block">
            <h2>Hierarchical Soft Classifier</h2>
            <span className={`hc-status-pill hc-status-${status}`}>
              {status.toUpperCase()}
            </span>
          </div>

          <div className="hc-actions">
            {!isRunning && !isPaused ? (
              <button
                type="button"
                className="hc-btn hc-btn-primary"
                onClick={handleStart}
                disabled={busyAction}
              >
                ↻ Refresh
              </button>
            ) : isRunning ? (
              <button
                type="button"
                className="hc-btn hc-btn-warning"
                onClick={() => callAction("pause")}
                disabled={busyAction}
              >
                ⏸ Pause
              </button>
            ) : (
              <button
                type="button"
                className="hc-btn hc-btn-primary"
                onClick={() => callAction("resume")}
                disabled={busyAction}
              >
                ▶ Resume
              </button>
            )}

            {(isRunning || isPaused) && (
              <button
                type="button"
                className="hc-btn hc-btn-danger"
                onClick={() => callAction("stop")}
                disabled={busyAction}
              >
                ⏹ Stop
              </button>
            )}

            <button
              type="button"
              className="hc-btn hc-btn-ghost"
              onClick={() => setShowLogs((v) => !v)}
            >
              {showLogs ? `Hide Log (${runState?.logs.length || 0})` : `Run Log (${runState?.logs.length || 0})`}
            </button>
          </div>
        </div>

        {/* Tunable Parameters */}
        <div className="hc-params-row">
          <label className="hc-param">
            <span>Depth</span>
            <select
              value={params.maxDepth}
              disabled={isRunning || isPaused}
              onChange={(e) => setParams({ ...params, maxDepth: Number(e.target.value) })}
            >
              <option value={2}>2 levels</option>
              <option value={3}>3 levels</option>
            </select>
          </label>

          <label className="hc-param">
            <span>Branches</span>
            <input
              type="number"
              min={2}
              max={12}
              value={params.branchFactor}
              disabled={isRunning || isPaused}
              onChange={(e) => setParams({ ...params, branchFactor: Number(e.target.value) || 6 })}
            />
          </label>

          <label className="hc-param">
            <span>Min Size</span>
            <input
              type="number"
              min={3}
              max={50}
              value={params.minClusterSize}
              disabled={isRunning || isPaused}
              onChange={(e) => setParams({ ...params, minClusterSize: Number(e.target.value) || 10 })}
            />
          </label>

          <label className="hc-param">
            <span>Labeling</span>
            <select
              value={params.labelingMode}
              disabled={isRunning || isPaused}
              onChange={(e) =>
                setParams({ ...params, labelingMode: e.target.value as "llm" | "entity" })
              }
            >
              <option value="llm">Local LLM (Centroid Medoids)</option>
              <option value="entity">Entity Keywords (Instant)</option>
            </select>
          </label>

          <label className="hc-param hc-checkbox-label">
            <input
              type="checkbox"
              checked={params.softAssignment}
              onChange={(e) => {
                const checked = e.target.checked;
                setParams({ ...params, softAssignment: checked });
                if (hasResults && !isRunning) {
                  handleApplyThreshold(checked);
                }
              }}
            />
            <span>Soft Multi-Path</span>
          </label>

          {params.softAssignment && (
            <>
              <label className="hc-param">
                <span>Max Paths</span>
                <input
                  type="number"
                  min={1}
                  max={5}
                  value={params.maxPathsPerArticle}
                  onChange={(e) =>
                    setParams({ ...params, maxPathsPerArticle: Number(e.target.value) || 2 })
                  }
                />
              </label>

              <div className="hc-param hc-param-slider">
                <label htmlFor="hc-soft-threshold-range">
                  Soft Threshold: <strong>{thresholdDraft.toFixed(2)}</strong>
                </label>
                <input
                  id="hc-soft-threshold-range"
                  type="range"
                  min={0.25}
                  max={0.65}
                  step={0.01}
                  value={thresholdDraft}
                  onChange={(e) => setThresholdDraft(Number(e.target.value))}
                />
                {hasResults && (
                  <button
                    type="button"
                    className="hc-btn hc-btn-small"
                    onClick={() => handleApplyThreshold()}
                    disabled={busyAction || isRunning}
                    title="Instantly re-score soft memberships without re-clustering or re-labeling"
                  >
                    Apply
                  </button>
                )}
              </div>
            </>
          )}
        </div>

        {/* Live Progress & Stats */}
        {runState && runState.status !== "idle" && (
          <div className="hc-progress-strip">
            <div className="hc-progress-info">
              <span className="hc-stage-tag">{runState.stage.replace("_", " ")}</span>
              <span className="hc-progress-msg">{runState.progress.message}</span>
              <span className="hc-elapsed">
                {(runState.elapsedMs / 1000).toFixed(1)}s
              </span>
            </div>
            {(isRunning || isPaused) && (
              <div className="hc-progress-bar-track">
                <div className="hc-progress-bar-fill" style={{ width: `${progressPct}%` }} />
              </div>
            )}
            {hasResults && (
              <div className="hc-stats-row">
                <span>Vectors: <strong>{runState.stats.totalVectors}</strong></span>
                <span>Nodes: <strong>{runState.stats.totalNodes}</strong></span>
                <span>Multi-path: <strong>{runState.stats.multiPathCount}</strong></span>
                <span>Avg paths/article: <strong>{runState.stats.avgPathsPerArticle}</strong></span>
                <span>Uncategorized: <strong>{runState.stats.uncategorizedCount}</strong></span>
              </div>
            )}
          </div>
        )}

        {/* Collapsible Run Log */}
        {showLogs && runState && (
          <div className="hc-log-drawer">
            {runState.logs.length === 0 ? (
              <div className="hc-log-empty">No log entries yet.</div>
            ) : (
              runState.logs
                .slice()
                .reverse()
                .map((log, idx) => (
                  <div key={idx} className={`hc-log-line hc-log-${log.level}`}>
                    <span className="hc-log-ts">{log.ts.slice(11, 19)}</span>
                    <span>{log.message}</span>
                  </div>
                ))
            )}
          </div>
        )}
      </section>

      {/* Main Split Explorer: Tree (Left) + Cards (Right) */}
      <div className="hc-explorer">
        {/* Left Pane: Expandable / Collapsible Tree */}
        <aside className="hc-tree-pane">
          <div className="hc-tree-toolbar">
            <input
              type="search"
              className="hc-tree-search"
              placeholder="Search topics..."
              aria-label="Search topics"
              value={treeFilter}
              onChange={(e) => setTreeFilter(e.target.value)}
            />
          </div>

          <div className="hc-tree-list">
            {hasResults && (
              <div
                className={`hc-tree-row hc-tree-uncat ${selectedNodeId === "__uncategorized__" ? "selected" : ""
                  }`}
                onClick={() => setSelectedNodeId("__uncategorized__")}
                role="button"
                tabIndex={0}
              >
                <span className="hc-tree-leaf-dot">○</span>
                <span className="hc-tree-label">Uncategorized / Outliers</span>
                <span className="hc-tree-count">{runState?.uncategorizedIds.length || 0}</span>
              </div>
            )}

            {sortNodes(fullTree).map((node) => renderTreeNode(node))}
          </div>
        </aside>

        {/* Right Pane: Article Cards */}
        <main className="hc-cards-pane">
          <div className="hc-cards-header">
            <div>
              <h3>
                {selectedNodeId === "__uncategorized__"
                  ? "Uncategorized / Outliers"
                  : selectedNode?.label || "Select a topic"}
              </h3>
              {selectedNode?.description && (
                <p className="hc-node-desc">{selectedNode.description}</p>
              )}
              {selectedNode && selectedNode.topEntities.length > 0 && (
                <div className="hc-node-entities">
                  {selectedNode.topEntities.slice(0, 6).map((ent) => (
                    <span key={ent} className="hc-entity-chip">
                      {ent}
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="hc-cards-controls">
              {selectedNode && onUpdatePreferences && (() => {
                const topicWeight = getTokenWeight(preferences, selectedNode.label);
                return (
                  <VoteControl
                    className="source-vote-group"
                    vote={topicWeight < 0 ? "down" : topicWeight > 0 ? "up" : null}
                    onVote={(dir) =>
                      handleVoteTopic(
                        selectedNode.label,
                        dir === "hot" ? 1 : -1,
                        getRuleKindForTreeNode(selectedNode.id)
                      )
                    }
                    downTitle={`Downvote topic "${selectedNode.label}"`}
                    upTitle={`Upvote topic "${selectedNode.label}"`}
                    downAriaLabel={`Downvote ${selectedNode.label}`}
                    upAriaLabel={`Upvote ${selectedNode.label}`}
                    ariaLabel={`Vote on topic ${selectedNode.label}`}
                    stopPropagation={false}
                    centerSlot={
                      <span
                        className={`source-weight-badge ${topicWeight > 0 ? "weight-positive" : topicWeight < 0 ? "weight-negative" : "weight-neutral"
                          }`}
                        title={`Topic weighting score: ${topicWeight > 0 ? `+${topicWeight}` : topicWeight}`}
                      >
                        {topicWeight > 0 ? `+${topicWeight}` : topicWeight}
                      </span>
                    }
                  />
                );
              })()}
              {selectedNode && selectedNode.children.length > 0 && (
                <label className="hc-checkbox-label">
                  <input
                    type="checkbox"
                    checked={includeDescendants}
                    onChange={(e) => setIncludeDescendants(e.target.checked)}
                  />
                  <span>Include sub-topics</span>
                </label>
              )}
              <span className="hc-result-count">
                {displayedArticles.length} {displayedArticles.length === 1 ? "article" : "articles"}
              </span>
            </div>
          </div>

          {!hasResults && status === "idle" ? (
            <EmptyState
              className="hc-empty-state"
              title="No topic tree built yet"
              description="Click Start Experiment above to cluster all article vectors into a soft hierarchical topic tree."
            />
          ) : displayedArticles.length === 0 ? (
            <EmptyState
              className="hc-empty-state"
              title="No matching articles"
              description="No articles match this node at the current soft threshold."
            />
          ) : (
            <div className="hc-cards-grid">
              {displayedArticles.map(({ id, hydrated, meta, score, paths }) => {
                const cardRecord: HydratedContentRecord = hydrated || {
                  id,
                  source_id: null,
                  source_name: meta?.source_name || "Direct Ingestion",
                  source_type: "rss",
                  source_url: null,
                  canonical_url: null,
                  raw_text: meta?.summary || meta?.title || "",
                  status: "completed",
                  is_read: false,
                  created_at: meta?.created_at || new Date().toISOString(),
                  updated_at: meta?.created_at || new Date().toISOString(),
                  published_at: meta?.published_at || null,
                  analysis_json: null,
                  error_message: null,
                  analysis: {
                    title: meta?.title || `Article #${id}`,
                    summary: meta?.summary || "",
                    category: "general",
                    sentiment: "neutral",
                    keyEntities: [],
                    actionItems: [],
                    relevanceScore: 50,
                  },
                };
                const sourceTags = meta?.source_tags || [];
                const orderedItems = displayedArticles
                  .map((d) => d.hydrated)
                  .filter((it): it is HydratedContentRecord => Boolean(it));

                const handleOpenArticle = async (clicked: HydratedContentRecord) => {
                  if (hydrated) {
                    onSelectItem(hydrated, orderedItems);
                    return;
                  }
                  try {
                    const res = await fetch(`/api/content/${clicked.id}`);
                    if (res.ok) {
                      const data = await res.json();
                      if (data?.item) {
                        onSelectItem(data.item as HydratedContentRecord, orderedItems);
                        return;
                      }
                    }
                  } catch (err) {
                    console.error("Failed to load full article:", err);
                  }
                  onSelectItem(cardRecord, orderedItems);
                };

                const findNodeAncestry = (
                  nodes: ClassifierNode[],
                  targetId: string,
                  ancestors: ClassifierNode[] = []
                ): ClassifierNode[] | null => {
                  for (const n of nodes) {
                    const nextChain = [...ancestors, n];
                    if (n.id === targetId) return nextChain;
                    const found = findNodeAncestry(n.children, targetId, nextChain);
                    if (found) return found;
                  }
                  return null;
                };

                const splitTagMap = new Map<
                  string,
                  {
                    label: string;
                    nodeId: string;
                    ancestorIds: string[];
                    pathTooltip: string;
                    score: number;
                  }
                >();

                for (const p of paths) {
                  const chain = runState ? findNodeAncestry(runState.tree, p.nodeId) : null;
                  if (chain && chain.length > 0) {
                    chain.forEach((node, idx) => {
                      const key = node.id;
                      const pathSoFar = chain
                        .slice(0, idx + 1)
                        .map((c) => c.label)
                        .join(" › ");
                      const existing = splitTagMap.get(key);
                      if (!existing || p.score > existing.score) {
                        splitTagMap.set(key, {
                          label: node.label,
                          nodeId: node.id,
                          ancestorIds: chain.slice(0, idx + 1).map((c) => c.id),
                          pathTooltip: `${pathSoFar} — ${Math.round(p.score * 100)}% confidence (${p.score.toFixed(2)})`,
                          score: p.score,
                        });
                      }
                    });
                  } else {
                    p.pathLabels.forEach((lbl, idx) => {
                      const key = `label:${lbl.toLowerCase()}`;
                      const pathSoFar = p.pathLabels.slice(0, idx + 1).join(" › ");
                      const existing = splitTagMap.get(key);
                      if (!existing || p.score > existing.score) {
                        splitTagMap.set(key, {
                          label: lbl,
                          nodeId: p.nodeId,
                          ancestorIds: [p.nodeId],
                          pathTooltip: `${pathSoFar} — ${Math.round(p.score * 100)}% confidence (${p.score.toFixed(2)})`,
                          score: p.score,
                        });
                      }
                    });
                  }
                }

                const seenTagLabels = new Set<string>(
                  Array.from(splitTagMap.values()).map((t) => t.label.toLowerCase())
                );

                const extraTags: FeedCardExtraTag[] = [
                  ...sourceTags
                    .filter((tag) => !seenTagLabels.has(tag.toLowerCase()))
                    .map((tag) => {
                      const isCurrent =
                        selectedNode?.label.toLowerCase() === tag.toLowerCase() ||
                        selectedNode?.label.toLowerCase() === `general ${tag.toLowerCase()}`;
                      return {
                        label: tag,
                        active: isCurrent,
                        tooltip: isCurrent
                          ? `Currently viewing "${tag}" in tree`
                          : `Source tag: ${tag} (click to view in tree)`,
                        onClick: isCurrent
                          ? undefined
                          : () => {
                            if (!runState) return;
                            const tagLower = tag.toLowerCase();
                            const findMatch = (nodes: ClassifierNode[]): ClassifierNode | null => {
                              for (const n of nodes) {
                                if (
                                  n.label.toLowerCase() === tagLower ||
                                  n.label.toLowerCase() === `general ${tagLower}`
                                ) {
                                  return n;
                                }
                                const childMatch = findMatch(n.children);
                                if (childMatch) return childMatch;
                              }
                              return null;
                            };
                            const target = findMatch(runState.tree);
                            if (target) {
                              setSelectedNodeId(target.id);
                              setExpandedIds((prev) =>
                                new Set([...prev, ...(target.parentId ? [target.parentId] : []), target.id])
                              );
                            }
                          },
                      };
                    }),
                  ...Array.from(splitTagMap.values()).map((t) => {
                    const isCurrent = t.nodeId === selectedNodeId;
                    return {
                      label: t.label,
                      tooltip: isCurrent
                        ? `Currently viewing "${t.label}" — ${t.pathTooltip}`
                        : `${t.pathTooltip} (click to view in tree)`,
                      active: isCurrent,
                      onClick: isCurrent
                        ? undefined
                        : () => {
                          setSelectedNodeId(t.nodeId);
                          setExpandedIds((prev) => new Set([...prev, ...t.ancestorIds]));
                        },
                    };
                  }),
                ];

                return (
                  <FeedCard
                    key={id}
                    item={cardRecord}
                    preferences={preferences}
                    layoutMode="list"
                    onSelect={handleOpenArticle}
                    onRate={onRate}
                    extraTags={extraTags}
                  />
                );
              })}
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
