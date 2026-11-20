import { describe, it, expect } from "vitest";
import {
  isScoutDiscarded,
  isScoutCurrent,
  isScoutOutdated,
  isScoutFailed,
  isScoutNew,
  isReaderCurrent,
  isReaderOutdated,
  isReaderFailed,
  isOrganiserCurrent,
  isOrganiserDiminished,
  isCuratorCurrent,
  isCuratorDiminished,
  isFullyUpToDate,
  isItemAnIssue,
  isItemRunning,
  isItemQueued,
  getNextStageToRun,
} from "../src/ui/utils/pipelineStatus";
import type { HydratedContentRecord } from "../src/db/schema";

function createMockItem(overrides: Partial<HydratedContentRecord> = {}): HydratedContentRecord {
  return {
    id: 1,
    source_id: 1,
    source_url: "https://example.com/test",
    title: "Test Article",
    raw_text: "Test content text",
    cleaned_text: "Test content text",
    published_at: "2026-11-11T00:00:00Z",
    discovered_at: "2026-11-11T00:00:00Z",
    created_at: "2026-11-11T00:00:00Z",
    updated_at: "2026-11-11T00:00:00Z",
    status: "completed",
    scout_status: "passed",
    scout_version: "v1",
    scout_score: 85,
    scout_reason: "Relevant tech news",
    reader_status: "completed",
    reader_version: "v1",
    analysis_json: JSON.stringify({ summary: "Test summary" }),
    story_id: 10,
    organiser_status: "completed",
    organiser_version: "v1",
    curator_status: "completed",
    curator_version: "v1",
    curated_shelf: "Technology",
    ...overrides,
  };
}

describe("pipelineStatus predicates", () => {
  it("detects scout discarded items correctly", () => {
    const item = createMockItem({ scout_status: "discarded", status: "triage_discarded" });
    expect(isScoutDiscarded(item)).toBe(true);
    expect(isFullyUpToDate(item)).toBe(true);
    expect(isItemQueued(item)).toBe(false);
  });

  it("evaluates current scout and outdated scout items", () => {
    const currentItem = createMockItem({ scout_status: "passed", scout_version: "v1" });
    expect(isScoutCurrent(currentItem)).toBe(true);
    expect(isScoutOutdated(currentItem, "v1")).toBe(false);

    const outdatedItem = createMockItem({ scout_status: "passed", scout_version: "v0" });
    expect(isScoutOutdated(outdatedItem, "v1")).toBe(true);
  });

  it("detects reader failures and prompt version differences", () => {
    const failedItem = createMockItem({ reader_status: "failed" });
    expect(isReaderFailed(failedItem)).toBe(true);
    expect(isItemAnIssue(failedItem)).toBe(true);

    const outdatedReader = createMockItem({ reader_version: "v0" });
    expect(isReaderOutdated(outdatedReader, "v1")).toBe(true);
    expect(isReaderCurrent(outdatedReader, "v1")).toBe(false);
  });

  it("evaluates organiser dependencies on reader status", () => {
    // Current reader and current organiser
    const item = createMockItem({ reader_version: "v1", organiser_version: "v1" });
    expect(isOrganiserCurrent(item, "v1", "v1")).toBe(true);
    expect(isOrganiserDiminished(item, "v1", "v1")).toBe(false);

    // If reader becomes outdated, organiser is diminished
    const diminishedItem = createMockItem({ reader_version: "v0", organiser_version: "v1" });
    expect(isOrganiserCurrent(diminishedItem, "v1", "v1")).toBe(false);
    expect(isOrganiserDiminished(diminishedItem, "v1", "v1")).toBe(true);
  });

  it("evaluates curator dependencies on organiser and reader", () => {
    const item = createMockItem();
    expect(isCuratorCurrent(item, "v1", "v1", "v1")).toBe(true);

    const diminishedCurator = createMockItem({ organiser_version: "v0" });
    expect(isCuratorCurrent(diminishedCurator, "v1", "v1", "v1")).toBe(false);
    expect(isCuratorDiminished(diminishedCurator, "v1", "v1", "v1")).toBe(true);
  });

  it("determines execution queue and running states", () => {
    const pendingItem = createMockItem({
      status: "pending",
      scout_status: "pending",
      reader_status: undefined,
    });
    expect(isItemRunning(pendingItem)).toBe(false);
    expect(isItemQueued(pendingItem)).toBe(true);
    expect(getNextStageToRun(pendingItem)).toBe("scout");

    const processingItem = createMockItem({
      status: "processing",
      scout_status: "processing",
    });
    expect(isItemRunning(processingItem)).toBe(true);
    expect(isItemQueued(processingItem)).toBe(false);
    expect(getNextStageToRun(processingItem)).toBe("scout");
  });
});

