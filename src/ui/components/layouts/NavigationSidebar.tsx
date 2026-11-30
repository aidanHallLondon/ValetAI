import React from "react";
import { BotAvatar } from "../common/BotAvatar";
import { AGENT_BOTS } from "../../utils/agents";
import type { SettingsTab } from "../../utils/settingsNavigation";
import type { BadgeSeverity } from "../../utils/systemHealthMapping";

export interface NavigationSidebarProps {
  isDrawerOpen: boolean;
  onCloseDrawer: () => void;
  activeTab: SettingsTab;
  onSelectTab: (tab: SettingsTab) => void;
  sourcesCount?: number;
  classifierCount?: number;
  itemsCount?: number;
  queuedCount?: number;
  isAiOnline?: boolean;
  isPaused?: boolean;
  tabStatus?: Partial<Record<SettingsTab, BadgeSeverity>>;
  groupStatus?: {
    curation?: BadgeSeverity;
    library?: BadgeSeverity;
    thinking?: BadgeSeverity;
  };
}

function renderStatusIndicator(
  severity?: BadgeSeverity,
  isPausedHere?: boolean,
  label?: string
) {
  if (severity === "error") {
    const title = label || "Requires attention (Error)";
    return <span className="nav-status-dot is-error" title={title} aria-label={title} />;
  }
  if (isPausedHere) {
    return (
      <span
        className="nav-paused-icon"
        title="Paused — background processing suspended"
        aria-label="Paused"
      >
        <svg
          width="10"
          height="10"
          viewBox="0 0 24 24"
          fill="currentColor"
          aria-hidden="true"
        >
          <rect x="5" y="4" width="5" height="16" rx="1.2" />
          <rect x="14" y="4" width="5" height="16" rx="1.2" />
        </svg>
      </span>
    );
  }
  if (severity === "warning") {
    const title = label || "Attention recommended (Warning)";
    return <span className="nav-status-dot is-warning" title={title} aria-label={title} />;
  }
  return null;
}

