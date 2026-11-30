import type {
  EngineHealthLevel,
  EngineWarning,
  SystemEngineHealthResponse,
} from "../../utils/engineHealth";
import type { SettingsTab } from "./settingsNavigation";

export type BadgeSeverity = "warning" | "error";
export type StatusSeverity = "healthy" | "paused" | "warning" | "error";

export interface SystemHealthSummary {
  isPaused: boolean;
  overall: {
    severity: StatusSeverity;
    label: string;
    tooltip: string;
  };
  tabStatus: Partial<Record<SettingsTab, BadgeSeverity>>;
  groupStatus: {
    curation?: BadgeSeverity;
    library?: BadgeSeverity;
    thinking?: BadgeSeverity;
  };
}

function escalateSeverity(
  current: BadgeSeverity | undefined,
  incoming: BadgeSeverity | undefined
): BadgeSeverity | undefined {
  if (!incoming) return current;
  if (current === "error" || incoming === "error") return "error";
  return "warning";
}

function levelToSeverity(level?: EngineHealthLevel): BadgeSeverity | undefined {
  if (level === "down" || level === "failing") return "error";
  if (level === "degraded") return "warning";
  return undefined;
}

function isConnectionErrorWarning(w: EngineWarning): boolean {
  return w.engine === "ai" || /connect|api|lm studio|base url|model|server/i.test(w.detail);
}

/**
 * Resolves the Settings tab best suited to fix an engine warning.
 */
export function resolveWarningTarget(w: EngineWarning): { tab: SettingsTab; label: string } {
  if (isConnectionErrorWarning(w)) {
    return { tab: "ai-models", label: "Open Models & Server →" };
  }
  if (w.engine === "agent") {
    return { tab: "ai-status", label: "Open Activity →" };
  }
  if (w.engine === "gatherer") {
    return { tab: "gatherer", label: "Open Sources →" };
  }
  return { tab: "ai-models", label: "Open Models & Server →" };
}

/**
 * Resolves the Settings tab for an engine row click.
 */
export function resolveEngineTarget(engineName: string): SettingsTab {
  if (engineName === "gatherer") return "gatherer";
  if (engineName === "ai-server") return "ai-models";
  return "ai-status";
}

/**
 * Computes overall health severity, per-tab severities, and sidebar group severities.
 */
export function deriveSystemHealthSummary(
  health: SystemEngineHealthResponse | null,
  isPaused: boolean,
  telemetry?: { ai?: { online?: boolean; hasLlmLoaded?: boolean; hasEmbeddingLoaded?: boolean } } | null
): SystemHealthSummary {
  const tabStatus: Partial<Record<SettingsTab, BadgeSeverity>> = {};
  const effectivePaused = Boolean(isPaused || health?.isPaused);

  if (health) {
    const agentProc = health.processes.find((p) => p.name === "agent");
    const gathererProc = health.processes.find((p) => p.name === "gatherer");
    const uiProc = health.processes.find((p) => p.name === "ui");

    // Sources (Gatherer)
    tabStatus.gatherer = escalateSeverity(
      tabStatus.gatherer,
      levelToSeverity(gathererProc?.health)
    );

    // Queue & Activity (Agents)
    const agentSeverity = levelToSeverity(agentProc?.health);
    if (agentSeverity) {
      tabStatus["ai-status"] = escalateSeverity(tabStatus["ai-status"], agentSeverity);
      tabStatus.queue = escalateSeverity(tabStatus.queue, agentSeverity);
    }

    // Models & Server (AI server offline + connection-related agent warnings)
    if (!effectivePaused && health.aiServer && !health.aiServer.online) {
      tabStatus["ai-models"] = escalateSeverity(tabStatus["ai-models"], "error");
    }
    for (const w of health.warnings || []) {
      const sev: BadgeSeverity = w.severity === "error" ? "error" : "warning";
      if (isConnectionErrorWarning(w)) {
        tabStatus["ai-models"] = escalateSeverity(tabStatus["ai-models"], sev);
      }
      if (w.engine === "gatherer") {
        tabStatus.gatherer = escalateSeverity(tabStatus.gatherer, sev);
      }
      if (w.engine === "agent") {
        tabStatus["ai-status"] = escalateSeverity(tabStatus["ai-status"], sev);
        tabStatus.queue = escalateSeverity(tabStatus.queue, sev);
      }
    }

    // Telemetry model-loaded hints when server is online
    if (!effectivePaused && telemetry?.ai?.online) {
      if (telemetry.ai.hasLlmLoaded === false || telemetry.ai.hasEmbeddingLoaded === false) {
        tabStatus["ai-models"] = escalateSeverity(tabStatus["ai-models"], "warning");
      }
    }

    if (effectivePaused) {
      tabStatus.queue = escalateSeverity(tabStatus.queue, "warning");
      tabStatus["ai-models"] = escalateSeverity(tabStatus["ai-models"], "warning");
      tabStatus["ai-rag"] = escalateSeverity(tabStatus["ai-rag"], "warning");
    }

    // Status root tab receives worst issue (or warning if UI server failing/paused)
    let statusSev: BadgeSeverity | undefined = levelToSeverity(uiProc?.health);
    for (const sev of Object.values(tabStatus)) {
      statusSev = escalateSeverity(statusSev, sev);
    }
    if (effectivePaused && !statusSev) {
      statusSev = "warning";
    }
    if (statusSev) {
      tabStatus.status = statusSev;
    }
  } else {
    if (!effectivePaused && telemetry?.ai && telemetry.ai.online === false) {
      tabStatus["ai-models"] = "error";
      tabStatus.status = "error";
    } else if (
      !effectivePaused &&
      telemetry?.ai?.online &&
      (telemetry.ai.hasLlmLoaded === false || telemetry.ai.hasEmbeddingLoaded === false)
    ) {
      tabStatus["ai-models"] = "warning";
      tabStatus.status = "warning";
    } else if (effectivePaused) {
      tabStatus.queue = "warning";
      tabStatus["ai-models"] = "warning";
      tabStatus["ai-rag"] = "warning";
      tabStatus.status = "warning";
    }
  }

  const groupStatus: SystemHealthSummary["groupStatus"] = {
    curation: escalateSeverity(undefined, tabStatus.gatherer),
    library: escalateSeverity(undefined, tabStatus.queue),
    thinking: escalateSeverity(
      escalateSeverity(tabStatus["ai-models"], tabStatus["ai-rag"]),
      tabStatus["ai-status"]
    ),
  };

  let overallSeverity: StatusSeverity = "healthy";
  if (tabStatus.status === "error") {
    overallSeverity = "error";
  } else if (tabStatus.status === "warning") {
    overallSeverity = effectivePaused && !health?.warnings?.length ? "paused" : "warning";
  } else if (effectivePaused) {
    overallSeverity = "paused";
  }

  const warnings = health?.warnings || [];
  let label = "Settings";
  let tooltip = "System healthy — Open Settings & Status";

  if (overallSeverity === "error") {
    label = warnings.find((w) => w.severity === "error")?.summary || "Engine error";
    tooltip = warnings.map((w) => `${w.summary}: ${w.detail}`).join("\n") || "System issue detected — Open Status";
  } else if (overallSeverity === "warning") {
    label = warnings[0]?.summary || "System warning";
    tooltip = warnings.map((w) => `${w.summary}: ${w.detail}`).join("\n") || "Attention needed — Open Settings Status";
  } else if (overallSeverity === "paused") {
    label = "Paused";
    tooltip = "Background processing is paused — Open Status to resume";
  }

  return {
    isPaused: effectivePaused,
    overall: {
      severity: overallSeverity,
      label,
      tooltip,
    },
    tabStatus,
    groupStatus,
  };
}

