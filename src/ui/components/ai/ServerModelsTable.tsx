import React, { useEffect, useMemo, useState } from "react";
import type { LoadedModelMetadata, ModelSettings } from "../../../db/schema";
import type { PricingSettings } from "../../../db";
import {
  getBotsUsingModel,
  getConfiguredModelsForBot,
  getModelParamDetails,
  makeModelRef,
  matchesModelRef,
  MODEL_BOTS,
} from "../AiSection";
import { computeSmartModelNames } from "../../utils/smartModelNames";
import { BotRoutingSection, CapabilityIcons, getModelKind } from "./BotRoutingSection";
import { EmptyState } from "../common/EmptyState";

export interface ServerModelsTableProps {
  availableModels: LoadedModelMetadata[];
  form: ModelSettings;
  pricingSettings?: PricingSettings | null;
  onUpdateForm?: (patch: Partial<ModelSettings>) => void;
  onUpdatePricing?: (modelId: string, inputPerMillion: number, outputPerMillion: number) => void;
  isQueryingMeta?: boolean;
  onRefreshMetadata: () => void;
  hideHeaderRefresh?: boolean;
  className?: string;
}

function EyeOffIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
      <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
      <line x1="1" y1="1" x2="23" y2="23" />
    </svg>
  );
}

function EyeIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

function isLocalEndpoint(baseUrl?: string): boolean {
  if (!baseUrl) return true;
  const lower = baseUrl.toLowerCase();
  return (
    lower.includes("localhost") ||
    lower.includes("127.0.0.1") ||
    lower.includes("0.0.0.0") ||
    lower.includes("192.168.") ||
    lower.includes("10.")
  );
}

function getModelPricingRates(
  model: LoadedModelMetadata,
  form: ModelSettings,
  pricingSettings?: PricingSettings | null
): { inputRate: number; outputRate: number; isLocal: boolean; currency: string } {
  const kind = getModelKind(model);
  const isEmbedding = kind === "embedding";
  const endpoint =
    model.serverUrl ||
    (isEmbedding
      ? form.useCommonServerForEmbedding === false
        ? form.embeddingsBaseUrl
        : form.llmBaseUrl
      : form.llmBaseUrl);
  const isLocal = isLocalEndpoint(endpoint);
  const currency = pricingSettings?.currencySymbol || "$";
  const perModel = pricingSettings?.perModelRates?.[model.id];

  const inputRate =
    perModel?.inputPricePerMillion ??
    (isEmbedding
      ? pricingSettings?.embeddingPricePerMillion
      : pricingSettings?.llmInputPricePerMillion) ??
    0;
  const outputRate =
    perModel?.outputPricePerMillion ??
    (isEmbedding ? 0 : pricingSettings?.llmOutputPricePerMillion) ??
    0;

  return { inputRate, outputRate, isLocal, currency };
}

export function pickAutoAssignmentChains(
  models: LoadedModelMetadata[],
  blockedSet: Set<string>
): Record<string, string[]> {
  const allowed = models.filter((m) => !blockedSet.has(m.id));
  const llms = allowed.filter((m) => getModelKind(m) === "llm");
  const embeddings = allowed.filter((m) => getModelKind(m) === "embedding");

  const sortByCapable = (list: LoadedModelMetadata[]) =>
    [...list].sort((a, b) => {
      const aLoaded = a.status !== "downloaded" ? 1 : 0;
      const bLoaded = b.status !== "downloaded" ? 1 : 0;
      if (bLoaded !== aLoaded) return bLoaded - aLoaded;
      return getModelParamDetails(b).count - getModelParamDetails(a).count;
    });

  const capableLlms = sortByCapable(llms).map(makeModelRef);
  const capableEmbeds = sortByCapable(embeddings).map(makeModelRef);

  const fastSortedLlms = [...llms]
    .sort((a, b) => {
      const aLoaded = a.status !== "downloaded" ? 1 : 0;
      const bLoaded = b.status !== "downloaded" ? 1 : 0;
      if (bLoaded !== aLoaded) return bLoaded - aLoaded;
      const aFast =
        getModelParamDetails(a).count > 0 && getModelParamDetails(a).count <= 4500 ? 1 : 0;
      const bFast =
        getModelParamDetails(b).count > 0 && getModelParamDetails(b).count <= 4500 ? 1 : 0;
      if (bFast !== aFast) return bFast - aFast;
      return getModelParamDetails(a).count - getModelParamDetails(b).count;
    })
    .map(makeModelRef);

  const llmFallbacks = capableLlms.slice(0, 3);
  const fastChain = fastSortedLlms.slice(0, 3);
  const embedChain = capableEmbeds.slice(0, 1);

  return {
    scout: fastChain,
    reader: llmFallbacks,
    organiser: llmFallbacks,
    curator: llmFallbacks,
    assistant: llmFallbacks,
    supervisor: llmFallbacks,
    librarian: embedChain,
  };
}

