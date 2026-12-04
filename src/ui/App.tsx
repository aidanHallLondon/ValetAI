import React, { useState, useEffect, useCallback, useRef, Suspense } from "react";
import type { HydratedContentRecord, SourceRecord } from "../db/schema";
import { CONFIG } from "../config";
import type { FeedExternalDismiss } from "./components/feed/FeedView";
import { CategoriesView } from "./components/categories/CategoriesView";
import { ReaderPage } from "./components/reader/ReaderPage";
import { AppHeader } from "./components/layouts/AppHeader";
import { CommandCenterSkeleton } from "./components/common/AppSkeletons";
import { TokenCostModal } from "./components/common/TokenCostModal";
import { FeedbackWidget } from "./components/common/FeedbackWidget";
import { SystemHealthProvider, useSystemHealth } from "./context/SystemHealthContext";
import { deriveSystemHealthSummary } from "./utils/systemHealthMapping";
import type { ReaderSwipeDirection } from "./utils/cardGestures";
import {
  TagPreferencesState,
  DEFAULT_PREFERENCES,
  getArticleVote,
  migrateLegacyPreferenceKeys,
  setArticleVote,
} from "./utils/algorithm";
import {
  SettingsTab,
  getSettingsBreadcrumb,
} from "./utils/settingsNavigation";
import {
  readStoredBoolean,
  UI_STORAGE_KEYS,
  writeStoredBoolean,
  writeStoredFeedViewFilter,
  writeStoredStringArray,
} from "./utils/uiStorage";

const CommandCenter = React.lazy(() =>
  import("./components/layouts/CommandCenter").then((m) => ({ default: m.CommandCenter }))
);

export function App() {
  return (
    <SystemHealthProvider>
      <AppShell />
    </SystemHealthProvider>
  );
}

