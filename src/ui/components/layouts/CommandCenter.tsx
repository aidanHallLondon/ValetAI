import React, { useState, useEffect, Suspense, useMemo, useRef, useCallback } from "react";
import type { HydratedContentRecord, SourceRecord } from "../../../db/schema";
import { BotAvatar } from "../common/BotAvatar";
import { NavigationSidebar } from "./NavigationSidebar";
import { AGENT_BOTS } from "../../utils/agents";
import type { AlgorithmPreferences } from "../../utils/algorithm";
import {
  SettingsTab,
  SettingsBreadcrumb,
  getSettingsBreadcrumb,
} from "../../utils/settingsNavigation";
import { useSystemHealth } from "../../context/SystemHealthContext";
import { deriveSystemHealthSummary } from "../../utils/systemHealthMapping";

export type { SettingsTab, SettingsBreadcrumb };
export { getSettingsBreadcrumb };
export const getBreadcrumb = getSettingsBreadcrumb;

const GathererSection = React.lazy(() =>
  import("../GathererSection").then((m) => ({ default: m.GathererSection }))
);
const SystemStatusSection = React.lazy(() =>
  import("../SystemStatusSection").then((m) => ({ default: m.SystemStatusSection }))
);
const DatabaseSection = React.lazy(() =>
  import("../DatabaseSection").then((m) => ({ default: m.DatabaseSection }))
);
const AiSection = React.lazy(() =>
  import("../AiSection").then((m) => ({ default: m.AiSection }))
);
const AlgorithmSection = React.lazy(() =>
  import("../AlgorithmSection").then((m) => ({ default: m.AlgorithmSection }))
);
const HierarchicalClassifierPage = React.lazy(() =>
  import("../classifier/HierarchicalClassifierPage").then((m) => ({
    default: m.HierarchicalClassifierPage,
  }))
);

function SectionLoadingFallback() {
  return (
    <div className="section-loading-fallback">
      <span className="disc-spinner" />
      <span>Loading section…</span>
    </div>
  );
}

export interface CommandCenterProps {
  sources: SourceRecord[];
  items: HydratedContentRecord[];
  telemetry: any;
  preferences: AlgorithmPreferences;
  onUpdatePreferences: (newPrefs: AlgorithmPreferences) => void;
  onRefreshSources: () => Promise<void>;
  onRefreshItems: () => Promise<void>;
  onRefreshTelemetry: () => Promise<void>;
  onTriggerGatherer: () => Promise<void>;
  onNavigateToFeedWithTag?: (
    tagName: string,
    type: "source" | "category" | "entity" | "tokenset",
    filterMode?: "all" | "unread",
    tokens?: string[]
  ) => void;
  onSelectItem?: (item: HydratedContentRecord) => void;
  activeTab?: SettingsTab;
  onSelectTab?: (tab: SettingsTab) => void;
  initialTab?: SettingsTab;
  initialTagFilter?: string | null;
  isDrawerOpen?: boolean;
  onDrawerOpenChange?: (open: boolean) => void;
}

// Backwards compatibility aliases
export type CommandCenterTab = SettingsTab;
export type SettingsProps = CommandCenterProps;

