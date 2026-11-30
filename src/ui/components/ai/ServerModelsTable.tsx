import React from "react";
import type { LoadedModelMetadata, ModelSettings } from "../../../db/schema";
import { matchesModelId, getModelParamDetails, getBotsUsingModel } from "../AiSection";
import {
  getEffectivePreferences,
  matchesModelPreference,
  resolveModelFromList,
} from "../../../utils/modelPreferences";
import { EmptyState } from "../common/EmptyState";

export interface ServerModelsTableProps {
  availableModels: LoadedModelMetadata[];
  form: ModelSettings;
  isQueryingMeta?: boolean;
  onRefreshMetadata: () => void;
  hideHeaderRefresh?: boolean;
  onAssignThinking?: (modelId: string) => void;
  onAssignFast?: (modelId: string) => void;
  onAssignEmbedding?: (modelId: string) => void;
  className?: string;
}

/**
 * Server models inspection table presenting active discovered endpoints,
 * model architecture tiers, context length capacities, assigned agent bots, and quick role actions.
 */
export function ServerModelsTable({
  availableModels,
  form,
  isQueryingMeta = false,
  onRefreshMetadata,
  hideHeaderRefresh = false,
  onAssignThinking,
  onAssignFast,
  onAssignEmbedding,
  className = "",
}: ServerModelsTableProps) {
  const thinkingPrefs = getEffectivePreferences("thinking", form);
  const fastPrefs = getEffectivePreferences("fast", form);
  const resolvedThinking = resolveModelFromList("thinking", form, availableModels);
  const resolvedFast = resolveModelFromList("fast", form, availableModels);
  const hasAssignActions = Boolean(
    onAssignThinking || onAssignFast || onAssignEmbedding
  );

  return (
    <div className={`server-models-table-wrapper admin-card ${className}`.trim()} style={{ marginTop: "1rem" }}>
      <div className="card-title-row">
        <div>
          <h4 style={{ margin: 0 }}>Available Models on Server ({availableModels.length})</h4>
          <p className="muted" style={{ margin: "2px 0 0" }}>
            Models discovered from LM Studio and active server endpoints. Highlighted rows are currently active or preferred in Valet.
          </p>
        </div>
        {!hideHeaderRefresh && (
          <button
            type="button"
            className="secondary-btn"
            onClick={onRefreshMetadata}
            disabled={isQueryingMeta}
            title="Rescan server for loaded models"
            style={{ height: "30px", padding: "0 10px", fontSize: "0.78rem" }}
          >
            {isQueryingMeta ? (
              <span style={{ display: "inline-flex", alignItems: "center", gap: "4px" }}>
                <span className="spinner-icon">⟳</span> Probing…
              </span>
            ) : (
              "↺ Refresh"
            )}
          </button>
        )}
      </div>

      {availableModels.length === 0 ? (
        <EmptyState
          className="token-empty-state"
          title={
            isQueryingMeta
              ? "Scanning server for available models…"
              : "No models detected on server."
          }
          description={
            isQueryingMeta
              ? undefined
              : "Make sure LM Studio or your local inference engine is running."
          }
        />
      ) : (
        <div className="table-wrapper" style={{ marginTop: "0.75rem", overflowX: "auto" }}>
          <table className="server-models-table">
            <thead>
              <tr>
                <th>Model Name & Identifier</th>
                <th style={{ width: "90px" }}>Type</th>
                <th style={{ width: "120px" }}>Params & Arch</th>
                <th style={{ width: "120px" }}>Context Length</th>
                <th style={{ minWidth: "200px" }}>Assigned Agents & Bots</th>
                {hasAssignActions && <th style={{ minWidth: "180px" }}>Assign Role</th>}
              </tr>
            </thead>
            <tbody>
              {/* Sort: In-use models first, then loaded vs downloaded, then parameters descending */}
              {[...availableModels]
                .sort((a, b) => {
                  const aUsed =
                    matchesModelId(resolvedThinking.modelId, a.id, a.displayName) ||
                    matchesModelId(resolvedFast.modelId, a.id, a.displayName) ||
                    matchesModelId(form.embeddingModel, a.id, a.displayName);
                  const bUsed =
                    matchesModelId(resolvedThinking.modelId, b.id, b.displayName) ||
                    matchesModelId(resolvedFast.modelId, b.id, b.displayName) ||
                    matchesModelId(form.embeddingModel, b.id, b.displayName);
                  if (aUsed !== bUsed) return aUsed ? -1 : 1;

                  const aLoaded = a.status !== "downloaded";
                  const bLoaded = b.status !== "downloaded";
                  if (aLoaded !== bLoaded) return aLoaded ? -1 : 1;

                  const aParam = getModelParamDetails(a);
                  const bParam = getModelParamDetails(b);
                  if (bParam.count !== aParam.count) return bParam.count - aParam.count;

                  if (a.type !== b.type) return a.type === "embedding" ? 1 : -1;
                  return (a.displayName || a.id).localeCompare(b.displayName || b.id);
                })
                .map((m) => {
                  const isEmbedding = m.type === "embedding";
                  const isDownloaded = m.status === "downloaded";
                  const assignedBots = getBotsUsingModel(
                    m.id,
                    m.displayName,
                    {
                      ...form,
                      llmModel: resolvedThinking.modelId,
                      scoutModel:
                        resolvedFast.source === "thinking_fallback" ? "" : resolvedFast.modelId,
                    }
                  );
                  const isInUse = assignedBots.length > 0;
                  const paramInfo = getModelParamDetails(m);
                  const effectiveContext = m.contextLength || m.maxContextLength;
                  const thinkingRank = thinkingPrefs.findIndex((p) =>
                    matchesModelPreference(p, m)
                  );
                  const fastRank = fastPrefs.findIndex((p) =>
                    matchesModelPreference(p, m)
                  );
                  const isThinkingPrimary = thinkingRank === 0;
                  const isFastPrimary = fastRank === 0;
                  const isEmbedAssigned = matchesModelId(form.embeddingModel, m.id, m.displayName);

                  return (
                    <tr key={m.id} className={isInUse ? "active-in-use-row" : ""}>
                      <td>
                        <div className="server-model-name-row">
                          <span style={{ fontWeight: 600, color: "var(--color-foreground-primary)" }}>
                            {m.displayName || m.id}
                          </span>
                          <span className={`server-model-status-badge ${isDownloaded ? "is-downloaded" : "is-loaded"}`}>
                            {isDownloaded ? "On disk" : "Loaded"}
                          </span>
                        </div>
                        <div className="muted" style={{ fontSize: "0.72rem", fontFamily: "monospace" }}>
                          {m.id}
                        </div>
                      </td>
                      <td>
                        <span className={`badge ${isEmbedding ? "badge-info" : "badge-accent"}`}>
                          {isEmbedding ? "EMBEDDING" : "LLM"}
                        </span>
                      </td>
                      <td>
                        <span className={`param-badge param-${paramInfo.tier}`}>
                          {paramInfo.label}
                        </span>
                        {m.quantization && (
                          <span className="muted" style={{ fontSize: "0.72rem", marginLeft: "4px" }}>
                            ({m.quantization})
                          </span>
                        )}
                      </td>
                      <td>
                        {effectiveContext ? (
                          <span>
                            <strong>{(effectiveContext / 1024).toFixed(0)}k</strong>
                            <span className="muted" style={{ fontSize: "0.72rem", marginLeft: "4px" }}>
                              {m.contextLength ? `(${effectiveContext.toLocaleString()})` : "max"}
                            </span>
                          </span>
                        ) : (
                          <span className="muted">—</span>
                        )}
                      </td>
                      <td>
                        {assignedBots.length > 0 ? (
                          <div style={{ display: "flex", flexWrap: "wrap", gap: "4px" }}>
                            {assignedBots.map((b) => (
                              <span
                                key={b.id}
                                className="bot-assigned-pill"
                                style={{
                                  display: "inline-flex",
                                  alignItems: "center",
                                  gap: "4px",
                                  fontSize: "0.72rem",
                                  fontWeight: 600,
                                  padding: "2px 7px",
                                  borderRadius: "4px",
                                  background: "var(--surface-elevated)",
                                  border: `1px solid color-mix(in srgb, ${b.color} 35%, transparent)`,
                                  color: b.color,
                                }}
                                title={`${b.name}: ${b.role}`}
                              >
                                <span>{b.emoji}</span>
                                <span>{b.name}</span>
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="muted" style={{ fontSize: "0.78rem" }}>
                            Unused
                          </span>
                        )}
                      </td>
                      {hasAssignActions && (
                        <td>
                          <div className="server-model-assign-actions">
                            {!isEmbedding ? (
                              <>
                                {onAssignThinking && (
                                  <button
                                    type="button"
                                    className={`server-assign-btn ${isThinkingPrimary ? "is-active" : ""}`}
                                    disabled={isThinkingPrimary}
                                    onClick={() => onAssignThinking(m.id)}
                                    title={
                                      thinkingRank > 0
                                        ? `Currently #${thinkingRank + 1} Thinking preference — click to promote to #1`
                                        : "Set as #1 Thinking LLM preference (keeps existing choices as fallbacks)"
                                    }
                                  >
                                    {isThinkingPrimary
                                      ? "✓ #1 Thinking"
                                      : thinkingRank > 0
                                        ? `#${thinkingRank + 1} Thinking`
                                        : "Thinking"}
                                  </button>
                                )}
                                {onAssignFast && (
                                  <button
                                    type="button"
                                    className={`server-assign-btn ${isFastPrimary ? "is-active" : ""}`}
                                    disabled={isFastPrimary}
                                    onClick={() => onAssignFast(m.id)}
                                    title={
                                      fastRank > 0
                                        ? `Currently #${fastRank + 1} Fast preference — click to promote to #1`
                                        : "Set as #1 Fast LLM preference (keeps existing choices as fallbacks)"
                                    }
                                  >
                                    {isFastPrimary
                                      ? "✓ #1 Fast"
                                      : fastRank > 0
                                        ? `#${fastRank + 1} Fast`
                                        : "Fast"}
                                  </button>
                                )}
                              </>
                            ) : (
                              onAssignEmbedding && (
                                <button
                                  type="button"
                                  className={`server-assign-btn ${isEmbedAssigned ? "is-active" : ""}`}
                                  disabled={isEmbedAssigned}
                                  onClick={() => onAssignEmbedding(m.id)}
                                  title="Assign as Embedding Model"
                                >
                                  {isEmbedAssigned ? "✓ Embedding" : "Embedding"}
                                </button>
                              )
                            )}
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

