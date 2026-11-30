import React, { useEffect, useMemo, useState } from "react";
import type { LoadedModelMetadata, ModelSettings } from "../../../db/schema";
import {
  getConfiguredModelsForBot,
  makeModelRef,
  matchesModelRef,
  MODEL_BOTS,
  type BotAssignment,
} from "../AiSection";
import { computeSmartModelNames } from "../../utils/smartModelNames";
import { BotAvatar, type BotType } from "../common/BotAvatar";

const AVATAR_BOT_IDS = new Set<string>([
  "scout",
  "reader",
  "organiser",
  "curator",
  "assistant",
  "supervisor",
  "librarian",
]);

function CopyIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
    </svg>
  );
}

function PasteIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
      <rect x="8" y="2" width="8" height="4" rx="1" ry="1" />
    </svg>
  );
}

export function CapabilityIcons({
  types,
}: {
  types: Array<"llm" | "json" | "embedding">;
}) {
  return (
    <span className="bot-cap-icons-group">
      {types.map((t) => {
        if (t === "llm") {
          return (
            <span key={t} className="bot-cap-icon-badge" title="Text / LLM generation">
              Abc
            </span>
          );
        }
        if (t === "json") {
          return (
            <span key={t} className="bot-cap-icon-badge is-mono" title="Structured JSON output">
              {"{}"}
            </span>
          );
        }
        return (
          <span key={t} className="bot-cap-icon-badge is-mono" title="Vector Embeddings">
            {"</>"}
          </span>
        );
      })}
    </span>
  );
}

export function isDrafterModel(m: LoadedModelMetadata): boolean {
  return (
    m.type === "drafter" ||
    /(?:^|[-_/])(mtp|draft|drafter)(?:$|[-_/])/i.test(m.id)
  );
}

export function getModelKind(m: LoadedModelMetadata): "llm" | "embedding" | "drafter" {
  if (m.type === "embedding" || /embed/i.test(m.id)) return "embedding";
  if (isDrafterModel(m)) return "drafter";
  return "llm";
}

export interface CopiedModelChain {
  suitableType: "llm" | "embedding";
  refs: string[];
  fromBotId: string;
  fromBotName: string;
}

export interface BotModelRoutingRowProps {
  bot: BotAssignment;
  availableModels: LoadedModelMetadata[];
  form: ModelSettings;
  onUpdateBotModels: (botId: string, nextRefs: string[]) => void;
  smartNames?: Map<string, { name: string; isAutoNamed: boolean }>;
  draggingModel?: { ref: string; kind: "llm" | "embedding" | "drafter" } | null;
  onDragModelEnd?: () => void;
  copiedChain?: CopiedModelChain | null;
  onCopyChain?: (chain: CopiedModelChain) => void;
  compact?: boolean;
}

/**
 * Single bot's ordered model fallback chain row.
 * Shared between the Bots' Models & Tools card and each individual Bot page.
 */
