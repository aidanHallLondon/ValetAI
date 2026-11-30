import { describe, it, expect } from "vitest";
import express from "express";
import http from "node:http";
import {
  normalizeVector,
  dotProduct,
  computeCentroid,
  sphericalKMeans,
  computeUrlTopicBoost,
  isEligibleIptcLevel2Node,
  syncCanonicalTreeLabels,
  classifyArticleAgainstTree,
  type InternalNode,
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

function makeTestNode(
  partial: Partial<InternalNode> & { id: string; label: string; depth: number }
): InternalNode {
  return {
    parentId: null,
    description: "",
    labelingSource: "llm",
    medoidTitles: [],
    topEntities: [],
    directArticleIds: [],
    softArticleIds: [],
    subtreeUniqueArticleCount: 0,
    subtreeAssignmentCount: 0,
    centroid: new Float32Array(8),
    children: [],
    ...partial,
  };
}

function buildUnitVec(weights: Record<number, number>): Float32Array {
  const arr = new Float32Array(8);
  let sumSq = 0;
  for (const [idxStr, val] of Object.entries(weights)) {
    const idx = Number(idxStr);
    arr[idx] = val;
    sumSq += val * val;
  }
  if (sumSq < 1) {
    arr[7] = Math.sqrt(1 - sumSq);
  }
  return normalizeVector(arr);
}

function buildFixtureTree(): {
  roots: InternalNode[];
  nodeById: Map<string, InternalNode>;
  level2IptcNodes: InternalNode[];
  londonNode: InternalNode;
  shropshireNode: InternalNode;
  techFallbackNode: InternalNode;
  manUtdStory: InternalNode;
} {
  // Orthogonal axes: 0=Football, 1=Rugby, 2=Markets, 3=AI, 4=London, 5=Shropshire
  const footballNode = makeTestNode({
    id: "iptc-sport-football",
    parentId: "iptc-sport",
    depth: 2,
    label: "Football",
    centroid: buildUnitVec({ 0: 1 }),
  });
  const manUtdStory = makeTestNode({
    id: "iptc-sport-football-s1",
    parentId: "iptc-sport-football",
    depth: 3,
    label: "Man Utd Coaching",
    directArticleIds: [10],
    centroid: normalizeVector([0.45, 0, 0, 0, 0, 0, 0, Math.sqrt(1 - 0.45 * 0.45)]),
  });
  footballNode.children = [manUtdStory];

  const rugbyNode = makeTestNode({
    id: "iptc-sport-rugby",
    parentId: "iptc-sport",
    depth: 2,
    label: "Rugby",
    centroid: buildUnitVec({ 1: 1 }),
  });
  const sportMacro = makeTestNode({
    id: "iptc-sport",
    parentId: null,
    depth: 1,
    label: "Sport",
    children: [footballNode, rugbyNode],
  });

  const marketsNode = makeTestNode({
    id: "iptc-econ-markets",
    parentId: "iptc-economy",
    depth: 2,
    label: "Markets",
    centroid: buildUnitVec({ 2: 1 }),
  });
  const economyMacro = makeTestNode({
    id: "iptc-economy",
    parentId: null,
    depth: 1,
    label: "Economic",
    children: [marketsNode],
  });

  const aiNode = makeTestNode({
    id: "iptc-tech-ai",
    parentId: "iptc-scitech",
    depth: 2,
    label: "AI",
    centroid: buildUnitVec({ 3: 1 }),
  });
  const techFallbackNode = makeTestNode({
    id: "iptc-scitech-src-1",
    parentId: "iptc-scitech",
    depth: 2,
    label: "General Technology",
    centroid: buildUnitVec({ 6: 1 }),
  });
  const sciMacro = makeTestNode({
    id: "iptc-scitech",
    parentId: null,
    depth: 1,
    label: "Science & Tech",
    children: [aiNode, techFallbackNode],
  });

  const londonNode = makeTestNode({
    id: "regional-local-1",
    parentId: "regional-local",
    depth: 2,
    label: "London News",
    centroid: buildUnitVec({ 4: 1 }),
  });
  const shropshireNode = makeTestNode({
    id: "regional-local-2",
    parentId: "regional-local",
    depth: 2,
    label: "Shropshire News",
    centroid: buildUnitVec({ 5: 1 }),
    children: [
      makeTestNode({
        id: "regional-local-2-s1",
        parentId: "regional-local-2",
        depth: 3,
        label: "Cluster 1",
      }),
    ],
  });
  const localMacro = makeTestNode({
    id: "regional-local",
    parentId: null,
    depth: 1,
    label: "Regional & Local News",
    children: [londonNode, shropshireNode],
  });

  const roots = [sportMacro, economyMacro, sciMacro, localMacro];
  const nodeById = new Map<string, InternalNode>();
  const walk = (ns: InternalNode[]) => {
    for (const n of ns) {
      nodeById.set(n.id, n);
      walk(n.children);
    }
  };
  walk(roots);

  const level2IptcNodes = Array.from(nodeById.values()).filter((n) =>
    isEligibleIptcLevel2Node(n)
  );
  return {
    roots,
    nodeById,
    level2IptcNodes,
    londonNode,
    shropshireNode,
    techFallbackNode,
    manUtdStory,
  };
}

describe("Hierarchical Classifier Topic Precision & Regional Scoping", () => {
  it("classifies national BBC News football into Sport > Football without regional leakage", () => {
    const fixture = buildFixtureTree();
    syncCanonicalTreeLabels(fixture.roots);

    // Article has higher raw similarity to London (0.62) and Shropshire (0.56) than Football (0.45)
    const rawVector = buildUnitVec({ 0: 0.45, 4: 0.62, 5: 0.56 });
    const paths = classifyArticleAgainstTree(
      {
        id: 1740,
        source_id: 1, // BBC News (non-local)
        source_url: "https://www.bbc.co.uk/news/articles/leeds-chelsea",
        rawVector,
      },
      {
        level2IptcNodes: fixture.level2IptcNodes,
        nodeById: fixture.nodeById,
        localeNodes: [],
        domainNodes: [],
        rescueNodeIds: [],
        emergentStoryNodes: [],
        softThreshold: 0.36,
        maxPathsPerArticle: 2,
        softAssignment: true,
        allowCentroidStoryMatch: true,
      }
    );

    expect(paths.map((p) => p.nodeId)).toEqual(["iptc-sport-football"]);
    expect(paths[0].pathLabels).toEqual(["Sport", "Football"]);
    expect(
      paths.some(
        (p) =>
          p.pathLabels.includes("Local") ||
          p.pathLabels.includes("London News") ||
          p.pathLabels.includes("Shropshire News")
      )
    ).toBe(false);
  });

  it("enforces mutually-exclusive sport subtopics while preserving cross-macro multi-path tags", () => {
    const fixture = buildFixtureTree();
    syncCanonicalTreeLabels(fixture.roots);

    const footballAndRugbyVec = buildUnitVec({ 0: 0.45, 1: 0.43 });
    const sportPaths = classifyArticleAgainstTree(
      { id: 1741, source_id: 1, rawVector: footballAndRugbyVec },
      {
        level2IptcNodes: fixture.level2IptcNodes,
        nodeById: fixture.nodeById,
        localeNodes: [],
        domainNodes: [],
        rescueNodeIds: [],
        emergentStoryNodes: [],
        softThreshold: 0.36,
        maxPathsPerArticle: 2,
        softAssignment: true,
      }
    );
    expect(sportPaths.map((p) => p.nodeId)).toEqual(["iptc-sport-football"]);

    const marketsAndAiVec = buildUnitVec({ 2: 0.44, 3: 0.42 });
    const crossMacroPaths = classifyArticleAgainstTree(
      { id: 1742, source_id: 1, rawVector: marketsAndAiVec },
      {
        level2IptcNodes: fixture.level2IptcNodes,
        nodeById: fixture.nodeById,
        localeNodes: [],
        domainNodes: [],
        rescueNodeIds: [],
        emergentStoryNodes: [],
        softThreshold: 0.36,
        maxPathsPerArticle: 2,
        softAssignment: true,
      }
    );
    expect(crossMacroPaths.map((p) => p.nodeId)).toEqual([
      "iptc-econ-markets",
      "iptc-tech-ai",
    ]);
  });

  it("attaches matching source locale alongside primary Sport > Football without unrelated Shropshire leakage", () => {
    const fixture = buildFixtureTree();
    syncCanonicalTreeLabels(fixture.roots);

    const rawVector = buildUnitVec({ 0: 0.45, 4: 0.62, 5: 0.56 });
    const paths = classifyArticleAgainstTree(
      { id: 1725, source_id: 10, rawVector },
      {
        level2IptcNodes: fixture.level2IptcNodes,
        nodeById: fixture.nodeById,
        localeNodes: [fixture.londonNode],
        domainNodes: [],
        rescueNodeIds: [],
        emergentStoryNodes: [],
        softThreshold: 0.36,
        maxPathsPerArticle: 2,
        softAssignment: true,
      }
    );

    expect(paths.map((p) => p.nodeId)).toEqual([
      "iptc-sport-football",
      "regional-local-1",
    ]);
    expect(paths[0].isPrimary).toBe(true);
    expect(paths[1].pathLabels).toEqual(["Local", "London News"]);
    expect(paths[1].isPrimary).toBe(false);
    expect(paths.some((p) => p.nodeId === "regional-local-2")).toBe(false);
  });

  it("uses domain fallback nodes only for matching domain sources with no IPTC match", () => {
    const fixture = buildFixtureTree();
    syncCanonicalTreeLabels(fixture.roots);

    // Article matches AI strongly: domain fallback should NOT attach
    const aiMatchedPaths = classifyArticleAgainstTree(
      { id: 2001, source_id: 2, rawVector: buildUnitVec({ 3: 0.5 }) },
      {
        level2IptcNodes: fixture.level2IptcNodes,
        nodeById: fixture.nodeById,
        localeNodes: [],
        domainNodes: [fixture.techFallbackNode],
        rescueNodeIds: [],
        emergentStoryNodes: [],
        softThreshold: 0.36,
        maxPathsPerArticle: 2,
        softAssignment: true,
      }
    );
    expect(aiMatchedPaths.map((p) => p.nodeId)).toEqual(["iptc-tech-ai"]);

    // Article below threshold across all IPTC nodes: falls back to matching source's domain node
    const uncatTechPaths = classifyArticleAgainstTree(
      { id: 2002, source_id: 2, rawVector: buildUnitVec({ 6: 0.9 }) },
      {
        level2IptcNodes: fixture.level2IptcNodes,
        nodeById: fixture.nodeById,
        localeNodes: [],
        domainNodes: [fixture.techFallbackNode],
        rescueNodeIds: [],
        emergentStoryNodes: [],
        softThreshold: 0.36,
        maxPathsPerArticle: 2,
        softAssignment: true,
      }
    );
    expect(uncatTechPaths.map((p) => p.nodeId)).toEqual(["iptc-scitech-src-1"]);
  });

  it("gates Depth-3 incremental story matching at STORY_LINK_THRESHOLD (0.78)", () => {
    const fixture = buildFixtureTree();
    syncCanonicalTreeLabels(fixture.roots);

    // Football similarity = 0.60, story centroid similarity < 0.78 -> stays at Level-2 Football
    const lowStoryVec = normalizeVector([0.6, 0, 0, 0, 0, 0, Math.sqrt(1 - 0.36), 0]);
    const stayLevel2 = classifyArticleAgainstTree(
      { id: 3001, source_id: 1, rawVector: lowStoryVec },
      {
        level2IptcNodes: fixture.level2IptcNodes,
        nodeById: fixture.nodeById,
        localeNodes: [],
        domainNodes: [],
        rescueNodeIds: [],
        emergentStoryNodes: [],
        softThreshold: 0.36,
        maxPathsPerArticle: 2,
        softAssignment: true,
        allowCentroidStoryMatch: true,
      }
    );
    expect(stayLevel2[0].nodeId).toBe("iptc-sport-football");

    // Near-identical to Man Utd Coaching centroid (sim >= 0.78) -> attaches to Depth-3 story
    const highStoryVec = new Float32Array(fixture.manUtdStory.centroid);
    const hitStory = classifyArticleAgainstTree(
      { id: 3002, source_id: 1, rawVector: highStoryVec },
      {
        level2IptcNodes: fixture.level2IptcNodes,
        nodeById: fixture.nodeById,
        localeNodes: [],
        domainNodes: [],
        rescueNodeIds: [],
        emergentStoryNodes: [],
        softThreshold: 0.36,
        maxPathsPerArticle: 2,
        softAssignment: true,
        allowCentroidStoryMatch: true,
      }
    );
    expect(hitStory[0].nodeId).toBe("iptc-sport-football-s1");
    expect(hitStory[0].pathLabels).toEqual(["Sport", "Football", "Man Utd Coaching"]);
  });

  it("computes URL topic boosts safely for sport URLs and ignores non-sport or invalid URLs", () => {
    expect(
      computeUrlTopicBoost(
        "https://www.bbc.co.uk/sport/football/videos/c3ewvkk4qgxjo?at_medium=RSS",
        "iptc-sport-football"
      )
    ).toBeCloseTo(0.08, 5);
    expect(
      computeUrlTopicBoost(
        "https://www.bbc.co.uk/sport/football/videos/c3ewvkk4qgxjo",
        "iptc-sport-rugby"
      )
    ).toBe(0);
    expect(
      computeUrlTopicBoost("https://www.bbc.co.uk/sport/snooker/123", "iptc-sport-other")
    ).toBeCloseTo(0.08, 5);
    expect(
      computeUrlTopicBoost("https://www.bbc.co.uk/sport/boxing/456", "iptc-sport-other")
    ).toBeCloseTo(0.08, 5);
    expect(
      computeUrlTopicBoost("https://www.bbc.co.uk/sport/rowing/123", "iptc-sport-rugby")
    ).toBeCloseTo(0.05, 5);
    expect(
      computeUrlTopicBoost("https://www.bbc.co.uk/sport/rugby-union/123", "iptc-sport-rugby")
    ).toBeCloseTo(0.08, 5);
    expect(
      computeUrlTopicBoost("https://www.bbc.co.uk/news/uk-12345", "iptc-sport-football")
    ).toBe(0);
    expect(computeUrlTopicBoost("not-a-valid-url", "iptc-sport-football")).toBe(0);
    expect(computeUrlTopicBoost(null, "iptc-sport-football")).toBe(0);
  });

  it("syncs canonical IPTC/Local labels and removes spurious regional sub-clusters", () => {
    const fixture = buildFixtureTree();
    const footNode = fixture.nodeById.get("iptc-sport-football")!;
    footNode.label = "Football & Soccer";

    const changed = syncCanonicalTreeLabels(fixture.roots);
    expect(changed).toBe(true);
    expect(fixture.nodeById.get("regional-local")!.label).toBe("Local");
    expect(footNode.label).toBe("Football");
    expect(fixture.shropshireNode.children).toEqual([]);
    expect(syncCanonicalTreeLabels(fixture.roots)).toBe(false);
  });

  it("suppresses weak secondary sport tags on non-sport primary articles", () => {
    const fixture = buildFixtureTree();
    syncCanonicalTreeLabels(fixture.roots);

    // Primary Markets (0.45) with borderline secondary Rugby (0.42 < 0.46 guard threshold)
    const nonSportVec = buildUnitVec({ 2: 0.45, 1: 0.42 });
    const paths = classifyArticleAgainstTree(
      {
        id: 2215,
        source_id: 1,
        source_url: "https://www.bbc.co.uk/news/articles/train-trial",
        rawVector: nonSportVec,
      },
      {
        level2IptcNodes: fixture.level2IptcNodes,
        nodeById: fixture.nodeById,
        localeNodes: [],
        domainNodes: [],
        rescueNodeIds: [],
        emergentStoryNodes: [],
        softThreshold: 0.36,
        maxPathsPerArticle: 2,
        softAssignment: true,
      }
    );
    expect(paths.map((p) => p.nodeId)).toEqual(["iptc-econ-markets"]);
  });
});
