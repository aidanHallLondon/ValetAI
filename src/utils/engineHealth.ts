export type EngineHealthLevel = "healthy" | "degraded" | "failing" | "down";

export interface ProcessHealthItem {
  name: "ui" | "agent" | "gatherer";
  running: boolean;
  status: string;
  mode: "pm2" | "dev" | "none";
  health: EngineHealthLevel;
  issue?: string;
  recentFailures?: number;
  lastActivityAt?: string | null;
}

export interface EngineWarning {
  engine: "ui" | "agent" | "gatherer" | "ai";
  severity: "error" | "warning";
  summary: string;
  detail: string;
}

export interface AiServerHealth {
  online: boolean;
  url: string;
  error?: string;
}

export interface SystemEngineHealthResponse {
  processes: ProcessHealthItem[];
  allHealthy: boolean;
  downProcesses: string[];
  failingProcesses: string[];
  aiServer: AiServerHealth;
  warnings: EngineWarning[];
  isPaused: boolean;
  checkedAt: string;
}

export interface EngineHealthSnapshot {
  uiMode: "pm2" | "dev";
  agentProc: {
    running: boolean;
    status: string;
    mode: "pm2" | "dev" | "none";
    exitCode?: number;
    unstableRestarts?: number;
  };
  gathererProc: {
    running: boolean;
    status: string;
    mode: "pm2" | "dev" | "none";
    exitCode?: number;
    isCronScheduled?: boolean;
  };
  recentContent: Array<{
    id: number;
    status: string;
    error_message: string | null;
    updated_at: string;
  }>;
  pendingQueue: {
    count: number;
    oldestCreatedAt: string | null;
  };
  sourcesSummary: {
    enabledCount: number;
    failingCount: number;
    persistentFailingCount: number;
    lastFetchedAt: string | null;
    sampleError: string | null;
  };
  aiServer: AiServerHealth;
  aiServerVerifiedAt?: string | null;
  isPaused: boolean;
  nowMs?: number;
}

