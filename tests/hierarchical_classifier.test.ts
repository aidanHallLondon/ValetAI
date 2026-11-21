import { describe, it, expect } from "vitest";
import express from "express";
import http from "node:http";
import {
  normalizeVector,
  dotProduct,
  computeCentroid,
  sphericalKMeans,
} from "../src/agent/hierarchical_classifier";
import { mergeStickyManualTags, parseSourceTags } from "../src/agent/source_tagger";
import { classifierRouter } from "../src/ui/routes/classifier";

describe("Hierarchical Classifier Vector Math", () => {
  it("normalizes vectors to unit length and computes cosine similarity via dotProduct", () => {
    const a = normalizeVector([3, 4, 0]);
    const b = normalizeVector([6, 8, 0]);
    const c = normalizeVector([0, 0, 5]);

    expect(dotProduct(a, a)).toBeCloseTo(1, 5);
    expect(dotProduct(a, b)).toBeCloseTo(1, 5);
    expect(dotProduct(a, c)).toBeCloseTo(0, 5);
  });

  it("computes normalized spherical centroids", () => {
    const v1 = normalizeVector([1, 0, 0]);
    const v2 = normalizeVector([0, 1, 0]);
    const centroid = computeCentroid([v1, v2], 3);

    expect(dotProduct(centroid, centroid)).toBeCloseTo(1, 5);
    expect(centroid[0]).toBeCloseTo(Math.SQRT1_2, 5);
    expect(centroid[1]).toBeCloseTo(Math.SQRT1_2, 5);
  });

  it("separates orthogonal clusters cleanly with sphericalKMeans", () => {
    const vectors = [
      normalizeVector([1, 0.05, 0]),
      normalizeVector([0.98, -0.04, 0]),
      normalizeVector([0, 1, 0.05]),
      normalizeVector([0.02, 0.99, -0.02]),
      normalizeVector([0, 0.03, 1]),
      normalizeVector([-0.04, 0, 0.98]),
    ];

    const { clusters, centroids } = sphericalKMeans(vectors, 3);
    expect(clusters.length).toBe(3);
    expect(centroids.length).toBe(3);

    const sortedSizes = clusters.map((c) => c.length).sort();
    expect(sortedSizes).toEqual([2, 2, 2]);
  });
});

describe("Classifier API Routes", () => {
  async function withTestServer(fn: (baseUrl: string) => Promise<void>) {
    const app = express();
    app.use(express.json());
    app.use("/api/classifier", classifierRouter);
    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const addr = server.address() as { port: number };
    try {
      await fn(`http://127.0.0.1:${addr.port}`);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  }

  it("GET /api/classifier/state and POST /api/classifier/reset return valid JSON state", async () => {
    await withTestServer(async (baseUrl) => {
      const stateRes = await fetch(`${baseUrl}/api/classifier/state`);
      expect(stateRes.status).toBe(200);
      const stateJson = await stateRes.json();
      expect(stateJson.status).toBe("idle");

      const resetRes = await fetch(`${baseUrl}/api/classifier/reset`, { method: "POST" });
      expect(resetRes.status).toBe(200);
      const resetJson = await resetRes.json();
      expect(resetJson.status).toBe("idle");
    });
  });

  it("POST /api/classifier/start validates invalid parameters with 400", async () => {
    await withTestServer(async (baseUrl) => {
      const badRes = await fetch(`${baseUrl}/api/classifier/start`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ maxDepth: 99 }),
      });
      expect(badRes.status).toBe(400);
    });
  });
});

describe("Source Tagger Sticky Manual Tags", () => {
  it("preserves manual tags when merging fresh auto tags", () => {
    const existing = parseSourceTags(
      JSON.stringify([
        { tag: "My Favorite", origin: "manual" },
        { tag: "Old Auto Tag", origin: "auto" },
      ])
    );
    const merged = mergeStickyManualTags(
      existing,
      ["Shropshire News", "my favorite"],
      "Shropshire"
    );
    expect(merged.map((t) => t.tag)).toEqual(["My Favorite", "Shropshire News"]);
    expect(merged[0].origin).toBe("manual");
    expect(merged[1].origin).toBe("auto");
    expect(merged[1].isLocale).toBe(true);
  });
});
