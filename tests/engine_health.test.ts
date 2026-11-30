import { describe, it, expect } from "vitest";
import { evaluateEngineHealth, type EngineHealthSnapshot } from "../src/utils/engineHealth";

const FIXED_NOW = Date.parse("2026-11-28T10:00:00Z");

function makeHealthySnapshot(
  overrides: Partial<EngineHealthSnapshot> = {}
): EngineHealthSnapshot {
  return {
    uiMode: "pm2",
    agentProc: { running: true, status: "online", mode: "pm2", unstableRestarts: 0 },
    gathererProc: {
      running: true,
      status: "scheduled (cron)",
      mode: "pm2",
      exitCode: 0,
      isCronScheduled: true,
    },
    recentContent: [
      {
        id: 102,
        status: "completed",
        error_message: null,
        updated_at: "2026-11-28 09:55:00",
      },
      {
        id: 101,
        status: "completed",
        error_message: null,
        updated_at: "2026-11-28 09:50:00",
      },
    ],
    pendingQueue: { count: 0, oldestCreatedAt: null },
    sourcesSummary: {
      enabledCount: 10,
      failingCount: 2,
      persistentFailingCount: 1,
      lastFetchedAt: "2026-11-28 09:50:00",
      sampleError: null,
    },
    aiServer: { online: true, url: "http://localhost:1234/v1" },
    isPaused: false,
    nowMs: FIXED_NOW,
    ...overrides,
  };
}

