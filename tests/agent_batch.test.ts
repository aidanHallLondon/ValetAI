import { describe, it, expect } from "vitest";
import {
  claimPendingContentBatch,
  claimNextPendingContent,
  evaluateDeterministicSportFilter,
} from "../src/agent";
import { CONFIG } from "../src/config";

describe("Agent Batch Processing", () => {
  it("exports batch claiming function with default batch size", () => {
    expect(typeof claimPendingContentBatch).toBe("function");
    expect(CONFIG.AGENT.BATCH_SIZE).toBe(5);
  });

  it("exports backwards-compatible single item claimer", () => {
    expect(typeof claimNextPendingContent).toBe("function");
  });

  it("returns an array when claiming batches from database", () => {
    const batch = claimPendingContentBatch(2);
    expect(Array.isArray(batch)).toBe(true);
    expect(batch.length).toBeLessThanOrEqual(2);
  });

  it("blocks excluded sport URLs deterministically while rescuing whitelisted F1/Motorsport", () => {
    const prefs = {
      tokenMuted: { sport: true },
      tokenWeights: { sport: -3, motorsport: 1 },
    };

    expect(
      evaluateDeterministicSportFilter(
        "https://www.bbc.co.uk/sport/football/articles/cqevr2ykg97go",
        prefs
      ).blocked
    ).toBe(true);
    expect(
      evaluateDeterministicSportFilter(
        "https://www.bbc.co.uk/sport/snooker/articles/cwkgmdryrv4ro",
        prefs
      ).blocked
    ).toBe(true);
    expect(
      evaluateDeterministicSportFilter(
        "https://www.bbc.co.uk/sport/rugby-union/articles/c6rrg20xdq2vo",
        prefs
      ).blocked
    ).toBe(true);
    expect(
      evaluateDeterministicSportFilter(
        "https://www.bbc.co.uk/sport/formula1/articles/c5lykr98yd88o",
        prefs
      ).blocked
    ).toBe(false);
    expect(
      evaluateDeterministicSportFilter(
        "https://www.bbc.co.uk/news/uk-england-london-123456",
        prefs
      ).blocked
    ).toBe(false);
  });
});