function parseSqliteUtcMs(ts: string | null | undefined): number | null {
  if (!ts) return null;
  const normalized = ts.includes("T") ? ts : `${ts.replace(" ", "T")}Z`;
  const parsed = Date.parse(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Evaluates live process, agent, gatherer, and inference server health from snapshot telemetry.
 */
export function evaluateEngineHealth(
  input: EngineHealthSnapshot
): SystemEngineHealthResponse {
  const nowMs = input.nowMs ?? Date.now();
  const warnings: EngineWarning[] = [];

  // 1. UI engine (responding to this request)
  const uiItem: ProcessHealthItem = {
    name: "ui",
    running: true,
    status: "online",
    mode: input.uiMode,
    health: "healthy",
  };

  // 2. Agent engine
  let consecutiveFailures = 0;
  let latestAgentError: string | null = null;
  for (const row of input.recentContent) {
    if (row.status === "failed") {
      consecutiveFailures += 1;
      if (!latestAgentError && row.error_message) {
        latestAgentError = row.error_message;
      }
    } else {
      break;
    }
  }

  const lastAgentUpdatedAt = input.recentContent[0]?.updated_at ?? null;
  const lastAgentMs = parseSqliteUtcMs(lastAgentUpdatedAt);
  const oldestPendingMs = parseSqliteUtcMs(input.pendingQueue.oldestCreatedAt);
  const tenMinutesMs = 10 * 60 * 1000;
  const pendingStalled =
    !input.isPaused &&
    input.pendingQueue.count > 0 &&
    oldestPendingMs !== null &&
    nowMs - oldestPendingMs > tenMinutesMs &&
    (lastAgentMs === null || nowMs - lastAgentMs > tenMinutesMs);

  let agentHealth: EngineHealthLevel = "healthy";
  let agentIssue: string | undefined;

  if (!input.agentProc.running) {
    agentHealth = "down";
    agentIssue = "Agent worker is not running";
    warnings.push({
      engine: "agent",
      severity: "error",
      summary: "Agent engine stopped",
      detail: "Background AI worker is offline. Run `pm2 start ecosystem.config.js`.",
    });
  } else if ((input.agentProc.unstableRestarts ?? 0) >= 3) {
    agentHealth = "failing";
    agentIssue = `Crash-looping (${input.agentProc.unstableRestarts} unstable restarts)`;
    warnings.push({
      engine: "agent",
      severity: "error",
      summary: "Agent engine crashing",
      detail: agentIssue,
    });
  } else if (!input.isPaused && consecutiveFailures >= 3) {
    const aiServerVerifiedMs = parseSqliteUtcMs(input.aiServerVerifiedAt);
    const recoveredAfterTest =
      input.aiServer.online &&
      aiServerVerifiedMs !== null &&
      lastAgentMs !== null &&
      aiServerVerifiedMs > lastAgentMs;

    if (recoveredAfterTest) {
      agentHealth = "degraded";
      agentIssue = `Last ${consecutiveFailures} articles failed before your server test. AI server is verified — retry failed articles or wait for the next article to clear.`;
      warnings.push({
        engine: "agent",
        severity: "warning",
        summary: "Agent recovering",
        detail: agentIssue,
      });
    } else {
      agentHealth = "failing";
      const errSuffix = latestAgentError ? `: ${latestAgentError}` : "";
      let guidance = "";
      if (latestAgentError && /bad request|400|context|model/i.test(latestAgentError)) {
        guidance =
          " Try increasing Context Window, assigning a model with larger context, or ensuring the model is loaded — then click Retry failed articles.";
      } else if (latestAgentError && /connect|econnrefused|fetch failed|unreachable/i.test(latestAgentError)) {
        guidance = " Verify the server is running in Server List above, then click Retry failed articles.";
      }
      agentIssue = `Last ${consecutiveFailures} articles failed${errSuffix}.${guidance}`;
      warnings.push({
        engine: "agent",
        severity: "error",
        summary: "Agent engine failing",
        detail: agentIssue,
      });
    }
  } else if (pendingStalled) {
    agentHealth = "degraded";
    agentIssue = `${input.pendingQueue.count} pending item(s) stalled for >10m`;
    warnings.push({
      engine: "agent",
      severity: "warning",
      summary: "Agent queue stalled",
      detail: agentIssue,
    });
  }

  const agentItem: ProcessHealthItem = {
    name: "agent",
    running: input.agentProc.running,
    status: input.agentProc.status,
    mode: input.agentProc.mode,
    health: agentHealth,
    ...(agentIssue ? { issue: agentIssue } : {}),
    recentFailures: consecutiveFailures,
    lastActivityAt: lastAgentUpdatedAt,
  };

  // 3. Gatherer engine
  const { enabledCount, failingCount, persistentFailingCount, lastFetchedAt, sampleError } =
    input.sourcesSummary;
  const lastFetchedMs = parseSqliteUtcMs(lastFetchedAt);
  const sixtyMinutesMs = 60 * 60 * 1000;

  let gathererRunning = input.gathererProc.running;
  let gathererStatus = input.gathererProc.status;
  let gathererHealth: EngineHealthLevel = "healthy";
  let gathererIssue: string | undefined;

  if (
    input.gathererProc.isCronScheduled &&
    typeof input.gathererProc.exitCode === "number" &&
    input.gathererProc.exitCode !== 0
  ) {
    gathererRunning = false;
    gathererStatus = `errored (exit ${input.gathererProc.exitCode})`;
    gathererHealth = "failing";
    gathererIssue = `Last scheduled harvest crashed (exit code ${input.gathererProc.exitCode})`;
    warnings.push({
      engine: "gatherer",
      severity: "error",
      summary: "Gatherer engine failing",
      detail: gathererIssue,
    });
  } else if (!input.gathererProc.running) {
    gathererHealth = "down";
    gathererIssue = "Gatherer scheduler is not running";
    warnings.push({
      engine: "gatherer",
      severity: "error",
      summary: "Gatherer engine stopped",
      detail: "Scheduled RSS harvester is offline. Run `pm2 start ecosystem.config.js`.",
    });
  } else if (enabledCount > 0 && failingCount >= enabledCount) {
    gathererHealth = "failing";
    const errSuffix = sampleError ? `: ${sampleError}` : "";
    gathererIssue = `All ${enabledCount} active feed(s) failing${errSuffix}`;
    warnings.push({
      engine: "gatherer",
      severity: "error",
      summary: "Gatherer engine failing",
      detail: gathererIssue,
    });
  } else if (enabledCount >= 3 && persistentFailingCount >= Math.ceil(enabledCount * 0.5)) {
    gathererHealth = "degraded";
    gathererIssue = `${persistentFailingCount}/${enabledCount} feeds repeatedly failing`;
    warnings.push({
      engine: "gatherer",
      severity: "warning",
      summary: "Gatherer degraded",
      detail: sampleError ? `${gathererIssue} (e.g. ${sampleError})` : gathererIssue,
    });
  } else if (
    !input.isPaused &&
    enabledCount > 0 &&
    (lastFetchedMs === null || nowMs - lastFetchedMs > sixtyMinutesMs)
  ) {
    gathererHealth = "degraded";
    gathererIssue = "No feed harvest recorded in the last 60 minutes";
    warnings.push({
      engine: "gatherer",
      severity: "warning",
      summary: "Gatherer stale",
      detail: gathererIssue,
    });
  }

  const gathererItem: ProcessHealthItem = {
    name: "gatherer",
    running: gathererRunning,
    status: gathererStatus,
    mode: input.gathererProc.mode,
    health: gathererHealth,
    ...(gathererIssue ? { issue: gathererIssue } : {}),
    recentFailures: failingCount,
    lastActivityAt: lastFetchedAt,
  };

  // 4. AI Inference server reachability
  if (!input.isPaused && !input.aiServer.online) {
    const errPart = input.aiServer.error ? ` (${input.aiServer.error})` : "";
    warnings.push({
      engine: "ai",
      severity: "error",
      summary: "AI server unreachable",
      detail: `Cannot reach ${input.aiServer.url}${errPart}. Start LM Studio Local Server or verify your Base URL.`,
    });
  }

  const processes: ProcessHealthItem[] = [uiItem, agentItem, gathererItem];
  const downProcesses = processes.filter((p) => !p.running).map((p) => p.name);
  const failingProcesses = processes
    .filter((p) => p.running && (p.health === "failing" || p.health === "degraded"))
    .map((p) => p.name);

  return {
    processes,
    allHealthy:
      downProcesses.length === 0 &&
      failingProcesses.length === 0 &&
      warnings.length === 0,
    downProcesses,
    failingProcesses,
    aiServer: input.aiServer,
    warnings,
    isPaused: input.isPaused,
    checkedAt: new Date(nowMs).toISOString(),
  };
}