/**
 * Updates a single bot's ordered model list and keeps legacy role fields synced.
 */
export function buildBotModelsPatch(
  botId: string,
  nextRefs: string[],
  form: ModelSettings
): Partial<ModelSettings> {
  const isEmbeddingBot = botId === "librarian" || botId === "tools";
  const deduped = Array.from(new Set(nextRefs.filter(Boolean))).slice(
    0,
    isEmbeddingBot ? 1 : undefined
  );
  const nextPrefs = {
    ...(form.agentModelPreferences || {}),
    [botId]: deduped,
  };
  const primary = deduped[0] ?? "__unassigned__";
  const nextOverrides = {
    ...(form.agentModelOverrides || {}),
    [botId]: primary,
  };
  const patch: Partial<ModelSettings> = {
    agentModelPreferences: nextPrefs,
    agentModelOverrides: nextOverrides,
  };

  if (deduped.length > 0) {
    const stripServer = (ref: string) => {
      const idx = ref.indexOf("::");
      return idx !== -1 ? ref.slice(idx + 2) : ref;
    };
    const rawList = deduped.map(stripServer);
    if (botId === "scout") {
      patch.scoutModel = rawList[0];
      patch.scoutModelPreferences = rawList;
      patch.useCommonServerForFast = true;
    } else if (botId === "librarian" || botId === "tools") {
      patch.embeddingModel = rawList[0];
      patch.useCommonServerForEmbedding = true;
      patch.useCustomEmbeddingsEndpoint = false;
    } else if (botId === "reader") {
      patch.llmModel = rawList[0];
      patch.llmModelPreferences = rawList;
      patch.useCommonServerForThinking = true;
    }
  }
  return patch;
}

/**
 * Unified Models & Servers view:
 * 1. Agents & Bots Routing (ordered fallback chains #1, #2, ...) on top
 * 2. Available Models grouped by type (LLMs, Embedding Models, Speculative Drafters) below
 */