/**
 * Returns live warnings relevant to a specific Settings page so issues appear in context.
 */
export function getContextualWarningsForTab(
  tab: SettingsTab,
  health: SystemEngineHealthResponse | null,
  telemetry?: {
    ai?: {
      online?: boolean;
      expectedLlmModel?: string;
      expectedEmbeddingModel?: string;
      hasLlmLoaded?: boolean;
      hasEmbeddingLoaded?: boolean;
    };
  } | null,
  isPaused?: boolean
): EngineWarning[] {
  const effectivePaused = Boolean(isPaused ?? health?.isPaused);
  const warnings = health?.warnings || [];
  const relevant: EngineWarning[] = [];

  if (tab === "gatherer") {
    return warnings.filter((w) => w.engine === "gatherer");
  }

  if (tab === "queue") {
    const out = warnings.filter((w) => w.engine === "agent" || w.engine === "ai");
    if (effectivePaused) {
      out.push({
        engine: "agent",
        severity: "warning",
        summary: "Background processing paused",
        detail: "Queue processing is paused. Resume to continue analyzing pending articles.",
      });
    }
    return out;
  }

  if (tab === "ai-status") {
    return warnings.filter((w) => w.engine === "agent" || w.engine === "ai");
  }

  if (tab === "ai-rag") {
    if (effectivePaused) {
      return [
        {
          engine: "agent",
          severity: "warning",
          summary: "Background processing paused",
          detail: "Vector indexing and RAG pipeline execution are paused. Resume to continue indexing.",
        },
      ];
    }
    return [];
  }

  if (tab === "ai-models" || tab === "ai-server" || tab === "ai-connection") {
    for (const w of warnings) {
      if (isConnectionErrorWarning(w)) {
        relevant.push(w);
      }
    }
    if (effectivePaused) {
      relevant.push({
        engine: "agent",
        severity: "warning",
        summary: "Background processing paused",
        detail: "Automated inference calls are paused. Manual server tests still work; resume to restart background processing.",
      });
    }
    if (!effectivePaused && telemetry?.ai?.online) {
      const stripServerPrefix = (id?: string) =>
        id && id.includes("::") ? id.split("::").slice(1).join("::") : id;
      if (telemetry.ai.hasLlmLoaded === false) {
        relevant.push({
          engine: "ai",
          severity: "warning",
          summary: "Primary LLM not loaded",
          detail: `Configured model "${stripServerPrefix(telemetry.ai.expectedLlmModel) || "LLM"}" is not currently loaded on the inference server.`,
        });
      }
      if (telemetry.ai.hasEmbeddingLoaded === false) {
        relevant.push({
          engine: "ai",
          severity: "warning",
          summary: "Embedding model not loaded",
          detail: `Configured model "${stripServerPrefix(telemetry.ai.expectedEmbeddingModel) || "Embedding"}" is not currently loaded on the inference server.`,
        });
      }
    }
    return relevant;
  }

  return [];
}
