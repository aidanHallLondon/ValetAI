import type { HydratedContentRecord } from "../../db/schema";
import type { SettingsTab } from "./settingsNavigation";

export type AppStatusAlertKind = "error" | "warning" | "info";

export interface AppStatusAlertMeta {
  kind: AppStatusAlertKind;
  priority: number;
  badgeLabel: string;
  isPaused: boolean;
  isAgent: boolean;
  targetTab: SettingsTab;
  actionLabel: string;
}

function isAppStatusSourceItem(item: HydratedContentRecord): boolean {
  const canonical = (item.canonical_url || "").trim().toLowerCase();
  const sourceUrl = (item.source_url || "").trim().toLowerCase();
  const feedUrl = (item.source_feed_url || "").trim().toLowerCase();
  const sourceName = (item.source_name || "").trim();

  return (
    canonical.startsWith("valet://system/status") ||
    sourceUrl === "valet://system/status" ||
    feedUrl === "valet://system/status" ||
    sourceName === "App Status" ||
    sourceName === "Valet Status"
  );
}

/**
 * Classifies App Status feed items so errors and warnings pin to the top while general info sits lower.
 */
export function classifyAppStatusItem(
  item: HydratedContentRecord
): AppStatusAlertMeta | null {
  if (!isAppStatusSourceItem(item)) return null;

  const title = (item.analysis?.title || item.raw_text || "").trim();
  const summary = (item.analysis?.summary || "").trim();
  const canonical = (item.canonical_url || "").trim().toLowerCase();
  const imageUrl = (item.image_url || "").trim().toLowerCase();
  const sentiment = item.analysis?.sentiment;
  const combined = `${title} ${summary}`;

  const isError =
    sentiment === "critical" ||
    imageUrl.endsWith("/error") ||
    /^\[error\]/i.test(title);

  if (isError) {
    const isAi =
      canonical.endsWith("/ai") ||
      /ai server|connect|api|lm studio|base url|model/i.test(combined);
    const isGatherer =
      canonical.endsWith("/gatherer") || /gatherer|feed|harvest/i.test(combined);
    const isAgent = canonical.endsWith("/agent") || /agent/i.test(combined);
    const targetTab: SettingsTab = isAi
      ? "ai-models"
      : isGatherer
        ? "gatherer"
        : isAgent
          ? "ai-status"
          : "status";

    return {
      kind: "error",
      priority: 3,
      badgeLabel: "Pinned · Error",
      isPaused: false,
      isAgent,
      targetTab,
      actionLabel: "Fix in Settings →",
    };
  }

  const isPaused =
    canonical === "valet://system/status/paused" ||
    imageUrl.endsWith("/paused") ||
    /background processing is paused/i.test(title);

  const isWarning =
    isPaused ||
    sentiment === "negative" ||
    imageUrl.endsWith("/warning") ||
    /^(\[warning\]|warning:)/i.test(title);

  if (isWarning) {
    const isGatherer =
      !isPaused &&
      (canonical.endsWith("/gatherer") || /gatherer|feed|harvest/i.test(combined));
    const isAi =
      !isPaused &&
      (canonical.endsWith("/ai") ||
        /ai server|connect|api|lm studio|base url|model/i.test(combined));
    const isAgent =
      !isPaused && (canonical.endsWith("/agent") || /agent|queue/i.test(combined));

    const targetTab: SettingsTab = isPaused
      ? "status"
      : isAi
        ? "ai-models"
        : isGatherer
          ? "gatherer"
          : "status";

    return {
      kind: "warning",
      priority: 2,
      badgeLabel: isPaused ? "Pinned · Paused" : "Pinned · Warning",
      isPaused,
      isAgent,
      targetTab,
      actionLabel: isPaused ? "Open Status →" : "Open Settings →",
    };
  }

  return {
    kind: "info",
    priority: -1,
    badgeLabel: "Info",
    isPaused: false,
    isAgent: false,
    targetTab: "status",
    actionLabel: "Open Status →",
  };
}

/**
 * Returns numeric sort priority for feed items: errors (3) -> warnings/paused (2) -> regular (0) -> general status info (-1).
 */
export function getFeedStatusPriority(item: HydratedContentRecord): number {
  return classifyAppStatusItem(item)?.priority ?? 0;
}
