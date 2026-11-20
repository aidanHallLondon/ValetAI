import type { HydratedContentRecord } from "../../db/schema";
import type { AgentId } from "./agents";

export interface AgentVersions {
  scout?: { version: string; prompt: string };
  reader: { version: string; prompt: string };
  organiser: { version: string; prompt: string };
  curator: { version: string; prompt: string };
}

/**
 * Checks if Scout discarded the content record during triage.
 */
export function isScoutDiscarded(item: HydratedContentRecord): boolean {
  return item.scout_status === "discarded" || item.status === "triage_discarded";
}

/**
 * Checks if Scout triage passed or already has existing analysis.
 */
export function isScoutCurrent(item: HydratedContentRecord): boolean {
  return item.scout_status === "passed" || Boolean(item.analysis_json && !isScoutDiscarded(item));
}

/**
 * Checks if Scout prompt version is older than active Scout version.
 */
export function isScoutOutdated(
  item: HydratedContentRecord,
  currentScoutVer: string = "v1"
): boolean {
  return (
    Boolean(item.scout_status) &&
    Boolean(item.scout_version) &&
    item.scout_version !== currentScoutVer &&
    !isScoutDiscarded(item)
  );
}

/**
 * Checks if Scout triage failed.
 */
export function isScoutFailed(item: HydratedContentRecord): boolean {
  return item.scout_status === "failed";
}

/**
 * Checks if an item is awaiting Scout triage.
 */
export function isScoutNew(item: HydratedContentRecord): boolean {
  return (
    !item.analysis_json &&
    !isScoutDiscarded(item) &&
    (item.status === "pending" || item.scout_status === "pending")
  );
}

/**
 * Checks if Reader prompt version matches active Reader version.
 */
export function isReaderCurrent(
  item: HydratedContentRecord,
  currentReaderVer: string = "v1"
): boolean {
  return item.reader_status === "completed" && item.reader_version === currentReaderVer;
}

/**
 * Checks if Reader completed with an older prompt version.
 */
export function isReaderOutdated(
  item: HydratedContentRecord,
  currentReaderVer: string = "v1"
): boolean {
  return item.reader_status === "completed" && item.reader_version !== currentReaderVer;
}

/**
 * Checks if Reader execution failed.
 */
export function isReaderFailed(item: HydratedContentRecord): boolean {
  return item.status === "failed" || item.reader_status === "failed";
}

/**
 * Checks if Reader has not run yet.
 */
export function isReaderNew(item: HydratedContentRecord): boolean {
  return item.status === "pending" || !item.reader_version;
}

/**
 * Checks if Organiser clustering is current.
 * Requires active prompt version and current Reader analysis.
 */
export function isOrganiserCurrent(
  item: HydratedContentRecord,
  currentReaderVer: string = "v1",
  currentOrganiserVer: string = "v1"
): boolean {
  return (
    Boolean(item.story_id) &&
    item.organiser_status === "completed" &&
    item.organiser_version === currentOrganiserVer &&
    isReaderCurrent(item, currentReaderVer)
  );
}

/**
 * Checks if Organiser results need refresh due to upstream prompt changes.
 */
export function isOrganiserDiminished(
  item: HydratedContentRecord,
  currentReaderVer: string = "v1",
  currentOrganiserVer: string = "v1"
): boolean {
  return (
    Boolean(item.story_id) &&
    !isOrganiserCurrent(item, currentReaderVer, currentOrganiserVer) &&
    item.organiser_status !== "failed"
  );
}

/**
 * Checks if Organiser clustering failed.
 */
export function isOrganiserFailed(item: HydratedContentRecord): boolean {
  return item.organiser_status === "failed";
}

/**
 * Checks if article is not assigned to any story.
 */
export function isOrganiserNew(item: HydratedContentRecord): boolean {
  return !item.story_id;
}

/**
 * Checks if Curator taxonomy classification is current.
 * Requires active prompt version, current Reader, and current Organiser.
 */
export function isCuratorCurrent(
  item: HydratedContentRecord,
  currentReaderVer: string = "v1",
  currentOrganiserVer: string = "v1",
  currentCuratorVer: string = "v1"
): boolean {
  return (
    Boolean(item.curated_shelf || item.curator_status === "completed") &&
    item.curator_version === currentCuratorVer &&
    isReaderCurrent(item, currentReaderVer) &&
    isOrganiserCurrent(item, currentReaderVer, currentOrganiserVer)
  );
}

/**
 * Checks if Curator results need refresh due to upstream changes.
 */
export function isCuratorDiminished(
  item: HydratedContentRecord,
  currentReaderVer: string = "v1",
  currentOrganiserVer: string = "v1",
  currentCuratorVer: string = "v1"
): boolean {
  return (
    Boolean(item.curated_shelf || item.curator_status === "completed") &&
    !isCuratorCurrent(item, currentReaderVer, currentOrganiserVer, currentCuratorVer) &&
    item.curator_status !== "failed"
  );
}

