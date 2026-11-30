import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { CONFIG } from "../config";
import type { LoadedModelMetadata, ModelSettings } from "../db/schema";
import { resolveModelFromList, type ResolvedModelInfo } from "../utils/modelPreferences";

interface CachedMetadataEntry {
  fetchedAt: number;
  result: {
    online: boolean;
    models: LoadedModelMetadata[];
    error?: string;
  };
}

const METADATA_CACHE_TTL_MS = 20_000;
const metadataCache = new Map<string, CachedMetadataEntry>();

/**
 * Clears cached server model discovery results (e.g., when AI settings change).
 */
export function clearModelMetadataCache(): void {
  metadataCache.clear();
}

/**
 * Returns true when an inference base URL targets the local host.
 */
function isLocalInferenceUrl(baseUrl: string): boolean {
  try {
    const parsed = new URL(baseUrl);
    return ["localhost", "127.0.0.1", "::1", "[::1]"].includes(parsed.hostname);
  } catch {
    return false;
  }
}

function resolveLmsBinary(): string {
  const userLms = path.join(os.homedir(), ".lmstudio", "bin", "lms");
  if (fs.existsSync(userLms)) {
    return userLms;
  }
  return "lms";
}

/**
 * Runs a read-only LM Studio CLI JSON command (`lms ps --json` or `lms ls --json`).
 */
  function runLmsJsonCommand(subcommand: "ps" | "ls"): Promise<{
    ok: boolean;
    items: Array<Record<string, any>>;
  }> {
    const binary = resolveLmsBinary();
    return new Promise((resolve) => {
        execFile(binary, [subcommand, "--json"], { timeout: 3000 }, (error, stdout) => {
          if (error || !stdout.trim()) {
            resolve({ ok: false, items: [] });
            return;
          }
          try {
            const parsed = JSON.parse(stdout.trim());
            resolve({ ok: true, items: Array.isArray(parsed) ? parsed : [] });
          } catch {
            resolve({ ok: false, items: [] });
          }
        });
      });
    }

/**
 * Infers model type (`llm`, `embedding`, or `drafter`) from server metadata and model identifier.
 */
export function detectModelType(
  id: string,
  rawType?: string
): "llm" | "embedding" | "drafter" {
  if (rawType === "embedding" || /embed/i.test(id)) return "embedding";
  if (
    rawType === "drafter" ||
    /(?:^|[-_/])(mtp|draft|drafter)(?:$|[-_/])/i.test(id)
  ) {
    return "drafter";
  }
  return "llm";
}

function deriveServerLabel(baseUrl: string, serverName?: string): string {
  if (serverName && serverName.trim()) return serverName.trim();
  try {
    const parsed = new URL(baseUrl);
    return parsed.host || baseUrl;
  } catch {
    return baseUrl;
  }
}

/**
 * Retrieves loaded and downloaded model metadata from LM Studio CLI and HTTP endpoints.
 */