export function ServerModelsTable({
  availableModels,
  form,
  pricingSettings,
  onUpdateForm,
  onUpdatePricing,
  isQueryingMeta = false,
  onRefreshMetadata,
  hideHeaderRefresh = false,
  className = "",
}: ServerModelsTableProps) {
  const [draggingModel, setDraggingModel] = useState<{
    ref: string;
    kind: "llm" | "embedding" | "drafter";
  } | null>(null);
  const [editingLabelModelId, setEditingLabelModelId] = useState<string | null>(null);
  const [labelDraft, setLabelDraft] = useState<string>("");
  const [editingPricingModelId, setEditingPricingModelId] = useState<string | null>(null);
  const [pricingInputDraft, setPricingInputDraft] = useState<string>("0");
  const [pricingOutputDraft, setPricingOutputDraft] = useState<string>("0");
  const [isEditingContext, setIsEditingContext] = useState<boolean>(false);
  const [contextDraft, setContextDraft] = useState<string>(String(form.contextWindow ?? 40960));
  const [showHiddenSection, setShowHiddenSection] = useState<boolean>(false);

  const blockedSet = useMemo(() => new Set(form.hiddenModels || []), [form.hiddenModels]);
  const modelLabels = form.modelLabels || {};

  const smartNames = useMemo(
    () => computeSmartModelNames(availableModels, modelLabels),
    [availableModels, modelLabels]
  );

  const { visibleModels, hiddenModels } = useMemo(() => {
    const visible: LoadedModelMetadata[] = [];
    const hidden: LoadedModelMetadata[] = [];
    for (const m of availableModels) {
      if (blockedSet.has(m.id)) hidden.push(m);
      else visible.push(m);
    }
    return { visibleModels: visible, hiddenModels: hidden };
  }, [availableModels, blockedSet]);

  const sortGroup = (list: LoadedModelMetadata[]) =>
    [...list].sort((a, b) => {
      const aUsed = getBotsUsingModel(a.id, a.displayName, form, a.serverUrl).length > 0;
      const bUsed = getBotsUsingModel(b.id, b.displayName, form, b.serverUrl).length > 0;
      if (aUsed !== bUsed) return aUsed ? -1 : 1;
      const aLoaded = a.status !== "downloaded";
      const bLoaded = b.status !== "downloaded";
      if (aLoaded !== bLoaded) return aLoaded ? -1 : 1;
      const aParam = getModelParamDetails(a);
      const bParam = getModelParamDetails(b);
      if (bParam.count !== aParam.count) return bParam.count - aParam.count;
      return (a.displayName || a.id).localeCompare(b.displayName || b.id);
    });

  const llmModels = useMemo(
    () => sortGroup(visibleModels.filter((m) => getModelKind(m) === "llm")),
    [visibleModels, form]
  );
  const embeddingModels = useMemo(
    () => sortGroup(visibleModels.filter((m) => getModelKind(m) === "embedding")),
    [visibleModels, form]
  );
  const drafterModels = useMemo(
    () => sortGroup(visibleModels.filter((m) => getModelKind(m) === "drafter")),
    [visibleModels, form]
  );

  // Auto-assign unassigned bots when models are discovered (unless explicitly unassigned)
  useEffect(() => {
    if (!onUpdateForm || availableModels.length === 0) return;
    const autoChains = pickAutoAssignmentChains(availableModels, blockedSet);
    const nextOverrides = { ...(form.agentModelOverrides || {}) };
    const nextPrefs = { ...(form.agentModelPreferences || {}) };
    let changed = false;
    const patch: Partial<ModelSettings> = {};

    for (const bot of MODEL_BOTS) {
      if (nextOverrides[bot.id] === "__unassigned__") continue;
      const configuredList = getConfiguredModelsForBot(bot.id, form).filter(
        (id) => !blockedSet.has(id)
      );
      const hasValid = configuredList.some((cfg) => {
        const matched = visibleModels.find((m) =>
          matchesModelRef(cfg, m.id, m.displayName, m.serverUrl)
        );
        return Boolean(matched) && getModelKind(matched!) === bot.suitableType;
      });
      const chain = autoChains[bot.id] || [];
      if (!hasValid && chain.length > 0) {
        nextOverrides[bot.id] = chain[0];
        nextPrefs[bot.id] = chain;
        changed = true;
        const strip = (r: string) => (r.includes("::") ? r.split("::").slice(1).join("::") : r);
        const rawChain = chain.map(strip);
        if (bot.id === "scout") {
          patch.scoutModel = rawChain[0];
          patch.scoutModelPreferences = rawChain;
        } else if (bot.id === "tools") {
          patch.embeddingModel = rawChain[0];
        } else if (bot.id === "reader") {
          patch.llmModel = rawChain[0];
          patch.llmModelPreferences = rawChain;
        }
      }
    }

    if (changed) {
      onUpdateForm({
        ...patch,
        agentModelOverrides: nextOverrides,
        agentModelPreferences: nextPrefs,
      });
    }
  }, [availableModels]);

  const handleAutoAssignAll = () => {
    if (!onUpdateForm || availableModels.length === 0) return;
    const autoChains = pickAutoAssignmentChains(availableModels, blockedSet);
    const overrides: Record<string, string> = {};
    for (const [k, chain] of Object.entries(autoChains)) {
      overrides[k] = chain[0] || "";
    }
    const strip = (r?: string) => (r && r.includes("::") ? r.split("::").slice(1).join("::") : r);
    const readerRaw = (autoChains.reader || []).map((r) => strip(r) || r);
    const scoutRaw = (autoChains.scout || []).map((r) => strip(r) || r);
    onUpdateForm({
      llmModel: readerRaw[0] || form.llmModel,
      llmModelPreferences: readerRaw.length > 0 ? readerRaw : form.llmModelPreferences,
      scoutModel: scoutRaw[0] || form.scoutModel,
      scoutModelPreferences: scoutRaw.length > 0 ? scoutRaw : form.scoutModelPreferences,
      embeddingModel: strip(autoChains.tools?.[0]) || form.embeddingModel,
      agentModelOverrides: overrides,
      agentModelPreferences: autoChains,
    });
  };

  const handleUpdateBotModels = (botId: string, nextRefs: string[]) => {
    if (!onUpdateForm) return;
    onUpdateForm(buildBotModelsPatch(botId, nextRefs, form));
  };

  const handleToggleHideModel = (modelId: string, hide: boolean) => {
    if (!onUpdateForm) return;
    const current = new Set(form.hiddenModels || []);
    if (hide) current.add(modelId);
    else current.delete(modelId);

    const patch: Partial<ModelSettings> = { hiddenModels: Array.from(current) };
    if (hide) {
      const nextPrefs = { ...(form.agentModelPreferences || {}) };
      const nextOverrides = { ...(form.agentModelOverrides || {}) };
      for (const bot of MODEL_BOTS) {
        const list = getConfiguredModelsForBot(bot.id, form).filter(
          (ref) => ref !== modelId && !ref.endsWith(`::${modelId}`)
        );
        nextPrefs[bot.id] = list;
        nextOverrides[bot.id] = list[0] ?? "__unassigned__";
      }
      patch.agentModelPreferences = nextPrefs;
      patch.agentModelOverrides = nextOverrides;
    }
    onUpdateForm(patch);
  };

  const handleSaveLabel = (modelId: string) => {
    if (!onUpdateForm) {
      setEditingLabelModelId(null);
      return;
    }
    const trimmed = labelDraft.trim();
    const nextLabels = { ...(form.modelLabels || {}) };
    if (trimmed) nextLabels[modelId] = trimmed;
    else delete nextLabels[modelId];
    onUpdateForm({ modelLabels: nextLabels });
    setEditingLabelModelId(null);
  };

  const handleSavePricing = (modelId: string) => {
    if (onUpdatePricing) {
      const inVal = Math.max(0, parseFloat(pricingInputDraft) || 0);
      const outVal = Math.max(0, parseFloat(pricingOutputDraft) || 0);
      onUpdatePricing(modelId, inVal, outVal);
    }
    setEditingPricingModelId(null);
  };

  const renderModelRow = (m: LoadedModelMetadata) => {
    const modelRef = makeModelRef(m);
    const modelKind = getModelKind(m);
    const isDrafter = modelKind === "drafter";
    const isDownloaded = m.status === "downloaded";
    const assignedBots = isDrafter ? [] : getBotsUsingModel(m.id, m.displayName, form, m.serverUrl);
    const isInUse = assignedBots.length > 0;
    const paramInfo = getModelParamDetails(m);
    const effectiveContext = m.contextLength || m.maxContextLength;
    const customLabel = modelLabels[m.id];
    const smart = smartNames.get(modelRef);
    const displayTitle = customLabel || smart?.name || m.displayName || m.id;
    const pricing = getModelPricingRates(m, form, pricingSettings);
    const canDragModel = Boolean(onUpdateForm) && !isDrafter;

    return (
      <tr
        key={modelRef}
        draggable={canDragModel}
        onDragStart={(e) => {
          if (!canDragModel) return;
          e.dataTransfer.effectAllowed = "copy";
          e.dataTransfer.setData("text/plain", modelRef);
          setDraggingModel({ ref: modelRef, kind: modelKind });
        }}
        onDragEnd={() => setDraggingModel(null)}
        className={`${isInUse ? "active-in-use-row" : ""} ${
          canDragModel ? "is-draggable-model-row" : ""
        }`.trim()}
      >
        <td>
          {editingLabelModelId === m.id ? (
            <form
              className="model-label-edit-form"
              onSubmit={(e) => {
                e.preventDefault();
                handleSaveLabel(m.id);
              }}
            >
              <input
                type="text"
                className="model-label-input"
                value={labelDraft}
                onChange={(e) => setLabelDraft(e.target.value)}
                placeholder={smart?.name || m.displayName || m.id}
                autoFocus
                onKeyDown={(e) => {
                  if (e.key === "Escape") setEditingLabelModelId(null);
                }}
              />
              <button type="submit" className="secondary-btn model-mini-btn">
                Save
              </button>
              <button
                type="button"
                className="secondary-btn model-mini-btn"
                onClick={() => setEditingLabelModelId(null)}
              >
                Cancel
              </button>
            </form>
          ) : (
            <>
              <div className="server-model-name-row">
                <span
                  style={{ fontWeight: 600, color: "var(--color-foreground-primary)" }}
                  title={smart?.isAutoNamed ? "Auto-named from model family & specs" : undefined}
                >
                  {displayTitle}
                </span>
                {onUpdateForm && (
                  <button
                    type="button"
                    className="model-icon-action-btn model-inline-edit-btn"
                    onClick={() => {
                      setEditingLabelModelId(m.id);
                      setLabelDraft(customLabel || "");
                    }}
                    title="Override with custom label"
                    aria-label={`Edit label for ${displayTitle}`}
                  >
                    ✎
                  </button>
                )}
                <span
                  className={`server-model-status-badge ${isDownloaded ? "is-downloaded" : "is-loaded"}`}
                >
                  {isDownloaded ? "On disk" : "Loaded"}
                </span>
                {!isDrafter && (
                  <CapabilityIcons
                    types={modelKind === "embedding" ? ["embedding"] : ["llm", "json"]}
                  />
                )}
              </div>
              <div className="model-meta-subrow">
                {m.serverName && (
                  <span className="model-server-origin-badge" title={m.serverUrl || m.serverName}>
                    {m.serverName}
                  </span>
                )}
                <span className="muted" style={{ fontSize: "0.72rem", fontFamily: "monospace" }}>
                  {m.id}
                </span>
              </div>
            </>
          )}
        </td>
        <td>
          <span className={`param-badge param-${paramInfo.tier}`}>{paramInfo.label}</span>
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
          <div className="model-pricing-cell">
            <div className="model-pricing-display-row">
              <span
                className={`model-pricing-primary ${
                  pricing.isLocal && pricing.inputRate === 0 && pricing.outputRate === 0
                    ? "is-local"
                    : ""
                }`}
              >
                {pricing.isLocal && pricing.inputRate === 0 && pricing.outputRate === 0
                  ? "Free"
                  : modelKind === "embedding"
                    ? `${pricing.currency}${pricing.inputRate.toFixed(2)}`
                    : `${pricing.currency}${pricing.inputRate.toFixed(2)} / ${pricing.currency}${pricing.outputRate.toFixed(2)}`}
              </span>
              {onUpdatePricing && (
                <button
                  type="button"
                  className="model-icon-action-btn"
                  onClick={() => {
                    setEditingPricingModelId(m.id);
                    setPricingInputDraft(String(pricing.inputRate));
                    setPricingOutputDraft(String(pricing.outputRate));
                  }}
                  title="Edit per-1M token pricing"
                  aria-label={`Edit pricing for ${displayTitle}`}
                >
                  ✎
                </button>
              )}
            </div>
            <span className="muted" style={{ fontSize: "0.7rem" }}>
              {pricing.isLocal && pricing.inputRate === 0 && pricing.outputRate === 0
                ? "Local"
                : modelKind === "embedding"
                  ? "per 1M in"
                  : "in / out per 1M"}
            </span>
          </div>
        </td>
        <td>
          <div className="model-right-col-cell">
            <div className="model-right-col-bots">
              {isDrafter ? (
                <span className="muted" style={{ fontSize: "0.78rem" }}>
                  Speculative decoding drafter (not standalone)
                </span>
              ) : assignedBots.length > 0 ? (
                <div style={{ display: "flex", flexWrap: "wrap", gap: "4px" }}>
                  {assignedBots.map((b) => (
                    <span
                      key={b.id}
                      className="bot-assigned-pill"
                      style={{
                        borderColor: `color-mix(in srgb, ${b.color} 35%, transparent)`,
                        color: b.color,
                      }}
                      title={`${b.name}: ${b.role}`}
                    >
                      <span>{b.emoji}</span>
                      <span>{b.name}</span>
                      {b.totalPreferences && b.totalPreferences > 1 && b.preferenceRank && (
                        <span className="bot-rank-chip">#{b.preferenceRank}</span>
                      )}
                    </span>
                  ))}
                </div>
              ) : (
                <span className="muted" style={{ fontSize: "0.78rem" }}>
                  Unused
                </span>
              )}
            </div>
            {onUpdateForm && (
              <button
                type="button"
                className="model-icon-action-btn model-hide-row-btn"
                onClick={() => handleToggleHideModel(m.id, true)}
                title="Hide model from list & exclude from auto-assign"
                aria-label={`Hide ${displayTitle}`}
              >
                <EyeOffIcon />
              </button>
            )}
          </div>
        </td>
      </tr>
    );
  };

  const renderGroupSection = (
    title: string,
    icon: string,
    description: string,
    models: LoadedModelMetadata[]
  ) => {
    if (models.length === 0) return null;
    return (
      <section className="model-group-section" aria-label={title}>
        <div className="model-group-banner">
          <div className="model-group-banner-title">
            <span className="model-group-icon" aria-hidden="true">
              {icon}
            </span>
            <h4>{title}</h4>
            <span className="model-group-count">{models.length}</span>
          </div>
          <p className="muted model-group-desc">{description}</p>
        </div>
        <div className="table-wrapper" style={{ overflowX: "auto" }}>
          <table className="server-models-table">
            <thead>
              <tr>
                <th>Model Name &amp; Identifier</th>
                <th style={{ width: "120px" }}>Params &amp; Arch</th>
                <th style={{ width: "115px" }}>Context Length</th>
                <th style={{ width: "135px" }}>Pricing</th>
                <th style={{ minWidth: "230px" }}>Used By</th>
              </tr>
            </thead>
            <tbody>{models.map(renderModelRow)}</tbody>
          </table>
        </div>
      </section>
    );
  };

  return (
    <>
      {onUpdateForm && (
        <BotRoutingSection
          availableModels={availableModels}
          form={form}
          onUpdateBotModels={handleUpdateBotModels}
          smartNames={smartNames}
          draggingModel={draggingModel}
          onDragModelEnd={() => setDraggingModel(null)}
          onAutoAssignAll={handleAutoAssignAll}
        />
      )}

      <div
        className={`server-models-table-wrapper admin-card ${className}`.trim()}
        style={{ marginTop: "1rem" }}
      >
        <div className="card-title-row">
          <div>
            <h4 style={{ margin: 0 }}>Available Models ({visibleModels.length})</h4>
            <p className="muted" style={{ margin: "2px 0 0" }}>
              Drag any model onto an agent above to add it to its routing chain, or click 👁 to simplify the list.
            </p>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
            {onUpdateForm &&
              (isEditingContext ? (
                <form
                  className="model-context-edit-form"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const parsed = Math.min(
                      131072,
                      Math.max(1024, parseInt(contextDraft, 10) || 40960)
                    );
                    onUpdateForm({ contextWindow: parsed });
                    setContextDraft(String(parsed));
                    setIsEditingContext(false);
                  }}
                >
                  <label style={{ fontSize: "0.76rem", fontWeight: 600 }}>Context:</label>
                  <input
                    type="number"
                    min={1024}
                    max={131072}
                    step={1024}
                    value={contextDraft}
                    onChange={(e) => setContextDraft(e.target.value)}
                    className="compact-numeric-input"
                    autoFocus
                  />
                  <button type="submit" className="secondary-btn model-mini-btn">
                    Save
                  </button>
                  <button
                    type="button"
                    className="secondary-btn model-mini-btn"
                    onClick={() => setIsEditingContext(false)}
                  >
                    Cancel
                  </button>
                </form>
              ) : (
                <button
                  type="button"
                  className="secondary-btn"
                  onClick={() => {
                    setContextDraft(String(form.contextWindow ?? 40960));
                    setIsEditingContext(true);
                  }}
                  title="Edit global context window allocation (tokens)"
                  style={{ height: "30px", padding: "0 10px", fontSize: "0.78rem" }}
                >
                  Context: {(form.contextWindow ?? 40960).toLocaleString()} ✎
                </button>
              ))}

            {!hideHeaderRefresh && (
              <button
                type="button"
                className="secondary-btn"
                onClick={onRefreshMetadata}
                disabled={isQueryingMeta}
                title="Rescan servers for loaded models"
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
        </div>

        {availableModels.length === 0 ? (
          <EmptyState
            className="token-empty-state"
            title={
              isQueryingMeta
                ? "Scanning servers for available models…"
                : "No models detected on configured servers."
            }
            description={
              isQueryingMeta
                ? undefined
                : "Make sure LM Studio or your local inference engine is running."
            }
          />
        ) : (
          <div className="model-groups-stack">
            {renderGroupSection(
              "LLMs",
              "🧠",
              "Generative language models used by Scout, Reader, Organiser, Curator, Assistant, and Supervisor.",
              llmModels
            )}
            {renderGroupSection(
              "Embedding Models",
              "📐",
              "Vector embedding models used by Tools / Vector RAG for semantic search, clustering, and deduplication.",
              embeddingModels
            )}
            {renderGroupSection(
              "Speculative Drafters",
              "⚡",
              "Companion draft models used to accelerate speculative decoding; not assignable as standalone agents.",
              drafterModels
            )}
          </div>
        )}

        {hiddenModels.length > 0 && (
          <div className="hidden-models-shelf">
            <button
              type="button"
              className="hidden-models-toggle"
              onClick={() => setShowHiddenSection((prev) => !prev)}
              aria-expanded={showHiddenSection}
            >
              <span>{showHiddenSection ? "▾" : "▸"}</span>
              <span>Hidden Models ({hiddenModels.length})</span>
              <span className="muted" style={{ fontWeight: 400 }}>
                — simplified out of the main list &amp; excluded from auto-assign
              </span>
            </button>
            {showHiddenSection && (
              <div className="hidden-models-list">
                {hiddenModels.map((m) => {
                  const ref = makeModelRef(m);
                  const smart = smartNames.get(ref);
                  return (
                    <div key={ref} className="hidden-model-row">
                      <div>
                        <span className="hidden-model-name">
                          {modelLabels[m.id] || smart?.name || m.displayName || m.id}
                        </span>
                        <span
                          className="muted"
                          style={{ fontSize: "0.72rem", marginLeft: "8px", fontFamily: "monospace" }}
                        >
                          {m.id}
                        </span>
                      </div>
                      {onUpdateForm && (
                        <button
                          type="button"
                          className="secondary-btn model-mini-btn"
                          onClick={() => handleToggleHideModel(m.id, false)}
                          title="Show model in list again"
                          style={{ display: "inline-flex", alignItems: "center", gap: "4px" }}
                        >
                          <EyeIcon />
                          <span>Show</span>
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {editingPricingModelId && (() => {
          const targetModel = availableModels.find((m) => m.id === editingPricingModelId);
          const isEmbed = targetModel ? getModelKind(targetModel) === "embedding" : false;
          const currency = pricingSettings?.currencySymbol || "$";
          return (
            <div
              className="valet-modal-overlay"
              onClick={() => setEditingPricingModelId(null)}
            >
              <div
                className="valet-modal-dialog valet-modal-dialog-sm"
                role="dialog"
                aria-modal="true"
                aria-labelledby="edit-pricing-dialog-title"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="valet-modal-header">
                  <h3 id="edit-pricing-dialog-title" style={{ margin: 0 }}>
                    Edit Model Pricing
                  </h3>
                  <button
                    type="button"
                    className="secondary-btn model-mini-btn"
                    onClick={() => setEditingPricingModelId(null)}
                    aria-label="Close dialog"
                  >
                    ✕
                  </button>
                </div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleSavePricing(editingPricingModelId);
                  }}
                >
                  <div className="valet-modal-body" style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
                    <div className="muted" style={{ fontSize: "0.82rem" }}>
                      <strong>{targetModel?.displayName || editingPricingModelId}</strong>
                    </div>
                    <label className="field-group" style={{ marginBottom: 0 }}>
                      <span>Input ({currency} per 1M tokens)</span>
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        value={pricingInputDraft}
                        onChange={(e) => setPricingInputDraft(e.target.value)}
                        autoFocus
                      />
                    </label>
                    {!isEmbed && (
                      <label className="field-group" style={{ marginBottom: 0 }}>
                        <span>Output ({currency} per 1M tokens)</span>
                        <input
                          type="number"
                          min={0}
                          step="0.01"
                          value={pricingOutputDraft}
                          onChange={(e) => setPricingOutputDraft(e.target.value)}
                        />
                      </label>
                    )}
                  </div>
                  <div className="valet-modal-footer" style={{ display: "flex", justifyContent: "space-between", gap: "8px", padding: "12px 20px", borderTop: "1px solid var(--border-subtle)" }}>
                    <button
                      type="button"
                      className="secondary-btn"
                      onClick={() => {
                        setPricingInputDraft("0");
                        setPricingOutputDraft("0");
                      }}
                    >
                      Set Free ({currency}0)
                    </button>
                    <div style={{ display: "flex", gap: "8px" }}>
                      <button
                        type="button"
                        className="secondary-btn"
                        onClick={() => setEditingPricingModelId(null)}
                      >
                        Cancel
                      </button>
                      <button type="submit" className="primary-btn">
                        Save
                      </button>
                    </div>
                  </div>
                </form>
              </div>
            </div>
          );
        })()}
      </div>
    </>
  );
}
