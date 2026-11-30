/**
 * Agent 6: Librarian — Vector Index & Retrieval Specialist configuration tab.
 * Owns the SQLite-Vec embedding space and serves Reader, Organiser, and Curator as a retrieval tool.
 */

import React, { useEffect, useState } from "react";
import type { LoadedModelMetadata, ModelSettings } from "../../../db";
import { AGENT_BOTS, type AgentId } from "../../utils/agents";
import { AgentPageHeader } from "./common/AgentPageHeader";
import { BotAvatar } from "../common/BotAvatar";
import { getConfiguredModelsForBot, matchesModelRef, type AiSectionSubTab } from "../AiSection";

export interface LibrarianAgentTabProps {
  form: ModelSettings;
  availableModels?: LoadedModelMetadata[];
  telemetry?: any;
  renderBotTimingRow: (bot: AgentId, name: string) => React.ReactNode;
  onChangeSubTab?: (tab: AiSectionSubTab) => void;
  onNavigateToLibrary?: () => void;
}

export function LibrarianAgentTab({
  form,
  availableModels = [],
  telemetry,
  renderBotTimingRow,
  onChangeSubTab,
}: LibrarianAgentTabProps) {
  const configuredRefs = getConfiguredModelsForBot("librarian", form);
  const pinnedRef = configuredRefs[0];
  const matchedModel = pinnedRef
    ? availableModels.find((m) => matchesModelRef(pinnedRef, m.id, m.displayName, m.serverUrl))
    : undefined;
  const pinnedLabel = matchedModel?.displayName || matchedModel?.id || pinnedRef || "Unassigned";

  const consumers: Array<{
    bot: AgentId;
    subTab: AiSectionSubTab;
    usage: string;
  }> = [
    {
      bot: "reader",
      subTab: "agent-analyst",
      usage: "Semantic deduplication & retrieving prior related articles for executive context.",
    },
    {
      bot: "organiser",
      subTab: "agent-clusterer",
      usage: "Cosine similarity matching in SQLite-Vec to group related articles into stories.",
    },
    {
      bot: "curator",
      subTab: "agent-curator",
      usage: "Concept and entity vector lookup to link knowledge nodes across the archive.",
    },
  ];

  const totalItems = telemetry?.items?.total;
  const [vectorStatus, setVectorStatus] = useState<{
    vectorsCount: number;
    totalEligible: number;
    pendingCount: number;
  } | null>(null);
  const [isRebuilding, setIsRebuilding] = useState(false);

  const fetchVectorStatus = async () => {
    try {
      const res = await fetch("/api/library/vectors-status");
      if (!res.ok) return;
      const data = await res.json();
      const next = {
        vectorsCount: Number(data.vectorsCount ?? 0),
        totalEligible: Number(data.totalEligible ?? 0),
        pendingCount: Number(data.pendingCount ?? 0),
      };
      setVectorStatus(next);
      if (next.pendingCount === 0) {
        setIsRebuilding(false);
      }
    } catch {
      // ignore transient errors
    }
  };

  useEffect(() => {
    fetchVectorStatus();
  }, []);

  useEffect(() => {
    if (!isRebuilding && !(vectorStatus && vectorStatus.pendingCount > 0)) return;
    const timer = setInterval(fetchVectorStatus, 1500);
    return () => clearInterval(timer);
  }, [isRebuilding, vectorStatus?.pendingCount]);

  const handleRebuildVectors = async () => {
    setIsRebuilding(true);
    try {
      await fetch("/api/library/rebuild-vectors", { method: "POST" });
      await fetchVectorStatus();
    } catch {
      setIsRebuilding(false);
    }
  };

  return (
    <div className="librarian-agent-tab agent-page-container">
      <AgentPageHeader
        bot="librarian"
        subtitle="Vector Index & Retrieval Specialist. Generates and stores dense embeddings in SQLite-Vec, ensuring every article and story lives in a single consistent vector space for fast semantic search, deduplication, and cross-bot RAG."
        timingNode={renderBotTimingRow("librarian", AGENT_BOTS.librarian.name)}
        actionsNode={
          <button
            type="button"
            className="secondary-btn"
            onClick={() => onChangeSubTab?.("rag")}
            title="View Librarian in the Tools & RAG overview"
          >
            View in Tools →
          </button>
        }
      />

      {/* Single Vector-Space Pinning Card */}
      <div className="admin-card">
        <div className="card-title-row">
          <div>
            <h4>Single Vector Space Guarantee</h4>
            <p className="muted">
              Embeddings from different models live in incompatible mathematical spaces and cannot be mixed or used as cross-model fallbacks.
            </p>
          </div>
          <span className="bot-tool-pill" style={{ fontWeight: 600 }}>
            Pinned: {pinnedLabel}
          </span>
        </div>

        <div className="info-banner" style={{ marginTop: 12 }}>
          <strong>Important:</strong> Librarian is pinned to a single <code>Embedder</code> model (no fallback chain). Switching to a different embedding model invalidates cosine similarity against previously indexed vectors until the library is re-embedded.
        </div>

        <div style={{ display: "flex", gap: 16, flexWrap: "wrap", marginTop: 14, fontSize: 13 }}>
          <div>
            <span className="muted">Vector Store:</span> <code>sqlite-vec</code>
          </div>
          <div>
            <span className="muted">Endpoint Mode:</span>{" "}
            <code>
              {form.useCommonServerForEmbedding === false
                ? form.embeddingsBaseUrl || "Custom"
                : "Common Server"}
            </code>
          </div>
          {typeof totalItems === "number" && (
            <div>
              <span className="muted">Library Items:</span> <strong>{totalItems}</strong>
            </div>
          )}
          {vectorStatus && (
            <div>
              <span className="muted">Indexed Vectors:</span>{" "}
              <strong>
                {vectorStatus.vectorsCount} / {vectorStatus.totalEligible}
              </strong>
            </div>
          )}
        </div>

        {(isRebuilding || (vectorStatus && vectorStatus.pendingCount > 0)) && vectorStatus && (
          <div style={{ marginTop: 12, display: "flex", flexDirection: "column", gap: 6 }}>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12 }}>
              <span>Rebuilding vector index…</span>
              <strong>
                {vectorStatus.vectorsCount} / {vectorStatus.totalEligible}
              </strong>
            </div>
            <progress
              value={vectorStatus.vectorsCount}
              max={Math.max(1, vectorStatus.totalEligible)}
              style={{ width: "100%" }}
            />
          </div>
        )}

        <div style={{ marginTop: 14 }}>
          <button
            type="button"
            className="secondary-btn"
            disabled={isRebuilding}
            onClick={handleRebuildVectors}
          >
            {isRebuilding ? "Rebuilding Vector Index…" : "Wipe & Rebuild Vector Index"}
          </button>
        </div>
      </div>

      {/* Bots Using Librarian as a Tool */}
      <div className="admin-card">
        <h4>Bots Using Librarian as a Tool</h4>
        <p className="muted">
          Instead of managing their own embedding models, downstream bots call Librarian whenever they need semantic similarity or vector retrieval.
        </p>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
            gap: 12,
            marginTop: 12,
          }}
        >
          {consumers.map(({ bot, subTab, usage }) => {
            const meta = AGENT_BOTS[bot];
            return (
              <button
                key={bot}
                type="button"
                className="secondary-btn"
                onClick={() => onChangeSubTab?.(subTab)}
                style={{
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "flex-start",
                  gap: 6,
                  padding: "12px 14px",
                  textAlign: "left",
                  height: "auto",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <BotAvatar bot={bot} size="sm" />
                  <strong style={{ color: meta.color }}>{meta.name}</strong>
                </div>
                <span className="muted" style={{ fontSize: 12, lineHeight: 1.4, fontWeight: 400 }}>
                  {usage}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
