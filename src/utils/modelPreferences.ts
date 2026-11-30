import type { LoadedModelMetadata, ModelSettings } from "../db/schema";

export type ModelResolutionSource =
  | "preference_loaded"
  | "preference_downloaded"
  | "auto_fallback_loaded"
  | "auto_fallback_downloaded"
  | "thinking_fallback"
  | "configured_direct";

export interface ResolvedModelInfo {
  modelId: string;
  source: ModelResolutionSource;
  preferenceIndex?: number;
  displayName?: string;
  reason: string;
}

type PreferenceSettingsSlice = Pick<
  ModelSettings,
  | "llmModel"
  | "llmModelPreferences"
  | "scoutModel"
  | "scoutModelPreferences"
  | "preferLoadedModel"
  | "autoFallbackToAvailableModel"
  | "useCommonServerForThinking"
  | "useCommonServerForFast"
>;

/**
 * Deduplicates non-empty model IDs case-insensitively while preserving priority order.
 */
export function normalizePreferenceList(list: Array<string | undefined | null>): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of list) {
    const trimmed = (item || "").trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(trimmed);
  }
  return out;
}

/**
 * Returns the ordered preference list for Thinking LLM or Fast LLM, falling back to single fields.
 */
export function getEffectivePreferences(
  role: "thinking" | "fast",
  settings: Pick<ModelSettings, "llmModel" | "llmModelPreferences" | "scoutModel" | "scoutModelPreferences">
): string[] {
  if (role === "thinking") {
    const explicit = normalizePreferenceList(settings.llmModelPreferences || []);
    return explicit.length > 0 ? explicit : normalizePreferenceList([settings.llmModel]);
  }
  const explicitFast = normalizePreferenceList(settings.scoutModelPreferences || []);
  return explicitFast.length > 0 ? explicitFast : normalizePreferenceList([settings.scoutModel]);
}

/**
 * Matches a preferred model ID or display label against discovered server metadata.
 */
export function matchesModelPreference(
  preferenceId: string,
  model: Pick<LoadedModelMetadata, "id" | "displayName">
): boolean {
  const pref = preferenceId.trim().toLowerCase();
  if (!pref) return false;
  const id = (model.id || "").trim().toLowerCase();
  const display = (model.displayName || "").trim().toLowerCase();
  if (id === pref || (display && display === pref)) return true;

  const prefTail = pref.includes("/") ? pref.split("/").pop() || "" : pref;
  const idTail = id.includes("/") ? id.split("/").pop() || "" : id;
  if (prefTail && idTail && prefTail === idTail && (pref.includes("/") || id.includes("/"))) {
    return true;
  }
  return false;
}

/**
 * Estimates model parameter size in billions from metadata strings or identifiers.
 */
export function estimateModelParamsBillions(
  model: Pick<LoadedModelMetadata, "id" | "displayName" | "paramsString">
): number {
  const sources = [model.paramsString, model.displayName, model.id];
  for (const src of sources) {
    if (!src) continue;
    const bMatch = src.match(/(\d+(?:\.\d+)?)\s*B\b/i);
    if (bMatch) return parseFloat(bMatch[1]);
    const mMatch = src.match(/(\d+(?:\.\d+)?)\s*M\b/i);
    if (mMatch) return parseFloat(mMatch[1]) / 1000;
  }
  return 0;
}

function sortForThinking(models: LoadedModelMetadata[]): LoadedModelMetadata[] {
  return [...models].sort((a, b) => {
    const aParams = estimateModelParamsBillions(a);
    const bParams = estimateModelParamsBillions(b);
    if (bParams !== aParams) return bParams - aParams;
    const aCtx = a.contextLength || a.maxContextLength || 0;
    const bCtx = b.contextLength || b.maxContextLength || 0;
    if (bCtx !== aCtx) return bCtx - aCtx;
    return a.id.localeCompare(b.id);
  });
}

function sortForFast(models: LoadedModelMetadata[]): LoadedModelMetadata[] {
  return [...models].sort((a, b) => {
    const aParams = estimateModelParamsBillions(a);
    const bParams = estimateModelParamsBillions(b);
    if (aParams > 0 && bParams > 0 && aParams !== bParams) {
      return aParams - bParams;
    }
    if ((aParams > 0) !== (bParams > 0)) {
      return aParams > 0 ? -1 : 1;
    }
    return a.id.localeCompare(b.id);
  });
}

/**
 * Resolves the concrete model ID to run for Thinking LLM or Fast LLM from ordered preferences
 * and discovered server metadata. Embedding models are intentionally excluded and kept pinned.
 */
