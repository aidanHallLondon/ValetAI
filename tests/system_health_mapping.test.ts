import { describe, it, expect } from "vitest";
import type { SystemEngineHealthResponse } from "../src/utils/engineHealth";
import {
  deriveSystemHealthSummary,
  getContextualWarningsForTab,
} from "../src/ui/utils/systemHealthMapping";

function makeHealth(
  overrides: Partial<SystemEngineHealthResponse> = {}
): SystemEngineHealthResponse {
  return {
    processes: [
      { name: "ui", running: true, status: "online", mode: "pm2", health: "healthy" },
      { name: "agent", running: true, status: "online", mode: "pm2", health: "healthy" },
      { name: "gatherer", running: true, status: "scheduled (cron)", mode: "pm2", health: "healthy" },
    ],
    allHealthy: true,
    downProcesses: [],
    failingProcesses: [],
    aiServer: { online: true, url: "http://localhost:1234/v1" },
    warnings: [],
    isPaused: false,
    checkedAt: "2026-11-29T14:00:00.000Z",
    ...overrides,
  };
}

describe("System Health Bubbling Mapping", () => {
  it("reports healthy overall and empty tab/group indicators when nominal", () => {
    const summary = deriveSystemHealthSummary(makeHealth(), false, {
      ai: { online: true, hasLlmLoaded: true, hasEmbeddingLoaded: true },
    });

    expect(summary.overall.severity).toBe("healthy");
    expect(summary.tabStatus).toEqual({});
    expect(summary.groupStatus).toEqual({});
  });

  it("bubbles AI offline and connection warnings up through Models & Server, Thinking, Status, and Settings", () => {
    const health = makeHealth({
      allHealthy: false,
      failingProcesses: ["agent"],
      aiServer: { online: false, url: "http://localhost:1234/v1", error: "fetch failed" },
      processes: [
        { name: "ui", running: true, status: "online", mode: "pm2", health: "healthy" },
        { name: "agent", running: true, status: "online", mode: "pm2", health: "failing", recentFailures: 5 },
        { name: "gatherer", running: true, status: "scheduled (cron)", mode: "pm2", health: "healthy" },
      ],
      warnings: [
        {
          engine: "agent",
          severity: "error",
          summary: "Agent engine failing",
          detail: "Last 5 articles failed: Cannot connect to API",
        },
        {
          engine: "ai",
          severity: "error",
          summary: "AI server unreachable",
          detail: "Cannot reach http://localhost:1234/v1",
        },
      ],
    });

    const summary = deriveSystemHealthSummary(health, false);
    expect(summary.overall.severity).toBe("error");
    expect(summary.tabStatus.status).toBe("error");
    expect(summary.tabStatus["ai-models"]).toBe("error");
    expect(summary.tabStatus["ai-status"]).toBe("error");
    expect(summary.tabStatus.queue).toBe("error");
    expect(summary.groupStatus.thinking).toBe("error");
    expect(summary.groupStatus.library).toBe("error");
    expect(summary.groupStatus.curation).toBeUndefined();

    expect(getContextualWarningsForTab("ai-models", health)).toHaveLength(2);
    expect(getContextualWarningsForTab("queue", health)).toHaveLength(2);
    expect(getContextualWarningsForTab("gatherer", health)).toEqual([]);
  });

  it("bubbles gatherer warnings into Sources, Curation, Status, and Settings", () => {
    const health = makeHealth({
      allHealthy: false,
      failingProcesses: ["gatherer"],
      processes: [
        { name: "ui", running: true, status: "online", mode: "pm2", health: "healthy" },
        { name: "agent", running: true, status: "online", mode: "pm2", health: "healthy" },
        { name: "gatherer", running: true, status: "scheduled (cron)", mode: "pm2", health: "degraded" },
      ],
      warnings: [
        {
          engine: "gatherer",
          severity: "warning",
          summary: "Gatherer degraded",
          detail: "3/6 feeds repeatedly failing",
        },
      ],
    });

    const summary = deriveSystemHealthSummary(health, false);
    expect(summary.overall.severity).toBe("warning");
    expect(summary.tabStatus.gatherer).toBe("warning");
    expect(summary.tabStatus.status).toBe("warning");
    expect(summary.groupStatus.curation).toBe("warning");
    expect(getContextualWarningsForTab("gatherer", health)).toHaveLength(1);
  });

  it("surfaces unloaded model warnings directly on Models & Server when inference server is online", () => {
    const telemetry = {
      ai: {
        online: true,
        expectedLlmModel: "qwen3-14b",
        expectedEmbeddingModel: "bge-m3",
        hasLlmLoaded: false,
        hasEmbeddingLoaded: true,
      },
    };
    const health = makeHealth();
    const summary = deriveSystemHealthSummary(health, false, telemetry);
    expect(summary.tabStatus["ai-models"]).toBe("warning");
    expect(summary.groupStatus.thinking).toBe("warning");

    const modelWarnings = getContextualWarningsForTab("ai-models", health, telemetry);
    expect(modelWarnings).toHaveLength(1);
    expect(modelWarnings[0].summary).toBe("Thinking LLM not loaded");
  });

  it("bubbles paused state across Status, Queue, Models & Server, Tools, Library, and Thinking", () => {
    const health = makeHealth({ isPaused: true });
    const summary = deriveSystemHealthSummary(health, true);

    expect(summary.isPaused).toBe(true);
    expect(summary.overall.severity).toBe("paused");
    expect(summary.tabStatus.status).toBe("warning");
    expect(summary.tabStatus.queue).toBe("warning");
    expect(summary.tabStatus["ai-models"]).toBe("warning");
    expect(summary.tabStatus["ai-rag"]).toBe("warning");
    expect(summary.tabStatus.gatherer).toBeUndefined();
    expect(summary.tabStatus["ai-status"]).toBeUndefined();
    expect(summary.groupStatus).toEqual({
      curation: undefined,
      library: "warning",
      thinking: "warning",
    });

    expect(getContextualWarningsForTab("queue", health, null, true)[0]?.summary).toBe(
      "Background processing paused"
    );
    expect(getContextualWarningsForTab("ai-models", health, null, true)[0]?.summary).toBe(
      "Background processing paused"
    );
    expect(getContextualWarningsForTab("ai-rag", health, null, true)[0]?.summary).toBe(
      "Background processing paused"
    );
    expect(getContextualWarningsForTab("gatherer", health, null, true)).toEqual([]);
    expect(getContextualWarningsForTab("ai-status", health, null, true)).toEqual([]);
  });
});
