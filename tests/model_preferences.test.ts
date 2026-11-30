import { describe, it, expect } from "vitest";
import type { LoadedModelMetadata, ModelSettings } from "../src/db/schema";
import {
  estimateModelParamsBillions,
  getEffectivePreferences,
  resolveModelFromList,
} from "../src/utils/modelPreferences";

const BASE_SETTINGS: Pick<
  ModelSettings,
  | "llmModel"
  | "llmModelPreferences"
  | "scoutModel"
  | "scoutModelPreferences"
  | "preferLoadedModel"
  | "autoFallbackToAvailableModel"
  | "useCommonServerForThinking"
  | "useCommonServerForFast"
> = {
  llmModel: "gemma-4-12b",
  llmModelPreferences: ["gemma-4-12b", "qwen/qwen3-14b"],
  scoutModel: "qwen3.5-2b",
  scoutModelPreferences: ["qwen3.5-2b", "llama-3.2-3b"],
  preferLoadedModel: true,
  autoFallbackToAvailableModel: true,
  useCommonServerForThinking: true,
  useCommonServerForFast: true,
};

const SAMPLE_MODELS: LoadedModelMetadata[] = [
  {
    id: "nomic-embed-text-v1.5",
    displayName: "Nomic Embed Text",
    type: "embedding",
    paramsString: "137M",
    status: "loaded",
  },
  {
    id: "qwen/qwen3-14b",
    displayName: "Qwen 3 14B",
    type: "llm",
    paramsString: "14B",
    contextLength: 32768,
    status: "loaded",
  },
  {
    id: "gemma-4-12b",
    displayName: "Gemma 4 12B",
    type: "llm",
    paramsString: "12B",
    maxContextLength: 32768,
    status: "downloaded",
  },
  {
    id: "llama-3.2-3b",
    displayName: "Llama 3.2 3B",
    type: "llm",
    paramsString: "3B",
    contextLength: 8192,
    status: "loaded",
  },
];

describe("Ordered Model Preferences & Fallback Resolution", () => {
  it("normalizes and falls back to legacy single model strings", () => {
    expect(
      getEffectivePreferences("thinking", {
        llmModel: "qwen3-14b",
        llmModelPreferences: [],
        scoutModel: "",
        scoutModelPreferences: [],
      })
    ).toEqual(["qwen3-14b"]);

    expect(
      getEffectivePreferences("fast", {
        llmModel: "qwen3-14b",
        llmModelPreferences: ["qwen3-14b"],
        scoutModel: "qwen3-4b",
        scoutModelPreferences: [],
      })
    ).toEqual(["qwen3-4b"]);
  });

  it("prefers an already-loaded lower-rank preference over an unloaded #1 when preferLoadedModel is true", () => {
    const resolved = resolveModelFromList("thinking", BASE_SETTINGS, SAMPLE_MODELS);
    expect(resolved.modelId).toBe("qwen/qwen3-14b");
    expect(resolved.source).toBe("preference_loaded");
    expect(resolved.preferenceIndex).toBe(1);
  });

  it("picks the strict #1 downloaded model when preferLoadedModel is false", () => {
    const resolved = resolveModelFromList(
      "thinking",
      { ...BASE_SETTINGS, preferLoadedModel: false },
      SAMPLE_MODELS
    );
    expect(resolved.modelId).toBe("gemma-4-12b");
    expect(resolved.source).toBe("preference_downloaded");
    expect(resolved.preferenceIndex).toBe(0);
  });

  it("falls back to #2 Fast preference when #1 is not installed", () => {
    const resolved = resolveModelFromList("fast", BASE_SETTINGS, SAMPLE_MODELS);
    expect(resolved.modelId).toBe("llama-3.2-3b");
    expect(resolved.source).toBe("preference_loaded");
    expect(resolved.preferenceIndex).toBe(1);
  });

  it("auto-selects largest loaded LLM for Thinking and smallest loaded LLM for Fast when no preferences match", () => {
    const settings = {
      ...BASE_SETTINGS,
      llmModel: "missing-model-a",
      llmModelPreferences: ["missing-model-a"],
      scoutModel: "missing-fast-b",
      scoutModelPreferences: ["missing-fast-b"],
    };

    const thinking = resolveModelFromList("thinking", settings, SAMPLE_MODELS);
    expect(thinking.modelId).toBe("qwen/qwen3-14b");
    expect(thinking.source).toBe("auto_fallback_loaded");

    const fast = resolveModelFromList("fast", settings, SAMPLE_MODELS);
    expect(fast.modelId).toBe("llama-3.2-3b");
    expect(fast.source).toBe("auto_fallback_loaded");
  });

  it("never picks an embedding model during LLM auto-fallback", () => {
    const onlyEmbeddingModels: LoadedModelMetadata[] = [
      {
        id: "nomic-embed-text-v1.5",
        displayName: "Nomic Embed Text",
        type: "embedding",
        paramsString: "137M",
        status: "loaded",
      },
    ];
    const resolved = resolveModelFromList("thinking", BASE_SETTINGS, onlyEmbeddingModels);
    expect(resolved.modelId).toBe("gemma-4-12b");
    expect(resolved.source).toBe("configured_direct");
  });

  it("falls back Fast LLM cleanly to resolved Thinking LLM when Fast preferences are empty", () => {
    const settings = {
      ...BASE_SETTINGS,
      scoutModel: "",
      scoutModelPreferences: [],
    };
    const resolved = resolveModelFromList("fast", settings, SAMPLE_MODELS);
    expect(resolved.modelId).toBe("qwen/qwen3-14b");
    expect(resolved.source).toBe("thinking_fallback");
  });

  it("respects autoFallbackToAvailableModel = false when preferences are missing", () => {
    const settings = {
      ...BASE_SETTINGS,
      llmModel: "nonexistent-model",
      llmModelPreferences: ["nonexistent-model"],
      autoFallbackToAvailableModel: false,
    };
    const resolved = resolveModelFromList("thinking", settings, SAMPLE_MODELS);
    expect(resolved.modelId).toBe("nonexistent-model");
    expect(resolved.source).toBe("configured_direct");
  });

  it("estimates parameter sizes from B/M tokens", () => {
    expect(estimateModelParamsBillions({ id: "foo", paramsString: "14B" })).toBe(14);
    expect(estimateModelParamsBillions({ id: "qwen/qwen3-3.5b" })).toBe(3.5);
    expect(estimateModelParamsBillions({ id: "embed", paramsString: "137M" })).toBeCloseTo(0.137);
  });
});
