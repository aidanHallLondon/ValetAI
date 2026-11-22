import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

describe("Semantic Taste Profile Scoring", () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "valet-taste-test-"));
  const tmpDbPath = path.join(tmpDir, "taste-test.db");
  const prevDbPath = process.env.VALET_DB_PATH;

  beforeAll(() => {
    process.env.VALET_DB_PATH = tmpDbPath;
    vi.resetModules();
  });

  afterAll(() => {
    if (prevDbPath === undefined) {
      delete process.env.VALET_DB_PATH;
    } else {
      process.env.VALET_DB_PATH = prevDbPath;
    }
    vi.resetModules();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("returns an empty record when database has no vectorized articles", async () => {
    const { computeArticleTasteScores } = await import("../src/agent/taste_profile");
    const scores = computeArticleTasteScores();
    expect(scores).toEqual({});
  });

  it("computes bounded taste scores [-1, 1] from article votes, reads, and category centroids", async () => {
    const { db, setSetting, toFloat32VectorBuffer, EMBEDDING_DIMENSIONS } = await import("../src/db");
    const { computeArticleTasteScores } = await import("../src/agent/taste_profile");

    const posVec = new Array(EMBEDDING_DIMENSIONS).fill(0);
    posVec[0] = 1;
    const negVec = new Array(EMBEDDING_DIMENSIONS).fill(0);
    negVec[1] = 1;
    const mixedVec = new Array(EMBEDDING_DIMENSIONS).fill(0);
    mixedVec[0] = 0.8;
    mixedVec[1] = 0.2;

    const id1 = Number(
      db
        .prepare("INSERT INTO content (raw_text, status, is_read) VALUES (?, 'completed', 1)")
        .run("AI research breakthrough").lastInsertRowid
    );
    const id2 = Number(
      db
        .prepare("INSERT INTO content (raw_text, status, is_read) VALUES (?, 'completed', 0)")
        .run("Celebrity gossip report").lastInsertRowid
    );
    const id3 = Number(
      db
        .prepare("INSERT INTO content (raw_text, status, is_read) VALUES (?, 'completed', 0)")
        .run("Local AI hardware chips").lastInsertRowid
    );

    const insertVec = db.prepare("INSERT INTO content_embeddings (content_id, embedding) VALUES (?, ?)");
    insertVec.run(BigInt(id1), toFloat32VectorBuffer(posVec));
    insertVec.run(BigInt(id2), toFloat32VectorBuffer(negVec));
    insertVec.run(BigInt(id3), toFloat32VectorBuffer(mixedVec));

    setSetting("feedPreferences", {
      articleVotes: {
        [String(id1)]: "up",
        [String(id2)]: "down",
      },
      tokenWeights: {
        technology: 2,
      },
    });

    const catCentroid = new Array(EMBEDDING_DIMENSIONS).fill(0);
    catCentroid[0] = 1;
    db.prepare(`
      INSERT OR REPLACE INTO classifier_snapshot (
        id, status, params_json, tree_json, stats_json, uncategorized_json, logs_json, centroids_json
      ) VALUES (1, 'completed', '{}', ?, '{}', '[]', '[]', ?)
    `).run(
      JSON.stringify([{ id: "node-tech", label: "Technology", children: [] }]),
      JSON.stringify({ "node-tech": catCentroid })
    );

    const scores = computeArticleTasteScores();
    expect(Object.keys(scores).length).toBe(3);
    for (const val of Object.values(scores)) {
      expect(val).toBeGreaterThanOrEqual(-1);
      expect(val).toBeLessThanOrEqual(1);
    }
    expect(scores[id1]).toBeGreaterThan(0);
    expect(scores[id2]).toBeLessThan(0);
    expect(scores[id3]).toBeGreaterThan(scores[id2]);
  });

  it("handles malformed preferences and classifier snapshot JSON without throwing", async () => {
    const { db, setSetting } = await import("../src/db");
    const { computeArticleTasteScores } = await import("../src/agent/taste_profile");

    setSetting("feedPreferences", { articleVotes: "invalid", tokenWeights: "invalid" });
    db.prepare("UPDATE classifier_snapshot SET tree_json = '{bad', centroids_json = '{bad' WHERE id = 1").run();

    const scores = computeArticleTasteScores();
    expect(typeof scores).toBe("object");
  });
});