export async function fetchServerModelMetadata(
      baseUrl: string = CONFIG.LM_STUDIO.DEFAULT_BASE_URL,
      options?: { apiKey?: string; serverName?: string }
    ): Promise<{
      online: boolean;
      models: LoadedModelMetadata[];
      error?: string;
    }> {
      const serverLabel = deriveServerLabel(baseUrl, options?.serverName);
      let loadedFromPs: LoadedModelMetadata[] = [];
      let downloadedFromLs: LoadedModelMetadata[] = [];
      let lmsCliAvailable = false;

      if (isLocalInferenceUrl(baseUrl)) {
    const [psRes, lsRes] = await Promise.all([
            runLmsJsonCommand("ps"),
            runLmsJsonCommand("ls"),
          ]);

        lmsCliAvailable = psRes.ok || lsRes.ok;

        loadedFromPs = psRes.items
          .map((m) => {
            const id = m.modelKey || m.identifier || "";
            return {
              id,
              displayName: m.displayName || m.modelKey || "",
              type: detectModelType(id, m.type),
              architecture: m.architecture,
              contextLength: m.contextLength,
              maxContextLength: m.maxContextLength,
              paramsString: m.paramsString,
              quantization: m.quantization?.name,
              status: m.status || "loaded",
              serverName: serverLabel,
              serverUrl: baseUrl,
            };
          })
          .filter((m) => Boolean(m.id));

        downloadedFromLs = lsRes.items
          .map((m) => {
            const id = m.modelKey || m.indexedModelIdentifier || "";
            return {
              id,
              displayName: m.displayName || m.modelKey || "",
              type: detectModelType(id, m.type),
              architecture: m.architecture,
              maxContextLength: m.maxContextLength,
              paramsString: m.paramsString,
              quantization: m.quantization?.name,
              status: "downloaded",
              serverName: serverLabel,
              serverUrl: baseUrl,
            };
          })
          .filter((m) => Boolean(m.id));
      }

      const mergedMap = new Map<string, LoadedModelMetadata>();
      for (const m of loadedFromPs) {
        mergedMap.set(m.id, m);
      }

      let httpOnline = false;
      let httpError: string | undefined;

      try {
        const headers: Record<string, string> = { Accept: "application/json" };
        if (options?.apiKey && options.apiKey.trim()) {
          headers.Authorization = `Bearer ${options.apiKey.trim()}`;
        }
        const res = await fetch(`${baseUrl}/models`, {
          headers,
          signal: AbortSignal.timeout(3000),
        });

        if (!res.ok) {
          httpError = `HTTP ${res.status} ${res.statusText}`;
        } else {
          httpOnline = true;
          const data = (await res.json()) as { data?: Array<{ id: string }> };
          const httpIds = data.data?.map((m) => m.id) ?? [];

          for (const id of httpIds) {
            const existing = mergedMap.get(id);
            if (!existing) {
              // When local lms ps is authoritative, HTTP /v1/models additions are JIT-loadable disk models
              mergedMap.set(id, {
                id,
                displayName: id,
                type: detectModelType(id),
                status: lmsCliAvailable ? "downloaded" : "loaded",
                serverName: serverLabel,
                serverUrl: baseUrl,
              });
            } else if (!lmsCliAvailable && existing.status === "downloaded") {
              mergedMap.set(id, { ...existing, status: "loaded" });
            }
          }
        }
      } catch (err) {
        httpError = err instanceof Error ? err.message : String(err);
      }

      for (const downloaded of downloadedFromLs) {
        const existing = mergedMap.get(downloaded.id);
        if (!existing) {
          mergedMap.set(downloaded.id, downloaded);
        } else {
          mergedMap.set(downloaded.id, {
            ...existing,
            displayName:
              existing.displayName && existing.displayName !== existing.id
                ? existing.displayName
                : downloaded.displayName || existing.displayName,
            type: downloaded.type || existing.type,
            architecture: existing.architecture || downloaded.architecture,
            maxContextLength: existing.maxContextLength || downloaded.maxContextLength,
            paramsString: existing.paramsString || downloaded.paramsString,
            quantization: existing.quantization || downloaded.quantization,
            serverName: existing.serverName || serverLabel,
            serverUrl: existing.serverUrl || baseUrl,
          });
        }
      }

      return {
        online: httpOnline,
        models: Array.from(mergedMap.values()),
        ...(httpOnline ? {} : { error: httpError }),
      };
    }

    /**
     * Returns the configured base URL and API key for a given model role.
     */
    export function getRoleEndpointConfig(
      role: "thinking" | "fast" | "embedding",
      settings: ModelSettings
    ): { baseUrl: string; apiKey: string } {
      const commonUrl = settings.llmBaseUrl || CONFIG.LM_STUDIO.DEFAULT_BASE_URL;
      const commonKey = settings.llmApiKey || "lm-studio";

      if (role === "fast" && settings.useCommonServerForFast === false && settings.scoutBaseUrl) {
        return { baseUrl: settings.scoutBaseUrl, apiKey: settings.scoutApiKey || commonKey };
      }
      if (
        role === "thinking" &&
        settings.useCommonServerForThinking === false &&
        settings.thinkingBaseUrl
      ) {
        return { baseUrl: settings.thinkingBaseUrl, apiKey: settings.thinkingApiKey || commonKey };
      }
      if (role === "embedding") {
        const useCustom =
          settings.useCommonServerForEmbedding === false || settings.useCustomEmbeddingsEndpoint === true;
        if (useCustom && settings.embeddingsBaseUrl) {
          return { baseUrl: settings.embeddingsBaseUrl, apiKey: settings.embeddingsApiKey || commonKey };
        }
      }
      return { baseUrl: commonUrl, apiKey: commonKey };
    }

    async function getCachedServerModelMetadata(
      baseUrl: string,
      forceRefresh: boolean = false,
      options?: { apiKey?: string; serverName?: string }
    ): Promise<CachedMetadataEntry["result"]> {
      const cached = metadataCache.get(baseUrl);
      if (!forceRefresh && cached && Date.now() - cached.fetchedAt < METADATA_CACHE_TTL_MS) {
        return cached.result;
      }
      const result = await fetchServerModelMetadata(baseUrl, options);
      metadataCache.set(baseUrl, { fetchedAt: Date.now(), result });
      return result;
    }

    /**
     * Resolves the concrete runtime model ID and endpoint for Thinking LLM, Fast LLM, or a specific bot override.
     */
    export async function resolveRuntimeModelForRole(
      role: "thinking" | "fast",
      settings: ModelSettings,
      options?: { forceRefresh?: boolean; botId?: string }
    ): Promise<ResolvedModelInfo & { baseUrl: string; apiKey: string }> {
      const endpoint = getRoleEndpointConfig(role, settings);
      const blockedSet = new Set(settings.hiddenModels || []);

      // Check ordered per-bot preference list first, then single-model override
      const botPrefList = options?.botId
        ? settings.agentModelPreferences?.[options.botId]
        : undefined;
      const overrideModelId = options?.botId
        ? settings.agentModelOverrides?.[options.botId]
        : undefined;
      const orderedBotTargets =
        botPrefList && botPrefList.length > 0
          ? botPrefList.filter((id) => id && id !== "__unassigned__" && !blockedSet.has(id))
          : overrideModelId && overrideModelId !== "__unassigned__" && !blockedSet.has(overrideModelId)
            ? [overrideModelId]
            : [];

      if (orderedBotTargets.length > 0) {
        const serverCandidates: Array<{ baseUrl: string; apiKey: string; serverName?: string }> = [
          { ...endpoint, serverName: "Primary Server" },
          ...(settings.extraServers || [])
            .filter((s) => s.enabled !== false && Boolean(s.baseUrl))
            .map((s) => ({
              baseUrl: s.baseUrl,
              apiKey: s.apiKey || endpoint.apiKey,
              serverName: s.name || s.baseUrl,
            })),
        ];

        const serverMetas = await Promise.all(
          serverCandidates.map(async (srv) => ({
            srv,
            meta: await getCachedServerModelMetadata(srv.baseUrl, options?.forceRefresh, {
              apiKey: srv.apiKey,
              serverName: srv.serverName,
            }),
          }))
        );

        for (const targetRef of orderedBotTargets) {
          const sepIdx = targetRef.indexOf("::");
          const targetServerUrl = sepIdx !== -1 ? targetRef.slice(0, sepIdx) : null;
          const targetId = sepIdx !== -1 ? targetRef.slice(sepIdx + 2) : targetRef;

          for (const { srv, meta } of serverMetas) {
            if (targetServerUrl && srv.baseUrl !== targetServerUrl) continue;
            const matched = meta.models.find(
              (m) =>
                !blockedSet.has(m.id) &&
                m.type !== "drafter" &&
                (m.id === targetId ||
                  m.displayName === targetId ||
                  m.id.split("/").pop()?.toLowerCase() === targetId.split("/").pop()?.toLowerCase())
            );
            if (matched) {
              return {
                modelId: matched.id,
                displayName: matched.displayName || matched.id,
                source:
                  matched.status === "downloaded" ? "preference_downloaded" : "preference_loaded",
                reason: `Per-bot preference for ${options?.botId} matched ${matched.id} on ${srv.serverName || srv.baseUrl}`,
                baseUrl: srv.baseUrl,
                apiKey: srv.apiKey,
              };
            }
          }
        }

        const firstRef = orderedBotTargets[0];
        const firstSep = firstRef.indexOf("::");
        const fallbackModelId = firstSep !== -1 ? firstRef.slice(firstSep + 2) : firstRef;
        return {
          modelId: fallbackModelId,
          displayName: fallbackModelId,
          source: "configured_direct",
          reason: `Per-bot preference for ${options?.botId}`,
          ...endpoint,
        };
      }

      const meta = await getCachedServerModelMetadata(endpoint.baseUrl, options?.forceRefresh, {
        apiKey: endpoint.apiKey,
      });
      const resolved = resolveModelFromList(
        role,
        settings,
        meta.models.filter((m) => m.type !== "drafter" && !blockedSet.has(m.id))
      );

      if (role === "fast" && resolved.source === "thinking_fallback") {
        const thinkingEndpoint = getRoleEndpointConfig("thinking", settings);
        return { ...resolved, ...thinkingEndpoint };
      }

      return { ...resolved, ...endpoint };
    }
