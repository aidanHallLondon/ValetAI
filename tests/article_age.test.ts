import { describe, it, expect, beforeAll, afterAll } from "vitest";
import express from "express";
import http from "node:http";
import { db } from "../src/db";
import { systemRouter } from "../src/ui/routes/system";
import {
  clampMaxArticleAgeDays,
  daysToSmartDuration,
  durationToDays,
  formatAgeDuration,
  formatAgeDurationCompact,
  stepMaxArticleAgeDays,
  isArticleWithinMaxAge,
  MIN_ARTICLE_AGE_DAYS,
  MAX_ARTICLE_AGE_DAYS,
  DEFAULT_MAX_ARTICLE_AGE_DAYS,
} from "../src/utils/articleAge";

describe("Article Age & Duration Conversion Utilities", () => {
  it("clamps age days to mandatory minimum >= 1 and maximum <= 3650", () => {
    expect(clampMaxArticleAgeDays(0)).toBe(MIN_ARTICLE_AGE_DAYS);
    expect(clampMaxArticleAgeDays(-15)).toBe(MIN_ARTICLE_AGE_DAYS);
    expect(clampMaxArticleAgeDays(9999)).toBe(MAX_ARTICLE_AGE_DAYS);
    expect(clampMaxArticleAgeDays(14.6)).toBe(15);
    expect(clampMaxArticleAgeDays(undefined)).toBe(DEFAULT_MAX_ARTICLE_AGE_DAYS);
    expect(clampMaxArticleAgeDays("invalid")).toBe(DEFAULT_MAX_ARTICLE_AGE_DAYS);
  });

  it("displays clean exact multiples in years, months, weeks, or days", () => {
    expect(daysToSmartDuration(1)).toEqual({ value: 1, unit: "days", days: 1, label: "1 day" });
    expect(daysToSmartDuration(10)).toEqual({ value: 10, unit: "days", days: 10, label: "10 days" });
    expect(daysToSmartDuration(7)).toEqual({ value: 1, unit: "weeks", days: 7, label: "1 week" });
    expect(daysToSmartDuration(14)).toEqual({ value: 2, unit: "weeks", days: 14, label: "2 weeks" });
    expect(daysToSmartDuration(30)).toEqual({ value: 1, unit: "months", days: 30, label: "1 month" });
    expect(daysToSmartDuration(90)).toEqual({ value: 3, unit: "months", days: 90, label: "3 months" });
    expect(daysToSmartDuration(365)).toEqual({ value: 1, unit: "years", days: 365, label: "1 year" });
    expect(daysToSmartDuration(730)).toEqual({ value: 2, unit: "years", days: 730, label: "2 years" });
  });

  it("converts units back to integer days and formats compact labels", () => {
    expect(durationToDays(2, "weeks")).toBe(14);
    expect(durationToDays(3, "months")).toBe(90);
    expect(durationToDays(2, "years")).toBe(730);
    expect(durationToDays(20, "years")).toBe(MAX_ARTICLE_AGE_DAYS);
    expect(formatAgeDuration(21)).toBe("3 weeks");
    expect(formatAgeDurationCompact(30)).toBe("1mo");
    expect(formatAgeDurationCompact(14)).toBe("2w");
    expect(formatAgeDurationCompact(365)).toBe("1y");
  });

  it("steps cleanly up and down standard duration stops", () => {
    expect(stepMaxArticleAgeDays(30, 1)).toBe(60);
    expect(stepMaxArticleAgeDays(30, -1)).toBe(21);
    expect(stepMaxArticleAgeDays(MIN_ARTICLE_AGE_DAYS, -1)).toBe(MIN_ARTICLE_AGE_DAYS);
    expect(stepMaxArticleAgeDays(MAX_ARTICLE_AGE_DAYS, 1)).toBe(MAX_ARTICLE_AGE_DAYS);
  });

  it("filters outdated published timestamps while keeping undated items", () => {
    const now = Date.parse("2026-11-22T15:00:00.000Z");
    expect(isArticleWithinMaxAge("2026-11-20T12:00:00.000Z", 7, now)).toBe(true);
    expect(isArticleWithinMaxAge("2026-11-01T12:00:00.000Z", 7, now)).toBe(false);
    expect(isArticleWithinMaxAge("2019-07-15T12:00:00.000Z", 365, now)).toBe(false);
    expect(isArticleWithinMaxAge(undefined, 30, now)).toBe(true);
    expect(isArticleWithinMaxAge("not-a-date", 30, now)).toBe(true);
  });
});

describe("Gatherer Settings API (/api/settings/gatherer)", () => {
  let server: http.Server;
  let baseUrl: string;
  let originalRow: { value: string } | undefined;

  beforeAll(async () => {
    originalRow = db
      .prepare("SELECT value FROM settings WHERE key = 'gathererSettings'")
      .get() as { value: string } | undefined;

    const app = express();
    app.use(express.json());
    app.use("/api", systemRouter);
    await new Promise<void>((resolve) => {
      server = app.listen(0, "127.0.0.1", () => {
        const addr = server.address() as { port: number };
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  afterAll(async () => {
    if (originalRow) {
      db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('gathererSettings', ?)").run(
        originalRow.value
      );
    } else {
      db.prepare("DELETE FROM settings WHERE key = 'gathererSettings'").run();
    }

    await new Promise<void>((resolve) => {
      server.close(() => resolve());
    });
  });

  it("GET and POST /api/settings/gatherer round-trip maxArticleAgeDays and reject invalid bounds", async () => {
    const res1 = await fetch(`${baseUrl}/api/settings/gatherer`);
    expect(res1.status).toBe(200);
    const data1 = await res1.json();
    expect(data1.maxArticleAgeDays).toBeGreaterThanOrEqual(MIN_ARTICLE_AGE_DAYS);

    const postValid = await fetch(`${baseUrl}/api/settings/gatherer`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ maxArticleAgeDays: 14 }),
    });
    expect(postValid.status).toBe(200);
    const saved = await postValid.json();
    expect(saved.success).toBe(true);
    expect(saved.maxArticleAgeDays).toBe(14);
    expect(saved.formatted).toBe("2 weeks");

    const res2 = await fetch(`${baseUrl}/api/settings/gatherer`);
    expect((await res2.json()).maxArticleAgeDays).toBe(14);

    for (const invalid of [0, -5, 14.5, MAX_ARTICLE_AGE_DAYS + 1]) {
      const bad = await fetch(`${baseUrl}/api/settings/gatherer`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ maxArticleAgeDays: invalid }),
      });
      expect(bad.status).toBe(400);
    }
  });
});
