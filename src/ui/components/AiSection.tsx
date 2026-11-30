import React, { useState, useEffect, useRef, useCallback } from "react";
import type { ModelSettings, LoadedModelMetadata } from "../../db/schema";
import type { PricingSettings } from "../../db";
import { CONFIG } from "../../config";
import { PromptAuditorWidget } from "./agents/common/PromptAuditorWidget";
import { BotAvatar } from "./common/BotAvatar";
import { AGENT_BOTS } from "../utils/agents";
import { TokenCostView } from "./common/TokenCostModal";
import { AboutMeTab } from "./agents/AboutMeTab";
import { ScoutAgentTab } from "./agents/ScoutAgentTab";
import { ReaderAgentTab } from "./agents/ReaderAgentTab";
import { OrganiserAgentTab } from "./agents/OrganiserAgentTab";
import { CuratorAgentTab } from "./agents/CuratorAgentTab";
import { AssistantAgentTab } from "./agents/AssistantAgentTab";
import { SupervisorAgentTab } from "./agents/SupervisorAgentTab";
import { AgentPageHeader } from "./agents/common/AgentPageHeader";
import { BotTimingRow } from "./agents/common/BotTimingRow";
import { ServerModelsTable } from "./ai/ServerModelsTable";
import { ModelEndpointCard } from "./ai/ModelEndpointCard";
import { ContextualStatusBanner } from "./common/ContextualStatusBanner";
import type { SettingsTab } from "../utils/settingsNavigation";
import {
  getEffectivePreferences,
  matchesModelPreference,
  normalizePreferenceList,
  resolveModelFromList,
} from "../../utils/modelPreferences";

export type AiSectionSubTab =
  | "about-me"
  | "server"
  | "models"
  | "usage"
  | "connection"
  | "status"
  | "prompts"
  | "rag"
  | "agent-scout"
  | "agent-analyst"
  | "agent-clusterer"
  | "agent-curator"
  | "agent-assistant"
  | "agent-auditor";

export interface AiSectionProps {
  telemetry: any;
  onRefreshTelemetry: () => Promise<void>;
  subTab?: AiSectionSubTab;
  onChangeSubTab?: (tab: AiSectionSubTab) => void;
  onNavigateToLibrary?: (action?: "recluster" | "recurate" | "reread") => void;
  onNavigateToSettingsTab?: (tab: SettingsTab) => void;
}

/**
 * Robust matching between a configured model identifier and a discovered server model.
 * Handles Hugging Face / LM Studio prefixes e.g. "chaoliangUNSW/jev-style-qwen3.5-2b-decision" vs "jev-style-qwen3.5-2b-decision".
 */
export function matchesModelId(targetModel?: string, candidateId?: string, candidateDisplayName?: string): boolean {
  if (!targetModel || !candidateId) return false;
  if (targetModel === candidateId) return true;
  if (candidateDisplayName && targetModel === candidateDisplayName) return true;

  const targetBase = targetModel.split("/").pop()?.trim().toLowerCase();
  const candBase = candidateId.split("/").pop()?.trim().toLowerCase();
  if (targetBase && candBase) {
    if (targetBase === candBase) return true;
    if (targetBase.includes(candBase) || candBase.includes(targetBase)) return true;
  }
  return false;
}

/**
 * Extracts numeric parameter count and assigns visual styling tier.
 * Larger models receive more prominent styling.
 */
export function getModelParamDetails(m: LoadedModelMetadata): { count: number; label: string; tier: "xl" | "lg" | "md" | "sm" } {
  const str = `${m.paramsString || ""} ${m.displayName || ""} ${m.id || ""}`;
  const match = str.match(/(\d+(\.\d+)?)\s*([bm])/i);
  if (match) {
    const val = parseFloat(match[1]);
    const unit = match[3].toLowerCase();
    const count = unit === "b" ? val * 1000 : val;
    let tier: "xl" | "lg" | "md" | "sm" = "sm";
    if (count >= 14000) tier = "xl";
    else if (count >= 7000) tier = "lg";
    else if (count >= 1000) tier = "md";
    else tier = "sm";

    const label = `${match[1]}${match[3].toUpperCase()}`;
    return { count, label, tier };
  }
  return { count: 0, label: m.architecture || "—", tier: "sm" };
}

export interface BotAssignment {
  id: string;
  name: string;
  emoji: string;
  color: string;
  role: string;
}

/**
 * Returns all agent bots and subsystems assigned to run on the specified model.
 */
export function getBotsUsingModel(
  candidateId: string,
  candidateDisplayName: string | undefined,
  form: ModelSettings
): BotAssignment[] {
  const isThinking = matchesModelId(form.llmModel, candidateId, candidateDisplayName);
  const isFast = matchesModelId(form.scoutModel, candidateId, candidateDisplayName);
  const isEmbed = matchesModelId(form.embeddingModel, candidateId, candidateDisplayName);

  const list: BotAssignment[] = [];

  // Scout triage model
  if (isFast) {
    list.push({
      id: "scout",
      name: "Scout",
      emoji: "🎯",
      color: "var(--color-agent-scout)",
      role: "Fast Feed Gatekeeper & Triage",
    });
  }

  // Thinking generative model
  if (isThinking) {
    // If no separate fast model is assigned or if it matches Thinking LLM, Scout falls back here
    if (!form.scoutModel && !isFast) {
      list.push({
        id: "scout",
        name: "Scout (Fallback)",
        emoji: "🎯",
        color: "var(--color-agent-scout)",
        role: "Triage Gatekeeper (Fallback to Thinking LLM)",
      });
    }
    list.push({
      id: "reader",
      name: "Reader",
      emoji: "📖",
      color: "var(--color-agent-reader)",
      role: "Analytical Intelligence & Executive Summaries",
    });
    list.push({
      id: "organiser",
      name: "Organiser",
      emoji: "🧵",
      color: "var(--color-agent-organiser)",
      role: "Story Synthesis & Cluster Narratives",
    });
    list.push({
      id: "curator",
      name: "Curator",
      emoji: "🗂️",
      color: "var(--color-agent-curator)",
      role: "Knowledge Ontologist & Archivist",
    });
    list.push({
      id: "assistant",
      name: "Assistant",
      emoji: "🤵",
      color: "var(--color-agent-assistant)",
      role: "Personal Preferences & Executive Guidance",
    });
    list.push({
      id: "supervisor",
      name: "Supervisor",
      emoji: "🛡️",
      color: "var(--color-agent-supervisor)",
      role: "Prompt Quality Sentinel & Validator",
    });
  }

  // Embedding model
  if (isEmbed) {
    list.push({
      id: "tools",
      name: "Tools / Vector RAG",
      emoji: "📐",
      color: "var(--color-status-success)",
      role: "Vector Search, Deduplication & Semantic Indexing",
    });
  }

  return list;
}

type ModelsSubTabId = "all" | "thinking" | "fast" | "embedding" | "inventory";

