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
 * Retrieves loaded and downloaded model metadata from LM Studio CLI and HTTP endpoints.
 */
export async function fetchServerModelMetadata(
      baseUrl: string = CONFIG.LM_STUDIO.DEFAULT_BASE_URL
    ): Promise<{
      online: boolean;
      models: LoadedModelMetadata[];
      error?: string;
    }> {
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
          .map((m) => ({
            id: m.modelKey || m.identifier || "",
            displayName: m.displayName || m.modelKey || "",
            type: (m.type === "embedding" ? "embedding" : "llm") as "llm" | "embedding",
            architecture: m.architecture,
            contextLength: m.contextLength,
            maxContextLength: m.maxContextLength,
            paramsString: m.paramsString,
            quantization: m.quantization?.name,
            status: m.status || "loaded",
          }))
          .filter((m) => Boolean(m.id));

        downloadedFromLs = lsRes.items
          .map((m) => ({
            id: m.modelKey || m.indexedModelIdentifier || "",
            displayName: m.displayName || m.modelKey || "",
            type: (m.type === "embedding" ? "embedding" : "llm") as "llm" | "embedding",
            architecture: m.architecture,
            maxContextLength: m.maxContextLength,
            paramsString: m.paramsString,
            quantization: m.quantization?.name,
            status: "downloaded",
          }))
          .filter((m) => Boolean(m.id));
      }

      const mergedMap = new Map<string, LoadedModelMetadata>();
      for (const m of loadedFromPs) {
        mergedMap.set(m.id, m);
      }

      let httpOnline = false;
      let httpError: string | undefined;

      try {
        const res = await fetch(`${baseUrl}/models`, {
          headers: { Accept: "application/json" },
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
                type: id.includes("embed") ? "embedding" : "llm",
                status: lmsCliAvailable ? "downloaded" : "loaded",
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
      forceRefresh: boolean = false
    ): Promise<CachedMetadataEntry["result"]> {
      const cached = metadataCache.get(baseUrl);
      if (!forceRefresh && cached && Date.now() - cached.fetchedAt < METADATA_CACHE_TTL_MS) {
        return cached.result;
      }
      const result = await fetchServerModelMetadata(baseUrl);
      metadataCache.set(baseUrl, { fetchedAt: Date.now(), result });
      return result;
    }

    /**
     * Resolves the concrete runtime model ID and endpoint for Thinking LLM or Fast LLM.
     */
    export async function resolveRuntimeModelForRole(
      role: "thinking" | "fast",
      settings: ModelSettings,
      options?: { forceRefresh?: boolean }
    ): Promise<ResolvedModelInfo & { baseUrl: string; apiKey: string }> {
      const endpoint = getRoleEndpointConfig(role, settings);
      const meta = await getCachedServerModelMetadata(endpoint.baseUrl, options?.forceRefresh);
      const resolved = resolveModelFromList(role, settings, meta.models);

      if (role === "fast" && resolved.source === "thinking_fallback") {
        const thinkingEndpoint = getRoleEndpointConfig("thinking", settings);
        return { ...resolved, ...thinkingEndpoint };
      }

      return { ...resolved, ...endpoint };
    }