export function NavigationSidebar({
  isDrawerOpen,
  onCloseDrawer,
  activeTab,
  onSelectTab,
  sourcesCount = 0,
  classifierCount = 0,
  itemsCount = 0,
  queuedCount = 0,
  isAiOnline = false,
  isPaused = false,
  tabStatus = {},
  groupStatus = {},
}: NavigationSidebarProps) {
  const statusSeverity = tabStatus.status;
  const gathererSeverity = tabStatus.gatherer;
  const queueSeverity = tabStatus.queue;
  const modelsSeverity =
    tabStatus["ai-models"] ?? (!isPaused && !isAiOnline ? "error" : undefined);
  const ragSeverity = tabStatus["ai-rag"];
  const activitySeverity = tabStatus["ai-status"];
  const curationGroupSeverity = groupStatus.curation ?? gathererSeverity;
  const libraryGroupSeverity = groupStatus.library ?? queueSeverity;
  const thinkingGroupSeverity =
    groupStatus.thinking ?? modelsSeverity ?? ragSeverity ?? activitySeverity;

  return (
    <>
      {/* Backdrop for LHS Drawer (mobile/small screen only) */}
      <div
        className={`lhs-drawer-backdrop ${isDrawerOpen ? "open" : ""}`}
        onClick={onCloseDrawer}
        aria-hidden="true"
      />

      {/* Sidebar Navigation in LHS Drawer - positioned under logo and name */}
      <aside
        className={`navigation-sidebar command-sidebar lhs-drawer ${isDrawerOpen ? "open" : ""}`}
        aria-label="Settings Navigation"
        inert={!isDrawerOpen}
      >
        <nav className="sidebar-nav">
          {/* Top-level Status Overview (default landing page) */}
          <button
            type="button"
            className={[
              "nav-item",
              "nav-status-overview",
              activeTab === "status" ? "active" : "",
              statusSeverity ? `has-status-${statusSeverity}` : "",
            ]
              .filter(Boolean)
              .join(" ")}
            aria-current={activeTab === "status" ? "page" : undefined}
            onClick={() => onSelectTab("status")}
          >
            <span className="nav-icon" aria-hidden="true">
              ⚡
            </span>
            <span>Status</span>
            {renderStatusIndicator(statusSeverity, isPaused, "System Status alert")}
          </button>

          {/* Curation Group */}
          <div className={`nav-group-header ${curationGroupSeverity ? `has-status-${curationGroupSeverity}` : ""}`.trim()}>
            <span>Curation</span>
            {renderStatusIndicator(curationGroupSeverity, false, "Curation status")}
          </div>

          <div className="nav-sub-group">
            <button
              type="button"
              className={
                activeTab === "algorithm" || activeTab === "tags" || activeTab === "about-me"
                  ? "nav-item nav-sub-item active"
                  : "nav-item nav-sub-item"
              }
              aria-current={
                activeTab === "algorithm" || activeTab === "tags" || activeTab === "about-me"
                  ? "page"
                  : undefined
              }
              onClick={() => onSelectTab("algorithm")}
            >
              <span className="nav-icon" aria-hidden="true">
                🎛️
              </span>
              <span>My Algorithm</span>
            </button>

            <button
              type="button"
              className={[
                "nav-item",
                "nav-sub-item",
                activeTab === "gatherer" ? "active" : "",
                gathererSeverity ? `has-status-${gathererSeverity}` : "",
              ]
                .filter(Boolean)
                .join(" ")}
              aria-current={activeTab === "gatherer" ? "page" : undefined}
              onClick={() => onSelectTab("gatherer")}
            >
              <span className="nav-icon" aria-hidden="true">
                📡
              </span>
              <span>Sources</span>
              {renderStatusIndicator(gathererSeverity, false, "Gatherer / feed health alert")}
              <span className="nav-counter">{sourcesCount}</span>
            </button>

            <button
              type="button"
              className={activeTab === "classifier" ? "nav-item nav-sub-item active" : "nav-item nav-sub-item"}
              aria-current={activeTab === "classifier" ? "page" : undefined}
              onClick={() => onSelectTab("classifier")}
            >
              <span className="nav-icon" aria-hidden="true">
                🌿
              </span>
              <span>Classifier</span>
              <span className="nav-counter">{classifierCount}</span>
            </button>
          </div>

          {/* Library Group with Items and Queue */}
          <div className={`nav-group-header ${libraryGroupSeverity ? `has-status-${libraryGroupSeverity}` : ""}`.trim()}>
            <span>Library</span>
            {renderStatusIndicator(libraryGroupSeverity, isPaused, "Library queue status")}
          </div>

          <div className="nav-sub-group">
            <button
              type="button"
              className={
                activeTab === "db"
                  ? "nav-item nav-sub-item active"
                  : "nav-item nav-sub-item"
              }
              aria-current={activeTab === "db" ? "page" : undefined}
              onClick={() => onSelectTab("db")}
            >
              <span>Items</span>
              <span className="nav-counter">{itemsCount}</span>
            </button>

            <button
              type="button"
              className={[
                "nav-item",
                "nav-sub-item",
                activeTab === "queue" ? "active" : "",
                queueSeverity ? `has-status-${queueSeverity}` : "",
              ]
                .filter(Boolean)
                .join(" ")}
              aria-current={activeTab === "queue" ? "page" : undefined}
              onClick={() => onSelectTab("queue")}
            >
              <span>Queue</span>
              {renderStatusIndicator(queueSeverity, isPaused, "Processing queue alert")}
              {queuedCount > 0 ? (
                <span className="nav-counter queue-active-counter">{queuedCount}</span>
              ) : (
                <span className="nav-counter muted-counter">0</span>
              )}
            </button>
          </div>

          {/* Thinking Group with Direct Sub-Nav Items */}
          <div className={`nav-group-header ${thinkingGroupSeverity ? `has-status-${thinkingGroupSeverity}` : ""}`.trim()}>
            <span>Thinking</span>
            {renderStatusIndicator(thinkingGroupSeverity, isPaused, "Thinking & server status")}
          </div>

          <div className="nav-sub-group">
            <button
              type="button"
              className={[
                "nav-item",
                "nav-sub-item",
                activeTab === "ai-models" ||
                activeTab === "ai-server" ||
                activeTab === "ai-connection"
                  ? "active"
                  : "",
                modelsSeverity ? `has-status-${modelsSeverity}` : "",
              ]
                .filter(Boolean)
                .join(" ")}
              aria-current={
                activeTab === "ai-models" ||
                activeTab === "ai-server" ||
                activeTab === "ai-connection"
                  ? "page"
                  : undefined
              }
              onClick={() => onSelectTab("ai-models")}
            >
              <span>Models &amp; Server</span>
              {renderStatusIndicator(modelsSeverity, isPaused, "Server or model alert")}
            </button>

            <button
              type="button"
              className={[
                "nav-item",
                "nav-sub-item",
                activeTab === "ai-rag" ? "active" : "",
                ragSeverity ? `has-status-${ragSeverity}` : "",
              ]
                .filter(Boolean)
                .join(" ")}
              aria-current={activeTab === "ai-rag" ? "page" : undefined}
              onClick={() => onSelectTab("ai-rag")}
            >
              <span>Tools</span>
              {renderStatusIndicator(ragSeverity, isPaused, "Tools status")}
            </button>

            {/* Agents Navigation Sub-Group (non-clickable heading) */}
            <div className="nav-agents-wrapper">
              <div className={`nav-sub-group-label ${isPaused ? "has-status-warning" : ""}`.trim()}>
                <span>Agents</span>
                {renderStatusIndicator(isPaused ? "warning" : undefined, isPaused, "Agents paused")}
              </div>

              <div className="nav-nested-agents-list">
                <button
                  type="button"
                  className={
                    activeTab === "ai-agent-scout"
                      ? "nav-item nav-agent-item active"
                      : "nav-item nav-agent-item"
                  }
                  aria-current={activeTab === "ai-agent-scout" ? "page" : undefined}
                  onClick={() => onSelectTab("ai-agent-scout")}
                  title={AGENT_BOTS.scout.name}
                >
                  <BotAvatar bot="scout" size="xs" />
                  <span>{AGENT_BOTS.scout.name}</span>
                </button>

                <button
                  type="button"
                  className={
                    activeTab === "ai-agent-analyst" || activeTab === "ai-prompts"
                      ? "nav-item nav-agent-item active"
                      : "nav-item nav-agent-item"
                  }
                  aria-current={activeTab === "ai-agent-analyst" || activeTab === "ai-prompts" ? "page" : undefined}
                  onClick={() => onSelectTab("ai-agent-analyst")}
                  title={AGENT_BOTS.reader.name}
                >
                  <BotAvatar bot="reader" size="xs" />
                  <span>{AGENT_BOTS.reader.name}</span>
                </button>

                <button
                  type="button"
                  className={
                    activeTab === "ai-agent-clusterer"
                      ? "nav-item nav-agent-item active"
                      : "nav-item nav-agent-item"
                  }
                  aria-current={activeTab === "ai-agent-clusterer" ? "page" : undefined}
                  onClick={() => onSelectTab("ai-agent-clusterer")}
                  title={AGENT_BOTS.organiser.name}
                >
                  <BotAvatar bot="organiser" size="xs" />
                  <span>{AGENT_BOTS.organiser.name}</span>
                </button>

                <button
                  type="button"
                  className={
                    activeTab === "ai-agent-curator"
                      ? "nav-item nav-agent-item active"
                      : "nav-item nav-agent-item"
                  }
                  aria-current={activeTab === "ai-agent-curator" ? "page" : undefined}
                  onClick={() => onSelectTab("ai-agent-curator")}
                  title={AGENT_BOTS.curator.name}
                >
                  <BotAvatar bot="curator" size="xs" />
                  <span>{AGENT_BOTS.curator.name}</span>
                </button>

                <button
                  type="button"
                  className={
                    activeTab === "ai-agent-assistant"
                      ? "nav-item nav-agent-item active"
                      : "nav-item nav-agent-item"
                  }
                  aria-current={activeTab === "ai-agent-assistant" ? "page" : undefined}
                  onClick={() => onSelectTab("ai-agent-assistant")}
                  title={AGENT_BOTS.assistant.name}
                >
                  <BotAvatar bot="assistant" size="xs" />
                  <span>{AGENT_BOTS.assistant.name}</span>
                </button>

                <button
                  type="button"
                  className={
                    activeTab === "ai-agent-auditor"
                      ? "nav-item nav-agent-item active"
                      : "nav-item nav-agent-item"
                  }
                  aria-current={activeTab === "ai-agent-auditor" ? "page" : undefined}
                  onClick={() => onSelectTab("ai-agent-auditor")}
                  title={AGENT_BOTS.supervisor.name}
                >
                  <BotAvatar bot="supervisor" size="xs" />
                  <span>{AGENT_BOTS.supervisor.name}</span>
                </button>

                <button
                  type="button"
                  className={
                    activeTab === "ai-agent-librarian"
                      ? "nav-item nav-agent-item active"
                      : "nav-item nav-agent-item"
                  }
                  aria-current={activeTab === "ai-agent-librarian" ? "page" : undefined}
                  onClick={() => onSelectTab("ai-agent-librarian")}
                  title={AGENT_BOTS.librarian.name}
                >
                  <BotAvatar bot="librarian" size="xs" />
                  <span>{AGENT_BOTS.librarian.name}</span>
                </button>
              </div>
            </div>

            <button
              type="button"
              className={[
                "nav-item",
                "nav-sub-item",
                activeTab === "ai-status" ? "active" : "",
                activitySeverity ? `has-status-${activitySeverity}` : "",
              ]
                .filter(Boolean)
                .join(" ")}
              aria-current={activeTab === "ai-status" ? "page" : undefined}
              onClick={() => onSelectTab("ai-status")}
            >
              <span>Activity</span>
              {renderStatusIndicator(activitySeverity, false, "Agent activity alert")}
            </button>

            <button
              type="button"
              className={
                activeTab === "ai-usage"
                  ? "nav-item nav-sub-item active"
                  : "nav-item nav-sub-item"
              }
              aria-current={activeTab === "ai-usage" ? "page" : undefined}
              onClick={() => onSelectTab("ai-usage")}
            >
              <span>Usage</span>
            </button>
          </div>

          {/* System Group */}
          <div className="nav-group-header">
            <span>System</span>
          </div>

          <div className="nav-sub-group">
            <a
              href="/storybook/index.html"
              className={activeTab === "storybook" ? "nav-item nav-sub-item active" : "nav-item nav-sub-item"}
              aria-current={activeTab === "storybook" ? "page" : undefined}
              style={{ textDecoration: "none" }}
              onClick={(e) => {
                if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                  e.preventDefault();
                  onSelectTab("storybook");
                }
              }}
              title="Open Storybook component library (Cmd/Ctrl+click for new tab)"
            >
              <span className="nav-icon" aria-hidden="true">
                🎨
              </span>
              <span>Design System</span>
            </a>
          </div>
        </nav>
      </aside>
    </>
  );
}