export function resolveModelFromList(
  role: "thinking" | "fast",
  settings: PreferenceSettingsSlice,
  availableModels: LoadedModelMetadata[]
): ResolvedModelInfo {
  const llmCandidates = availableModels.filter((m) => m.type !== "embedding");
  const loadedLlms = llmCandidates.filter((m) => m.status !== "downloaded");
  const downloadedLlms = llmCandidates.filter((m) => m.status === "downloaded");
  const prefs = getEffectivePreferences(role, settings);
  const preferLoaded = settings.preferLoadedModel !== false;
  const allowAutoFallback = settings.autoFallbackToAvailableModel !== false;

  if (role === "fast" && prefs.length === 0) {
    const thinking = resolveModelFromList("thinking", settings, availableModels);
    return {
      modelId: thinking.modelId,
      displayName: thinking.displayName,
      source: "thinking_fallback",
      reason: `Using Thinking LLM (${thinking.displayName || thinking.modelId})`,
    };
  }

  if (llmCandidates.length === 0) {
    return {
      modelId: prefs[0] || settings.llmModel,
      source: "configured_direct",
      preferenceIndex: prefs.length > 0 ? 0 : undefined,
      reason:
        (role === "thinking" && settings.useCommonServerForThinking === false) ||
        (role === "fast" && settings.useCommonServerForFast === false)
          ? "Custom server (#1 preference)"
          : "Configured model (server list unavailable)",
    };
  }

  if (prefs.length > 0) {
    if (preferLoaded) {
      for (let i = 0; i < prefs.length; i++) {
        const hit = loadedLlms.find((m) => matchesModelPreference(prefs[i], m));
        if (hit) {
          return {
            modelId: hit.id,
            displayName: hit.displayName || hit.id,
            source: "preference_loaded",
            preferenceIndex: i,
            reason: `Loaded (#${i + 1} preference)`,
          };
        }
      }
      for (let i = 0; i < prefs.length; i++) {
        const hit = downloadedLlms.find((m) => matchesModelPreference(prefs[i], m));
        if (hit) {
          return {
            modelId: hit.id,
            displayName: hit.displayName || hit.id,
            source: "preference_downloaded",
            preferenceIndex: i,
            reason: `On disk — loads on demand (#${i + 1} preference)`,
          };
        }
      }
    } else {
      for (let i = 0; i < prefs.length; i++) {
        const loadedHit = loadedLlms.find((m) => matchesModelPreference(prefs[i], m));
        if (loadedHit) {
          return {
            modelId: loadedHit.id,
            displayName: loadedHit.displayName || loadedHit.id,
            source: "preference_loaded",
            preferenceIndex: i,
            reason: `Loaded (#${i + 1} preference)`,
          };
        }
        const diskHit = downloadedLlms.find((m) => matchesModelPreference(prefs[i], m));
        if (diskHit) {
          return {
            modelId: diskHit.id,
            displayName: diskHit.displayName || diskHit.id,
            source: "preference_downloaded",
            preferenceIndex: i,
            reason: `On disk — loads on demand (#${i + 1} preference)`,
          };
        }
      }
    }
  }

  if (allowAutoFallback) {
    if (role === "thinking") {
      if (loadedLlms.length > 0) {
        const pick = sortForThinking(loadedLlms)[0];
        return {
          modelId: pick.id,
          displayName: pick.displayName || pick.id,
          source: "auto_fallback_loaded",
          reason: "Auto-fallback (largest loaded LLM)",
        };
      }
      if (downloadedLlms.length > 0) {
        const pick = sortForThinking(downloadedLlms)[0];
        return {
          modelId: pick.id,
          displayName: pick.displayName || pick.id,
          source: "auto_fallback_downloaded",
          reason: "Auto-fallback (largest downloaded LLM)",
        };
      }
    } else {
      if (loadedLlms.length > 0) {
        const pick = sortForFast(loadedLlms)[0];
        return {
          modelId: pick.id,
          displayName: pick.displayName || pick.id,
          source: "auto_fallback_loaded",
          reason: "Auto-fallback (fastest loaded LLM)",
        };
      }
      const thinking = resolveModelFromList("thinking", settings, availableModels);
      return {
        modelId: thinking.modelId,
        displayName: thinking.displayName,
        source: "thinking_fallback",
        reason: `Auto-fallback to Thinking LLM (${thinking.displayName || thinking.modelId})`,
      };
    }
  }

  return {
    modelId: prefs[0] || settings.llmModel,
    source: "configured_direct",
    preferenceIndex: prefs.length > 0 ? 0 : undefined,
    reason: "Configured #1 preference (not detected)",
  };
}
