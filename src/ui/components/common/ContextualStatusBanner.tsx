import React from "react";
import type { SystemEngineHealthResponse } from "../../../utils/engineHealth";
import type { SettingsTab } from "../../utils/settingsNavigation";
import {
  getContextualWarningsForTab,
  resolveWarningTarget,
} from "../../utils/systemHealthMapping";
import { useSystemHealth } from "../../context/SystemHealthContext";

export interface ContextualStatusBannerProps {
  /** Active Settings tab used to filter relevant live health warnings. */
  tab: SettingsTab;
  /** Live telemetry snapshot for server/model load warnings. */
  telemetry?: {
    ai?: {
      online?: boolean;
      expectedLlmModel?: string;
      expectedEmbeddingModel?: string;
      hasLlmLoaded?: boolean;
      hasEmbeddingLoaded?: boolean;
    };
  } | null;
  /** Optional navigation handler to jump to the Settings tab that fixes another issue. */
  onNavigateToTab?: (tab: SettingsTab) => void;
  /** Optional controlled health override for Storybook stories. */
  health?: SystemEngineHealthResponse | null;
  /** Optional retry callback override for Storybook stories. */
  onRetryFailed?: () => void;
}

/**
 * Displays live engine errors and recovery actions inline next to the settings that fix them.
 */
export function ContextualStatusBanner({
  tab,
  telemetry,
  onNavigateToTab,
  health: controlledHealth,
  onRetryFailed: controlledRetryFailed,
}: ContextualStatusBannerProps) {
  const ctx = useSystemHealth();
  const effectiveHealth = controlledHealth !== undefined ? controlledHealth : ctx.health;
  const effectivePaused = Boolean(effectiveHealth?.isPaused ?? ctx.isPaused);
  const warnings = getContextualWarningsForTab(tab, effectiveHealth, telemetry, effectivePaused);

  if (warnings.length === 0) return null;

  const agentProc = effectiveHealth?.processes.find((p) => p.name === "agent");
  const canRetryFailed =
    (agentProc?.recentFailures ?? 0) > 0 && effectiveHealth?.aiServer?.online !== false;

  const handleRetry = () => {
    if (controlledRetryFailed) {
      controlledRetryFailed();
      return;
    }
    void ctx.retryFailed();
  };

  return (
    <div className="contextual-status-stack" role="status" aria-live="polite">
      {warnings.map((w, idx) => {
        const target = resolveWarningTarget(w);
        const isPausedBanner = w.summary === "Background processing paused";
        const showResumeBtn = isPausedBanner && effectivePaused && controlledHealth === undefined;
        const showNavLink = Boolean(!isPausedBanner && onNavigateToTab && target.tab !== tab);
        const showModelsLink = Boolean(
          !isPausedBanner && tab === "ai-status" && w.engine === "agent" && onNavigateToTab
        );
        const showActivityLink = Boolean(
          !isPausedBanner &&
            w.engine === "agent" &&
            tab !== "ai-status" &&
            onNavigateToTab
        );
        const showRetryBtn = !isPausedBanner && w.engine === "agent" && canRetryFailed;

        return (
          <div
            key={`${w.engine}-${idx}`}
            className={`contextual-status-banner is-${w.severity}`}
          >
            <div className="contextual-status-copy">
              <strong className="contextual-status-title">{w.summary}</strong>
              <span className="contextual-status-detail">{w.detail}</span>
            </div>
            {(showResumeBtn || showRetryBtn || showNavLink || showModelsLink || showActivityLink) && (
              <div className="contextual-status-actions">
                {showResumeBtn && (
                  <button
                    type="button"
                    className="process-status-warning-action-btn"
                    disabled={ctx.isTogglingPause}
                    onClick={() => void ctx.togglePause(false)}
                  >
                    <span aria-hidden="true">▶</span>
                    <span>{ctx.isTogglingPause ? "Resuming…" : "Resume"}</span>
                  </button>
                )}
                {showRetryBtn && (
                  <button
                    type="button"
                    className="process-status-warning-action-btn"
                    disabled={ctx.isRetryingFailed}
                    onClick={handleRetry}
                  >
                    {ctx.isRetryingFailed ? "Retrying…" : "Retry failed articles"}
                  </button>
                )}
                {showActivityLink && onNavigateToTab && (
                  <button
                    type="button"
                    className="process-status-warning-link-btn"
                    onClick={() => onNavigateToTab("ai-status")}
                  >
                    Inspect Activity →
                  </button>
                )}
                {showNavLink && (
                  <button
                    type="button"
                    className="process-status-warning-link"
                    onClick={() => onNavigateToTab?.(target.tab)}
                  >
                    {target.label}
                  </button>
                )}
                {showModelsLink && onNavigateToTab && (
                  <button
                    type="button"
                    className="process-status-warning-link-btn"
                    onClick={() => onNavigateToTab("ai-models")}
                  >
                    Models &amp; Server →
                  </button>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
