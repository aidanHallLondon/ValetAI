import React from "react";
import type { EngineHealthLevel, SystemEngineHealthResponse } from "../../utils/engineHealth";
import type { SettingsTab } from "../utils/settingsNavigation";
import {
  deriveSystemHealthSummary,
  resolveEngineTarget,
  resolveWarningTarget,
} from "../utils/systemHealthMapping";
import { useSystemHealth } from "../context/SystemHealthContext";

export interface SystemStatusSectionProps {
  /** Optional navigation handler to open the Settings page responsible for fixing an issue. */
  onNavigateToTab?: (tab: SettingsTab) => void;
  /** Optional live telemetry object used to flag unloaded models. */
  telemetry?: {
    ai?: {
      online?: boolean;
      expectedLlmModel?: string;
      expectedEmbeddingModel?: string;
      hasLlmLoaded?: boolean;
      hasEmbeddingLoaded?: boolean;
    };
  } | null;
  /** Controlled health payload for Storybook previews. */
  health?: SystemEngineHealthResponse | null;
  /** Controlled pause state override for Storybook previews. */
  isPaused?: boolean;
  /** Controlled pause toggle callback for Storybook previews. */
  onTogglePause?: (nextPaused: boolean) => void;
  /** Controlled re-check callback for Storybook previews. */
  onRefresh?: () => void;
  /** Controlled failed-article retry callback for Storybook previews. */
  onRetryFailed?: () => void;
}

function formatProcessHealthLabel(proc: {
  running: boolean;
  status: string;
  health?: EngineHealthLevel;
  issue?: string;
}): {
  text: string;
  level: EngineHealthLevel;
} {
  const level: EngineHealthLevel = proc.health || (proc.running ? "healthy" : "down");
  if (level === "down") return { text: "Down", level };
  if (level === "failing") return { text: "Failing", level };
  if (level === "degraded") {
    const text = proc.issue && /verified|recover/i.test(proc.issue) ? "Recovering" : "Degraded";
    return { text, level };
  }
  return { text: proc.status || "Healthy", level: "healthy" };
}

/**
 * Displays live engine status, pause controls, and direct remediation links in Settings.
 */
