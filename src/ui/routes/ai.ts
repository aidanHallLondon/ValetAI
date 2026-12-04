import { Router, Request, Response } from "express";
import { CONFIG } from "../../config";
import {
  ModelSettingsSchema,
  db,
  getSetting,
  setSetting,
  type LoadedModelMetadata,
  type ModelSettings,
} from "../../db";
import {
  checkUserPreferencesWithSupervisor,
  synthesizeAssistantDirective,
} from "../../agent/assistant";
import {
  clearModelMetadataCache,
  fetchServerModelMetadata,
  resolveRuntimeModelForRole,
} from "../../agent/model_resolver";
import { computeArticleTasteScores } from "../../agent/taste_profile";
import { syncSuggestionsSystemSource } from "../../utils/systemSources";
import {
  DEFAULT_PREFERENCES_V2,
  isPreferencesV2,
  migratePreferencesToV2,
} from "../../utils/preferences";
import { normalizePreferenceList } from "../../utils/modelPreferences";

export { fetchServerModelMetadata };

export const aiRouter = Router();

const normalizeServerUrl = (url: string) => url.trim().replace(/\/+$/, "").toLowerCase();

export const DEFAULT_MODEL_SETTINGS: ModelSettings = {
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
};

/**
 * GET /api/settings/ai
 * Returns the current LLM & embedding connection settings.
 */
aiRouter.get("/settings/ai", (_req: Request, res: Response) => {
  try {
    const settings = getSetting<ModelSettings>("modelSettings", DEFAULT_MODEL_SETTINGS);
    if (settings && settings.assistantPromptTemplate && settings.assistantPromptTemplate.includes("{{systemPrompt}}")) {
      settings.assistantPromptTemplate = CONFIG.LM_STUDIO.DEFAULT_ASSISTANT_PROMPT_TEMPLATE;
      setSetting("modelSettings", settings);
    }
    res.json({ settings });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    res.status(500).json({ error: message });
  }
});

/**
 * POST /api/settings/ai
 * Validates and updates the LLM & embedding settings in SQLite.
 */
aiRouter.post("/settings/ai", (req: Request, res: Response) => {
  try {
    const result = ModelSettingsSchema.safeParse(req.body);
    if (!result.success) {
      res.status(400).json({
        error: result.error.errors.map((e) => e.message).join(", "),
      });
      return;
    }

    const llmPrefs = normalizePreferenceList(result.data.llmModelPreferences);
    const effectiveLlmPrefs = llmPrefs.length > 0 ? llmPrefs : [result.data.llmModel];
    const scoutPrefs = normalizePreferenceList(result.data.scoutModelPreferences);
    const effectiveScoutPrefs =
      scoutPrefs.length > 0
        ? scoutPrefs
        : normalizePreferenceList([result.data.scoutModel]);

    const normalizedSettings: ModelSettings = {
      ...result.data,
      llmModelPreferences: effectiveLlmPrefs,
      llmModel: effectiveLlmPrefs[0],
      scoutModelPreferences: effectiveScoutPrefs,
      scoutModel: effectiveScoutPrefs[0] || "",
    };

    setSetting("modelSettings", normalizedSettings);
    clearModelMetadataCache();
    res.json({ success: true, settings: normalizedSettings });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    res.status(500).json({ error: message });
  }
});

function getKnownSourceNames(): string[] {
  const rows = db.prepare(`SELECT name FROM sources`).all() as Array<{ name: string }>;
  return rows.map((r) => r.name);
}

/**
 * GET /api/preferences
 * Returns user personal algorithm preferences in V2 format, migrating V1 once with backup.
 */
aiRouter.get("/preferences", (_req: Request, res: Response) => {
  try {
    const raw = getSetting<unknown>("feedPreferences", null);
    if (raw === null) {
      res.json({ preferences: DEFAULT_PREFERENCES_V2 });
      return;
    }
    if (isPreferencesV2(raw)) {
      const { preferences } = migratePreferencesToV2(raw);
      res.json({ preferences });
      return;
    }

    const { preferences, migratedFromV1 } = migratePreferencesToV2(raw, getKnownSourceNames());
    if (migratedFromV1) {
      const existingBackup = getSetting<unknown>("feedPreferencesV1Backup", null);
      if (!existingBackup) {
        setSetting("feedPreferencesV1Backup", raw);
      }
    }
    setSetting("feedPreferences", preferences);

    res.json({ preferences });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    res.status(500).json({ error: message });
  }
});

/**
 * POST /api/preferences
 * Updates user personal algorithm preferences in SQLite.
 */