export function BotModelRoutingRow({
  bot,
  availableModels,
  form,
  onUpdateBotModels,
  smartNames: providedSmartNames,
  draggingModel,
  onDragModelEnd,
  copiedChain,
  onCopyChain,
  compact = false,
}: BotModelRoutingRowProps) {
  const [draggingChipIdx, setDraggingChipIdx] = useState<number | null>(null);
  const [isRowDropOver, setIsRowDropOver] = useState<boolean>(false);
  const [pendingEmbedderRef, setPendingEmbedderRef] = useState<string | null>(null);
  const [rebuildPhase, setRebuildPhase] = useState<
    "idle" | "confirm" | "rebuilding" | "done" | "error"
  >("idle");
  const [rebuildError, setRebuildError] = useState<string | null>(null);
  const [rebuildProgress, setRebuildProgress] = useState<{
    vectorsCount: number;
    totalEligible: number;
    pendingCount: number;
  } | null>(null);

  const blockedSet = useMemo(() => new Set(form.hiddenModels || []), [form.hiddenModels]);
  const smartNames = useMemo(
    () => providedSmartNames ?? computeSmartModelNames(availableModels, form.modelLabels),
    [providedSmartNames, availableModels, form.modelLabels]
  );

  const compatibleModels = useMemo(
    () =>
      availableModels.filter(
        (m) => !blockedSet.has(m.id) && getModelKind(m) === bot.suitableType
      ),
    [availableModels, blockedSet, bot.suitableType]
  );

  const configuredRefs = useMemo(
    () => getConfiguredModelsForBot(bot.id, form).filter((ref) => !blockedSet.has(ref)),
    [bot.id, form, blockedSet]
  );

  const resolvedChain = useMemo(() => {
    return configuredRefs.map((ref) => {
      const matched = compatibleModels.find((m) =>
        matchesModelRef(ref, m.id, m.displayName, m.serverUrl)
      );
      if (matched) {
        const key = makeModelRef(matched);
        const smart = smartNames.get(key);
        return {
          ref,
          label: smart?.name || matched.displayName || matched.id,
          rawId: matched.id,
          serverName: matched.serverName || matched.serverUrl,
          missing: false,
        };
      }
      const sep = ref.indexOf("::");
      const rawId = sep !== -1 ? ref.slice(sep + 2) : ref;
      return {
        ref,
        label: rawId,
        rawId,
        serverName: sep !== -1 ? ref.slice(0, sep) : undefined,
        missing: availableModels.length > 0,
      };
    });
  }, [configuredRefs, compatibleModels, smartNames, availableModels.length]);

  const validCount = resolvedChain.filter((c) => !c.missing).length;
  const isUnassigned =
    configuredRefs.length === 0 || (availableModels.length > 0 && validCount === 0);

  const addableModels = useMemo(
    () =>
      compatibleModels.filter(
        (m) => !configuredRefs.some((ref) => matchesModelRef(ref, m.id, m.displayName, m.serverUrl))
      ),
    [compatibleModels, configuredRefs]
  );

  const isSingleModelPinned = bot.suitableType === "embedding";

  useEffect(() => {
    if (rebuildPhase !== "rebuilding") return;
    let cancelled = false;
    const poll = async () => {
      try {
        const res = await fetch("/api/library/vectors-status");
        if (!res.ok) return;
        const data = await res.json();
        if (cancelled) return;
        setRebuildProgress({
          vectorsCount: Number(data.vectorsCount ?? 0),
          totalEligible: Number(data.totalEligible ?? 0),
          pendingCount: Number(data.pendingCount ?? 0),
        });
        if (Number(data.pendingCount ?? 0) === 0 && Number(data.totalEligible ?? 0) > 0) {
          setRebuildPhase("done");
        }
      } catch {
        // Ignore transient polling errors
      }
    };
    poll();
    const timer = setInterval(poll, 1500);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [rebuildPhase]);

  const requestEmbedderChange = (nextRef: string) => {
    if (!nextRef || nextRef === configuredRefs[0]) return;
    if (configuredRefs.length === 0) {
      onUpdateBotModels(bot.id, [nextRef]);
      return;
    }
    setPendingEmbedderRef(nextRef);
    setRebuildError(null);
    setRebuildProgress(null);
    setRebuildPhase("confirm");
  };

  const confirmAndRebuildVectors = async () => {
    if (!pendingEmbedderRef) return;
    setRebuildPhase("rebuilding");
    setRebuildError(null);
    onUpdateBotModels(bot.id, [pendingEmbedderRef]);
    try {
      const res = await fetch("/api/library/rebuild-vectors", { method: "POST" });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err?.error || `Failed with status ${res.status}`);
      }
      const data = await res.json();
      setRebuildProgress({
        vectorsCount: 0,
        totalEligible: Number(data.queuedCount ?? 0),
        pendingCount: Number(data.queuedCount ?? 0),
      });
      if (Number(data.queuedCount ?? 0) === 0) {
        setRebuildPhase("done");
      }
    } catch (e) {
      setRebuildError(e instanceof Error ? e.message : String(e));
      setRebuildPhase("error");
    }
  };

  const isCompatibleModelDrag =
    Boolean(draggingModel) && draggingModel!.kind === bot.suitableType;

  const canPasteHere =
    Boolean(copiedChain) &&
    copiedChain!.suitableType === bot.suitableType &&
    copiedChain!.fromBotId !== bot.id &&
    copiedChain!.refs.length > 0;

  const isRecentlyCopied = copiedChain?.fromBotId === bot.id;

  return (
    <div
      className={`bot-routing-row ${isUnassigned ? "is-unassigned" : ""} ${
        isRowDropOver ? "is-drop-target" : ""
      } ${compact ? "is-compact" : ""}`.trim()}
      onDragOver={(e) => {
        if (!isCompatibleModelDrag) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "copy";
        if (!isRowDropOver) setIsRowDropOver(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) {
          setIsRowDropOver(false);
        }
      }}
      onDrop={(e) => {
        e.preventDefault();
        setIsRowDropOver(false);
        if (isCompatibleModelDrag && draggingModel) {
          if (isSingleModelPinned) {
            requestEmbedderChange(draggingModel.ref);
          } else if (!configuredRefs.includes(draggingModel.ref)) {
            onUpdateBotModels(bot.id, [...configuredRefs, draggingModel.ref]);
          }
          onDragModelEnd?.();
        }
      }}
    >
      {/* Left Column: Prominent Double-Row Avatar + Bolder Bot Name + Role */}
      <div className="bot-routing-identity">
        <div className="bot-routing-avatar-slot">
          {AVATAR_BOT_IDS.has(bot.id) ? (
            <BotAvatar bot={bot.id as BotType} size="lg" showHalo />
          ) : (
            <span className="bot-tools-avatar" aria-hidden="true">
              {bot.emoji}
            </span>
          )}
        </div>
        <div className="bot-routing-text-col">
          <div className="bot-routing-name-line">
            <span
              className="bot-routing-name"
              style={{ color: bot.color }}
            >
              {bot.name}
            </span>
            <CapabilityIcons
              types={
                bot.suitableType === "embedding"
                  ? ["embedding"]
                  : bot.capabilities.includes("JSON")
                    ? ["llm", "json"]
                    : ["llm"]
              }
            />
          </div>
          {!compact && (
            <span className="muted bot-routing-role" title={bot.role}>
              {bot.role}
            </span>
          )}
        </div>
      </div>

      {/* Middle Column: Fixed-line Model Type + Tools */}
      <div className="bot-routing-slots">
        <div className="bot-routing-slot-row">
          <span className="bot-slot-label">{bot.modelSlotLabel}</span>
          <div className="bot-routing-chain">
            {isUnassigned && (
              <span className="bot-unassigned-pill" role="alert">
                ⚠️ Unassigned
              </span>
            )}

            {resolvedChain.map((entry, idx) => {
              const tooltip = [
                `${entry.label} (${entry.rawId})`,
                entry.serverName ? `Server: ${entry.serverName}` : null,
                isSingleModelPinned
                  ? "Pinned to one vector space"
                  : "Drag left or right to change preference order",
              ]
                .filter(Boolean)
                .join(" · ");

              return (
                <React.Fragment key={entry.ref}>
                  {idx > 0 && (
                    <span className="bot-chain-arrow" aria-hidden="true">
                      →
                    </span>
                  )}
                  <div
                    draggable={!isSingleModelPinned}
                    onDragStart={(e) => {
                      e.stopPropagation();
                      e.dataTransfer.effectAllowed = "move";
                      e.dataTransfer.setData("text/plain", String(idx));
                      setDraggingChipIdx(idx);
                    }}
                    onDragOver={(e) => {
                      if (draggingChipIdx === null || draggingChipIdx === idx) return;
                      e.preventDefault();
                      e.stopPropagation();
                    }}
                    onDrop={(e) => {
                      if (draggingChipIdx === null || draggingChipIdx === idx) return;
                      e.preventDefault();
                      e.stopPropagation();
                      const next = [...configuredRefs];
                      const [moved] = next.splice(draggingChipIdx, 1);
                      next.splice(idx, 0, moved);
                      onUpdateBotModels(bot.id, next);
                      setDraggingChipIdx(null);
                    }}
                    onDragEnd={() => setDraggingChipIdx(null)}
                    className={`bot-model-chip ${idx === 0 ? "is-primary" : ""} ${
                      entry.missing ? "is-missing" : ""
                    } ${draggingChipIdx === idx ? "is-dragging" : ""}`.trim()}
                    title={tooltip}
                  >
                    <span className="bot-model-chip-rank">#{idx + 1}</span>
                    <select
                      className="bot-model-chip-select"
                      aria-label={`Select #${idx + 1} model for ${bot.name}`}
                      value={entry.ref}
                      onMouseDown={(e) => e.stopPropagation()}
                      onChange={(e) => {
                        const nextRef = e.target.value;
                        if (!nextRef || nextRef === entry.ref) return;
                        if (isSingleModelPinned) {
                          requestEmbedderChange(nextRef);
                          return;
                        }
                        const next = [...configuredRefs];
                        next[idx] = nextRef;
                        onUpdateBotModels(bot.id, next);
                      }}
                    >
                      {entry.missing && (
                        <option value={entry.ref}>{entry.label} (missing)</option>
                      )}
                      {compatibleModels
                        .filter((m) => {
                          const isCurrent = matchesModelRef(
                            entry.ref,
                            m.id,
                            m.displayName,
                            m.serverUrl
                          );
                          if (isCurrent) return true;
                          return !configuredRefs.some(
                            (otherRef, otherIdx) =>
                              otherIdx !== idx &&
                              matchesModelRef(otherRef, m.id, m.displayName, m.serverUrl)
                          );
                        })
                        .map((m) => {
                          const ref = makeModelRef(m);
                          const smart = smartNames.get(ref);
                          const label = smart?.name || m.displayName || m.id;
                          const isCurrent = matchesModelRef(
                            entry.ref,
                            m.id,
                            m.displayName,
                            m.serverUrl
                          );
                          return (
                            <option key={ref} value={isCurrent ? entry.ref : ref}>
                              {m.serverName ? `${label} (${m.serverName})` : label}
                            </option>
                          );
                        })}
                    </select>
                    {!isSingleModelPinned && (
                      <button
                        type="button"
                        className="bot-model-chip-remove"
                        onClick={() =>
                          onUpdateBotModels(
                            bot.id,
                            configuredRefs.filter((_, i) => i !== idx)
                          )
                        }
                        aria-label={`Remove ${entry.label} from ${bot.name}`}
                        title="Remove from chain"
                      >
                        ×
                      </button>
                    )}
                  </div>
                </React.Fragment>
              );
            })}

            {((!isSingleModelPinned && addableModels.length > 0) ||
              (isSingleModelPinned && resolvedChain.length === 0 && addableModels.length > 0)) && (
              <select
                className="bot-add-fallback-select"
                aria-label={isSingleModelPinned ? `Assign embedder for ${bot.name}` : `Add model to ${bot.name}`}
                value=""
                onChange={(e) => {
                  const ref = e.target.value;
                  if (!ref) return;
                  onUpdateBotModels(
                    bot.id,
                    isSingleModelPinned ? [ref] : [...configuredRefs, ref]
                  );
                }}
              >
                <option value="">
                  {isSingleModelPinned
                    ? "+ Assign embedder…"
                    : configuredRefs.length === 0
                      ? "+ Assign model…"
                      : "+ Add fallback…"}
                </option>
                {addableModels.map((m) => {
                  const ref = makeModelRef(m);
                  const smart = smartNames.get(ref);
                  const label = smart?.name || m.displayName || m.id;
                  return (
                    <option key={ref} value={ref}>
                      {m.serverName ? `${label} (${m.serverName})` : label}
                    </option>
                  );
                })}
              </select>
            )}

            {isSingleModelPinned && (
              <span className="muted" style={{ fontSize: "0.75rem" }}>
                Changing the Embedder requires a DB wipe and rebuild.
              </span>
            )}
          </div>
        </div>

        <div className="bot-routing-slot-row is-tools-row">
          <span className="bot-slot-label">Tools</span>
          <div className="bot-tools-pills">
            {bot.tools.map((tool) => (
              <span key={tool} className="bot-tool-pill">
                {tool}
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* Right Column: Copy / Paste Icon Actions */}
      {onCopyChain && !isSingleModelPinned && (
        <div className="bot-routing-copy-actions">
          <button
            type="button"
            className={`bot-copy-icon-btn ${isRecentlyCopied ? "is-copied" : ""}`}
            disabled={configuredRefs.length === 0}
            onClick={() =>
              onCopyChain({
                suitableType: bot.suitableType,
                refs: configuredRefs,
                fromBotId: bot.id,
                fromBotName: bot.name,
              })
            }
            title={`Copy ${bot.name}'s model list`}
            aria-label={`Copy ${bot.name} model list`}
          >
            {isRecentlyCopied ? "✓" : <CopyIcon />}
          </button>
          <button
            type="button"
            className="bot-copy-icon-btn"
            disabled={!canPasteHere}
            onClick={() => {
              if (!canPasteHere || !copiedChain) return;
              onUpdateBotModels(bot.id, [...copiedChain.refs]);
            }}
            title={
              canPasteHere && copiedChain
                ? `Paste model list from ${copiedChain.fromBotName}`
                : `Copy a compatible ${bot.modelSlotLabel} list first`
            }
            aria-label={`Paste model list to ${bot.name}`}
          >
            <PasteIcon />
          </button>
        </div>
      )}

      {rebuildPhase !== "idle" && (
        <div
          className="valet-modal-overlay"
          onClick={() => {
            if (rebuildPhase !== "rebuilding") {
              setRebuildPhase("idle");
              setPendingEmbedderRef(null);
            }
          }}
        >
          <div
            className="valet-modal-dialog valet-modal-dialog-sm"
            role="dialog"
            aria-modal="true"
            aria-label="Change Embedder & Rebuild Vector Index"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="valet-modal-header">
              <h4 style={{ margin: 0 }}>
                {rebuildPhase === "confirm" && "⚠️ Wipe & Rebuild Vector Index?"}
                {rebuildPhase === "rebuilding" && "Rebuilding Vector Index…"}
                {rebuildPhase === "done" && "✓ Vector Index Rebuilt"}
                {rebuildPhase === "error" && "Vector Rebuild Failed"}
              </h4>
              {rebuildPhase !== "rebuilding" && (
                <button
                  type="button"
                  className="valet-modal-close"
                  onClick={() => {
                    setRebuildPhase("idle");
                    setPendingEmbedderRef(null);
                  }}
                  aria-label="Close"
                >
                  ×
                </button>
              )}
            </div>

            <div className="valet-modal-body" style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
              {rebuildPhase === "confirm" && (
                <>
                  <p style={{ margin: 0, fontSize: "0.875rem", lineHeight: 1.5 }}>
                    Embeddings from different models live in incompatible vector spaces. Switching Librarian&apos;s Embedder requires <strong>wiping the existing <code>sqlite-vec</code> index</strong> and re-embedding your library items.
                  </p>
                  <div className="info-banner" style={{ margin: 0 }}>
                    <strong>New Embedder:</strong>{" "}
                    <code>
                      {(() => {
                        const m = compatibleModels.find(
                          (cand) => makeModelRef(cand) === pendingEmbedderRef
                        );
                        return m
                          ? smartNames.get(makeModelRef(m))?.name || m.displayName || m.id
                          : pendingEmbedderRef;
                      })()}
                    </code>
                  </div>
                </>
              )}

              {rebuildPhase === "rebuilding" && (
                <>
                  <p style={{ margin: 0, fontSize: "0.875rem" }}>
                    Wiped old vectors and queued library items for re-embedding in the background.
                  </p>
                  <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.8rem" }}>
                      <span>Indexed vectors</span>
                      <strong>
                        {rebuildProgress?.vectorsCount ?? 0} / {rebuildProgress?.totalEligible ?? 0}
                      </strong>
                    </div>
                    <progress
                      value={rebuildProgress?.vectorsCount ?? 0}
                      max={Math.max(1, rebuildProgress?.totalEligible ?? 1)}
                      style={{ width: "100%" }}
                    />
                    <span className="muted" style={{ fontSize: "0.75rem" }}>
                      {rebuildProgress?.pendingCount ?? 0} item(s) remaining in queue
                    </span>
                  </div>
                </>
              )}

              {rebuildPhase === "done" && (
                <p style={{ margin: 0, fontSize: "0.875rem" }}>
                  Vector index rebuild complete ({rebuildProgress?.vectorsCount ?? 0} vectors indexed).
                </p>
              )}

              {rebuildPhase === "error" && (
                <p style={{ margin: 0, fontSize: "0.875rem", color: "var(--color-status-danger)" }}>
                  {rebuildError || "Failed to trigger vector rebuild."}
                </p>
              )}
            </div>

            <div className="valet-modal-footer" style={{ display: "flex", justifyContent: "flex-end", gap: "8px", padding: "12px 20px", borderTop: "1px solid var(--border-subtle)" }}>
              {rebuildPhase === "confirm" && (
                <>
                  <button
                    type="button"
                    className="secondary-btn"
                    onClick={() => {
                      setRebuildPhase("idle");
                      setPendingEmbedderRef(null);
                    }}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    className="primary-btn"
                    onClick={confirmAndRebuildVectors}
                  >
                    Wipe &amp; Rebuild Vectors
                  </button>
                </>
              )}
              {rebuildPhase !== "confirm" && (
                <button
                  type="button"
                  className="secondary-btn"
                  onClick={() => {
                    setRebuildPhase("idle");
                    setPendingEmbedderRef(null);
                  }}
                >
                  {rebuildPhase === "rebuilding" ? "Continue in Background" : "Close"}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export interface BotRoutingSectionProps {
  availableModels: LoadedModelMetadata[];
  form: ModelSettings;
  onUpdateBotModels: (botId: string, nextRefs: string[]) => void;
  smartNames: Map<string, { name: string; isAutoNamed: boolean }>;
  draggingModel?: { ref: string; kind: "llm" | "embedding" | "drafter" } | null;
  onDragModelEnd?: () => void;
  onAutoAssignAll?: () => void;
}

/**
 * Top-level Bots' Models & Tools card showing all 7 bots and their ordered fallback chains.
 */
export function BotRoutingSection({
  availableModels,
  form,
  onUpdateBotModels,
  smartNames,
  draggingModel,
  onDragModelEnd,
  onAutoAssignAll,
}: BotRoutingSectionProps) {
  const [copiedChain, setCopiedChain] = useState<CopiedModelChain | null>(null);

  return (
    <section className="admin-card bot-routing-card" aria-label="Bots' Models and Tools">
      <div className="card-title-row">
        <div>
          <h4 style={{ margin: 0 }}>Bots&apos; Models &amp; Tools</h4>
          <p className="muted" style={{ margin: "2px 0 0" }}>
            Set each bot’s model fallback order (#1, #2, …) and tool access. Drag chips to reorder, copy/paste lists across bots, or drag a model row below onto a bot.
          </p>
        </div>
        {onAutoAssignAll && availableModels.length > 0 && (
          <button
            type="button"
            className="secondary-btn"
            onClick={onAutoAssignAll}
            title="Automatically assign bots to the best available models and fallbacks"
            style={{ height: "30px", padding: "0 10px", fontSize: "0.78rem" }}
          >
            ✨ Auto-Assign
          </button>
        )}
      </div>

      <div className="bot-routing-list">
        {MODEL_BOTS.map((bot) => (
          <BotModelRoutingRow
            key={bot.id}
            bot={bot}
            availableModels={availableModels}
            form={form}
            onUpdateBotModels={onUpdateBotModels}
            smartNames={smartNames}
            draggingModel={draggingModel}
            onDragModelEnd={onDragModelEnd}
            copiedChain={copiedChain}
            onCopyChain={setCopiedChain}
          />
        ))}
      </div>
    </section>
  );
}