export function CommandCenter({
  sources,
  items,
  telemetry,
  preferences,
  onUpdatePreferences,
  onRefreshSources,
  onRefreshItems,
  onRefreshTelemetry,
  onTriggerGatherer,
  onNavigateToFeedWithTag,
  onSelectItem,
  activeTab: propActiveTab,
  onSelectTab: propOnSelectTab,
  initialTab = "status",
  initialTagFilter = null,
  isDrawerOpen: controlledDrawerOpen,
  onDrawerOpenChange,
}: CommandCenterProps) {
  const { health, isPaused } = useSystemHealth();
  const healthSummary = deriveSystemHealthSummary(health, isPaused, telemetry);
  const [internalActiveTab, setInternalActiveTab] = useState<SettingsTab>(initialTab);
  const activeTab = propActiveTab ?? internalActiveTab;
  const [selectedTagFilter, setSelectedTagFilter] = useState<string | null>(initialTagFilter);
  const [libraryAction, setLibraryAction] = useState<"recluster" | "recurate" | "reread" | null>(null);
  const [classifierCount, setClassifierCount] = useState<number>(0);

  useEffect(() => {
    const countActiveClasses = (nodes: Array<{ subtreeUniqueArticleCount?: number; children?: any[] }>): number => {
      let count = 0;
      for (const n of nodes) {
        if ((n.subtreeUniqueArticleCount || 0) > 0) count += 1;
        if (Array.isArray(n.children)) count += countActiveClasses(n.children);
      }
      return count;
    };

    const loadClassifierCount = async () => {
      try {
        const res = await fetch("/api/classifier/state");
        if (!res.ok) return;
        const data = await res.json();
        if (Array.isArray(data?.tree)) {
          setClassifierCount(countActiveClasses(data.tree));
        }
      } catch {}
    };

    loadClassifierCount();
    const handleUpdated = (e: Event) => {
      const custom = e as CustomEvent<{ tree?: Array<{ subtreeUniqueArticleCount?: number; children?: any[] }> }>;
      if (Array.isArray(custom.detail?.tree)) {
        setClassifierCount(countActiveClasses(custom.detail.tree));
      } else {
        loadClassifierCount();
      }
    };
    window.addEventListener("valet-classifier-updated", handleUpdated);
    return () => window.removeEventListener("valet-classifier-updated", handleUpdated);
  }, []);
  const [appTheme, setAppTheme] = useState<string>(() =>
    typeof document !== "undefined"
      ? document.documentElement.getAttribute("data-theme") || "dark"
      : "dark"
  );
  const [appFontSize, setAppFontSize] = useState<string>(() => {
    if (typeof document === "undefined") return "standard";
    const attr = document.documentElement.getAttribute("data-font-size") || "normal";
    return attr === "normal" ? "standard" : attr;
  });

  useEffect(() => {
    if (typeof document === "undefined") return;
    const syncPrefs = () => {
      const t = document.documentElement.getAttribute("data-theme") || "dark";
      const f = document.documentElement.getAttribute("data-font-size") || "normal";
      setAppTheme(t === "light" ? "light" : "dark");
      setAppFontSize(f === "normal" ? "standard" : f);
    };
    syncPrefs();
    const observer = new MutationObserver(syncPrefs);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme", "data-font-size"],
    });
    return () => observer.disconnect();
  }, []);

  const storybookUrl = `/storybook/index.html?globals=theme:${encodeURIComponent(
    appTheme
  )};fontSize:${encodeURIComponent(appFontSize)}`;
  // Drawer state: shown on Settings pages unless it does not fit (< 1024px) or user closes it
  const [uncontrolledDrawerOpen, setUncontrolledDrawerOpen] = useState(() => {
    if (typeof window !== "undefined") {
      return window.innerWidth >= 1024;
    }
    return false;
  });
  const isDrawerOpen = controlledDrawerOpen ?? uncontrolledDrawerOpen;
  const isDrawerOpenRef = useRef(isDrawerOpen);
  isDrawerOpenRef.current = isDrawerOpen;

  const setIsDrawerOpen = useCallback(
    (value: boolean | ((prev: boolean) => boolean)) => {
      const nextValue =
        typeof value === "function" ? value(isDrawerOpenRef.current) : value;
      if (controlledDrawerOpen === undefined) {
        setUncontrolledDrawerOpen(nextValue);
      }
      onDrawerOpenChange?.(nextValue);
    },
    [controlledDrawerOpen, onDrawerOpenChange]
  );

  // Track window resizing: auto-close if too narrow to fit, auto-open if expanding to fit
  useEffect(() => {
    let lastWidth = window.innerWidth;
    const handleResize = () => {
      const currentWidth = window.innerWidth;
      if (lastWidth >= 1024 && currentWidth < 1024) {
        setIsDrawerOpen(false);
      } else if (
        controlledDrawerOpen === undefined &&
        lastWidth < 1024 &&
        currentWidth >= 1024
      ) {
        setIsDrawerOpen(true);
      }
      lastWidth = currentWidth;
    };
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, [controlledDrawerOpen, setIsDrawerOpen]);

  // Listen for global header toggle / open events
  useEffect(() => {
    const handleToggleDrawer = () => setIsDrawerOpen((prev) => !prev);
    const handleOpenDrawer = () => setIsDrawerOpen(true);
    window.addEventListener("valet-toggle-drawer", handleToggleDrawer);
    window.addEventListener("valet-open-drawer", handleOpenDrawer);
    return () => {
      window.removeEventListener("valet-toggle-drawer", handleToggleDrawer);
      window.removeEventListener("valet-open-drawer", handleOpenDrawer);
    };
  }, [setIsDrawerOpen]);

  // Listen for Escape key to close mobile drawer when no modal/dialog is open above it
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        e.key === "Escape" &&
        isDrawerOpen &&
        window.innerWidth < 1024 &&
        !document.querySelector(".valet-modal-overlay, dialog[open]")
      ) {
        setIsDrawerOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isDrawerOpen, setIsDrawerOpen]);

  // Sync drawer open state to global listeners and body class
  useEffect(() => {
    window.dispatchEvent(
      new CustomEvent("valet-drawer-change", { detail: { open: isDrawerOpen } })
    );
    if (isDrawerOpen) {
      document.body.classList.add("valet-drawer-is-open");
    } else {
      document.body.classList.remove("valet-drawer-is-open");
    }
    return () => {
      document.body.classList.remove("valet-drawer-is-open");
    };
  }, [isDrawerOpen]);

  // Tab selection handler: switches tab, and only closes drawer on mobile/tablet viewports
  const selectTab = (tab: SettingsTab) => {
    if (propOnSelectTab) {
      propOnSelectTab(tab);
    }
    setInternalActiveTab(tab);
    window.dispatchEvent(
      new CustomEvent("valet-settings-tab-change", { detail: { tab } })
    );
    if (window.innerWidth < 1024) {
      setIsDrawerOpen(false);
    }
  };

  const handleNavigateToAlgorithm = (sourceName: string) => {
    setSelectedTagFilter(sourceName);
    selectTab("algorithm");
  };

  const handleNavigateToLibraryWithAction = (action?: "recluster" | "recurate" | "reread") => {
    if (action) setLibraryAction(action);
    selectTab("db");
  };

  const crumb = getSettingsBreadcrumb(activeTab);

  const queuedCount = useMemo(() => {
    return items.filter(
      (it) =>
        it.status !== "completed" &&
        it.status !== "triage_discarded" &&
        (it.status === "pending" ||
          it.status === "processing" ||
          it.scout_status === "pending" ||
          it.scout_status === "processing" ||
          it.reader_status === "pending" ||
          it.reader_status === "processing" ||
          (it.reader_status === "completed" && it.organiser_status === "pending") ||
          (it.organiser_status === "completed" && it.curator_status === "pending"))
    ).length;
  }, [items]);

  return (
    <div className={`command-center command-center-layout ${isDrawerOpen ? "drawer-open" : "drawer-closed"}`}>
      <NavigationSidebar
        isDrawerOpen={isDrawerOpen}
        onCloseDrawer={() => setIsDrawerOpen(false)}
        activeTab={activeTab}
        onSelectTab={selectTab}
        sourcesCount={sources.length}
        classifierCount={classifierCount}
        itemsCount={items.length}
        queuedCount={queuedCount}
        isAiOnline={Boolean(telemetry?.ai?.online)}
        isPaused={healthSummary.isPaused}
        tabStatus={healthSummary.tabStatus}
        groupStatus={healthSummary.groupStatus}
      />

      {/* Main Panel Content */}
      <main className="command-main">
        <Suspense fallback={<SectionLoadingFallback />}>
          {activeTab === "status" && (
            <SystemStatusSection
              telemetry={telemetry}
              onNavigateToTab={selectTab}
            />
          )}
          {activeTab === "gatherer" && (
            <GathererSection
              sources={sources}
              items={items}
              preferences={preferences}
              onUpdatePreferences={onUpdatePreferences}
              onNavigateToFeedWithTag={onNavigateToFeedWithTag}
              onNavigateToTags={handleNavigateToAlgorithm}
              onRefreshSources={onRefreshSources}
              onRefreshItems={onRefreshItems}
              onTriggerRestart={onTriggerGatherer}
              onNavigateToDb={() => selectTab("db")}
              onNavigateToSettingsTab={selectTab}
            />
          )}
          {activeTab === "classifier" && (
            <HierarchicalClassifierPage
              items={items}
              preferences={preferences}
              onUpdatePreferences={onUpdatePreferences}
              onSelectItem={onSelectItem || (() => {})}
            />
          )}
          {(activeTab === "algorithm" || activeTab === "tags") && (
            <AlgorithmSection
              items={items}
              sources={sources}
              preferences={preferences}
              onUpdatePreferences={onUpdatePreferences}
              onNavigateToFeedWithTag={onNavigateToFeedWithTag}
              initialFilterTag={selectedTagFilter}
            />
          )}
          {activeTab === "db" && (
            <DatabaseSection
              items={items}
              onRefreshItems={onRefreshItems}
              initialAction={libraryAction}
              onClearAction={() => setLibraryAction(null)}
              onSelectItem={onSelectItem}
              onNavigateToSettingsTab={selectTab}
              viewMode="items"
            />
          )}
          {activeTab === "queue" && (
            <DatabaseSection
              items={items}
              onRefreshItems={onRefreshItems}
              initialAction={libraryAction}
              onClearAction={() => setLibraryAction(null)}
              onSelectItem={onSelectItem}
              onNavigateToSettingsTab={selectTab}
              viewMode="queue"
            />
          )}
          {(activeTab === "about-me" || activeTab.startsWith("ai-")) && (
            <AiSection
              telemetry={telemetry}
              onRefreshTelemetry={onRefreshTelemetry}
              onNavigateToLibrary={handleNavigateToLibraryWithAction}
              onNavigateToSettingsTab={selectTab}
              subTab={
                activeTab === "about-me"
                  ? "about-me"
                  : activeTab === "ai-prompts"
                  ? "agent-analyst"
                  : (activeTab.replace("ai-", "") as any)
              }
              onChangeSubTab={(tab) => {
                if (tab === "about-me") {
                  selectTab("about-me");
                } else if (tab === "prompts") {
                  selectTab("ai-agent-analyst");
                } else {
                  selectTab(`ai-${tab}` as SettingsTab);
                }
              }}
            />
          )}
          {activeTab === "storybook" && (
            <div className="storybook-panel-container">
              <iframe
                src={storybookUrl}
                title="Valet Storybook"
                className="storybook-iframe-fill"
              />
              <a
                href={storybookUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="storybook-open-fab"
                title="Open Storybook in a new window"
                aria-label="Open Storybook in a new window"
              >
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
                  <polyline points="15 3 21 3 21 9" />
                  <line x1="10" y1="14" x2="21" y2="3" />
                </svg>
              </a>
            </div>
          )}
        </Suspense>
      </main>
    </div>
  );
}

// Export Settings alias
export const Settings = CommandCenter;