aiRouter.post("/preferences", (req: Request, res: Response) => {
  try {
    const body = req.body || {};
    const { preferences } = migratePreferencesToV2(body, getKnownSourceNames());
    setSetting("feedPreferences", preferences);

    // Re-score Suggested Sources immediately and trigger background About Me summary refresh
    if (process.env.NODE_ENV !== "test") {
      try {
        syncSuggestionsSystemSource({ force: true });
      } catch {
        // Non-fatal
      }
      void triggerAutoSummaryRefreshIfNeeded();
    }

    res.json({ success: true, preferences });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    res.status(500).json({ error: message });
  }
});

let lastSummaryRefreshAt = 0;
let isSummaryRefreshRunning = false;

async function triggerAutoSummaryRefreshIfNeeded(): Promise<void> {
  if (isSummaryRefreshRunning) return;
  const now = Date.now();
  // Rate limit to at most once every 2 minutes to avoid spamming local LLM on rapid clicks
  if (now - lastSummaryRefreshAt < 120_000) return;
  if (getSetting<boolean>("backgroundProcessingPaused", false)) return;

  isSummaryRefreshRunning = true;
  lastSummaryRefreshAt = now;
  try {
    const result = await synthesizeAssistantDirective();
    if (result?.masterDirective) {
      const currentSettings = getSetting<ModelSettings>("modelSettings", {} as any);
      setSetting("modelSettings", {
        ...currentSettings,
        assistantMasterDirective: result.masterDirective,
      });
      setSetting("assistantMasterDirective", result.masterDirective);
    }
  } catch {
    // Silent fallback if local LLM is offline
  } finally {
    isSummaryRefreshRunning = false;
  }
}

/**
 * GET /api/preferences/taste-scores
 * Returns semantic taste scores from read history and votes.
 */
aiRouter.get("/preferences/taste-scores", (_req: Request, res: Response) => {
  try {
    res.json({ scores: computeArticleTasteScores() });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    res.status(500).json({ error: message });
  }
});

/**
 * POST /api/settings/ai/test
 * Tests connectivity and queries metadata for the provided server URL and models.
 */