describe("Engine Health Evaluator", () => {
  it("reports healthy when UI, agent, gatherer, and AI server are working", () => {
    const result = evaluateEngineHealth(makeHealthySnapshot());
    expect(result.allHealthy).toBe(true);
    expect(result.downProcesses).toEqual([]);
    expect(result.failingProcesses).toEqual([]);
    expect(result.warnings).toEqual([]);
    expect(result.processes.every((p) => p.health === "healthy")).toBe(true);
  });

  it("flags agent failing when PM2 process is online but last 3+ articles failed", () => {
    const result = evaluateEngineHealth(
      makeHealthySnapshot({
        recentContent: [
          {
            id: 3232,
            status: "failed",
            error_message: "Cannot connect to API",
            updated_at: "2026-11-28 09:58:00",
          },
          {
            id: 3231,
            status: "failed",
            error_message: "Cannot connect to API",
            updated_at: "2026-11-28 09:57:00",
          },
          {
            id: 3230,
            status: "failed",
            error_message: "Cannot connect to API",
            updated_at: "2026-11-28 09:56:00",
          },
          {
            id: 3229,
            status: "completed",
            error_message: null,
            updated_at: "2026-11-28 09:55:00",
          },
        ],
      })
    );

    expect(result.allHealthy).toBe(false);
    expect(result.failingProcesses).toEqual(["agent"]);
    const agent = result.processes.find((p) => p.name === "agent");
    expect(agent?.health).toBe("failing");
    expect(agent?.issue).toContain("Last 3 articles failed");
    expect(agent?.issue).toContain("Cannot connect to API");
    expect(result.warnings.some((w) => w.engine === "agent" && w.severity === "error")).toBe(true);
  });

  it("flags agent down when process is stopped", () => {
    const result = evaluateEngineHealth(
      makeHealthySnapshot({
        agentProc: { running: false, status: "not running", mode: "none" },
      })
    );

    expect(result.allHealthy).toBe(false);
    expect(result.downProcesses).toEqual(["agent"]);
    expect(result.warnings.some((w) => w.engine === "agent" && w.summary === "Agent engine stopped")).toBe(true);
  });

  it("flags gatherer failing when last cron exit code is non-zero", () => {
    const result = evaluateEngineHealth(
      makeHealthySnapshot({
        gathererProc: {
          running: true,
          status: "scheduled (cron)",
          mode: "pm2",
          exitCode: 1,
          isCronScheduled: true,
        },
      })
    );

    expect(result.allHealthy).toBe(false);
    expect(result.downProcesses).toEqual(["gatherer"]);
    const gatherer = result.processes.find((p) => p.name === "gatherer");
    expect(gatherer?.running).toBe(false);
    expect(gatherer?.health).toBe("failing");
    expect(gatherer?.status).toBe("errored (exit 1)");
  });

  it("flags gatherer failing when all active feeds fail", () => {
    const result = evaluateEngineHealth(
      makeHealthySnapshot({
        sourcesSummary: {
          enabledCount: 5,
          failingCount: 5,
          persistentFailingCount: 5,
          lastFetchedAt: "2026-11-28 09:55:00",
          sampleError: "BBC News: Request timed out",
        },
      })
    );

    expect(result.allHealthy).toBe(false);
    expect(result.failingProcesses).toEqual(["gatherer"]);
    const gatherer = result.processes.find((p) => p.name === "gatherer");
    expect(gatherer?.health).toBe("failing");
    expect(gatherer?.issue).toContain("All 5 active feed(s) failing");
  });

  it("flags both engines plus AI server when both are failing simultaneously", () => {
    const result = evaluateEngineHealth(
      makeHealthySnapshot({
        recentContent: [
          { id: 10, status: "failed", error_message: "Cannot connect to API", updated_at: "2026-11-28 09:59:00" },
          { id: 9, status: "failed", error_message: "Cannot connect to API", updated_at: "2026-11-28 09:58:00" },
          { id: 8, status: "failed", error_message: "Cannot connect to API", updated_at: "2026-11-28 09:57:00" },
        ],
        sourcesSummary: {
          enabledCount: 4,
          failingCount: 4,
          persistentFailingCount: 4,
          lastFetchedAt: "2026-11-28 09:55:00",
          sampleError: "Feed error",
        },
        aiServer: { online: false, url: "http://localhost:1234/v1", error: "fetch failed" },
      })
    );

    expect(result.allHealthy).toBe(false);
    expect(result.failingProcesses).toEqual(["agent", "gatherer"]);
    expect(result.warnings.map((w) => w.engine)).toEqual(["agent", "gatherer", "ai"]);
  });

  it("suppresses AI offline warnings when background processing is paused", () => {
    const result = evaluateEngineHealth(
      makeHealthySnapshot({
        isPaused: true,
        aiServer: { online: false, url: "http://localhost:1234/v1", error: "fetch failed" },
      })
    );

    expect(result.allHealthy).toBe(true);
    expect(result.warnings).toEqual([]);
  });

  it("downgrades agent to degraded warning after AI server test verifies recovery", () => {
    const result = evaluateEngineHealth(
      makeHealthySnapshot({
        recentContent: [
          {
            id: 3449,
            status: "failed",
            error_message: "Cannot connect to API",
            updated_at: "2026-11-28 09:50:00",
          },
          {
            id: 3448,
            status: "failed",
            error_message: "Cannot connect to API",
            updated_at: "2026-11-28 09:49:00",
          },
          {
            id: 3447,
            status: "failed",
            error_message: "Cannot connect to API",
            updated_at: "2026-11-28 09:48:00",
          },
        ],
        aiServer: { online: true, url: "http://localhost:1234/v1" },
        aiServerVerifiedAt: "2026-11-28T09:55:00.000Z",
      })
    );

    expect(result.allHealthy).toBe(false);
    const agent = result.processes.find((p) => p.name === "agent");
    expect(agent?.health).toBe("degraded");
    expect(agent?.recentFailures).toBe(3);
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0]).toMatchObject({
      engine: "agent",
      severity: "warning",
      summary: "Agent recovering",
    });
  });

  it("keeps agent failing when a failure occurs after the last AI server test", () => {
    const result = evaluateEngineHealth(
      makeHealthySnapshot({
        recentContent: [
          {
            id: 3450,
            status: "failed",
            error_message: "Cannot connect to API",
            updated_at: "2026-11-28 09:58:00",
          },
          {
            id: 3449,
            status: "failed",
            error_message: "Cannot connect to API",
            updated_at: "2026-11-28 09:49:00",
          },
          {
            id: 3448,
            status: "failed",
            error_message: "Cannot connect to API",
            updated_at: "2026-11-28 09:48:00",
          },
        ],
        aiServer: { online: true, url: "http://localhost:1234/v1" },
        aiServerVerifiedAt: "2026-11-28T09:55:00.000Z",
      })
    );

    const agent = result.processes.find((p) => p.name === "agent");
    expect(agent?.health).toBe("failing");
    expect(result.warnings[0]?.severity).toBe("error");
  });

  it("keeps agent failing when AI server is offline even with prior verification", () => {
    const result = evaluateEngineHealth(
      makeHealthySnapshot({
        recentContent: [
          {
            id: 3449,
            status: "failed",
            error_message: "Cannot connect to API",
            updated_at: "2026-11-28 09:50:00",
          },
          {
            id: 3448,
            status: "failed",
            error_message: "Cannot connect to API",
            updated_at: "2026-11-28 09:49:00",
          },
          {
            id: 3447,
            status: "failed",
            error_message: "Cannot connect to API",
            updated_at: "2026-11-28 09:48:00",
          },
        ],
        aiServer: { online: false, url: "http://localhost:1234/v1", error: "fetch failed" },
        aiServerVerifiedAt: "2026-11-28T09:55:00.000Z",
      })
    );

    const agent = result.processes.find((p) => p.name === "agent");
    expect(agent?.health).toBe("failing");
    expect(result.warnings.some((w) => w.engine === "agent" && w.severity === "error")).toBe(true);
  });

  it("clears agent errors immediately once a newer article completes", () => {
    const result = evaluateEngineHealth(
      makeHealthySnapshot({
        recentContent: [
          {
            id: 3449,
            status: "completed",
            error_message: null,
            updated_at: "2026-11-28 09:59:00",
          },
          {
            id: 3448,
            status: "failed",
            error_message: "Cannot connect to API",
            updated_at: "2026-11-28 09:49:00",
          },
          {
            id: 3447,
            status: "failed",
            error_message: "Cannot connect to API",
            updated_at: "2026-11-28 09:48:00",
          },
          {
            id: 3446,
            status: "failed",
            error_message: "Cannot connect to API",
            updated_at: "2026-11-28 09:47:00",
          },
        ],
      })
    );

    expect(result.allHealthy).toBe(true);
    const agent = result.processes.find((p) => p.name === "agent");
    expect(agent?.health).toBe("healthy");
    expect(agent?.recentFailures).toBe(0);
    expect(result.warnings).toEqual([]);
  });
});