export function AiSection({
  telemetry,
  onRefreshTelemetry,
  subTab = "models",
  onChangeSubTab,
  onNavigateToLibrary,
  onNavigateToSettingsTab,
}: AiSectionProps) {
  // Normalize legacy aliases ("prompts" -> "agent-analyst", "connection" / "server" -> "models")
  const activeSubTab: AiSectionSubTab =
    subTab === "prompts"
      ? "agent-analyst"
      : subTab === "connection" || subTab === "server"
        ? "models"
        : subTab;

  // Form State initialized from defaults
  const [form, setForm] = useState<ModelSettings>({
    llmBaseUrl: CONFIG.LM_STUDIO.DEFAULT_BASE_URL,
    llmModel: CONFIG.LM_STUDIO.MODELS.LLM,
    llmModelPreferences: [CONFIG.LM_STUDIO.MODELS.LLM],
    preferLoadedModel: true,
    autoFallbackToAvailableModel: true,
    llmApiKey: CONFIG.LM_STUDIO.DEFAULT_API_KEY,
    useCommonServerForThinking: true,
    thinkingBaseUrl: "",
    thinkingApiKey: "",
    useCommonServerForFast: true,
    scoutBaseUrl: "",
    scoutApiKey: "",
    useCommonServerForEmbedding: true,
    embeddingsBaseUrl: "",
    embeddingsApiKey: "",
    useCustomEmbeddingsEndpoint: false,
    embeddingModel: CONFIG.LM_STUDIO.MODELS.EMBEDDING,
    contextWindow: CONFIG.LM_STUDIO.DEFAULT_CONTEXT_WINDOW,
    liveTraceEnabled: CONFIG.LM_STUDIO.DEFAULT_LIVE_TRACE,
    traceMaxChars: CONFIG.LM_STUDIO.DEFAULT_TRACE_MAX_CHARS,
    systemPrompt: CONFIG.LM_STUDIO.DEFAULT_SYSTEM_PROMPT,
    relevanceRubric: CONFIG.LM_STUDIO.DEFAULT_RELEVANCE_RUBRIC,
    promptTemplate: CONFIG.LM_STUDIO.DEFAULT_PROMPT_TEMPLATE,
    categories: [...CONFIG.LM_STUDIO.DEFAULT_CATEGORIES],
    sentiments: [...CONFIG.LM_STUDIO.DEFAULT_SENTIMENTS],
    clustererSystemPrompt: CONFIG.LM_STUDIO.DEFAULT_CLUSTERER_SYSTEM_PROMPT,
    clustererPromptTemplate: CONFIG.LM_STUDIO.DEFAULT_CLUSTERER_PROMPT_TEMPLATE,
    promptAuditorSystemPrompt: CONFIG.LM_STUDIO.DEFAULT_PROMPT_AUDITOR_SYSTEM_PROMPT,
    curatorSystemPrompt: CONFIG.LM_STUDIO.DEFAULT_CURATOR_SYSTEM_PROMPT,
    scoutEnabled: CONFIG.LM_STUDIO.DEFAULT_SCOUT_ENABLED,
    scoutModel: CONFIG.LM_STUDIO.DEFAULT_SCOUT_MODEL,
    scoutModelPreferences: CONFIG.LM_STUDIO.DEFAULT_SCOUT_MODEL
      ? [CONFIG.LM_STUDIO.DEFAULT_SCOUT_MODEL]
      : [],
    scoutMinScore: CONFIG.LM_STUDIO.DEFAULT_SCOUT_MIN_SCORE,
    scoutSystemPrompt: CONFIG.LM_STUDIO.DEFAULT_SCOUT_SYSTEM_PROMPT,
    scoutPromptTemplate: CONFIG.LM_STUDIO.DEFAULT_SCOUT_PROMPT_TEMPLATE,
    userPreferencesNotes: CONFIG.LM_STUDIO.DEFAULT_USER_PREFERENCES_NOTES,
    assistantSystemPrompt: CONFIG.LM_STUDIO.DEFAULT_ASSISTANT_SYSTEM_PROMPT,
    assistantPromptTemplate: CONFIG.LM_STUDIO.DEFAULT_ASSISTANT_PROMPT_TEMPLATE,
    assistantMasterDirective: CONFIG.LM_STUDIO.DEFAULT_ASSISTANT_MASTER_DIRECTIVE,
    assistantSupervisorPrompt: CONFIG.LM_STUDIO.DEFAULT_ASSISTANT_SUPERVISOR_PROMPT,
    readerRewriteEnabled: false,
  });

  // Active sub-page tab for unified Models & Server page
  const [activeModelTab, setActiveModelTab] = useState<ModelsSubTabId>("all");
  const [isServerConfigOpen, setIsServerConfigOpen] = useState(false);
  const modelTabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const [customPrefDraft, setCustomPrefDraft] = useState<Record<"thinking" | "fast", string>>({
    thinking: "",
    fast: "",
  });
  const [manualModelInput, setManualModelInput] = useState<
    Record<"thinking" | "fast" | "embedding", boolean>
  >({
    thinking: false,
    fast: false,
    embedding: false,
  });

  // Pricing rates state for in-card model pricing
  const [pricingSettings, setPricingSettings] = useState<PricingSettings | null>(null);

  const [availableModels, setAvailableModels] = useState<LoadedModelMetadata[]>([]);
  const [isQueryingMeta, setIsQueryingMeta] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [testResult, setTestResult] = useState<{
    success: boolean;
    message: string;
    llmOk?: boolean;
    embedOk?: boolean;
  } | null>(null);

  // Individual model connection test states
  const [isTestingFast, setIsTestingFast] = useState(false);
  const [fastTestResult, setFastTestResult] = useState<{ ok: boolean; error?: string; fallback?: boolean; model?: string } | null>(null);
  const [isTestingAnalyst, setIsTestingAnalyst] = useState(false);
  const [analystTestResult, setAnalystTestResult] = useState<{ ok: boolean; error?: string; model?: string } | null>(null);
  const [isTestingEmbed, setIsTestingEmbed] = useState(false);
  const [embedTestResult, setEmbedTestResult] = useState<{ ok: boolean; error?: string; model?: string } | null>(null);
  const [isTestingAll, setIsTestingAll] = useState(false);

  // Autosave and Undo/Redo Engine
  const [history, setHistory] = useState<ModelSettings[]>([]);
  const [historyIndex, setHistoryIndex] = useState(-1);
  const [saveStatus, setSaveStatus] = useState<"saved" | "saving" | "unsaved">("saved");
  const autosaveTimerRef = useRef<NodeJS.Timeout | null>(null);
  const isLoadedRef = useRef(false);

  // New category / sentiment input states
  const [newCategoryInput, setNewCategoryInput] = useState("");
  const [newSentimentInput, setNewSentimentInput] = useState("");

  // Re-clustering execution feedback state
  const [isReclustering, setIsReclustering] = useState(false);
  const [reclusterResult, setReclusterResult] = useState<{
    totalContent: number;
    storiesCount: number;
    multiArticleStories: number;
  } | null>(null);

  // Taxonomy Curator state & real library knowledge shelves
  const curatorPromptRef = useRef<HTMLTextAreaElement>(null);
  const [isCurating, setIsCurating] = useState(false);
  const [curatorMessage, setCuratorMessage] = useState<string | null>(null);
  const [curatorData, setCuratorData] = useState<{
    totalArticlesAnalyzed: number;
    totalVectorsScanned: number;
    totalEntitiesConsolidated: number;
    shelves: Array<{
      id: string;
      title: string;
      icon: string;
      description: string;
      articleCount: number;
      topEntities: string[];
      sampleArticles: Array<{ id: number; title: string }>;
    }>;
    lastCuratedAt: string;
  } | null>(null);

  // Fetch real curated knowledge shelves on mount
  useEffect(() => {
    fetch("/api/taxonomy/shelves")
      .then((res) => res.json())
      .then((data) => {
        if (data && data.shelves) {
          setCuratorData(data);
        }
      })
      .catch((err) => console.error("Failed to load curated taxonomy:", err));
  }, []);

  // Bot execution timing benchmarks & resets
  const [botTimings, setBotTimings] = useState<
    Record<
      string,
      {
        count: number;
        avgMs: number | null;
        lastMs: number | null;
        minMs: number | null;
        maxMs: number | null;
        resetAt: string | null;
      }
    >
  >({});
  const [resettingBot, setResettingBot] = useState<string | null>(null);

  const fetchBotTimings = useCallback(async () => {
    try {
      const res = await fetch("/api/telemetry/bot-timings");
      const data = await res.json();
      if (data && data.stats) {
        setBotTimings(data.stats);
      }
    } catch (err) {
      console.error("Failed to load bot timing telemetry:", err);
    }
  }, []);

  useEffect(() => {
    fetchBotTimings();
  }, [fetchBotTimings]);

  const handleResetTiming = async (bot: "scout" | "reader" | "organiser" | "curator" | "all") => {
    setResettingBot(bot);
    try {
      const res = await fetch("/api/telemetry/reset-bot-timing", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bot }),
      });
      const data = await res.json();
      if (data && data.stats) {
        setBotTimings(data.stats);
      }
    } catch (err) {
      console.error(`Failed to reset bot timing benchmark for ${bot}:`, err);
    } finally {
      setResettingBot(null);
    }
  };

  const renderBotTimingRow = (botKey: "scout" | "reader" | "organiser" | "curator", botName: string) => {
    return (
      <BotTimingRow
        botKey={botKey}
        botName={botName}
        timing={botTimings[botKey]}
        isResetting={resettingBot === botKey || resettingBot === "all"}
        onReset={() => handleResetTiming(botKey)}
      />
    );
  };

  const handleCuratorRun = async () => {
    setIsCurating(true);
    setCuratorMessage(null);
    try {
      const res = await fetch("/api/taxonomy/curate", { method: "POST" });
      const data = await res.json();
      if (data && data.shelves) {
        setCuratorData(data);
        setCuratorMessage(
          `✓ Audited ${data.totalArticlesAnalyzed} articles & ${data.totalVectorsScanned} vectors. Discovered ${data.shelves.length} active shelves and consolidated ${data.totalEntitiesConsolidated} entities.`
        );
      } else {
        throw new Error(data.error || "Failed to curate taxonomy");
      }
    } catch (err) {
      setCuratorMessage(`Error: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setIsCurating(false);
    }
  };

  // Assistant bot interactive state
  const [isCheckingPreferences, setIsCheckingPreferences] = useState(false);
  const [preferencesAudit, setPreferencesAudit] = useState<{
    score: number;
    clarity: "excellent" | "good" | "needs_refinement";
    unfilledPlaceholders: string[];
    contradictions: string[];
    suggestions: Array<{ title: string; description: string; improvedSnippet?: string }>;
  } | null>(null);

  const [isSynthesizing, setIsSynthesizing] = useState(false);
  const [synthesisResult, setSynthesisResult] = useState<{
    masterDirective: string;
    keyFocusAreas: string[];
    excludedTopics: string[];
    specialExceptions: string[];
    sourcesAnalyzedCount: number;
    readArticlesCount: number;
    upvotesCount: number;
    downvotesCount: number;
    supervisorAudit: {
      score: number;
      isApproved: boolean;
      critique: string;
      suggestions: Array<{ title: string; description: string; refinement?: string }>;
    };
  } | null>(null);

  const [assistantToast, setAssistantToast] = useState<string | null>(null);
  const preferencesTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  // Prompt Sandbox state on Auditor page
  const [sandboxPreset, setSandboxPreset] = useState<
    "analyst-system" | "curator-system" | "analyst-template" | "clusterer-template" | "custom"
  >("analyst-template");
  const [sandboxPrompt, setSandboxPrompt] = useState<string>(
    CONFIG.LM_STUDIO.DEFAULT_PROMPT_TEMPLATE
  );
  const [sandboxHistory, setSandboxHistory] = useState<string[]>([
    CONFIG.LM_STUDIO.DEFAULT_PROMPT_TEMPLATE,
  ]);
  const [sandboxHistoryIndex, setSandboxHistoryIndex] = useState(0);

  const updateSandboxPrompt = (newVal: string) => {
    setSandboxPrompt(newVal);
    setSandboxHistory((prev) => [...prev.slice(0, sandboxHistoryIndex + 1), newVal]);
    setSandboxHistoryIndex((prev) => prev + 1);
  };

  const handleSandboxUndo = () => {
    if (sandboxHistoryIndex > 0) {
      const nextIdx = sandboxHistoryIndex - 1;
      setSandboxHistoryIndex(nextIdx);
      setSandboxPrompt(sandboxHistory[nextIdx]);
    }
  };

  const handleSandboxRedo = () => {
    if (sandboxHistoryIndex < sandboxHistory.length - 1) {
      const nextIdx = sandboxHistoryIndex + 1;
      setSandboxHistoryIndex(nextIdx);
      setSandboxPrompt(sandboxHistory[nextIdx]);
    }
  };

  const promptTextareaRef = useRef<HTMLTextAreaElement>(null);
  const rubricTextareaRef = useRef<HTMLTextAreaElement>(null);
  const templateTextareaRef = useRef<HTMLTextAreaElement>(null);
  const clusterPromptRef = useRef<HTMLTextAreaElement>(null);
  const clusterTemplateRef = useRef<HTMLTextAreaElement>(null);
  const auditorPromptRef = useRef<HTMLTextAreaElement>(null);

  // Load existing saved settings and pricing from server
  useEffect(() => {
    fetch("/api/settings/ai")
      .then((res) => res.json())
      .then((data) => {
        if (data.settings) {
          const rawLlmPrefs = Array.isArray(data.settings.llmModelPreferences)
            ? normalizePreferenceList(data.settings.llmModelPreferences)
            : [];
          const effectiveLlmPrefs =
            rawLlmPrefs.length > 0
              ? rawLlmPrefs
              : normalizePreferenceList([data.settings.llmModel]);

          const rawScoutPrefs = Array.isArray(data.settings.scoutModelPreferences)
            ? normalizePreferenceList(data.settings.scoutModelPreferences)
            : [];
          const effectiveScoutPrefs =
            rawScoutPrefs.length > 0
              ? rawScoutPrefs
              : normalizePreferenceList([data.settings.scoutModel]);

          const loaded: ModelSettings = {
            ...data.settings,
            llmModel: effectiveLlmPrefs[0] || data.settings.llmModel,
            llmModelPreferences: effectiveLlmPrefs,
            preferLoadedModel: data.settings.preferLoadedModel ?? true,
            autoFallbackToAvailableModel:
              data.settings.autoFallbackToAvailableModel ?? true,
            scoutModel: effectiveScoutPrefs[0] || "",
            scoutModelPreferences: effectiveScoutPrefs,
            useCommonServerForThinking:
              data.settings.useCommonServerForThinking ?? true,
            thinkingBaseUrl: data.settings.thinkingBaseUrl || "",
            thinkingApiKey: data.settings.thinkingApiKey || "",
            useCommonServerForFast:
              data.settings.useCommonServerForFast ?? true,
            scoutBaseUrl: data.settings.scoutBaseUrl || "",
            scoutApiKey: data.settings.scoutApiKey || "",
            useCommonServerForEmbedding:
              data.settings.useCommonServerForEmbedding ??
              (data.settings.useCustomEmbeddingsEndpoint ? false : true),
            embeddingsBaseUrl: data.settings.embeddingsBaseUrl || "",
            embeddingsApiKey: data.settings.embeddingsApiKey || "",
            systemPrompt:
              data.settings.systemPrompt || CONFIG.LM_STUDIO.DEFAULT_SYSTEM_PROMPT,
            relevanceRubric:
              data.settings.relevanceRubric || CONFIG.LM_STUDIO.DEFAULT_RELEVANCE_RUBRIC,
            promptTemplate:
              data.settings.promptTemplate || CONFIG.LM_STUDIO.DEFAULT_PROMPT_TEMPLATE,
            categories:
              data.settings.categories || [...CONFIG.LM_STUDIO.DEFAULT_CATEGORIES],
            sentiments:
              data.settings.sentiments || [...CONFIG.LM_STUDIO.DEFAULT_SENTIMENTS],
            clustererSystemPrompt:
              data.settings.clustererSystemPrompt ||
              CONFIG.LM_STUDIO.DEFAULT_CLUSTERER_SYSTEM_PROMPT,
            clustererPromptTemplate:
              data.settings.clustererPromptTemplate ||
              CONFIG.LM_STUDIO.DEFAULT_CLUSTERER_PROMPT_TEMPLATE,
            promptAuditorSystemPrompt:
              data.settings.promptAuditorSystemPrompt ||
              CONFIG.LM_STUDIO.DEFAULT_PROMPT_AUDITOR_SYSTEM_PROMPT,
            curatorSystemPrompt:
              data.settings.curatorSystemPrompt ||
              CONFIG.LM_STUDIO.DEFAULT_CURATOR_SYSTEM_PROMPT,
            assistantPromptTemplate:
              data.settings.assistantPromptTemplate && !data.settings.assistantPromptTemplate.includes("{{systemPrompt}}")
                ? data.settings.assistantPromptTemplate
                : CONFIG.LM_STUDIO.DEFAULT_ASSISTANT_PROMPT_TEMPLATE,
          };
          setForm(loaded);
          setHistory([loaded]);
          setHistoryIndex(0);
          isLoadedRef.current = true;
        }
      })
      .catch((err) => console.error("Failed to load AI settings:", err));

    // Load pricing settings for in-card rate editing
    fetch("/api/telemetry/tokens")
      .then((res) => res.json())
      .then((data) => {
        if (data?.pricing) {
          setPricingSettings(data.pricing);
        }
      })
      .catch(console.error);
  }, []);

  // Update in-card model pricing rates with immediate autosave
  const handleUpdateModelPricing = useCallback(
    (modelName: string, inRate: number, outRate: number) => {
      if (!modelName) return;
      setPricingSettings((prev) => {
        const current: PricingSettings = prev || {
          llmInputPricePerMillion: 0,
          llmOutputPricePerMillion: 0,
          embeddingPricePerMillion: 0,
          currencySymbol: "$",
          perModelRates: {},
        };
        const nextRates = { ...(current.perModelRates || {}) };
        nextRates[modelName] = {
          inputPricePerMillion: inRate,
          outputPricePerMillion: outRate,
        };
        const next = { ...current, perModelRates: nextRates };
        fetch("/api/settings/pricing", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(next),
        }).catch(console.error);
        return next;
      });
    },
    []
  );

  // Sync available models from telemetry
  useEffect(() => {
    if (telemetry?.ai?.models) {
      setAvailableModels(telemetry.ai.models);
    }
  }, [telemetry]);

  /**
   * Triggers background autosave to SQLite settings
   */
  const triggerAutosave = useCallback((settingsToSave: ModelSettings) => {
    setSaveStatus("saving");
    fetch("/api/settings/ai", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(settingsToSave),
    })
      .then((res) => res.json())
      .then((data) => {
        if (data.success) {
          setSaveStatus("saved");
        } else {
          setSaveStatus("unsaved");
        }
      })
      .catch(() => setSaveStatus("unsaved"));
  }, []);

  useEffect(() => {
    return () => {
      if (autosaveTimerRef.current) {
        clearTimeout(autosaveTimerRef.current);
      }
    };
  }, []);

  /**
   * Mutates form, appends to Undo/Redo history, and schedules debounced autosave
   */
  const updateForm = useCallback(
    (updater: Partial<ModelSettings> | ((prev: ModelSettings) => ModelSettings)) => {
      setForm((prev) => {
        const next: ModelSettings =
          typeof updater === "function" ? updater(prev) : { ...prev, ...updater };

        // Append to history stack
        setHistory((currHist) => {
          const trimmed = currHist.slice(0, historyIndex + 1);
          trimmed.push(next);
          if (trimmed.length > 50) trimmed.shift();
          return trimmed;
        });
        setHistoryIndex((idx) => Math.min(idx + 1, 49));

        setSaveStatus("unsaved");
        if (autosaveTimerRef.current) clearTimeout(autosaveTimerRef.current);
        autosaveTimerRef.current = setTimeout(() => {
          triggerAutosave(next);
        }, 700);

        return next;
      });
    },
    [historyIndex, triggerAutosave]
  );

  const canUndo = historyIndex > 0;
  const canRedo = historyIndex < history.length - 1;

  const handleUndo = useCallback(() => {
    if (!canUndo) return;
    const targetIdx = historyIndex - 1;
    const targetState = history[targetIdx];
    if (targetState) {
      setHistoryIndex(targetIdx);
      setForm(targetState);
      if (autosaveTimerRef.current) clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = setTimeout(() => {
        triggerAutosave(targetState);
      }, 500);
    }
  }, [canUndo, historyIndex, history, triggerAutosave]);

  const handleRedo = useCallback(() => {
    if (!canRedo) return;
    const targetIdx = historyIndex + 1;
    const targetState = history[targetIdx];
    if (targetState) {
      setHistoryIndex(targetIdx);
      setForm(targetState);
      if (autosaveTimerRef.current) clearTimeout(autosaveTimerRef.current);
      autosaveTimerRef.current = setTimeout(() => {
        triggerAutosave(targetState);
      }, 500);
    }
  }, [canRedo, historyIndex, history, triggerAutosave]);

  // Global Keyboard shortcuts: Cmd+Z (Undo) and Cmd+Shift+Z / Cmd+Y (Redo)
  // Do not hijack native text input/textarea undo/redo when user is typing inside an editable field
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
        if (e.shiftKey) {
          e.preventDefault();
          handleRedo();
        } else {
          e.preventDefault();
          handleUndo();
        }
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "y") {
        e.preventDefault();
        handleRedo();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [handleUndo, handleRedo]);

  /**
   * Helper to insert dynamic tokens into any textarea
   */
  const handleInsertTokenInto = (
    ref: React.RefObject<HTMLTextAreaElement | null>,
    fieldKey: keyof ModelSettings,
    token: string
  ) => {
    const el = ref.current;
    const currentVal = (form[fieldKey] as string) || "";
    if (!el) {
      updateForm({ [fieldKey]: currentVal + `\n${token}` });
      return;
    }
    const start = el.selectionStart || 0;
    const end = el.selectionEnd || 0;
    const updated = currentVal.substring(0, start) + token + currentVal.substring(end);
    updateForm({ [fieldKey]: updated });
    setTimeout(() => {
      el.focus();
      el.setSelectionRange(start + token.length, start + token.length);
    }, 0);
  };

  const updateField = (key: keyof ModelSettings, value: any) => {
    updateForm({ [key]: value });
  };

  const checkPrefTimerRef = useRef<NodeJS.Timeout | null>(null);

  const checkPreferencesWithText = useCallback(async (notes: string) => {
    if (!notes.trim()) return;
    setIsCheckingPreferences(true);
    try {
      const res = await fetch("/api/assistant/check-preferences", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ notes }),
      });
      const data = await res.json();
      setPreferencesAudit(data);
    } catch (err) {
      console.error("Failed to check preferences:", err);
    } finally {
      setIsCheckingPreferences(false);
    }
  }, []);

  // Debounced auto-check of user preferences with Supervisor
  useEffect(() => {
    if (!isLoadedRef.current) return;
    if (checkPrefTimerRef.current) clearTimeout(checkPrefTimerRef.current);
    checkPrefTimerRef.current = setTimeout(() => {
      checkPreferencesWithText(form.userPreferencesNotes || "");
    }, 1000);
    return () => {
      if (checkPrefTimerRef.current) clearTimeout(checkPrefTimerRef.current);
    };
  }, [form.userPreferencesNotes, checkPreferencesWithText]);

  const handleSynthesizeAssistant = async () => {
    setIsSynthesizing(true);
    setAssistantToast(null);
    try {
      const res = await fetch("/api/assistant/synthesize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ notes: form.userPreferencesNotes || "" }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.error || `HTTP ${res.status}`);
      }
      setSynthesisResult(data);
      if (data.masterDirective) {
        updateField("assistantMasterDirective", data.masterDirective);
      }
      setAssistantToast("✓ Master Directive synthesized & verified by Supervisor!");
    } catch (err) {
      setAssistantToast(`Error: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setIsSynthesizing(false);
    }
  };

  const handleInsertHintTag = (tagText: string) => {
    const current = form.userPreferencesNotes || "";
    const updated = current ? `${current.trim()}\n- ${tagText}` : `- ${tagText}`;
    updateField("userPreferencesNotes", updated);
  };

  const handleApplySuggestion = (snippet: string) => {
    const current = form.userPreferencesNotes || "";
    const updated = `${current.trim()}\n- ${snippet}`;
    updateField("userPreferencesNotes", updated);
  };

  /**
   * Category list handlers
   */
  const handleAddCategory = () => {
    const trimmed = newCategoryInput.trim().toLowerCase();
    if (trimmed && !form.categories.includes(trimmed)) {
      updateForm({ categories: [...form.categories, trimmed] });
      setNewCategoryInput("");
    }
  };

  const handleRemoveCategory = (cat: string) => {
    updateForm({ categories: form.categories.filter((c) => c !== cat) });
  };

  /**
   * Sentiment list handlers
   */
  const handleAddSentiment = () => {
    const trimmed = newSentimentInput.trim().toLowerCase();
    if (trimmed && !form.sentiments.includes(trimmed)) {
      updateForm({ sentiments: [...form.sentiments, trimmed] });
      setNewSentimentInput("");
    }
  };

  const handleRemoveSentiment = (sent: string) => {
    updateForm({ sentiments: form.sentiments.filter((s) => s !== sent) });
  };

  /**
   * Query metadata for loaded models from server
   */
  const handleRefreshMetadata = async () => {
    setIsQueryingMeta(true);
    try {
      const res = await fetch(
        `/api/settings/ai/metadata?url=${encodeURIComponent(form.llmBaseUrl)}`
      );
      const data = await res.json();
      if (data.models && Array.isArray(data.models)) {
        setAvailableModels(data.models);
      }
    } catch (err) {
      console.error("Failed to query model metadata:", err);
    } finally {
      setIsQueryingMeta(false);
    }
  };

  // Auto-probe models on page entry (Models & Server tab)
  useEffect(() => {
    if (activeSubTab === "models") {
      handleRefreshMetadata();
    }
  }, [activeSubTab, form.llmBaseUrl]);

  /**
   * Test a single model connection specifically (fast, analyst, or embedding)
   */
  const handleTestSingleModel = async (target: "fast" | "analyst" | "embedding") => {
    if (target === "fast") {
      setIsTestingFast(true);
      setFastTestResult(null);
    } else if (target === "analyst") {
      setIsTestingAnalyst(true);
      setAnalystTestResult(null);
    } else {
      setIsTestingEmbed(true);
      setEmbedTestResult(null);
    }

    try {
      const res = await fetch("/api/settings/ai/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          target,
          llmBaseUrl: form.llmBaseUrl,
          llmModel: form.llmModel,
          llmModelPreferences: getEffectivePreferences("thinking", form),
          preferLoadedModel: form.preferLoadedModel !== false,
          autoFallbackToAvailableModel: form.autoFallbackToAvailableModel !== false,
          llmApiKey: form.llmApiKey,
          useCommonServerForThinking: form.useCommonServerForThinking,
          thinkingBaseUrl: form.thinkingBaseUrl,
          thinkingApiKey: form.thinkingApiKey,
          useCommonServerForFast: form.useCommonServerForFast,
          scoutBaseUrl: form.scoutBaseUrl,
          scoutApiKey: form.scoutApiKey,
          scoutModel: form.scoutModel,
          scoutModelPreferences: getEffectivePreferences("fast", form),
          useCommonServerForEmbedding: form.useCommonServerForEmbedding,
          embeddingsBaseUrl: form.embeddingsBaseUrl,
          embeddingModel: form.embeddingModel,
          embeddingsApiKey: form.embeddingsApiKey,
          useCustomEmbeddingsEndpoint: form.useCustomEmbeddingsEndpoint,
        }),
      });
      const data = await res.json();
      if (target === "fast") {
        setFastTestResult(data.fast);
      } else if (target === "analyst") {
        setAnalystTestResult(data.analyst);
      } else {
        setEmbedTestResult(data.embedding);
      }
      if (data?.[target]?.ok) {
        window.dispatchEvent(new CustomEvent("valet:health-refresh"));
      }
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : String(err);
      if (target === "fast") setFastTestResult({ ok: false, error: errMsg });
      else if (target === "analyst") setAnalystTestResult({ ok: false, error: errMsg });
      else setEmbedTestResult({ ok: false, error: errMsg });
    } finally {
      if (target === "fast") setIsTestingFast(false);
      else if (target === "analyst") setIsTestingAnalyst(false);
      else setIsTestingEmbed(false);
    }
  };

  /**
   * Test all connections simultaneously
   */
  const handleTestConnection = async () => {
    setIsTesting(true);
    setIsTestingAll(true);
    setFastTestResult(null);
    setAnalystTestResult(null);
    setEmbedTestResult(null);
    setTestResult(null);
    try {
      const res = await fetch("/api/settings/ai/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          target: "all",
          llmBaseUrl: form.llmBaseUrl,
          llmModel: form.llmModel,
          llmModelPreferences: getEffectivePreferences("thinking", form),
          preferLoadedModel: form.preferLoadedModel !== false,
          autoFallbackToAvailableModel: form.autoFallbackToAvailableModel !== false,
          llmApiKey: form.llmApiKey,
          useCommonServerForThinking: form.useCommonServerForThinking,
          thinkingBaseUrl: form.thinkingBaseUrl,
          thinkingApiKey: form.thinkingApiKey,
          useCommonServerForFast: form.useCommonServerForFast,
          scoutBaseUrl: form.scoutBaseUrl,
          scoutApiKey: form.scoutApiKey,
          scoutModel: form.scoutModel,
          scoutModelPreferences: getEffectivePreferences("fast", form),
          useCommonServerForEmbedding: form.useCommonServerForEmbedding,
          embeddingsBaseUrl: form.embeddingsBaseUrl,
          embeddingModel: form.embeddingModel,
          embeddingsApiKey: form.embeddingsApiKey,
          useCustomEmbeddingsEndpoint: form.useCustomEmbeddingsEndpoint,
        }),
      });
      const data = await res.json();
      setFastTestResult(data.fast);
      setAnalystTestResult(data.analyst);
      setEmbedTestResult(data.embedding);

      const allOk = data.analyst?.ok && data.embedding?.ok && (data.fast?.ok || data.fast?.fallback);
      if (allOk) {
        setTestResult({
          success: true,
          message: "✓ All connections verified! Fast triage, Analyst LLM, and Embeddings responded successfully.",
          llmOk: true,
          embedOk: true,
        });
        window.dispatchEvent(new CustomEvent("valet:health-refresh"));
      } else {
        const errors = [];
        if (!data.analyst?.ok) errors.push(`Analyst: ${data.analyst?.error || "Offline"}`);
        if (!data.fast?.ok && !data.fast?.fallback) errors.push(`Fast: ${data.fast?.error || "Offline"}`);
        if (!data.embedding?.ok) errors.push(`Embedding: ${data.embedding?.error || "Offline"}`);
        setTestResult({
          success: false,
          message: `Connection issues: ${errors.join(" | ")}`,
          llmOk: data.analyst?.ok,
          embedOk: data.embedding?.ok,
        });
      }
    } catch (err) {
      setTestResult({
        success: false,
        message: `Failed to test connection: ${err instanceof Error ? err.message : String(err)}`,
      });
    } finally {
      setIsTesting(false);
      setIsTestingAll(false);
    }
  };

  /**
   * Manual Re-clustering Trigger for Story Clusterer Agent
   */
  const handleReclusterAll = async () => {
    setIsReclustering(true);
    setReclusterResult(null);
    try {
      const res = await fetch("/api/stories/cluster-all", { method: "POST" });
      const data = await res.json();
      if (data.stats) {
        setReclusterResult(data.stats);
      }
    } catch (err) {
      console.error("Failed to recluster content:", err);
    } finally {
      setIsReclustering(false);
    }
  };

  const ai = telemetry?.ai;
  const dbInfo = telemetry?.database;

  const loadedModelsCount = availableModels.filter((m) => m.status !== "downloaded").length;
  const downloadedModelsCount = availableModels.filter((m) => m.status === "downloaded").length;
  const resolvedThinking = resolveModelFromList("thinking", form, availableModels);
  const resolvedFast = resolveModelFromList("fast", form, availableModels);

  const updateRolePreferences = (
    role: "thinking" | "fast",
    nextList: string[],
    extra?: Partial<ModelSettings>
  ) => {
    const normalized = normalizePreferenceList(nextList);
    if (role === "thinking") {
      updateForm({
        ...extra,
        llmModelPreferences: normalized,
        llmModel: normalized[0] || form.llmModel,
      });
    } else {
      updateForm({
        ...extra,
        scoutModelPreferences: normalized,
        scoutModel: normalized[0] || "",
      });
    }
  };

  /**
   * Renders an ordered preference selector with priority reordering, custom ID entry, and live resolution status.
   */
  const renderPreferenceListField = ({
    role,
    inputId,
    labelHint,
    placeholder,
    useCommonServer,
    models,
    allowEmpty = false,
  }: {
    role: "thinking" | "fast";
    inputId: string;
    labelHint?: string;
    placeholder: string;
    useCommonServer: boolean;
    models: LoadedModelMetadata[];
    allowEmpty?: boolean;
  }) => {
    const prefs = getEffectivePreferences(role, form);
    const resolved = role === "thinking" ? resolvedThinking : resolvedFast;
    const unaddedModels = models.filter(
      (m) => !prefs.some((prefId) => matchesModelPreference(prefId, m))
    );
    const loadedUnadded = unaddedModels.filter((m) => m.status !== "downloaded");
    const downloadedUnadded = unaddedModels.filter((m) => m.status === "downloaded");
    const useManualAdd = !useCommonServer || manualModelInput[role] || unaddedModels.length === 0;
    const resolvedToneClass =
      resolved.source === "preference_loaded"
        ? "is-loaded"
        : resolved.source === "preference_downloaded"
          ? "is-downloaded"
          : resolved.source === "configured_direct"
            ? "is-direct"
            : "is-fallback";

    const addPreference = (candidate: string) => {
      const trimmed = candidate.trim();
      if (!trimmed) return;
      updateRolePreferences(role, [...prefs, trimmed]);
    };

    const handleMove = (index: number, delta: -1 | 1) => {
      const nextIdx = index + delta;
      if (nextIdx < 0 || nextIdx >= prefs.length) return;
      const copy = [...prefs];
      const [item] = copy.splice(index, 1);
      copy.splice(nextIdx, 0, item);
      updateRolePreferences(role, copy);
    };

    const handleRemove = (index: number) => {
      if (!allowEmpty && prefs.length <= 1) return;
      updateRolePreferences(
        role,
        prefs.filter((_, idx) => idx !== index)
      );
    };

    const handleCommitDraft = () => {
      const draft = customPrefDraft[role].trim();
      if (!draft) return;
      addPreference(draft);
      setCustomPrefDraft((prev) => ({ ...prev, [role]: "" }));
    };

    return (
      <div className="field-group model-select-field-group">
        <div className="model-label-row">
          <label htmlFor={inputId}>
            <span>Preferred Models (Priority Order)</span>
            {!allowEmpty && (
              <span className="required-mark" aria-hidden="true">
                *
              </span>
            )}
            {labelHint && <span className="muted"> {labelHint}</span>}
          </label>
          {useCommonServer && unaddedModels.length > 0 && (
            <button
              type="button"
              className="model-mode-toggle-btn"
              onClick={() =>
                setManualModelInput((prev) => ({ ...prev, [role]: !prev[role] }))
              }
            >
              {manualModelInput[role] ? "Choose from server" : "Enter custom ID"}
            </button>
          )}
        </div>

        <div className={`model-resolved-pill ${resolvedToneClass}`} role="status" aria-live="polite">
          <strong>Active now:</strong>
          <code>{resolved.displayName || resolved.modelId}</code>
          <span>— {resolved.reason}</span>
        </div>

        {prefs.length > 0 ? (
          <ol className="model-pref-list" aria-label={`${role} model preferences`}>
            {prefs.map((prefId, idx) => {
              const matched = models.find((m) => matchesModelPreference(prefId, m));
              const isDownloaded = matched?.status === "downloaded";
              const isResolvedItem =
                (resolved.source === "preference_loaded" ||
                  resolved.source === "preference_downloaded") &&
                resolved.preferenceIndex === idx;

              return (
                <li
                  key={`${prefId}-${idx}`}
                  className={`model-pref-item ${isResolvedItem ? "is-resolved" : ""}`}
                >
                  <div className="model-pref-main">
                    <span className="model-pref-rank">#{idx + 1}</span>
                    <div className="model-pref-label-stack">
                      <span className="model-pref-name">{matched?.displayName || prefId}</span>
                      {matched?.displayName && matched.displayName !== prefId && (
                        <span className="model-pref-id">{prefId}</span>
                      )}
                    </div>
                  </div>
                  <div className="model-pref-controls">
                    <span
                      className={`server-model-status-badge ${matched ? (isDownloaded ? "is-downloaded" : "is-loaded") : "is-downloaded"
                        }`}
                    >
                      {matched ? (isDownloaded ? "On disk" : "Loaded") : "Not found"}
                    </span>
                    <button
                      type="button"
                      className="model-pref-icon-btn"
                      disabled={idx === 0}
                      onClick={() => handleMove(idx, -1)}
                      aria-label={`Move ${matched?.displayName || prefId} up`}
                      title="Move priority up"
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      className="model-pref-icon-btn"
                      disabled={idx === prefs.length - 1}
                      onClick={() => handleMove(idx, 1)}
                      aria-label={`Move ${matched?.displayName || prefId} down`}
                      title="Move priority down"
                    >
                      ↓
                    </button>
                    <button
                      type="button"
                      className="model-pref-icon-btn"
                      disabled={!allowEmpty && prefs.length <= 1}
                      onClick={() => handleRemove(idx)}
                      aria-label={`Remove ${matched?.displayName || prefId}`}
                      title={
                        !allowEmpty && prefs.length <= 1
                          ? "At least one Thinking model is required"
                          : "Remove preference"
                      }
                    >
                      ×
                    </button>
                  </div>
                </li>
              );
            })}
          </ol>
        ) : (
          <p className="field-hint model-hint-accent" style={{ marginBottom: "10px" }}>
            Fast model preference list is empty — Scout will{" "}
            {form.autoFallbackToAvailableModel !== false
              ? `use ${resolved.displayName || resolved.modelId} (${resolved.reason}).`
              : `fall back to Thinking LLM (${resolvedThinking.displayName || resolvedThinking.modelId}).`}
          </p>
        )}

        <div className="model-pref-add-row">
          {useManualAdd ? (
            <>
              <input
                id={inputId}
                type="text"
                value={customPrefDraft[role]}
                onChange={(e) =>
                  setCustomPrefDraft((prev) => ({ ...prev, [role]: e.target.value }))
                }
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    handleCommitDraft();
                  }
                }}
                placeholder={placeholder}
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
              />
              <button
                type="button"
                className="secondary-btn"
                disabled={!customPrefDraft[role].trim()}
                onClick={handleCommitDraft}
              >
                + Add
              </button>
            </>
          ) : (
            <select
              id={inputId}
              value=""
              onChange={(e) => {
                if (e.target.value) {
                  addPreference(e.target.value);
                }
              }}
            >
              <option value="">+ Add preferred model…</option>
              {loadedUnadded.length > 0 && (
                <optgroup label="Loaded on Server">
                  {loadedUnadded.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.displayName || m.id}
                      {m.contextLength ? ` (${(m.contextLength / 1024).toFixed(0)}k context)` : ""}
                    </option>
                  ))}
                </optgroup>
              )}
              {downloadedUnadded.length > 0 && (
                <optgroup label="Downloaded in LM Studio (loads on demand)">
                  {downloadedUnadded.map((m) => {
                    const metaParts = [m.paramsString, m.quantization].filter(Boolean);
                    const metaSuffix = metaParts.length > 0 ? ` (${metaParts.join(" · ")})` : "";
                    return (
                      <option key={m.id} value={m.id}>
                        {m.displayName || m.id}
                        {metaSuffix}
                      </option>
                    );
                  })}
                </optgroup>
              )}
            </select>
          )}
        </div>

        {!useCommonServer && (
          <p className="field-hint">
            Using a custom server endpoint — enter the exact model IDs expected by that server.
          </p>
        )}
      </div>
    );
  };

  /**
   * Renders a pinned single-model selector or custom-ID input (used for Embedding Model).
   */
  const renderModelField = ({
    role,
    inputId,
    name,
    value,
    onChange,
    required = false,
    placeholder,
    allowEmpty = false,
    labelHint,
    useCommonServer,
    models,
    extraHint,
  }: {
    role: "thinking" | "fast" | "embedding";
    inputId: string;
    name: string;
    value: string;
    onChange: (val: string) => void;
    required?: boolean;
    placeholder: string;
    allowEmpty?: boolean;
    labelHint?: string;
    useCommonServer: boolean;
    models: LoadedModelMetadata[];
    extraHint?: React.ReactNode;
  }) => {
    const loadedModels = models.filter((m) => m.status !== "downloaded");
    const downloadedModels = models.filter((m) => m.status === "downloaded");
    const isManual = !useCommonServer || manualModelInput[role] || models.length === 0;
    const matchedModel = value ? models.find((m) => m.id === value) : undefined;
    const isUnrecognizedSavedValue = Boolean(value) && !matchedModel;
    const isSelectedDownloaded = matchedModel?.status === "downloaded";
    const hintId = `${inputId}-hint`;
    const hasPrimaryHint =
      !useCommonServer ||
      isSelectedDownloaded ||
      (isUnrecognizedSavedValue && !isManual) ||
      Boolean(extraHint);

    return (
      <div className="field-group model-select-field-group">
        <div className="model-label-row">
          <label htmlFor={inputId}>
            <span>Model</span>
            {required && (
              <span className="required-mark" aria-hidden="true">
                *
              </span>
            )}
            {labelHint && <span className="muted"> {labelHint}</span>}
          </label>
          {useCommonServer && models.length > 0 && (
            <button
              type="button"
              className="model-mode-toggle-btn"
              onClick={() =>
                setManualModelInput((prev) => ({ ...prev, [role]: !prev[role] }))
              }
            >
              {manualModelInput[role] ? "Choose from list" : "Enter custom ID"}
            </button>
          )}
        </div>

        {isManual ? (
          <input
            id={inputId}
            name={name}
            type="text"
            required={required}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder={placeholder}
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            aria-describedby={hasPrimaryHint ? hintId : undefined}
          />
        ) : (
          <select
            id={inputId}
            name={name}
            required={required}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            aria-describedby={hasPrimaryHint ? hintId : undefined}
          >
            {allowEmpty && <option value="">(Empty - Fall back to Thinking LLM)</option>}
            {isUnrecognizedSavedValue && (
              <option value={value}>{value} (Current — not detected on server)</option>
            )}
            {loadedModels.length > 0 && (
              <optgroup label="Loaded on Server">
                {loadedModels.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.displayName || m.id}
                    {m.contextLength ? ` (${(m.contextLength / 1024).toFixed(0)}k context)` : ""}
                  </option>
                ))}
              </optgroup>
            )}
            {downloadedModels.length > 0 && (
              <optgroup label="Downloaded in LM Studio (loads on demand)">
                {downloadedModels.map((m) => {
                  const metaParts = [m.paramsString, m.quantization].filter(Boolean);
                  const metaSuffix = metaParts.length > 0 ? ` (${metaParts.join(" · ")})` : "";
                  return (
                    <option key={m.id} value={m.id}>
                      {m.displayName || m.id}
                      {metaSuffix}
                    </option>
                  );
                })}
              </optgroup>
            )}
          </select>
        )}

        {hasPrimaryHint && (
          <div id={hintId}>
            {!useCommonServer && (
              <p className="field-hint">
                Using a custom server endpoint — enter the exact model ID expected by that server.
              </p>
            )}
            {useCommonServer && isSelectedDownloaded && (
              <p className="field-hint model-hint-accent">
                Downloaded in LM Studio — loads automatically on first request, or click Test to warm it up now.
              </p>
            )}
            {useCommonServer && isUnrecognizedSavedValue && !isManual && (
              <p className="field-hint">
                Saved model ID was not found on the server. Click Refresh Models or choose another model.
              </p>
            )}
            {extraHint}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="ai-section-container">
      {/* ====================================================================
          PAGE: UNIFIED MODELS & SERVER (Common Server Bar + Subtabs + Roles + Inventory)
          ==================================================================== */}
      {activeSubTab === "models" && (() => {
        const modelSubTabs: Array<{ id: ModelsSubTabId; icon: string; label: string }> = [
          { id: "all", icon: "📑", label: "All Roles" },
          { id: "thinking", icon: "🧠", label: "Thinking LLM" },
          { id: "fast", icon: "⚡", label: "Fast LLM" },
          { id: "embedding", icon: "📐", label: "Embedding" },
          { id: "inventory", icon: "🖥️", label: `Available Models (${availableModels.length})` },
        ];
        const showServerFields = isServerConfigOpen || !form.llmBaseUrl.trim();
        const llmCandidates = availableModels.filter((m) => m.type !== "embedding");
        const activeThinkingPricingModel = resolvedThinking.modelId || form.llmModel;
        const activeFastPricingModel =
          resolvedFast.source !== "thinking_fallback" ? resolvedFast.modelId : "";

        const handleModelTabKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
          const currentIndex = modelSubTabs.findIndex((t) => t.id === activeModelTab);
          if (currentIndex === -1) return;
          let nextIndex: number | null = null;
          if (e.key === "ArrowRight") {
            nextIndex = (currentIndex + 1) % modelSubTabs.length;
          } else if (e.key === "ArrowLeft") {
            nextIndex = (currentIndex - 1 + modelSubTabs.length) % modelSubTabs.length;
          } else if (e.key === "Home") {
            nextIndex = 0;
          } else if (e.key === "End") {
            nextIndex = modelSubTabs.length - 1;
          }
          if (nextIndex === null) return;
          e.preventDefault();
          const nextTab = modelSubTabs[nextIndex];
          setActiveModelTab(nextTab.id);
          const btn = modelTabRefs.current[nextIndex];
          if (btn) {
            btn.focus();
            btn.scrollIntoView({ block: "nearest", inline: "nearest" });
          }
        };

        return (
          <>
            <ContextualStatusBanner
              tab="ai-models"
              telemetry={telemetry}
              onNavigateToTab={onNavigateToSettingsTab}
            />

            {/* Compact Common Server Connection Strip */}
            <section className="admin-card common-server-strip" aria-label="Common server connection">
              <div className="common-server-bar-header">
                <div className="common-server-summary">
                  <span
                    className={`common-server-status-dot ${ai?.online ? "online" : "offline"}`}
                    title={ai?.online ? "Inference server online" : "Inference server offline"}
                  />
                  <span className="common-server-title">Common Server</span>
                  <code className="common-server-url-chip">
                    {form.llmBaseUrl || "Not configured"}
                  </code>
                </div>

                <div className="models-toolbar-actions">
                  <span
                    role="status"
                    aria-live="polite"
                    className={`models-save-pill is-${saveStatus}`}
                  >
                    {saveStatus === "saving"
                      ? "Saving…"
                      : saveStatus === "unsaved"
                        ? "Unsaved changes"
                        : "✓ Saved"}
                  </span>
                  <span className="models-count-pill">
                    {downloadedModelsCount > 0
                      ? `${loadedModelsCount} loaded · ${downloadedModelsCount} on disk`
                      : loadedModelsCount > 0
                        ? `${loadedModelsCount} loaded`
                        : "0 detected"}
                  </span>
                  <button
                    type="button"
                    className="secondary-btn models-refresh-btn"
                    onClick={handleTestConnection}
                    disabled={isTestingAll || isTesting}
                    title="Test Thinking, Fast, and Embedding connections"
                  >
                    {isTestingAll ? (
                      <>
                        <span className="spinner-icon" aria-hidden="true">
                          ⟳
                        </span>
                        <span>Testing…</span>
                      </>
                    ) : (
                      <>
                        <span aria-hidden="true">🔌</span>
                        <span>Test All</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    className="secondary-btn models-refresh-btn"
                    onClick={handleRefreshMetadata}
                    disabled={isQueryingMeta}
                    title="Rescan server and LM Studio downloads for models"
                  >
                    {isQueryingMeta ? (
                      <>
                        <span className="spinner-icon" aria-hidden="true">
                          ⟳
                        </span>
                        <span>Scanning…</span>
                      </>
                    ) : (
                      <>
                        <span aria-hidden="true">↺</span>
                        <span>Refresh Models</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    className="secondary-btn models-refresh-btn"
                    aria-expanded={showServerFields}
                    aria-controls="common-server-config-panel"
                    onClick={() => setIsServerConfigOpen((prev) => !prev)}
                  >
                    {showServerFields ? "Hide Server ▴" : "Edit Server ▾"}
                  </button>
                </div>
              </div>

              <div className="common-server-policy-row">
                <label className="common-server-policy-toggle">
                  <input
                    type="checkbox"
                    checked={form.preferLoadedModel !== false}
                    onChange={(e) => updateForm({ preferLoadedModel: e.target.checked })}
                  />
                  <span>Prefer already-loaded model from list</span>
                </label>
                <label className="common-server-policy-toggle">
                  <input
                    type="checkbox"
                    checked={form.autoFallbackToAvailableModel !== false}
                    onChange={(e) =>
                      updateForm({ autoFallbackToAvailableModel: e.target.checked })
                    }
                  />
                  <span>Auto-fallback to available LLM if none found</span>
                </label>
              </div>

              {showServerFields && (
                <div id="common-server-config-panel" className="common-server-config-body">
                  <div className="settings-grid">
                    <div className="field-group">
                      <label htmlFor="llm-base-url">
                        <span>Common Server Base URL (OpenAI-compatible)</span>
                        <span className="required-mark" aria-hidden="true">
                          *
                        </span>
                      </label>
                      <input
                        id="llm-base-url"
                        name="llmBaseUrl"
                        type="url"
                        required
                        value={form.llmBaseUrl}
                        onChange={(e) => updateForm({ llmBaseUrl: e.target.value })}
                        placeholder="http://localhost:1234/v1"
                        autoCorrect="off"
                        autoCapitalize="none"
                        spellCheck={false}
                      />
                    </div>

                    <div className="field-group">
                      <label htmlFor="llm-api-key">
                        <span>API Key</span>
                        <span className="muted"> (Default: lm-studio)</span>
                      </label>
                      <input
                        id="llm-api-key"
                        name="llmApiKey"
                        type="password"
                        value={form.llmApiKey}
                        onChange={(e) => updateForm({ llmApiKey: e.target.value })}
                        placeholder="lm-studio"
                      />
                    </div>
                  </div>
                </div>
              )}

              {testResult && (
                <div
                  className={
                    testResult.success ? "feedback-banner success" : "feedback-banner error"
                  }
                  role="alert"
                  style={{ marginTop: "0.75rem" }}
                >
                  <strong>{testResult.message}</strong>
                </div>
              )}
            </section>

            {/* Accessible Single-Row Subtabs Bar */}
            <div className="models-page-toolbar">
              <div
                className="model-subtabs-bar"
                role="tablist"
                aria-label="Model configuration views"
                onKeyDown={handleModelTabKeyDown}
              >
                {modelSubTabs.map((tab, idx) => {
                  const isSelected = activeModelTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      ref={(el) => {
                        modelTabRefs.current[idx] = el;
                      }}
                      type="button"
                      role="tab"
                      id={`model-tab-${tab.id}`}
                      aria-selected={isSelected}
                      tabIndex={isSelected ? 0 : -1}
                      className={`model-subtab-btn ${isSelected ? "active" : ""}`}
                      onClick={() => setActiveModelTab(tab.id)}
                    >
                      <span aria-hidden="true">{tab.icon}</span>
                      <span>{tab.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div role="tabpanel" aria-labelledby={`model-tab-${activeModelTab}`}>
              {activeModelTab === "inventory" ? (
                <ServerModelsTable
                  availableModels={availableModels}
                  form={form}
                  isQueryingMeta={isQueryingMeta}
                  onRefreshMetadata={handleRefreshMetadata}
                  hideHeaderRefresh={true}
                  onAssignThinking={(modelId) =>
                    updateRolePreferences(
                      "thinking",
                      [modelId, ...getEffectivePreferences("thinking", form)],
                      { useCommonServerForThinking: true }
                    )
                  }
              onAssignFast={(modelId) =>
                    updateRolePreferences(
              "fast",
              [modelId, ...getEffectivePreferences("fast", form)],
              {useCommonServerForFast: true }
              )
                  }
              onAssignEmbedding={(modelId) =>
                updateForm({
                  embeddingModel: modelId,
                  useCommonServerForEmbedding: true,
                  useCustomEmbeddingsEndpoint: false,
                })
              }
                />
              ) : (
              <form
                className="admin-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  triggerAutosave(form);
                }}
              >
                {/* Model 1: Thinking LLM */}
                {(activeModelTab === "all" || activeModelTab === "thinking") && (
                  <ModelEndpointCard
                    icon={<BotAvatar bot="reader" size="sm" />}
                    title="Thinking LLM"
                    description="Primary generative model for executive summarization, deep reading, entity extraction, story synthesis, and assistant distillation."
                    useCommonServer={form.useCommonServerForThinking !== false}
                    onToggleCommonServer={(checked) => updateForm({ useCommonServerForThinking: checked })}
                    isTesting={isTestingAnalyst}
                    testButtonTitle="Send test prompt to Thinking LLM"
                    onTest={() => handleTestSingleModel("analyst")}
                    testResult={analystTestResult}
                    testLabel="Thinking model"
                    assignedLabel="Assigned Bots:"
                      assignedItems={
                        getBotsUsingModel(
                          resolvedThinking.modelId,
                        resolvedThinking.displayName,
                        {
                        ...form,
                        llmModel: resolvedThinking.modelId,
                        scoutModel:
                          resolvedFast.source === "thinking_fallback"
                            ? ""
                            : resolvedFast.modelId,
                      }
                    ).map((b) => ({
                      key: b.id,
                      emoji: b.emoji,
                      name: b.name,
                      color: b.color,
                      title: `${b.name}: ${b.role}`,
                    }))}
                    baseUrlId="thinking-base-url"
                    baseUrlLabel="Thinking LLM Base URL"
                    baseUrlValue={form.thinkingBaseUrl || ""}
                    baseUrlPlaceholder={form.llmBaseUrl || "http://localhost:1234/v1"}
                    onBaseUrlChange={(val) => updateForm({ thinkingBaseUrl: val })}
                    apiKeyId="thinking-api-key"
                    apiKeyLabel="Thinking LLM API Key"
                    apiKeyValue={form.thinkingApiKey || ""}
                    apiKeyPlaceholder={form.llmApiKey || "lm-studio"}
                    onApiKeyChange={(val) => updateForm({ thinkingApiKey: val })}
                      modelField={
                        renderPreferenceListField({
                          role: "thinking",
                          inputId: "llm-model",
                        placeholder: "mlabonne_qwen3-14b-abliterated",
                        useCommonServer: form.useCommonServerForThinking !== false,
                        models: llmCandidates,
                      })}
                    pricingConfig={{
                      currencySymbol: pricingSettings?.currencySymbol || "$",
                      mode: "llm",
                      inputValue:
                        pricingSettings?.perModelRates?.[activeThinkingPricingModel]?.inputPricePerMillion ??
                        pricingSettings?.llmInputPricePerMillion ??
                        0,
                      outputValue:
                        pricingSettings?.perModelRates?.[activeThinkingPricingModel]?.outputPricePerMillion ??
                        pricingSettings?.llmOutputPricePerMillion ??
                        0,
                      onInputChange: (val) =>
                        handleUpdateModelPricing(
                          activeThinkingPricingModel,
                          val,
                          pricingSettings?.perModelRates?.[activeThinkingPricingModel]
                            ?.outputPricePerMillion ??
                          pricingSettings?.llmOutputPricePerMillion ??
                          0
                        ),
                      onOutputChange: (val) =>
                        handleUpdateModelPricing(
                          activeThinkingPricingModel,
                          pricingSettings?.perModelRates?.[activeThinkingPricingModel]
                            ?.inputPricePerMillion ??
                          pricingSettings?.llmInputPricePerMillion ??
                          0,
                          val
                        ),
                    }}
                  />
                )}

                {/* Model 2: Fast LLM (formerly Fast Triage Model / Scout) */}
                {(activeModelTab === "all" || activeModelTab === "fast") && (
                  <ModelEndpointCard
                    icon={<BotAvatar bot="scout" size="sm" />}
                    title="Fast LLM (Scout Gatekeeper)"
                    description="Ultra-fast decision model evaluating raw feeds in under 2 seconds. Discards routine sports, propaganda, and gossip before burning expensive deep reading compute."
                    useCommonServer={form.useCommonServerForFast !== false}
                    onToggleCommonServer={(checked) => updateForm({ useCommonServerForFast: checked })}
                    isTesting={isTestingFast}
                    testDisabled={
                      getEffectivePreferences("fast", form).length === 0 &&
                      form.autoFallbackToAvailableModel === false
                    }
                    testButtonTitle={
                        getEffectivePreferences("fast", form).length === 0 &&
                  form.autoFallbackToAvailableModel === false
                  ? "Fast model list is empty. Add a model or enable auto-fallback."
                  : "Send test classification ping to active Fast LLM"
                }
                onTest={() => handleTestSingleModel("fast")}
                testResult={fastTestResult}
                testLabel="Fast model"
                assignedLabel="Assigned Bots:"
                assignedItems={[
                  {
                    key: "scout",
                    emoji: "🎯",
                    name: "Scout",
                    color: "var(--color-agent-scout)",
                    title: "Scout: Fast Feed Gatekeeper & Triage",
                  },
                ]}
                baseUrlId="fast-base-url"
                baseUrlLabel="Fast LLM Base URL"
                baseUrlValue={form.scoutBaseUrl || ""}
                baseUrlPlaceholder={form.llmBaseUrl || "http://localhost:1234/v1"}
                onBaseUrlChange={(val) => updateForm({ scoutBaseUrl: val })}
                apiKeyId="fast-api-key"
                apiKeyLabel="Fast LLM API Key"
                apiKeyValue={form.scoutApiKey || ""}
                apiKeyPlaceholder={form.llmApiKey || "lm-studio"}
                onApiKeyChange={(val) => updateForm({ scoutApiKey: val })}
                modelField={
                  <>
                          {
                        renderPreferenceListField({
                          role: "fast",
                          inputId: "scout-model-select",
                        labelHint: "(Optional — empty falls back automatically)",
                        placeholder: "e.g. qwen3-4b or leave empty",
                        useCommonServer: form.useCommonServerForFast !== false,
                        models: llmCandidates,
                        allowEmpty: true,
                      })}

                    <div className="field-group model-select-field-group">
                      <label htmlFor="scout-min-score">
                        <span>
                          Minimum Keep Threshold: <strong>{form.scoutMinScore ?? 35} / 100</strong>
                        </span>
                      </label>
                      <input
                        id="scout-min-score"
                        name="scoutMinScore"
                        type="range"
                        min="0"
                        max="100"
                        step="5"
                        className="model-range-input"
                        value={form.scoutMinScore ?? 35}
                        onChange={(e) => updateForm({ scoutMinScore: parseInt(e.target.value, 10) })}
                      />
                    </div>
                  </>
                }
                pricingConfig={
                        activeFastPricingModel
                ? {
                  currencySymbol: pricingSettings?.currencySymbol || "$",
                mode: "llm",
                inputValue:
                pricingSettings?.perModelRates?.[activeFastPricingModel]?.inputPricePerMillion ??
                pricingSettings?.llmInputPricePerMillion ??
                0,
                outputValue:
                pricingSettings?.perModelRates?.[activeFastPricingModel]?.outputPricePerMillion ??
                pricingSettings?.llmOutputPricePerMillion ??
                0,
                              onInputChange: (val) =>
                handleUpdateModelPricing(
                activeFastPricingModel,
                val,
                pricingSettings?.perModelRates?.[activeFastPricingModel]
                ?.outputPricePerMillion ??
                pricingSettings?.llmOutputPricePerMillion ??
                0
                ),
                              onOutputChange: (val) =>
                handleUpdateModelPricing(
                activeFastPricingModel,
                pricingSettings?.perModelRates?.[activeFastPricingModel]
                ?.inputPricePerMillion ??
                pricingSettings?.llmInputPricePerMillion ??
                0,
                val
                ),
                            }
                : undefined
                      }
                    />
                  )}

                {/* Model 3: Embedding Model (Vector Knowledge Engine) */}
                {(activeModelTab === "all" || activeModelTab === "embedding") && (
                  <ModelEndpointCard
                    icon={<span className="model-card-emoji-icon">📐</span>}
                    title="Embedding Model"
                    description="Dense vector model for semantic similarity, sqlite-vec indexing, deduplication, and RAG context retrieval."
                    useCommonServer={form.useCommonServerForEmbedding !== false}
                    onToggleCommonServer={(checked) =>
                      updateForm({
                        useCommonServerForEmbedding: checked,
                        useCustomEmbeddingsEndpoint: !checked,
                      })
                    }
                    isTesting={isTestingEmbed}
                    testButtonTitle="Send test embedding ping"
                    onTest={() => handleTestSingleModel("embedding")}
                    testResult={embedTestResult}
                    testLabel="Embedding"
                    assignedLabel="Assigned Subsystems:"
                    assignedItems={[
                      {
                        key: "tools",
                        emoji: "📐",
                        name: "Tools / Vector RAG",
                        color: "var(--color-agent-organiser)",
                        title: "Tools & Vector RAG: Semantic Vector Search, Deduplication & RAG Retrieval",
                      },
                    ]}
                    customServerTone="emerald"
                    baseUrlId="embeddings-base-url"
                    baseUrlLabel="Embeddings Base URL"
                    baseUrlValue={form.embeddingsBaseUrl || ""}
                    baseUrlPlaceholder={form.llmBaseUrl || "http://localhost:1234/v1"}
                    onBaseUrlChange={(val) => updateForm({ embeddingsBaseUrl: val })}
                    apiKeyId="embeddings-api-key"
                    apiKeyLabel="Embeddings API Key"
                    apiKeyValue={form.embeddingsApiKey || ""}
                    apiKeyPlaceholder={form.llmApiKey || "lm-studio"}
                    onApiKeyChange={(val) => updateForm({ embeddingsApiKey: val })}
                    modelField={renderModelField({
                      role: "embedding",
                      inputId: "embedding-model",
                      name: "embeddingModel",
                      value: form.embeddingModel,
                      onChange: (val) => updateForm({ embeddingModel: val }),
                      required: true,
                      placeholder: "text-embedding-bge-m3",
                      useCommonServer: form.useCommonServerForEmbedding !== false,
                      models: availableModels.filter((m) => m.type === "embedding"),
                      extraHint: (
                        <p className="field-hint">
                          Pinned to one model so all stored vectors share a compatible embedding space.
                        </p>
                      ),
                    })}
                    pricingConfig={{
                      currencySymbol: pricingSettings?.currencySymbol || "$",
                      mode: "embedding",
                      inputValue:
                        pricingSettings?.perModelRates?.[form.embeddingModel]?.inputPricePerMillion ??
                        pricingSettings?.embeddingPricePerMillion ??
                        0,
                      onInputChange: (val) => handleUpdateModelPricing(form.embeddingModel, val, 0),
                    }}
                  />
                )}
              </form>
              )}
            </div>
          </>
        );
      })()}

      {/* ====================================================================
          PAGE: USAGE & TOKEN CONSUMPTION
          ==================================================================== */}
      {activeSubTab === "usage" && (
        <div className="admin-card usage-standalone-card">
          <TokenCostView isEmbedded={true} />
        </div>
      )}

      {activeSubTab === "about-me" && (
        <AboutMeTab
          assistantToast={assistantToast}
          setAssistantToast={setAssistantToast}
          isCheckingPreferences={isCheckingPreferences}
          preferencesAudit={preferencesAudit}
          preferencesTextareaRef={preferencesTextareaRef}
          userPreferencesNotes={form.userPreferencesNotes || ""}
          updateField={updateField}
          handleApplySuggestion={handleApplySuggestion}
          isSynthesizing={isSynthesizing}
          handleSynthesizeAssistant={handleSynthesizeAssistant}
          assistantMasterDirective={form.assistantMasterDirective || ""}
        />
      )}

      {activeSubTab === "agent-scout" && (
        <ScoutAgentTab
          form={form}
          updateField={updateField}
          renderBotTimingRow={renderBotTimingRow as any}
          onNavigateToLibrary={onNavigateToLibrary}
          onChangeSubTab={onChangeSubTab}
          canUndo={canUndo}
          canRedo={canRedo}
          handleUndo={handleUndo}
          handleRedo={handleRedo}
        />
      )}

      {activeSubTab === "agent-analyst" && (
        <ReaderAgentTab
          form={form}
          updateForm={updateForm}
          renderBotTimingRow={renderBotTimingRow as any}
          onNavigateToLibrary={onNavigateToLibrary}
          onChangeSubTab={onChangeSubTab}
          canUndo={canUndo}
          canRedo={canRedo}
          handleUndo={handleUndo}
          handleRedo={handleRedo}
        />
      )}

      {activeSubTab === "agent-clusterer" && (
        <OrganiserAgentTab
          form={form}
          updateForm={updateForm}
          renderBotTimingRow={renderBotTimingRow as any}
          onNavigateToLibrary={onNavigateToLibrary}
          reclusterResult={reclusterResult}
          canUndo={canUndo}
          canRedo={canRedo}
          handleUndo={handleUndo}
          handleRedo={handleRedo}
        />
      )}

      {activeSubTab === "agent-curator" && (
        <CuratorAgentTab
          form={form}
          updateForm={updateForm}
          renderBotTimingRow={renderBotTimingRow as any}
          onNavigateToLibrary={onNavigateToLibrary}
          curatorData={curatorData}
          handleCuratorRun={handleCuratorRun}
          isCurating={isCurating}
          curatorMessage={curatorMessage}
          canUndo={canUndo}
          canRedo={canRedo}
          handleUndo={handleUndo}
          handleRedo={handleRedo}
        />
      )}

      {activeSubTab === "agent-assistant" && (
        <AssistantAgentTab
          form={form}
          updateField={updateField}
          handleSynthesizeAssistant={handleSynthesizeAssistant}
          isSynthesizing={isSynthesizing}
          assistantToast={assistantToast}
          setAssistantToast={setAssistantToast}
          synthesisResult={synthesisResult}
          onChangeSubTab={onChangeSubTab}
          onNavigateToLibrary={onNavigateToLibrary}
          canUndo={canUndo}
          canRedo={canRedo}
          handleUndo={handleUndo}
          handleRedo={handleRedo}
        />
      )}

      {activeSubTab === "agent-auditor" && (
        <SupervisorAgentTab
          onNavigateToLibrary={onNavigateToLibrary}
          form={form}
          updateForm={updateForm}
          auditorPromptRef={auditorPromptRef}
          canUndo={canUndo}
          canRedo={canRedo}
          handleUndo={handleUndo}
          handleRedo={handleRedo}
          sandboxPreset={sandboxPreset}
          setSandboxPreset={setSandboxPreset}
          sandboxPrompt={sandboxPrompt}
          updateSandboxPrompt={updateSandboxPrompt}
          sandboxHistoryIndex={sandboxHistoryIndex}
          sandboxHistory={sandboxHistory}
          handleSandboxUndo={handleSandboxUndo}
          handleSandboxRedo={handleSandboxRedo}
        />
      )}

      {/* ====================================================================
          PAGE: TELEMETRY & ACTIVITY
          ==================================================================== */}
      {activeSubTab === "status" && (
        <>
          <ContextualStatusBanner
            tab="ai-status"
            telemetry={telemetry}
            onNavigateToTab={onNavigateToSettingsTab}
          />
          <div className="admin-grid-cards">
          <div className="admin-card">
            <h4>LM Studio Connection</h4>
            <div className="status-row">
              <span className={ai?.online ? "status-dot online" : "status-dot offline"} />
              <strong>{ai?.online ? "LM Studio Online" : "LM Studio Disconnected"}</strong>
            </div>
            <p className="muted">
              Endpoint: <code>{ai?.url || CONFIG.LM_STUDIO.DEFAULT_BASE_URL}</code>
            </p>
            <button type="button" className="small-btn" onClick={onRefreshTelemetry}>
              Refresh Status
            </button>
          </div>

          <div className="admin-card">
            <h4>Embedding Retrieval Model</h4>
            <div className="status-row">
              <span
                className={
                  ai?.hasEmbeddingLoaded ? "status-dot online" : "status-dot warning"
                }
              />
              <strong>{ai?.expectedEmbeddingModel || CONFIG.LM_STUDIO.MODELS.EMBEDDING}</strong>
            </div>
            <p className="muted">
              {ai?.hasEmbeddingLoaded ? "✓ Model loaded in LM Studio" : "⚠️ Model not loaded"}
            </p>
            <p className="muted">Dimensions: 1024-dim dense float32</p>
          </div>

          <div className="admin-card">
            <h4>Generative LLM Model</h4>
            <div className="status-row">
              <span className={ai?.hasLlmLoaded ? "status-dot online" : "status-dot warning"} />
              <strong>{ai?.expectedLlmModel || CONFIG.LM_STUDIO.MODELS.LLM}</strong>
            </div>
            <p className="muted">
              {ai?.hasLlmLoaded ? "✓ Model loaded in LM Studio" : "⚠️ Model not loaded"}
            </p>
            <p className="muted">Structured output: Zod JSON Schema</p>
          </div>

          <div className="admin-card">
            <h4>SQLite-Vec Vector Index</h4>
            <div className="metric-large">{dbInfo?.vectorsCount ?? 0}</div>
            <p className="muted">Embeddings currently indexed in SQLite-vec</p>
          </div>
          </div>
        </>
      )}

      {/* ====================================================================
          PAGE: RAG & KNOWLEDGE ARCHITECTURE
          ==================================================================== */}
      {activeSubTab === "rag" && (
        <>
          <ContextualStatusBanner
            tab="ai-rag"
            telemetry={telemetry}
            onNavigateToTab={onNavigateToSettingsTab}
          />
          <div className="admin-card">
            <h4>Retrieval-Augmented Generation (RAG) Architecture</h4>
            <p className="muted">
              Decoupled Token Space Bridge: The embedding model and LLM operate in completely separate mathematical representations; Valet bridges them by matching vectors in <code>sqlite-vec</code> and resolving them to human-readable plain text in the prompt.
            </p>

            <table className="admin-table">
              <tbody>
                <tr>
                  <th>RAG Top-K Nearest Neighbors</th>
                  <td><code>{CONFIG.AGENT.RAG_TOP_K}</code> documents</td>
                </tr>
                <tr>
                  <th>Historical Snippet Context Window</th>
                  <td><code>{CONFIG.AGENT.MAX_CONTEXT_SNIPPET_LENGTH}</code> characters per match</td>
                </tr>
                <tr>
                  <th>Vector Dimension</th>
                  <td><code>{CONFIG.DATABASE.EMBEDDING_DIMENSIONS}</code> (float32)</td>
                </tr>
                <tr>
                  <th>Agent Polling Cadence</th>
                  <td>Every <code>{CONFIG.AGENT.POLL_INTERVAL_MS / 1000}s</code></td>
                </tr>
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