aiRouter.post("/settings/ai/test", async (req: Request, res: Response) => {
  try {
    const {
      target = "all",
      llmBaseUrl,
      llmModel,
      llmModelPreferences,
      preferLoadedModel = true,
      autoFallbackToAvailableModel = true,
      llmApiKey,
      useCommonServerForThinking = true,
      thinkingBaseUrl,
      thinkingApiKey,
      scoutModel,
      scoutModelPreferences,
      useCommonServerForFast = true,
      scoutBaseUrl,
      scoutApiKey,
      embeddingModel,
      useCommonServerForEmbedding = true,
      embeddingsBaseUrl,
      embeddingsApiKey,
      useCustomEmbeddingsEndpoint,
    } = req.body || {};

    const commonUrl = llmBaseUrl || CONFIG.LM_STUDIO.DEFAULT_BASE_URL;
    const commonKey = llmApiKey || "lm-studio";

    const testSettings: ModelSettings = {
      ...DEFAULT_MODEL_SETTINGS,
      llmBaseUrl: commonUrl,
      llmModel: llmModel || CONFIG.LM_STUDIO.MODELS.LLM,
      llmModelPreferences: normalizePreferenceList(
        Array.isArray(llmModelPreferences) ? llmModelPreferences : [llmModel]
      ),
      preferLoadedModel: preferLoadedModel !== false,
      autoFallbackToAvailableModel: autoFallbackToAvailableModel !== false,
      llmApiKey: commonKey,
      useCommonServerForThinking: useCommonServerForThinking !== false,
      thinkingBaseUrl: thinkingBaseUrl || "",
      thinkingApiKey: thinkingApiKey || "",
      scoutModel: typeof scoutModel === "string" ? scoutModel : "",
      scoutModelPreferences: normalizePreferenceList(
        Array.isArray(scoutModelPreferences) ? scoutModelPreferences : [scoutModel]
      ),
      useCommonServerForFast: useCommonServerForFast !== false,
      scoutBaseUrl: scoutBaseUrl || "",
      scoutApiKey: scoutApiKey || "",
      embeddingModel: embeddingModel || CONFIG.LM_STUDIO.MODELS.EMBEDDING,
      useCommonServerForEmbedding: useCommonServerForEmbedding !== false,
      embeddingsBaseUrl: embeddingsBaseUrl || "",
      embeddingsApiKey: embeddingsApiKey || "",
      useCustomEmbeddingsEndpoint: Boolean(useCustomEmbeddingsEndpoint),
    };

    const resolvedThinking =
      target === "all" || target === "analyst"
        ? await resolveRuntimeModelForRole("thinking", testSettings, { forceRefresh: true })
        : null;
    const resolvedFast =
      target === "all" || target === "fast"
        ? await resolveRuntimeModelForRole("fast", testSettings, { forceRefresh: true })
        : null;

    const thinkingUrl = resolvedThinking?.baseUrl || commonUrl;
    const thinkingKey = resolvedThinking?.apiKey || commonKey;

    const fastUrl = resolvedFast?.baseUrl || commonUrl;
    const fastKey = resolvedFast?.apiKey || commonKey;

    const isEmbedCustom = !useCommonServerForEmbedding || useCustomEmbeddingsEndpoint;
    const embedUrl = (isEmbedCustom && embeddingsBaseUrl) ? embeddingsBaseUrl : commonUrl;
    const embedKey = (isEmbedCustom && embeddingsApiKey) ? embeddingsApiKey : commonKey;

    let meta: { online: boolean; models: LoadedModelMetadata[]; error?: string } = {
      online: true,
      models: [],
    };
    if (target === "all") {
      meta = await fetchServerModelMetadata(commonUrl);
    }

    let analystOk = false;
    let analystError: string | undefined;
    const effectiveThinkingModel = resolvedThinking?.modelId || testSettings.llmModel;

    let fastOk = false;
    let fastError: string | undefined;
    const isFastFallback = resolvedFast?.source === "thinking_fallback";
    const effectiveFastModel = resolvedFast?.modelId || effectiveThinkingModel;

    let embeddingOk = false;
    let embeddingError: string | undefined;

    // Test 1: Thinking LLM chat completion
    if (target === "all" || target === "analyst") {
      try {
        const chatRes = await fetch(`${thinkingUrl}/chat/completions`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${thinkingKey}`,
          },
          body: JSON.stringify({
            model: effectiveThinkingModel,
            messages: [{ role: "user", content: "ping" }],
            max_tokens: 3,
          }),
          signal: AbortSignal.timeout(30000),
        });

        if (chatRes.ok) {
          analystOk = true;
        } else {
          analystError = `HTTP ${chatRes.status} ${chatRes.statusText}`;
        }
      } catch (err) {
        analystError = err instanceof Error ? err.message : String(err);
      }
    }

    // Test 2: Fast LLM model
    if (target === "all" || target === "fast") {
      if (
        target === "fast" &&
        testSettings.scoutModelPreferences.length === 0 &&
        !testSettings.autoFallbackToAvailableModel
      ) {
        fastOk = false;
        fastError = "No Fast LLM configured (using Thinking LLM fallback)";
      } else {
        try {
          const fastRes = await fetch(`${fastUrl}/chat/completions`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${fastKey}`,
            },
            body: JSON.stringify({
              model: effectiveFastModel,
              messages: [{ role: "user", content: "ping" }],
              max_tokens: 3,
            }),
            signal: AbortSignal.timeout(30000),
          });

          if (fastRes.ok) {
            fastOk = true;
          } else {
            fastError = `HTTP ${fastRes.status} ${fastRes.statusText}`;
          }
        } catch (err) {
          fastError = err instanceof Error ? err.message : String(err);
        }
      }
    }

    // Test 3: Embedding generation
    if (target === "all" || target === "embedding") {
      try {
        const embedRes = await fetch(`${embedUrl}/embeddings`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${embedKey}`,
          },
          body: JSON.stringify({
            model: embeddingModel || CONFIG.LM_STUDIO.MODELS.EMBEDDING,
            input: "test",
          }),
          signal: AbortSignal.timeout(30000),
        });

        if (embedRes.ok) {
          embeddingOk = true;
        } else {
          embeddingError = `HTTP ${embedRes.status} ${embedRes.statusText}`;
        }
      } catch (err) {
        embeddingError = err instanceof Error ? err.message : String(err);
      }
    }

    const testPassed =
      target === "all"
        ? meta.online && analystOk && embeddingOk && (fastOk || isFastFallback)
        : target === "analyst"
          ? analystOk
          : target === "fast"
            ? fastOk
            : target === "embedding"
              ? embeddingOk
              : false;

    const verifiedAt = testPassed ? new Date().toISOString() : undefined;
    if (verifiedAt) {
      setSetting("aiServerLastVerified", {
        verifiedAt,
        url: normalizeServerUrl(commonUrl),
      });
    }

    res.json({
      online: meta.online,
      models: meta.models,
      target,
      verifiedAt,
      fast: {
        ok: fastOk,
        error: fastError,
        fallback: isFastFallback,
        model: effectiveFastModel,
        reason: resolvedFast?.reason,
        url: fastUrl,
      },
      analyst: {
        ok: analystOk,
        error: analystError,
        model: effectiveThinkingModel,
        reason: resolvedThinking?.reason,
        url: thinkingUrl,
      },
      embedding: {
        ok: embeddingOk,
        error: embeddingError,
        model: embeddingModel || CONFIG.LM_STUDIO.MODELS.EMBEDDING,
        url: embedUrl,
      },
      llmChat: { ok: analystOk, error: analystError },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    res.status(500).json({ error: message });
  }
});

/**
 * GET /api/settings/ai/metadata
 * Queries the active LLM server for real-time model parameters.
 */
aiRouter.get("/settings/ai/metadata", async (req: Request, res: Response) => {
  try {
    const settings = getSetting<ModelSettings>("modelSettings", {} as any);
    const url =
      typeof req.query.url === "string" && req.query.url
        ? req.query.url
        : settings.llmBaseUrl || CONFIG.LM_STUDIO.DEFAULT_BASE_URL;
    const serverName =
      typeof req.query.name === "string" && req.query.name
        ? req.query.name
        : "Primary Server";
    const apiKey =
      typeof req.query.apiKey === "string" && req.query.apiKey
        ? req.query.apiKey
        : settings.llmApiKey;

    const primaryResult = await fetchServerModelMetadata(url, { apiKey, serverName });

    if (req.query.includeExtra === "1" || req.query.includeExtra === "true") {
      const extras = (settings.extraServers || []).filter(
        (s) => s.enabled !== false && Boolean(s.baseUrl)
      );
      if (extras.length > 0) {
        const extraResults = await Promise.all(
          extras.map((srv) =>
            fetchServerModelMetadata(srv.baseUrl, {
              apiKey: srv.apiKey || apiKey,
              serverName: srv.name || srv.baseUrl,
            })
          )
        );
        const allModels = [...primaryResult.models];
        for (const r of extraResults) {
          allModels.push(...r.models);
        }
        res.json({
          online: primaryResult.online || extraResults.some((r) => r.online),
          models: allModels,
          error: primaryResult.error,
        });
        return;
      }
    }

    res.json(primaryResult);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    res.status(500).json({ error: message });
  }
});

/**
 * POST /api/ai/audit-prompt
 * Inspects prompts for dynamic tokens, syntax, and provides actionable recommendations.
 */
aiRouter.post("/ai/audit-prompt", async (req: Request, res: Response) => {
  try {
    const { prompt, type } = req.body || {};
    if (typeof prompt !== "string") {
      res.status(400).json({ error: "Missing prompt parameter" });
      return;
    }

    const issues: Array<{ severity: "error" | "warning" | "info"; message: string; fix?: string }> = [];
    const suggestions: Array<{ title: string; description: string; fix?: string }> = [];
    let score = 100;

    const tokenRegex = /\{\{([^}]+)\}\}/g;
    const foundTokens = new Set<string>();
    let match;
    while ((match = tokenRegex.exec(prompt)) !== null) {
      foundTokens.add(match[0]);
    }

    const malformedSingle = /(?<!\{)\{([a-zA-Z0-9_]+)\}(?!\})/g;
    let singleMatch;
    while ((singleMatch = malformedSingle.exec(prompt)) !== null) {
      issues.push({
        severity: "warning",
        message: `Found single-curly brace "${singleMatch[0]}". Valet tokens use double curly braces like "{{${singleMatch[1]}}}".`,
        fix: `{{${singleMatch[1]}}}`,
      });
      score -= 8;
    }

    if (type === "analyst-template") {
      if (!foundTokens.has("{{primaryPlainText}}")) {
        issues.push({
          severity: "error",
          message: "Missing mandatory {{primaryPlainText}} token: The LLM will not receive the article text to analyze.",
          fix: "{{primaryPlainText}}",
        });
        score -= 30;
      }
      if (!foundTokens.has("{{relatedContextPlainText}}")) {
        issues.push({
          severity: "warning",
          message: "Missing {{relatedContextPlainText}} token: Historical vector memory from sqlite-vec will not be injected.",
          fix: "{{relatedContextPlainText}}",
        });
        score -= 10;
      }
      if (!prompt.includes('"relevanceScore"')) {
        issues.push({
          severity: "error",
          message: 'JSON output schema is missing "relevanceScore". The ranking engine requires a numeric 0-100 score.',
        });
        score -= 20;
      }
      if (!prompt.toLowerCase().includes("json") || !prompt.toLowerCase().includes("markdown")) {
        suggestions.push({
          title: "Enforce Raw JSON Only",
          description: "Instruct model: 'You MUST respond ONLY with valid raw JSON (no conversational prose, no markdown codeblocks like ```json)'. This prevents parser failures.",
          fix: "\nYou MUST respond ONLY with valid, raw JSON (no conversational prose, no markdown codeblocks like ```json).",
        });
        score -= 10;
      }
    } else if (type === "analyst-system") {
      if (prompt.length < 25) {
        issues.push({
          severity: "warning",
          message: "System prompt is very brief. Define role, tone, and analytical directives for higher quality output.",
        });
        score -= 15;
      }
      if (!prompt.toLowerCase().includes("valet") && !prompt.toLowerCase().includes("reader") && !prompt.toLowerCase().includes("analyst")) {
        suggestions.push({
          title: "Explicit Persona Role",
          description: "Establish a clear persona (e.g. 'You are Valet, an objective article reader and analyst') to keep tone professional and objective.",
        });
      }
    } else if (type === "analyst-rubric") {
      if (!prompt.includes("0") || !prompt.includes("100")) {
        issues.push({
          severity: "warning",
          message: "Scoring rubric should define the full 0 to 100 spectrum with clear milestone brackets.",
        });
        score -= 15;
      }
    } else if (type === "clusterer-template") {
      if (!foundTokens.has("{{articlesText}}")) {
        issues.push({
          severity: "error",
          message: "Missing {{articlesText}} token: The model will not receive the multi-source candidate articles to collate.",
          fix: "{{articlesText}}",
        });
        score -= 30;
      }
    }

    score = Math.max(0, Math.min(100, score));
    const valid = !issues.some((i) => i.severity === "error");

    res.json({
      valid,
      score,
      issues,
      suggestions,
      tokensFound: Array.from(foundTokens),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    res.status(500).json({ error: message });
  }
});