export function SystemStatusSection({
  onNavigateToTab,
  telemetry,
  health: controlledHealth,
  isPaused: controlledPaused,
  onTogglePause: controlledTogglePause,
  onRefresh: controlledRefresh,
  onRetryFailed: controlledRetryFailed,
}: SystemStatusSectionProps) {
  const ctx = useSystemHealth();

  const isControlledHealth = controlledHealth !== undefined;
  const health = isControlledHealth ? controlledHealth : ctx.health;
  const effectivePaused =
    controlledPaused ?? (isControlledHealth ? health?.isPaused : undefined) ?? ctx.isPaused;

  const summary = deriveSystemHealthSummary(health, effectivePaused, telemetry);
  const warnings = health?.warnings || [];
  const agentProc = health?.processes.find((p) => p.name === "agent");
  const hasIssues = warnings.length > 0 || summary.overall.severity === "error" || summary.overall.severity === "warning";

  const handleTogglePause = () => {
    if (controlledTogglePause) {
      controlledTogglePause(!effectivePaused);
      return;
    }
    void ctx.togglePause(!effectivePaused);
  };

  const handleRefresh = () => {
    if (controlledRefresh) {
      controlledRefresh();
      return;
    }
    void ctx.refreshHealth(true);
  };

  const handleRetryFailed = () => {
    if (controlledRetryFailed) {
      controlledRetryFailed();
      return;
    }
    void ctx.retryFailed();
  };

  const checkedTime = health?.checkedAt
    ? new Date(health.checkedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })
    : null;

  return (
    <div className="system-status-section admin-pane">
      {/* Header Strip */}
      <div className="system-status-header-strip">
        <div className="system-status-header-copy">
          <div className="system-status-title-row">
            <h3 className="sources-page-title">System Status</h3>
            <span className={`system-status-summary-pill is-${summary.overall.severity}`}>
              {summary.overall.severity === "healthy" ? "Nominal" : summary.overall.label}
            </span>
          </div>
          <p className="muted">
            Live health across background engines, inference server, and processing queue.
            {checkedTime ? ` Last checked at ${checkedTime}.` : ""}
          </p>
        </div>

        <button
          type="button"
          className="secondary-btn system-status-recheck-btn"
          disabled={!isControlledHealth && ctx.isRefreshing}
          onClick={handleRefresh}
        >
          {!isControlledHealth && ctx.isRefreshing ? "Checking…" : "↺ Re-check"}
        </button>
      </div>

      {/* Background Processing Control Card */}
      <section
        className={`admin-card system-status-control-card ${effectivePaused ? "is-paused" : ""}`.trim()}
        aria-label="Background processing controls"
      >
        <div className="process-status-action-bar system-status-action-bar">
          <div className="process-status-action-copy">
            <div className="process-status-action-title">
              {effectivePaused && (
                <svg
                  className="system-status-paused-icon"
                  width="15"
                  height="15"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
                  <line x1="12" y1="9" x2="12" y2="13" />
                  <line x1="12" y1="17" x2="12.01" y2="17" />
                </svg>
              )}
              <span>
                {effectivePaused ? "Background processing paused" : "Background processing active"}
              </span>
            </div>
            <div className="process-status-action-desc">
              {effectivePaused
                ? "Gathering and AI reading are suspended."
                : "Pause background harvesting and AI analysis to save GPU memory or tokens."}
            </div>
          </div>
          <button
            type="button"
            className={`primary-btn process-status-pause-btn ${effectivePaused ? "is-paused" : "is-active"}`}
            disabled={!isControlledHealth && ctx.isTogglingPause}
            onClick={handleTogglePause}
          >
            <span aria-hidden="true">{effectivePaused ? "▶" : "⏸"}</span>
            <span>{effectivePaused ? "Resume" : "Pause"}</span>
          </button>
        </div>
      </section>

      {/* Active Warnings & Issues */}
      {warnings.length > 0 && (
        <section className="admin-card system-status-warnings-card" aria-label="Active warnings and errors">
          <h4 className="system-status-card-heading">Active Issues ({warnings.length})</h4>
          <ul className="process-status-warning-list">
            {warnings.map((w, idx) => {
              const target = resolveWarningTarget(w);
              const showRetryBtn =
                w.engine === "agent" &&
                (agentProc?.recentFailures ?? 0) > 0 &&
                health?.aiServer?.online !== false &&
                (!isControlledHealth || Boolean(controlledRetryFailed));

              return (
                <li
                  key={`${w.engine}-${idx}`}
                  className={`process-status-warning-item is-${w.severity}`}
                >
                  <div className="process-status-warning-title">{w.summary}</div>
                  <div className="process-status-warning-detail">{w.detail}</div>
                  {(onNavigateToTab || showRetryBtn) && (
                    <div className="process-status-warning-actions">
                      {showRetryBtn && (
                        <button
                          type="button"
                          className="process-status-warning-action-btn"
                          disabled={!isControlledHealth && ctx.isRetryingFailed}
                          onClick={handleRetryFailed}
                        >
                          {!isControlledHealth && ctx.isRetryingFailed
                            ? "Retrying…"
                            : "Retry failed articles"}
                        </button>
                      )}
                      {onNavigateToTab && (
                        <button
                          type="button"
                          className="process-status-warning-link"
                          onClick={() => onNavigateToTab(target.tab)}
                        >
                          {target.label}
                        </button>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {/* Engines & AI Server Overview */}
      <section className="admin-card system-status-engines-card" aria-label="Background engines">
        <h4 className="system-status-card-heading">Engines &amp; Services</h4>
        {health ? (
          <div className="process-status-engine-list system-status-engine-grid">
            {health.processes.map((proc) => {
              const rawBadge = formatProcessHealthLabel(proc);
              const badge =
                effectivePaused &&
                rawBadge.level === "healthy" &&
                (proc.name === "agent" || proc.name === "gatherer")
                  ? { text: "Paused", level: "degraded" as EngineHealthLevel }
                  : rawBadge;
              const displayName =
                proc.name === "ui"
                  ? "UI Server"
                  : proc.name === "agent"
                    ? "Agents"
                    : proc.name.charAt(0).toUpperCase() + proc.name.slice(1);
              const targetTab = resolveEngineTarget(proc.name);

              const content = (
                <>
                  <div className="process-status-engine-meta">
                    <span className="process-status-engine-name">{displayName}</span>
                    <span className="process-status-engine-mode">
                      {proc.issue || proc.mode}
                    </span>
                  </div>
                  <span className={`process-status-pill is-${badge.level}`}>{badge.text}</span>
                </>
              );

              if (onNavigateToTab) {
                return (
                  <button
                    key={proc.name}
                    type="button"
                    className="process-status-engine-row is-clickable"
                    onClick={() => onNavigateToTab(targetTab)}
                    title={`Open Settings for ${displayName}`}
                  >
                    {content}
                  </button>
                );
              }
              return (
                <div key={proc.name} className="process-status-engine-row">
                  {content}
                </div>
              );
            })}

            {health.aiServer &&
              (onNavigateToTab ? (
                <button
                  type="button"
                  className="process-status-engine-row is-clickable"
                  onClick={() => onNavigateToTab("ai-models")}
                  title="Open Models & Server settings"
                >
                  <div className="process-status-engine-meta">
                    <span className="process-status-engine-name">AI Server</span>
                    <span className="process-status-engine-mode">{health.aiServer.url}</span>
                  </div>
                  <span
                    className={`process-status-pill ${
                      health.aiServer.online ? "is-healthy" : "is-failing"
                    }`}
                  >
                    {health.aiServer.online ? "Online" : "Offline"}
                  </span>
                </button>
              ) : (
                <div className="process-status-engine-row">
                  <div className="process-status-engine-meta">
                    <span className="process-status-engine-name">AI Server</span>
                    <span className="process-status-engine-mode">{health.aiServer.url}</span>
                  </div>
                  <span
                    className={`process-status-pill ${
                      health.aiServer.online ? "is-healthy" : "is-failing"
                    }`}
                  >
                    {health.aiServer.online ? "Online" : "Offline"}
                  </span>
                </div>
              ))}
          </div>
        ) : (
          <div className="process-status-hint">Checking background engines…</div>
        )}

        <p className="process-status-hint system-status-footer-hint">
          {hasIssues
            ? "Select any warning or engine above to jump directly to the settings that resolve it."
            : effectivePaused
              ? "Background processing is paused. Resume above to continue harvesting and AI reading."
              : "All background engines are nominal."}
        </p>
      </section>
    </div>
  );
}