/**
 * Checks if Curator taxonomy pass failed.
 */
export function isCuratorFailed(item: HydratedContentRecord): boolean {
  return item.curator_status === "failed";
}

/**
 * Checks if article has no taxonomy shelf assignment.
 */
export function isCuratorNew(item: HydratedContentRecord): boolean {
  return !item.curated_shelf && item.curator_status !== "completed";
}

/**
 * Checks if an article completed all pipeline stages up to date.
 */
export function isFullyUpToDate(
  item: HydratedContentRecord,
  versions?: AgentVersions | null
): boolean {
  if (isScoutDiscarded(item)) return true;
  const scoutVer = versions?.scout?.version || "v1";
  const readerVer = versions?.reader?.version || "v1";
  const orgVer = versions?.organiser?.version || "v1";
  const curVer = versions?.curator?.version || "v1";

  return (
    isScoutCurrent(item) &&
    isReaderCurrent(item, readerVer) &&
    isOrganiserCurrent(item, readerVer, orgVer) &&
    isCuratorCurrent(item, readerVer, orgVer, curVer)
  );
}

/**
 * Checks if an article requires attention or has an issue.
 */
export function isItemAnIssue(
  item: HydratedContentRecord,
  versions?: AgentVersions | null
): boolean {
  const scoutVer = versions?.scout?.version || "v1";
  const readerVer = versions?.reader?.version || "v1";
  const orgVer = versions?.organiser?.version || "v1";
  const curVer = versions?.curator?.version || "v1";

  return (
    !isFullyUpToDate(item, versions) ||
    isScoutFailed(item) ||
    isScoutOutdated(item, scoutVer) ||
    isReaderFailed(item) ||
    isOrganiserFailed(item) ||
    isCuratorFailed(item) ||
    isReaderOutdated(item, readerVer) ||
    isOrganiserDiminished(item, readerVer, orgVer) ||
    isCuratorDiminished(item, readerVer, orgVer, curVer)
  );
}

/**
 * Checks if an item is actively executing on any stage.
 */
export function isItemRunning(
  item: HydratedContentRecord,
  runningItemStages: Record<string, boolean> = {}
): boolean {
  return (
    item.status === "processing" ||
    item.scout_status === "processing" ||
    item.reader_status === "processing" ||
    item.organiser_status === "processing" ||
    item.curator_status === "processing" ||
    Boolean(
      runningItemStages[`${item.id}_scout`] ||
      runningItemStages[`${item.id}_reader`] ||
      runningItemStages[`${item.id}_organiser`] ||
      runningItemStages[`${item.id}_curator`]
    )
  );
}

/**
 * Checks if an item is waiting in queue to be picked up.
 */
export function isItemQueued(
  item: HydratedContentRecord,
  runningItemStages: Record<string, boolean> = {}
): boolean {
  if (isItemRunning(item, runningItemStages)) return false;
  if (item.status === "completed" || item.status === "triage_discarded") return false;
  if (item.status === "pending" || item.scout_status === "pending" || item.reader_status === "pending") return true;
  if (item.reader_status === "completed" && item.organiser_status === "pending") return true;
  if (item.organiser_status === "completed" && item.curator_status === "pending") return true;
  return false;
}

/**
 * Identifies the next pipeline bot stage to execute for an item.
 */
export function getNextStageToRun(
  item: HydratedContentRecord,
  runningItemStages: Record<string, boolean> = {},
  versions?: AgentVersions | null
): AgentId | null {
  if (item.scout_status === "processing" || Boolean(runningItemStages[`${item.id}_scout`])) return "scout";
  if (item.reader_status === "processing" || Boolean(runningItemStages[`${item.id}_reader`])) return "reader";
  if (item.organiser_status === "processing" || Boolean(runningItemStages[`${item.id}_organiser`])) return "organiser";
  if (item.curator_status === "processing" || Boolean(runningItemStages[`${item.id}_curator`])) return "curator";

  if (item.status === "completed" || item.status === "triage_discarded") {
    return null;
  }

  const readerVer = versions?.reader?.version || "v1";
  const orgVer = versions?.organiser?.version || "v1";
  const curVer = versions?.curator?.version || "v1";

  if (
    isScoutNew(item) ||
    item.scout_status === "pending" ||
    (!item.scout_status && item.status === "pending")
  ) {
    return "scout";
  }
  if (
    isReaderNew(item) ||
    isReaderOutdated(item, readerVer) ||
    isReaderFailed(item) ||
    item.reader_status === "pending"
  ) {
    return "reader";
  }
  if (
    isOrganiserDiminished(item, readerVer, orgVer) ||
    isOrganiserFailed(item) ||
    item.organiser_status === "pending"
  ) {
    return "organiser";
  }
  if (
    isCuratorDiminished(item, readerVer, orgVer, curVer) ||
    isCuratorFailed(item) ||
    item.curator_status === "pending"
  ) {
    return "curator";
  }
  return null;
}