/**
 * GET /api/assistant/state
 * Returns user's preferences notes and the synthesized master directive.
 */
aiRouter.get("/assistant/state", (_req: Request, res: Response) => {
  try {
    const modelSettings = getSetting<ModelSettings>("modelSettings", {} as any);
    const notes =
      modelSettings.userPreferencesNotes ||
      CONFIG.LM_STUDIO.DEFAULT_USER_PREFERENCES_NOTES;
    const masterDirective =
      modelSettings.assistantMasterDirective ||
      CONFIG.LM_STUDIO.DEFAULT_ASSISTANT_MASTER_DIRECTIVE;
    const lastSynthesizedAt = getSetting<string | null>(
      "assistantLastSynthesizedAt",
      null
    );

    res.json({
      notes,
      masterDirective,
      lastSynthesizedAt,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    res.status(500).json({ error: message });
  }
});

/**
 * POST /api/assistant/check-preferences
 * Audits and evaluates user preferences with Supervisor.
 */
aiRouter.post("/assistant/check-preferences", async (req: Request, res: Response) => {
  try {
    const { notes } = req.body || {};
    if (typeof notes !== "string") {
      res.status(400).json({ error: "Missing notes parameter" });
      return;
    }
    const audit = await checkUserPreferencesWithSupervisor(notes);
    res.json(audit);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    res.status(500).json({ error: message });
  }
});

/**
 * POST /api/assistant/synthesize
 * Synthesizes read history, votes, and user notes into a master directive.
 */
aiRouter.post("/assistant/synthesize", async (req: Request, res: Response) => {
  try {
    const { notes } = req.body || {};
    const result = await synthesizeAssistantDirective(notes);
    res.json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    res.status(500).json({ error: message });
  }
});

/**
 * POST /api/assistant/save
 * Persists updated preferences notes and/or master directive.
 */
aiRouter.post("/assistant/save", (req: Request, res: Response) => {
  try {
    const { notes, masterDirective } = req.body || {};
    const currentSettings = getSetting<ModelSettings>("modelSettings", {} as any);
    const updated = {
      ...currentSettings,
      ...(typeof notes === "string" ? { userPreferencesNotes: notes } : {}),
      ...(typeof masterDirective === "string" ? { assistantMasterDirective: masterDirective } : {}),
    };
    setSetting("modelSettings", updated);
    if (typeof masterDirective === "string") {
      setSetting("assistantMasterDirective", masterDirective);
    }
    res.json({ success: true, settings: updated });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    res.status(500).json({ error: message });
  }
});