function AppShell() {
  const { health, isPaused } = useSystemHealth();
  const [view, setView] = useState<"feed" | "command">("feed");
  const [isCategoriesDrawerOpen, setIsCategoriesDrawerOpen] = useState<boolean>(() =>
    readStoredBoolean(UI_STORAGE_KEYS.CATEGORIES_DRAWER_OPEN, false)
  );
  useEffect(() => {
    writeStoredBoolean(UI_STORAGE_KEYS.CATEGORIES_DRAWER_OPEN, isCategoriesDrawerOpen);
  }, [isCategoriesDrawerOpen]);
  const [activeCategoryCount, setActiveCategoryCount] = useState<number>(0);
  const [feedSearchQuery, setFeedSearchQuery] = useState<string>("");
  const [items, setItems] = useState<HydratedContentRecord[]>([]);
  const [isInitialLoading, setIsInitialLoading] = useState<boolean>(true);
  const [sources, setSources] = useState<SourceRecord[]>([]);
  const [telemetry, setTelemetry] = useState<any>(null);
  const [selectedItem, setSelectedItem] =
    useState<HydratedContentRecord | null>(null);
  const [viewingList, setViewingList] = useState<HydratedContentRecord[]>([]);
  const [feedMode, setFeedMode] = useState<string>("all");
  const [externalFeedTag, setExternalFeedTag] = useState<{
    type: "source" | "category" | "entity" | "tokenset";
    value: string;
    tokens?: string[];
    unreadOnly?: boolean;
    additive?: boolean;
  } | null>(null);
  const [isTokenModalOpen, setIsTokenModalOpen] = useState<boolean>(false);
  const [readerOverlaySlot, setReaderOverlaySlot] = useState<HTMLElement | null>(null);
  const [settingsTab, setSettingsTab] = useState<SettingsTab>("algorithm");
  const [isSettingsDrawerOpen, setIsSettingsDrawerOpen] = useState<boolean>(() => {
    if (typeof window !== "undefined") {
      return window.innerWidth >= 1024;
    }
    return false;
  });

  useEffect(() => {
    const handleDrawerChange = (e: Event) => {
      const customEvent = e as CustomEvent<{ open: boolean }>;
      if (customEvent.detail && typeof customEvent.detail.open === "boolean") {
        setIsSettingsDrawerOpen(customEvent.detail.open);
      }
    };
    const handleTabChange = (e: Event) => {
      const customEvent = e as CustomEvent<{ tab: SettingsTab }>;
      if (customEvent.detail && customEvent.detail.tab) {
        setSettingsTab(customEvent.detail.tab);
      }
    };
    const handleOpenSuggestedSourcesInFeed = () => {
      const targetNodeId = "__source__:suggested subscriptions";
      writeStoredStringArray(UI_STORAGE_KEYS.CATEGORIES_SELECTED_IDS, [targetNodeId]);
      writeStoredFeedViewFilter("all");
      setSelectedItem(null);
      setView("feed");
      setIsCategoriesDrawerOpen(true);
      window.setTimeout(() => {
        window.dispatchEvent(
          new CustomEvent("valet-select-category-node", { detail: { nodeId: targetNodeId } })
        );
      }, 0);
    };
    const handleOpenSuggestedSourcesSettings = () => {
      setSelectedItem(null);
      setView("command");
      setSettingsTab("gatherer");
      window.setTimeout(() => {
        document.getElementById("suggested-sources-section")?.scrollIntoView({
          behavior: "smooth",
          block: "start",
        });
      }, 80);
    };
    window.addEventListener("valet-drawer-change", handleDrawerChange);
    window.addEventListener("valet-settings-tab-change", handleTabChange);
    window.addEventListener("valet-open-suggested-sources", handleOpenSuggestedSourcesInFeed);
    window.addEventListener(
      "valet-open-suggested-sources-settings",
      handleOpenSuggestedSourcesSettings
    );
    return () => {
      window.removeEventListener("valet-drawer-change", handleDrawerChange);
      window.removeEventListener("valet-settings-tab-change", handleTabChange);
      window.removeEventListener("valet-open-suggested-sources", handleOpenSuggestedSourcesInFeed);
      window.removeEventListener(
        "valet-open-suggested-sources-settings",
        handleOpenSuggestedSourcesSettings
      );
    };
  }, []);

  const handleNavigateToFeedWithTag = useCallback(
    (
      tagName: string,
      type: "source" | "category" | "entity" | "tokenset",
      filterMode?: "all" | "unread",
      tokens?: string[]
    ) => {
      setFeedMode("all");
      setExternalFeedTag({
        type,
        value: tagName,
        tokens: tokens || (type === "tokenset" ? tagName.split("+").map((t) => t.trim()) : undefined),
        unreadOnly: filterMode === "unread",
      });
      setView("feed");
    },
    []
  );

  // Global tag and source temperature preferences + semantic taste scores
  const [tasteScores, setTasteScores] = useState<Record<number, number>>({});

  const fetchTasteScores = useCallback(async () => {
    try {
      const res = await fetch("/api/preferences/taste-scores");
      if (!res.ok) return;
      const data = await res.json();
      if (data?.scores && typeof data.scores === "object") {
        setTasteScores(data.scores);
      }
    } catch {}
  }, []);

  const [preferences, setPreferences] = useState<TagPreferencesState>(() => {
    try {
      const stored = localStorage.getItem("valet-feed-preferences");
      if (stored) {
        return { ...DEFAULT_PREFERENCES, ...JSON.parse(stored) };
      }
    } catch {}
    return DEFAULT_PREFERENCES;
  });

  const fetchPreferences = useCallback(async () => {
    try {
      const res = await fetch("/api/preferences");
      if (!res.ok) return;
      const data = await res.json();
      if (data?.preferences) {
        const nextPrefs = migrateLegacyPreferenceKeys(data.preferences);
        setPreferences(nextPrefs);
        try {
          localStorage.setItem("valet-feed-preferences", JSON.stringify(nextPrefs));
        } catch {}
      }
    } catch {}
  }, []);

  const handleUpdatePreferences = useCallback(
    (newPrefs: TagPreferencesState) => {
      setPreferences(newPrefs);
      try {
        localStorage.setItem("valet-feed-preferences", JSON.stringify(newPrefs));
      } catch {}
      fetch("/api/preferences", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(newPrefs),
      })
        .then(() => {
          void fetchTasteScores();
          window.dispatchEvent(new Event("valet:content-refresh"));
        })
        .catch(() => {});
    },
    [fetchTasteScores]
  );

  const fetchItemsSeqRef = useRef<number>(0);

  const fetchItems = useCallback(async () => {
    const seq = ++fetchItemsSeqRef.current;
    try {
      const res = await fetch("/api/content");
      if (!res.ok || seq !== fetchItemsSeqRef.current) return;
      const data = await res.json();
      if (seq !== fetchItemsSeqRef.current) return;
      setItems(data.items ?? []);
    } catch (err) {
      console.error("Error fetching content:", err);
    } finally {
      if (seq === fetchItemsSeqRef.current) {
        setIsInitialLoading(false);
        window.dispatchEvent(new Event("valet:content-refreshed"));
      }
    }
  }, []);

  useEffect(() => {
    const handleContentRefresh = () => {
      void fetchItems();
    };
    window.addEventListener("valet:content-refresh", handleContentRefresh);
    return () => window.removeEventListener("valet:content-refresh", handleContentRefresh);
  }, [fetchItems]);

  const fetchSources = useCallback(async () => {
    try {
      const res = await fetch("/api/sources");
      if (!res.ok) return;
      const data = await res.json();
      setSources(data.sources ?? []);
    } catch (err) {
      console.error("Error fetching sources:", err);
    }
  }, []);

  const fetchTelemetry = useCallback(async () => {
    try {
      const res = await fetch("/api/telemetry");
      if (!res.ok) return;
      const data = await res.json();
      setTelemetry(data);
    } catch (err) {
      console.error("Error fetching telemetry:", err);
    }
  }, []);

  const triggerGatherer = async () => {
    try {
      await fetch("/api/gatherer/trigger", { method: "POST" });
      await fetchTelemetry();
    } catch (err) {
      console.error("Failed to trigger gatherer:", err);
    }
  };

  useEffect(() => {
    void fetchPreferences();
    void fetchTasteScores();
  }, [fetchPreferences, fetchTasteScores]);

  useEffect(() => {
    void fetchItems();
    void fetchSources();
    void fetchTelemetry();

    const interval = setInterval(() => {
      void fetchItems();
      if (view === "command") {
        void fetchSources();
        void fetchTelemetry();
      }
    }, CONFIG.UI.POLL_INTERVAL_MS);

    return () => clearInterval(interval);
  }, [fetchItems, fetchSources, fetchTelemetry, view]);

  const itemsRef = useRef<HydratedContentRecord[]>(items);
  itemsRef.current = items;
  const [activeReaderItemIds, setActiveReaderItemIds] = useState<number[]>([]);
  const readerInitialReadRef = useRef<Map<number, boolean>>(new Map());
  const swipeHandledRef = useRef<boolean>(false);
  const dismissSeqRef = useRef<number>(0);
  const [externalDismiss, setExternalDismiss] = useState<FeedExternalDismiss | null>(null);

  const handleMarkRead = useCallback(
    (id: number, isRead = true) => {
      // Invalidate any in-flight poll so stale read states cannot overwrite this optimistic change
      fetchItemsSeqRef.current += 1;
      const nextReadAt = isRead ? new Date().toISOString() : null;
      setItems((prev) =>
        prev.map((it) =>
          it.id === id ? { ...it, is_read: isRead, read_at: nextReadAt } : it
        )
      );
      setSelectedItem((prev) =>
        prev && prev.id === id ? { ...prev, is_read: isRead, read_at: nextReadAt } : prev
      );
      setViewingList((prevList) =>
        prevList.map((i) =>
          i.id === id ? { ...i, is_read: isRead, read_at: nextReadAt } : i
        )
      );
      fetch(`/api/content/${id}/read`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ is_read: isRead }),
      })
        .then(() => {
          void fetchTasteScores();
        })
        .catch(() => {});
    },
    [fetchTasteScores]
  );

  const handleToggleFollowStory = async (storyId: number) => {
    try {
      const res = await fetch(`/api/stories/${storyId}/follow`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      });
      if (res.ok) {
        const data = await res.json();
        setItems((prev) =>
          prev.map((it) =>
            it.story_id === storyId ? { ...it, is_followed: data.is_followed } : it
          )
        );
        setSelectedItem((prev) =>
          prev && prev.story_id === storyId
            ? { ...prev, is_followed: data.is_followed }
            : prev
        );
      }
    } catch (err) {
      console.error("Failed to toggle follow story:", err);
    }
  };

  const classifierAssignmentsRef = useRef<
    Record<number, Array<{ pathLabels: string[] }>>
  >({});

  useEffect(() => {
    let active = true;
    const loadClassifierAssignments = async () => {
      try {
        const res = await fetch("/api/classifier/state");
        if (!res.ok) return;
        const data = await res.json();
        if (active && data?.assignments) {
          classifierAssignmentsRef.current = data.assignments;
        }
      } catch {}
    };
    loadClassifierAssignments();
    const handleUpdated = (e: Event) => {
      const custom = e as CustomEvent<{ assignments?: Record<number, Array<{ pathLabels: string[] }>> }>;
      if (custom.detail?.assignments) {
        classifierAssignmentsRef.current = custom.detail.assignments;
      } else {
        void loadClassifierAssignments();
      }
    };
    window.addEventListener("valet-classifier-updated", handleUpdated);
    return () => {
      active = false;
      window.removeEventListener("valet-classifier-updated", handleUpdated);
    };
  }, []);

  const handleRateCard = useCallback(
    (item: HydratedContentRecord, rating: "hot" | "not") => {
      const direction = rating === "hot" ? "up" : "down";
      handleUpdatePreferences(setArticleVote(preferences, item.id, direction));
    },
    [preferences, handleUpdatePreferences]
  );

  const handleSelectItem = useCallback(
    (item: HydratedContentRecord, orderedItems?: HydratedContentRecord[]) => {
      swipeHandledRef.current = false;
      readerInitialReadRef.current.clear();
      readerInitialReadRef.current.set(item.id, Boolean(item.is_read));
      setActiveReaderItemIds([item.id]);
      setSelectedItem(item);
      if (orderedItems && orderedItems.length > 0) {
        setViewingList(orderedItems);
      }
    },
    []
  );

  const handleReaderNavigate = useCallback((item: HydratedContentRecord) => {
    if (!readerInitialReadRef.current.has(item.id)) {
      readerInitialReadRef.current.set(item.id, Boolean(item.is_read));
    }
    setActiveReaderItemIds((prev) => (prev.includes(item.id) ? prev : [...prev, item.id]));
    setSelectedItem(item);
  }, []);

  const handleSwipeCloseReader = useCallback(
    (closedItem: HydratedContentRecord, direction: ReaderSwipeDirection) => {
      swipeHandledRef.current = true;
      const previousPrefs = { ...preferences };
      const wasRead =
        readerInitialReadRef.current.get(closedItem.id) ?? Boolean(closedItem.is_read);
      const title =
        closedItem.analysis?.title || closedItem.source_name || `Brief #${closedItem.id}`;

      handleMarkRead(closedItem.id, true);
      if (direction === "left" || direction === "right") {
        handleRateCard(closedItem, direction === "right" ? "hot" : "not");
      }

      const currentItemsById = new Map(itemsRef.current.map((it) => [it.id, it]));
      const visitedReadIds = activeReaderItemIds.filter((id) =>
        Boolean(currentItemsById.get(id)?.is_read)
      );
      const dismissIds = Array.from(new Set([...visitedReadIds, closedItem.id]));

      dismissSeqRef.current += 1;
      setExternalDismiss({
        ids: dismissIds,
        primaryId: closedItem.id,
        direction,
        seq: dismissSeqRef.current,
        previousPrefs,
        wasRead,
        title,
        onlyWhenHidingRead: false,
      });
    },
    [activeReaderItemIds, handleMarkRead, handleRateCard, preferences]
  );

  const handleCloseReader = useCallback(() => {
    if (!swipeHandledRef.current && activeReaderItemIds.length > 0 && selectedItem) {
      const currentItemsById = new Map(itemsRef.current.map((it) => [it.id, it]));
      const readIds = activeReaderItemIds.filter((id) => {
        const current = currentItemsById.get(id);
        return current ? Boolean(current.is_read) : id === selectedItem.id;
      });

      if (readIds.length > 0) {
        const primaryId = readIds.includes(selectedItem.id)
          ? selectedItem.id
          : readIds[readIds.length - 1];
        const primaryItem = currentItemsById.get(primaryId) ?? selectedItem;
        dismissSeqRef.current += 1;
        setExternalDismiss({
          ids: readIds,
          primaryId,
          direction: "read",
          seq: dismissSeqRef.current,
          previousPrefs: { ...preferences },
          wasRead: readerInitialReadRef.current.get(primaryId) ?? false,
          title:
            primaryItem.analysis?.title ||
            primaryItem.source_name ||
            `Brief #${primaryId}`,
          onlyWhenHidingRead: true,
        });
      }
    }

    swipeHandledRef.current = false;
    readerInitialReadRef.current.clear();
    setActiveReaderItemIds([]);
    setSelectedItem(null);
  }, [activeReaderItemIds, preferences, selectedItem]);

  // Active Reader Toolbar calculation using the exact ordered card viewing list
  const readerItems = viewingList.length > 0 ? viewingList : items;
  const readerIndex = selectedItem ? readerItems.findIndex((i) => i.id === selectedItem.id) : -1;
  const hasPrevReader = readerIndex > 0;
  const hasNextReader = readerIndex !== -1 && readerIndex < readerItems.length - 1;
  const activeVote = selectedItem ? getArticleVote(preferences, selectedItem.id) : null;
  const voteDirection: "hot" | "not" | null =
    activeVote === "up" ? "hot" : activeVote === "down" ? "not" : null;

  const readerToolbar = selectedItem
    ? {
        hasPrev: hasPrevReader,
        hasNext: hasNextReader,
        currentIndex: readerIndex,
        totalItems: readerItems.length,
        onPrev: () => {
          if (hasPrevReader) {
            handleReaderNavigate(readerItems[readerIndex - 1]);
          }
        },
        onNext: () => {
          if (hasNextReader) {
            handleReaderNavigate(readerItems[readerIndex + 1]);
          }
        },
        vote: voteDirection,
        onVote: (direction: "hot" | "not") => {
          handleRateCard(selectedItem, direction);
        },
        isFollowed: Boolean(selectedItem.is_followed),
        onToggleFollow: selectedItem.story_id
          ? () => {
              if (selectedItem.story_id) {
                handleToggleFollowStory(selectedItem.story_id);
              }
            }
          : undefined,
        isRead: Boolean(selectedItem.is_read),
        onToggleRead: () => {
          const nextRead = !selectedItem.is_read;
          handleMarkRead(selectedItem.id, nextRead);
        },
        directUrl: selectedItem.canonical_url || selectedItem.source_url,
        rssUrl: selectedItem.source_feed_url || (selectedItem.source_type === "rss" ? selectedItem.source_url : null),
        clusterCount: selectedItem.child_articles?.length || 0,
        onScrollToClusters: () => {
          const el = document.getElementById("reader-clusters");
          el?.scrollIntoView({ behavior: "smooth", block: "start" });
        },
        onClose: handleCloseReader,
      }
    : undefined;

  const settingsHealthSummary = deriveSystemHealthSummary(health, isPaused, telemetry);

  return (
    <div className="valet-root">
      {/* Top Application Header */}
      <AppHeader
        view={view}
        settingsStatus={settingsHealthSummary.overall}
        onViewChange={(newView) => {
          setSelectedItem(null);
          if (newView === "command" && view !== "command") {
            const hasStatusIssue =
              settingsHealthSummary.overall.severity === "error" ||
              settingsHealthSummary.overall.severity === "warning";
            setSettingsTab(hasStatusIssue ? "status" : "algorithm");
          }
          setView(newView);
        }}
        onBrandClick={() => {
          setSelectedItem(null);
          setIsCategoriesDrawerOpen(false);
          setView("feed");
        }}
        isCategoriesDrawerOpen={isCategoriesDrawerOpen}
        onToggleCategoriesDrawer={() => setIsCategoriesDrawerOpen((prev) => !prev)}
        activeCategoryCount={activeCategoryCount}
        isSettingsDrawerOpen={isSettingsDrawerOpen}
        onToggleDrawer={() => window.dispatchEvent(new CustomEvent("valet-toggle-drawer"))}
        onOpenTokenModal={() => setIsTokenModalOpen(true)}
        onNavigateToSettings={(tab) => {
          setSelectedItem(null);
          setSettingsTab(tab);
          setView("command");
        }}
        breadcrumb={getSettingsBreadcrumb(settingsTab)}
        onCloseMobilePage={() => window.dispatchEvent(new CustomEvent("valet-open-drawer"))}
        searchQuery={feedSearchQuery}
        onSearchChange={setFeedSearchQuery}
        onSearchSubmit={() => {
          if (view !== "feed") {
            setSelectedItem(null);
            setView("feed");
          }
        }}
      />

      {/* Main Experience View (always mounted beneath overlay dialogs) */}
      <div className="experience-container">
        {view === "feed" ? (
          <CategoriesView
            items={items}
            preferences={preferences}
            tasteScores={tasteScores}
            onUpdatePreferences={handleUpdatePreferences}
            onSelectItem={handleSelectItem}
            onMarkRead={handleMarkRead}
            activeMode={feedMode}
            onChangeMode={setFeedMode}
            onOpenSettings={() => {
              const hasStatusIssue =
                settingsHealthSummary.overall.severity === "error" ||
                settingsHealthSummary.overall.severity === "warning";
              setSettingsTab(hasStatusIssue ? "status" : "algorithm");
              setView("command");
            }}
            onOpenSettingsTab={(tab) => {
              setSelectedItem(null);
              setSettingsTab(tab);
              setView("command");
            }}
            onOpenClassifierSettings={() => {
              setSettingsTab("classifier");
              setView("command");
            }}
            initialTagFilter={externalFeedTag}
            onClearExternalTagFilter={() => setExternalFeedTag(null)}
            isDrawerOpen={isCategoriesDrawerOpen}
            onDrawerOpenChange={setIsCategoriesDrawerOpen}
            onActiveCategoryCountChange={setActiveCategoryCount}
            searchQuery={feedSearchQuery}
            onSearchChange={setFeedSearchQuery}
            onRefreshItems={fetchItems}
            activeReaderItemIds={activeReaderItemIds}
            externalDismiss={externalDismiss}
            isLoading={isInitialLoading && items.length === 0}
          />
        ) : (
          <Suspense fallback={<CommandCenterSkeleton />}>
            <CommandCenter
              activeTab={settingsTab}
              onSelectTab={setSettingsTab}
              sources={sources}
              items={items}
              telemetry={telemetry}
              preferences={preferences}
              onUpdatePreferences={handleUpdatePreferences}
              onRefreshSources={fetchSources}
              onRefreshItems={fetchItems}
              onRefreshTelemetry={fetchTelemetry}
              onTriggerGatherer={triggerGatherer}
              onNavigateToFeedWithTag={handleNavigateToFeedWithTag}
              onSelectItem={(it) => handleSelectItem(it)}
            />
          </Suspense>
        )}
      </div>

      {/* Article Reader Overlay Modal */}
      <ReaderPage
        presentation="modal"
        item={selectedItem}
        items={readerItems}
        preferences={preferences}
        toolbar={readerToolbar}
        onClose={handleCloseReader}
        onSwipeClose={handleSwipeCloseReader}
        onSelectItem={handleReaderNavigate}
        onMarkRead={handleMarkRead}
        onToggleFollowStory={handleToggleFollowStory}
        onRate={handleRateCard}
        onFilterBySource={(sourceName) => {
          handleCloseReader();
          handleNavigateToFeedWithTag(sourceName, "source");
        }}
        onFilterByEntity={(entityName) => {
          handleCloseReader();
          handleNavigateToFeedWithTag(entityName, "entity");
        }}
        onFilterByCategory={(categoryName) => {
          handleCloseReader();
          handleNavigateToFeedWithTag(categoryName, "category");
        }}
        onOverlaySlotChange={setReaderOverlaySlot}
      />

      {/* Token Consumption & Cost Estimator Modal */}
      <TokenCostModal
        isOpen={isTokenModalOpen}
        onClose={() => setIsTokenModalOpen(false)}
      />

      {/* Permanent Floating Feedback Engine */}
      <FeedbackWidget
        portalContainer={selectedItem ? readerOverlaySlot : null}
        pageContext={{
          view: selectedItem ? "reader" : view,
          breadcrumb: selectedItem
            ? selectedItem.source_name || "Article Reader"
            : view === "command"
              ? `${getSettingsBreadcrumb(settingsTab).section} › ${getSettingsBreadcrumb(settingsTab).title}`
              : feedMode,
        }}
      />
    </div>
  );
}
