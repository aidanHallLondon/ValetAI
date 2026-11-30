import { createOpenAI } from "@ai-sdk/openai";
import { embedMany, generateText } from "ai";
import { z } from "zod";
import { db, bufferToFloat32Array } from "../db";
import { getActiveModelSettings } from "./index";
import { resolveRuntimeModelForRole } from "./model_resolver";
import { IPTC_MEDIA_TOPICS } from "./iptc_topics";
import { parseSourceTags } from "./source_tagger";

async function getThinkingLlmClient() {
  const settings = getActiveModelSettings();
  const resolved = await resolveRuntimeModelForRole("thinking", settings, { botId: "curator" });
  const client = createOpenAI({
    baseURL: resolved.baseUrl,
    apiKey: resolved.apiKey,
    compatibility: "compatible",
  });
  return { client, modelId: resolved.modelId };
}

const LlmClusterLabelSchema = z.object({
  label: z.string().trim().min(2).max(60),
  description: z.string().trim().max(200).default(""),
});

const BatchedLeafLabelsSchema = z.object({
  items: z.array(
    z.object({
      id: z.string(),
      label: z.string().trim().min(2).max(60),
      description: z.string().trim().max(200).default(""),
    })
  ),
});

const MacroHierarchySchema = z.object({
  categories: z.array(
    z.object({
      label: z.string().trim().min(2).max(60),
      description: z.string().trim().max(200).default(""),
      leafIds: z.array(z.string()),
    })
  ),
});

const SourceProfileLlmSchema = z.object({
  tags: z.array(z.string().trim().min(2).max(40)).max(4),
  locale: z.string().trim().max(40).nullable().default(null),
  isLocalToUser: z.boolean().default(false),
  summary: z.string().trim().max(200).default(""),
});

const UncatRescueBatchSchema = z.object({
  placements: z.array(
    z.object({
      articleId: z.number(),
      nodeIds: z.array(z.string()).max(2).default([]),
      suggestedCategory: z
        .object({
          macroLabel: z.string().trim().min(2).max(40),
          subLabel: z.string().trim().min(2).max(40),
        })
        .nullable()
        .optional(),
    })
  ),
});

export interface SourceProfile {
  sourceId: number;
  name: string;
  tags: string[];
  locale: string | null;
  isLocalToUser: boolean;
  summary: string;
  articleCount: number;
}

/**
 * Configuration parameters for a hierarchical classification spike run.
 */
export interface ClassifierParams {
  maxDepth: number;
  branchFactor: number;
  minClusterSize: number;
  softAssignment: boolean;
  softThreshold: number;
  maxPathsPerArticle: number;
  labelingMode: "llm" | "entity";
  includeOnlyCompleted: boolean;
  enableSourceTagging: boolean;
}

export const DEFAULT_CLASSIFIER_PARAMS: ClassifierParams = {
  maxDepth: 3,
  branchFactor: 8,
  minClusterSize: 8,
  softAssignment: true,
  softThreshold: 0.36,
  maxPathsPerArticle: 2,
  labelingMode: "llm",
  includeOnlyCompleted: true,
  enableSourceTagging: true,
};

/**
 * A single node in the discovered hierarchical topic tree.
 */
export interface ClassifierNode {
  id: string;
  parentId: string | null;
  depth: number;
  label: string;
  description: string;
  labelingSource: "pending" | "entity" | "llm";
  medoidTitles: string[];
  topEntities: string[];
  directArticleIds: number[];
  softArticleIds: number[];
  subtreeUniqueArticleCount: number;
  subtreeAssignmentCount: number;
  children: ClassifierNode[];
}

export interface SoftPathAssignment {
  nodeId: string;
  pathLabels: string[];
  score: number;
  isPrimary: boolean;
}

export interface ClassifierLogEntry {
  ts: string;
  level: "info" | "warn" | "error";
  message: string;
}

export type ClassifierRunStatus =
  | "idle"
  | "running"
  | "paused"
  | "completed"
  | "stopped"
  | "error";

export type ClassifierStage =
  | "idle"
  | "loading_vectors"
  | "tagging_sources"
  | "clustering"
  | "labeling"
  | "soft_assigning"
  | "done";

export interface ClassifierStats {
  totalArticles: number;
  totalVectors: number;
  totalNodes: number;
  labeledNodes: number;
  uncategorizedCount: number;
  multiPathCount: number;
  avgPathsPerArticle: number;
}

export interface ClassifierArticleMeta {
  id: number;
  title: string;
  summary: string;
  source_name: string;
  source_tags: string[];
  created_at: string;
  published_at: string | null;
}

export interface ClassifierPublicState {
  status: ClassifierRunStatus;
  stage: ClassifierStage;
  progress: {
    current: number;
    total: number;
    message: string;
  };
  startedAt: string | null;
  updatedAt: string | null;
  elapsedMs: number;
  error: string | null;
  params: ClassifierParams;
  logs: ClassifierLogEntry[];
  tree: ClassifierNode[];
  uncategorizedIds: number[];
  assignments: Record<number, SoftPathAssignment[]>;
  articleMeta: Record<number, ClassifierArticleMeta>;
  sourceProfiles: Record<number, SourceProfile>;
  stats: ClassifierStats;
}

export interface ArticleVectorItem {
  id: number;
  source_id: number | null;
  source_url: string | null;
  title: string;
  summary: string;
  source_name: string;
  created_at: string;
  published_at: string | null;
  entities: string[];
  rawVector: Float32Array;
  vector: Float32Array;
}

export interface InternalNode extends ClassifierNode {
  centroid: Float32Array;
  children: InternalNode[];
}

export const STORY_LINK_THRESHOLD = 0.78;

// ============================================================================
// Pure Vector & Clustering Math (exported for unit testing)
// Re-export alignment-safe buffer reader from db module
export { bufferToFloat32Array };

/**
 * Returns an L2-normalized copy of a vector.
 */
export function normalizeVector(vec: ArrayLike<number>): Float32Array {
  const out = new Float32Array(vec.length);
  let normSq = 0;
  for (let i = 0; i < vec.length; i++) {
    const v = vec[i];
    normSq += v * v;
  }
  const norm = Math.sqrt(normSq);
  if (norm === 0) return out;
  const inv = 1 / norm;
  for (let i = 0; i < vec.length; i++) {
    out[i] = vec[i] * inv;
  }
  return out;
}

/**
 * Computes dot product (equal to cosine similarity for L2-normalized vectors).
 */
export function dotProduct(a: ArrayLike<number>, b: ArrayLike<number>): number {
  const len = Math.min(a.length, b.length);
  let sum = 0;
  for (let i = 0; i < len; i++) {
    sum += a[i] * b[i];
  }
  return sum;
}

/**
 * Computes the normalized mean vector (spherical centroid) of a set of vectors.
 */
export function computeCentroid(vectors: Float32Array[], dim: number): Float32Array {
  const sum = new Float32Array(dim);
  if (vectors.length === 0) return sum;
  for (const vec of vectors) {
    for (let i = 0; i < dim; i++) {
      sum[i] += vec[i];
    }
  }
  return normalizeVector(sum);
}

/**
 * Selects spread-out initial centroids using deterministic k-means++ (D^2) seeding.
 */
export function selectInitialCentroids(
  vectors: Float32Array[],
  k: number,
  dim: number
): Float32Array[] {
  if (vectors.length === 0 || k <= 0) return [];
  const targetK = Math.min(k, vectors.length);
  const overall = computeCentroid(vectors, dim);

  // Start with the vector closest to the overall centroid (avoids outlier seeds)
  let firstIdx = 0;
  let bestSim = -Infinity;
  for (let i = 0; i < vectors.length; i++) {
    const sim = dotProduct(vectors[i], overall);
    if (sim > bestSim) {
      bestSim = sim;
      firstIdx = i;
    }
  }

  const centroids: Float32Array[] = [new Float32Array(vectors[firstIdx])];
  const minDistSq = new Float64Array(vectors.length).fill(Infinity);

  // Deterministic Mulberry32 PRNG for reproducible k-means++ sampling
  let seed = 0x9e3779b9 ^ vectors.length;
  const nextRand = () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  while (centroids.length < targetK) {
    const last = centroids[centroids.length - 1];
    let totalWeight = 0;

    for (let i = 0; i < vectors.length; i++) {
      const dist = Math.max(0, 1 - dotProduct(vectors[i], last));
      const dSq = dist * dist;
      if (dSq < minDistSq[i]) {
        minDistSq[i] = dSq;
      }
      totalWeight += minDistSq[i];
    }

    if (totalWeight <= 0) break;

    let target = nextRand() * totalWeight;
    let chosenIdx = vectors.length - 1;
    for (let i = 0; i < vectors.length; i++) {
      target -= minDistSq[i];
      if (target <= 0) {
        chosenIdx = i;
        break;
      }
    }

    centroids.push(new Float32Array(vectors[chosenIdx]));
  }

  return centroids;
}

/**
 * Partitions a list of vectors into up to k clusters using spherical k-means.
 * Returns array of index arrays (non-empty clusters only).
 */
export function sphericalKMeans(
  vectors: Float32Array[],
  k: number,
  maxIterations: number = 20
): { clusters: number[][]; centroids: Float32Array[] } {
  if (vectors.length === 0) return { clusters: [], centroids: [] };
  const dim = vectors[0].length;
  const targetK = Math.min(k, vectors.length);
  if (targetK <= 1) {
    return {
      clusters: [vectors.map((_, idx) => idx)],
      centroids: [computeCentroid(vectors, dim)],
    };
  }

  let centroids = selectInitialCentroids(vectors, targetK, dim);
  let assignments = new Int32Array(vectors.length).fill(-1);

  for (let iter = 0; iter < maxIterations; iter++) {
    let changed = false;
    const buckets: number[][] = Array.from({ length: centroids.length }, () => []);

    for (let i = 0; i < vectors.length; i++) {
      let bestC = 0;
      let bestSim = -Infinity;
      for (let c = 0; c < centroids.length; c++) {
        const sim = dotProduct(vectors[i], centroids[c]);
        if (sim > bestSim) {
          bestSim = sim;
          bestC = c;
        }
      }
      if (assignments[i] !== bestC) {
        assignments[i] = bestC;
        changed = true;
      }
      buckets[bestC].push(i);
    }

    const nextCentroids: Float32Array[] = [];
    for (let c = 0; c < buckets.length; c++) {
      if (buckets[c].length > 0) {
        nextCentroids.push(
          computeCentroid(
            buckets[c].map((idx) => vectors[idx]),
            dim
          )
        );
      }
    }

    centroids = nextCentroids;
    if (!changed) break;
  }

  // Final assignment pass aligned with surviving centroids
  const finalBuckets: number[][] = Array.from({ length: centroids.length }, () => []);
  for (let i = 0; i < vectors.length; i++) {
    let bestC = 0;
    let bestSim = -Infinity;
    for (let c = 0; c < centroids.length; c++) {
      const sim = dotProduct(vectors[i], centroids[c]);
      if (sim > bestSim) {
        bestSim = sim;
        bestC = c;
      }
    }
    finalBuckets[bestC].push(i);
  }

  const nonEmptyClusters: number[][] = [];
  const nonEmptyCentroids: Float32Array[] = [];
  for (let c = 0; c < finalBuckets.length; c++) {
    if (finalBuckets[c].length > 0) {
      nonEmptyClusters.push(finalBuckets[c]);
      nonEmptyCentroids.push(centroids[c]);
    }
  }

  return { clusters: nonEmptyClusters, centroids: nonEmptyCentroids };
}

// ============================================================================
// Runner State & Control
// ============================================================================

let runCounter = 0;
let activeRunId = 0;
let stopRequested = false;
let pauseRequested = false;
let pauseWaiters: Array<() => void> = [];

let cachedArticles: ArticleVectorItem[] = [];
let cachedTree: InternalNode[] = [];

const state: ClassifierPublicState = {
  status: "idle",
  stage: "idle",
  progress: { current: 0, total: 0, message: "Ready to start" },
  startedAt: null,
  updatedAt: null,
  elapsedMs: 0,
  error: null,
  params: { ...DEFAULT_CLASSIFIER_PARAMS },
  logs: [],
  tree: [],
  uncategorizedIds: [],
  assignments: {},
  articleMeta: {},
  sourceProfiles: {},
  stats: {
    totalArticles: 0,
    totalVectors: 0,
    totalNodes: 0,
    labeledNodes: 0,
    uncategorizedCount: 0,
    multiPathCount: 0,
    avgPathsPerArticle: 0,
  },
};

function appendLog(level: ClassifierLogEntry["level"], message: string): void {
  const entry: ClassifierLogEntry = {
    ts: new Date().toISOString(),
    level,
    message,
  };
  state.logs.push(entry);
  if (state.logs.length > 200) {
    state.logs.shift();
  }
  state.updatedAt = entry.ts;
  if (state.startedAt) {
    state.elapsedMs = Date.now() - new Date(state.startedAt).getTime();
  }
}

async function waitIfPaused(runId: number): Promise<boolean> {
  if (stopRequested || runId !== activeRunId) return false;
  if (!pauseRequested) return true;

  state.status = "paused";
  state.progress.message = `Paused at ${state.stage} (${state.progress.current}/${state.progress.total})`;
  appendLog("info", "Pipeline paused by user.");

  await new Promise<void>((resolve) => {
    pauseWaiters.push(resolve);
  });

  if (stopRequested || runId !== activeRunId) return false;
  state.status = "running";
  appendLog("info", "Pipeline resumed.");
  return true;
}

function wakePauseWaiters(): void {
  const waiters = pauseWaiters;
  pauseWaiters = [];
  for (const resolve of waiters) {
    resolve();
  }
}

function stripInternalFields(node: InternalNode): ClassifierNode {
  return {
    id: node.id,
    parentId: node.parentId,
    depth: node.depth,
    label: node.label,
    description: node.description,
    labelingSource: node.labelingSource,
    medoidTitles: node.medoidTitles,
    topEntities: node.topEntities,
    directArticleIds: node.directArticleIds,
    softArticleIds: node.softArticleIds,
    subtreeUniqueArticleCount: node.subtreeUniqueArticleCount,
    subtreeAssignmentCount: node.subtreeAssignmentCount,
    children: node.children.map(stripInternalFields),
  };
}

function syncPublicTree(): void {
  state.tree = cachedTree.map(stripInternalFields);
  state.updatedAt = new Date().toISOString();
  if (state.startedAt) {
    state.elapsedMs = Date.now() - new Date(state.startedAt).getTime();
  }
}

function flattenNodes(nodes: InternalNode[]): InternalNode[] {
  const result: InternalNode[] = [];
  for (const n of nodes) {
    result.push(n);
    if (n.children.length > 0) {
      result.push(...flattenNodes(n.children));
    }
  }
  return result;
}

// ============================================================================
// Pipeline Stages
// ============================================================================

function loadArticleVectors(includeOnlyCompleted: boolean): ArticleVectorItem[] {
  const statusFilter = includeOnlyCompleted ? "WHERE c.status = 'completed'" : "";
  const rows = db
    .prepare(
      `SELECT c.id, c.source_id, c.source_url, c.raw_text, c.analysis_json, c.created_at, c.published_at,
              COALESCE(s.name, 'Direct Ingestion') as source_name, ce.embedding
       FROM content c
       INNER JOIN content_embeddings ce ON ce.content_id = c.id
       LEFT JOIN sources s ON s.id = c.source_id
       ${statusFilter}
       ORDER BY c.id DESC`
    )
    .all() as Array<{
    id: number;
    source_id: number | null;
    source_url: string | null;
    raw_text: string;
    analysis_json: string | null;
    created_at: string;
    published_at: string | null;
    source_name: string;
    embedding: Buffer;
  }>;

  const items: ArticleVectorItem[] = [];
  for (const row of rows) {
    let title = "";
    let summary = "";
    let entities: string[] = [];
    if (row.analysis_json) {
      try {
        const parsed = JSON.parse(row.analysis_json);
        title = typeof parsed.title === "string" ? parsed.title.trim() : "";
        summary = typeof parsed.summary === "string" ? parsed.summary.trim() : "";
        if (Array.isArray(parsed.keyEntities)) {
          entities = parsed.keyEntities
            .filter((e: unknown): e is string => typeof e === "string" && e.trim().length > 0)
            .map((e: string) => e.trim());
        }
      } catch {
        // Ignore malformed JSON
      }
    }
    if (!title) {
      title = (row.raw_text || "Untitled").split("\n")[0].slice(0, 100).trim();
    }
    const rawVec = normalizeVector(bufferToFloat32Array(row.embedding));
    if (rawVec.length === 0) continue;
    items.push({
      id: row.id,
      source_id: row.source_id,
      source_url: row.source_url,
      title,
      summary,
      source_name: row.source_name,
      created_at: row.created_at,
      published_at: row.published_at,
      entities,
      rawVector: rawVec,
      vector: new Float32Array(rawVec),
    });
  }
  return items;
}

/**
 * Subtracts the corpus mean vector and re-normalizes to remove shared background bias.
 */
function centerArticleVectors(items: ArticleVectorItem[]): void {
  if (items.length < 2) return;
  const dim = items[0].vector.length;
  const mean = computeCentroid(
    items.map((it) => it.vector),
    dim
  );
  for (const item of items) {
    const centered = new Float32Array(dim);
    for (let d = 0; d < dim; d++) {
      centered[d] = item.vector[d] - mean[d];
    }
    item.vector = normalizeVector(centered);
  }
}

const ENTITY_STOPWORDS = new Set([
  "the", "and", "for", "but", "read", "more", "with", "from", "that", "this",
  "have", "has", "had", "was", "were", "are", "not", "new", "ceo", "inc",
  "corp", "ltd", "llc", "said", "says", "will", "can", "all", "out", "about",
  "into", "over", "after", "before", "year", "years", "day", "days", "week",
  "getty images", "afp", "reuters", "associated press", "ap",
]);

function buildGlobalEntityDocFreq(articles: ArticleVectorItem[]): Map<string, number> {
  const docFreq = new Map<string, number>();
  for (const item of articles) {
    const seen = new Set<string>();
    for (const ent of item.entities) {
      const key = ent.trim().toLowerCase();
      if (key.length < 2 || ENTITY_STOPWORDS.has(key) || seen.has(key)) continue;
      seen.add(key);
      docFreq.set(key, (docFreq.get(key) || 0) + 1);
    }
  }
  return docFreq;
}

function extractTopEntities(
  items: ArticleVectorItem[],
  globalDocFreq: Map<string, number>,
  totalCorpusSize: number,
  limit: number = 8
): string[] {
  const counts = new Map<string, { display: string; count: number }>();
  for (const item of items) {
    const seenInArticle = new Set<string>();
    for (const ent of item.entities) {
      const key = ent.trim().toLowerCase();
      if (key.length < 2 || ENTITY_STOPWORDS.has(key) || seenInArticle.has(key)) continue;
      seenInArticle.add(key);
      const existing = counts.get(key);
      if (existing) {
        existing.count += 1;
      } else {
        counts.set(key, { display: ent.trim(), count: 1 });
      }
    }
  }
  return Array.from(counts.entries())
    .map(([key, val]) => {
      const df = globalDocFreq.get(key) || 1;
      const idf = Math.log(1 + totalCorpusSize / df);
      return { display: val.display, score: val.count * idf };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((e) => e.display);
}

function buildVectorLeaves(
  items: ArticleVectorItem[],
  params: ClassifierParams,
  globalDocFreq: Map<string, number>,
  totalCorpusSize: number
): InternalNode[] {
  if (items.length === 0) return [];
  const dim = items[0].vector.length;

  // Fine-grained leaf clusters (~25-40 tight topics)
  const targetLeafK = Math.min(
    40,
    Math.max(10, Math.round(items.length / Math.max(20, params.minClusterSize * 2.5)))
  );
  const { clusters: rawClusters, centroids: rawCentroids } = sphericalKMeans(
    items.map((it) => it.vector),
    targetLeafK
  );

  // Merge tiny leaves (< minClusterSize / 2) into nearest larger leaf
  const minSubSize = Math.max(3, Math.floor(params.minClusterSize / 2));
  const largeIndices: number[] = [];
  const smallIndices: number[] = [];
  for (let i = 0; i < rawClusters.length; i++) {
    if (rawClusters[i].length >= minSubSize) largeIndices.push(i);
    else smallIndices.push(i);
  }

  let leafClusters = rawClusters;
  let leafCentroids = rawCentroids;
  if (largeIndices.length > 0 && smallIndices.length > 0) {
    const mergedBuckets = largeIndices.map((idx) => [...rawClusters[idx]]);
    const largeCentroids = largeIndices.map((idx) => rawCentroids[idx]);
    for (const sIdx of smallIndices) {
      for (const itemIdx of rawClusters[sIdx]) {
        let bestTarget = 0;
        let bestSim = -Infinity;
        for (let t = 0; t < largeCentroids.length; t++) {
          const sim = dotProduct(items[itemIdx].vector, largeCentroids[t]);
          if (sim > bestSim) {
            bestSim = sim;
            bestTarget = t;
          }
        }
        mergedBuckets[bestTarget].push(itemIdx);
      }
    }
    leafClusters = mergedBuckets;
    leafCentroids = mergedBuckets.map((b) =>
      computeCentroid(
        b.map((idx) => items[idx].vector),
        dim
      )
    );
  }

  return leafClusters.map((clusterIndices, idx) => {
    const memberItems = clusterIndices.map((i) => items[i]);
    const centroid = leafCentroids[idx];
    const ranked = memberItems
      .map((it) => ({ item: it, sim: dotProduct(it.vector, centroid) }))
      .sort((a, b) => b.sim - a.sim);

    const coreCount = Math.min(ranked.length, Math.max(8, Math.ceil(ranked.length * 0.5)));
    const coreItems = ranked.slice(0, coreCount).map((r) => r.item);
    const medoidTitles = ranked.slice(0, 6).map((r) => r.item.title);
    const topEntities = extractTopEntities(coreItems, globalDocFreq, totalCorpusSize, 8);
    const fallbackLabel =
      topEntities.slice(0, 2).join(" & ") ||
      medoidTitles[0]?.slice(0, 36) ||
      `Topic ${idx + 1}`;

    return {
      id: `leaf-${idx + 1}`,
      parentId: null,
      depth: 1,
      label: fallbackLabel,
      description: "",
      labelingSource: "pending",
      centroid,
      medoidTitles,
      topEntities,
      directArticleIds: memberItems.map((m) => m.id),
      softArticleIds: [],
      subtreeUniqueArticleCount: memberItems.length,
      subtreeAssignmentCount: memberItems.length,
      children: [],
    };
  });
}

/**
 * Builds a topic hierarchy bottom-up using agglomerative merging (used for Entity mode).
 */
function buildHierarchyBottomUp(
  items: ArticleVectorItem[],
  params: ClassifierParams,
  globalDocFreq: Map<string, number>,
  totalCorpusSize: number
): InternalNode[] {
  const leafNodes = buildVectorLeaves(items, params, globalDocFreq, totalCorpusSize);
  if (leafNodes.length === 0) return [];
  const dim = items[0].vector.length;

  if (params.maxDepth <= 1 || leafNodes.length <= 2) {
    return leafNodes;
  }

  // Step 3: Bottom-up agglomerative grouping of leaf centroids
  interface AggGroup {
    leaves: InternalNode[];
    centroid: Float32Array;
  }

  const groups: AggGroup[] = leafNodes.map((leaf) => ({
    leaves: [leaf],
    centroid: leaf.centroid,
  }));

  const MERGE_SIM_FLOOR = 0.60;
  const MAX_LEAVES_PER_MACRO = 8;
  const itemById = new Map<number, ArticleVectorItem>(items.map((it) => [it.id, it]));

  while (groups.length > Math.max(2, params.branchFactor)) {
    let bestI = -1;
    let bestJ = -1;
    let bestSim = -Infinity;

    for (let i = 0; i < groups.length; i++) {
      for (let j = i + 1; j < groups.length; j++) {
        if (groups[i].leaves.length + groups[j].leaves.length > MAX_LEAVES_PER_MACRO) {
          continue;
        }
        const sim = dotProduct(groups[i].centroid, groups[j].centroid);
        if (sim > bestSim) {
          bestSim = sim;
          bestI = i;
          bestJ = j;
        }
      }
    }

    if (bestI === -1 || bestSim < MERGE_SIM_FLOOR) {
      break;
    }

    const combinedLeaves = [...groups[bestI].leaves, ...groups[bestJ].leaves];
    const articleVecs = combinedLeaves
      .flatMap((l) => l.directArticleIds)
      .map((id) => itemById.get(id)?.vector)
      .filter((v): v is Float32Array => Boolean(v));

    groups[bestI] = {
      leaves: combinedLeaves,
      centroid: computeCentroid(articleVecs, dim),
    };
    groups.splice(bestJ, 1);
  }

  // Convert groups into Depth 1 parents + Depth 2 children
  const roots: InternalNode[] = [];

  for (let gIdx = 0; gIdx < groups.length; gIdx++) {
    const group = groups[gIdx];
    if (group.leaves.length === 1) {
      const single = group.leaves[0];
      single.id = `n-${gIdx + 1}`;
      single.parentId = null;
      single.depth = 1;
      roots.push(single);
      continue;
    }

    const parentId = `n-${gIdx + 1}`;
    const children: InternalNode[] = group.leaves.map((leaf, cIdx) => {
      leaf.id = `${parentId}-${cIdx + 1}`;
      leaf.parentId = parentId;
      leaf.depth = 2;
      return leaf;
    });

    const directIds = children.flatMap((c) => c.directArticleIds);
    const memberItems = directIds
      .map((id) => itemById.get(id))
      .filter((it): it is ArticleVectorItem => Boolean(it));
    const ranked = memberItems
      .map((it) => ({ item: it, sim: dotProduct(it.vector, group.centroid) }))
      .sort((a, b) => b.sim - a.sim);

    const coreCount = Math.min(ranked.length, Math.max(8, Math.ceil(ranked.length * 0.5)));
    const coreItems = ranked.slice(0, coreCount).map((r) => r.item);
    const medoidTitles = ranked.slice(0, 6).map((r) => r.item.title);
    const topEntities = extractTopEntities(coreItems, globalDocFreq, totalCorpusSize, 8);
    const fallbackLabel =
      children
        .slice(0, 3)
        .map((c) => c.topEntities[0] || c.label.split(" ")[0])
        .filter((v, idx, arr) => v && arr.indexOf(v) === idx)
        .join(" / ") || `Group ${gIdx + 1}`;

    roots.push({
      id: parentId,
      parentId: null,
      depth: 1,
      label: fallbackLabel,
      description: "",
      labelingSource: "pending",
      centroid: group.centroid,
      medoidTitles,
      topEntities,
      directArticleIds: directIds,
      softArticleIds: [],
      subtreeUniqueArticleCount: directIds.length,
      subtreeAssignmentCount: directIds.length,
      children,
    });
  }

  return roots;
}

async function labelLeavesBatchWithLlm(
  batch: InternalNode[]
): Promise<Map<string, { label: string; description: string }>> {
  const { client, modelId } = await getThinkingLlmClient();

  const clustersText = batch
    .map(
      (n) =>
        `ID: ${n.id}\nEntities: ${n.topEntities.slice(0, 6).join(", ") || "none"}\nHeadlines:\n${n.medoidTitles
          .slice(0, 4)
          .map((t) => `- ${t}`)
          .join("\n")}`
    )
    .join("\n\n---\n\n");

  const res = await generateText({
    model: client(modelId),
    messages: [
      {
        role: "system",
        content:
          '/no_think\nOutput ONLY valid raw JSON matching {"items": [{"id": string, "label": string, "description": string}]}. Each label must be 2-4 words in Title Case describing the topic of that cluster.',
      },
      {
        role: "user",
        content: `Name each of the following ${batch.length} article clusters with a concise 2-to-4 word topic label and a 1-sentence description.\n\n${clustersText}\n\nRespond ONLY with raw JSON:\n{"items": [{"id": "...", "label": "...", "description": "..."}]}\n/no_think`,
      },
    ],
    temperature: 0.1,
    maxTokens: 700,
    abortSignal: AbortSignal.timeout(90_000),
  });

  const cleaned = res.text
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .replace(/```json\s*/gi, "")
    .replace(/```/g, "")
    .trim();

  const match = cleaned.match(/\{[\s\S]*\}/);
  const result = new Map<string, { label: string; description: string }>();
  if (!match) throw new Error("LLM returned no JSON for leaf batch");

  const parsed = BatchedLeafLabelsSchema.safeParse(JSON.parse(match[0]));
  if (!parsed.success) throw new Error("LLM leaf batch failed Zod validation");

  for (const item of parsed.data.items) {
    result.set(item.id, { label: item.label, description: item.description });
  }
  return result;
}

async function organizeMacroHierarchyWithLlm(
  leaves: InternalNode[],
  items: ArticleVectorItem[],
  branchFactor: number,
  globalDocFreq: Map<string, number>,
  totalCorpusSize: number
): Promise<InternalNode[]> {
  const { client, modelId } = await getThinkingLlmClient();

  const leafListText = leaves
    .map((l) => `- ${l.id}: "${l.label}" (${l.directArticleIds.length} articles) — ${l.description || l.topEntities.slice(0, 4).join(", ")}`)
    .join("\n");

  const res = await generateText({
    model: client(modelId),
    messages: [
      {
        role: "system",
        content:
          '/no_think\nOutput ONLY valid raw JSON matching {"categories": [{"label": string, "description": string, "leafIds": string[]}]}. Organize every leafId into 5 to ' +
          Math.max(6, branchFactor) +
          " clear, broad human macro categories (such as Sport, War & Geopolitics, Technology & AI, Politics & Policy, Business & Economy, Crime & Courts, Entertainment & Culture, Local & Community).",
      },
      {
        role: "user",
        content: `Group ALL ${leaves.length} topic leaves below into broad, intuitive macro categories. Every leaf ID must appear in exactly one category. Do NOT lump unrelated topics together (e.g. keep Sport, War, Tech, Politics, Crime separate).\n\n${leafListText}\n\nRespond ONLY with raw JSON:\n{"categories": [{"label": "...", "description": "...", "leafIds": ["leaf-1", ...]}]}\n/no_think`,
      },
    ],
    temperature: 0.1,
    maxTokens: 1200,
    abortSignal: AbortSignal.timeout(90_000),
  });

  const cleaned = res.text
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .replace(/```json\s*/gi, "")
    .replace(/```/g, "")
    .trim();

  const match = cleaned.match(/\{[\s\S]*\}/);
  if (!match) throw new Error("LLM returned no JSON for macro hierarchy");

  const parsed = MacroHierarchySchema.safeParse(JSON.parse(match[0]));
  if (!parsed.success) throw new Error("LLM macro hierarchy failed Zod validation");

  const leafById = new Map<string, InternalNode>(leaves.map((l) => [l.id, l]));
  const itemById = new Map<number, ArticleVectorItem>(items.map((it) => [it.id, it]));
  const dim = items[0]?.vector.length || 1024;
  const assignedLeafIds = new Set<string>();
  const roots: InternalNode[] = [];

  for (let cIdx = 0; cIdx < parsed.data.categories.length; cIdx++) {
    const cat = parsed.data.categories[cIdx];
    const children: InternalNode[] = [];
    for (const lid of cat.leafIds) {
      if (assignedLeafIds.has(lid)) continue;
      const leaf = leafById.get(lid);
      if (!leaf) continue;
      assignedLeafIds.add(lid);
      children.push(leaf);
    }
    if (children.length === 0) continue;

    const parentId = `n-${roots.length + 1}`;
    children.forEach((child, idx) => {
      child.id = `${parentId}-${idx + 1}`;
      child.parentId = parentId;
      child.depth = 2;
    });

    const directIds = children.flatMap((c) => c.directArticleIds);
    const vecs = directIds
      .map((id) => itemById.get(id)?.vector)
      .filter((v): v is Float32Array => Boolean(v));
    const centroid = computeCentroid(vecs, dim);
    const memberItems = directIds
      .map((id) => itemById.get(id))
      .filter((it): it is ArticleVectorItem => Boolean(it));
    const ranked = memberItems
      .map((it) => ({ item: it, sim: dotProduct(it.vector, centroid) }))
      .sort((a, b) => b.sim - a.sim);
    const coreItems = ranked.slice(0, Math.min(ranked.length, 15)).map((r) => r.item);

    roots.push({
      id: parentId,
      parentId: null,
      depth: 1,
      label: cat.label,
      description: cat.description,
      labelingSource: "llm",
      centroid,
      medoidTitles: ranked.slice(0, 6).map((r) => r.item.title),
      topEntities: extractTopEntities(coreItems, globalDocFreq, totalCorpusSize, 8),
      directArticleIds: directIds,
      softArticleIds: [],
      subtreeUniqueArticleCount: directIds.length,
      subtreeAssignmentCount: directIds.length,
      children,
    });
  }

  // Attach any unassigned leaves so nothing is dropped
  const unassigned = leaves.filter((l) => !assignedLeafIds.has(l.id));
  if (unassigned.length > 0) {
    for (const leaf of unassigned) {
      leaf.id = `n-${roots.length + 1}`;
      leaf.parentId = null;
      leaf.depth = 1;
      roots.push(leaf);
    }
  }

  return roots;
}

async function labelNodeWithLlm(
  node: InternalNode,
  siblingLabels: string[]
): Promise<{ label: string; description: string }> {
  const { client, modelId } = await getThinkingLlmClient();

  const childContext =
    node.children.length > 0
      ? `This is a MACRO UMBRELLA category containing these sub-topics: ${node.children.map((c) => c.label).join(", ")}.\nChoose a broad 2-to-4 word umbrella label that covers ALL those sub-topics.\n`
      : "This is a specific leaf topic cluster.\n";
  const forbiddenContext =
    siblingLabels.length > 0
      ? `Do NOT reuse or repeat any of these sibling labels: ${siblingLabels.join(", ")}\n`
      : "";

  const prompt =
    `Create a concise 2-to-4 word TOPIC CATEGORY label (e.g. "UK & Australian Cricket", "Film & Entertainment Studios", "AI Hardware & Chips") for this cluster.\n` +
    `Base your label ONLY on the sub-topics, headlines, and entities below. Do NOT invent unrelated news events.\n` +
    childContext +
    forbiddenContext +
    `Top distinctive entities: ${node.topEntities.slice(0, 8).join(", ") || "none"}\n` +
    `Representative headlines:\n${node.medoidTitles.map((t, idx) => `${idx + 1}. ${t}`).join("\n")}\n\n` +
    `Respond ONLY with valid raw JSON: {"label": string, "description": string}`;

  const res = await generateText({
    model: client(modelId),
    messages: [
      {
        role: "system",
        content:
          "/no_think\nDo NOT think. Do NOT output <think> tags or markdown. Output ONLY a raw JSON object with keys 'label' (2-4 words, Title Case topic category) and 'description' (one concise sentence summarizing the cluster).",
      },
      { role: "user", content: `${prompt}\n/no_think` },
    ],
    temperature: 0.1,
    maxTokens: 160,
    abortSignal: AbortSignal.timeout(90_000),
  });

  const cleaned = res.text
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .replace(/```json\s*/gi, "")
    .replace(/```/g, "")
    .trim();

  const match = cleaned.match(/\{[\s\S]*\}/);
  if (match) {
    const parsed = LlmClusterLabelSchema.safeParse(JSON.parse(match[0]));
    if (parsed.success) {
      const lowerLabel = parsed.data.label.toLowerCase();
      const isDuplicate = siblingLabels.some((f) => f.toLowerCase() === lowerLabel);
      if (!isDuplicate) {
        return parsed.data;
      }
    }
  }
  throw new Error("LLM returned invalid or duplicate label JSON");
}

function applySoftAssignments(
  articles: ArticleVectorItem[],
  tree: InternalNode[],
  softThreshold: number,
  maxPathsPerArticle: number,
  softAssignment: boolean = true
): void {
  const allNodes = flattenNodes(tree);
  const nodeById = new Map<string, InternalNode>();
  for (const n of allNodes) {
    n.softArticleIds = [];
    nodeById.set(n.id, n);
  }

  // Leaf nodes represent the finest-grained topics
  const targetNodes = allNodes.filter((n) => n.children.length === 0);

  const getPathLabels = (node: InternalNode): string[] => {
    const labels: string[] = [];
    let curr: InternalNode | undefined = node;
    while (curr) {
      labels.unshift(curr.label);
      curr = curr.parentId ? nodeById.get(curr.parentId) : undefined;
    }
    return labels;
  };

  const assignments: Record<number, SoftPathAssignment[]> = {};
  const uncategorizedIds: number[] = [];
  let multiPathCount = 0;
  let totalAssignedPaths = 0;

  if (!softAssignment) {
    // Hard assignment: each article belongs strictly to its clustering leaf node
    for (const node of targetNodes) {
      const pathLabels = getPathLabels(node);
      for (const articleId of node.directArticleIds) {
        const article = articles.find((a) => a.id === articleId);
        const score = article ? dotProduct(article.vector, node.centroid) : 1;
        node.softArticleIds.push(articleId);
        assignments[articleId] = [
          {
            nodeId: node.id,
            pathLabels,
            score: Number(score.toFixed(4)),
            isPrimary: true,
          },
        ];
        totalAssignedPaths += 1;
      }
    }
  } else {
    for (const article of articles) {
      const scored: Array<{ node: InternalNode; score: number }> = [];
      for (const node of targetNodes) {
        const score = dotProduct(article.vector, node.centroid);
        if (score >= softThreshold) {
          scored.push({ node, score });
        }
      }

      scored.sort((a, b) => b.score - a.score);
      const chosen = scored.slice(0, Math.max(1, maxPathsPerArticle));

      if (chosen.length === 0) {
        uncategorizedIds.push(article.id);
        assignments[article.id] = [];
      } else {
        if (chosen.length > 1) multiPathCount += 1;
        totalAssignedPaths += chosen.length;
        assignments[article.id] = chosen.map((c, idx) => {
          c.node.softArticleIds.push(article.id);
          return {
            nodeId: c.node.id,
            pathLabels: getPathLabels(c.node),
            score: Number(c.score.toFixed(4)),
            isPrimary: idx === 0,
          };
        });
      }
    }
  }

  // Propagate subtree unique & total assignment counts bottom-up
  const computeCounts = (node: InternalNode): Set<number> => {
    const uniqueIds = new Set<number>(node.softArticleIds);
    let totalCount = node.softArticleIds.length;
    for (const child of node.children) {
      const childSet = computeCounts(child);
      for (const id of childSet) uniqueIds.add(id);
      totalCount += child.subtreeAssignmentCount;
    }
    node.subtreeUniqueArticleCount = uniqueIds.size;
    node.subtreeAssignmentCount = totalCount;
    return uniqueIds;
  };

  for (const root of tree) {
    if (root.id === "source-tags") {
      for (const child of root.children) {
        child.softArticleIds = [...child.directArticleIds];
        child.subtreeUniqueArticleCount = child.directArticleIds.length;
        child.subtreeAssignmentCount = child.directArticleIds.length;
        for (const aid of child.directArticleIds) {
          if (!assignments[aid]) assignments[aid] = [];
          assignments[aid].push({
            nodeId: child.id,
            pathLabels: [root.label, child.label],
            score: 1,
            isPrimary: false,
          });
        }
      }
      const uniqueTagged = new Set(root.children.flatMap((c) => c.directArticleIds));
      root.subtreeUniqueArticleCount = uniqueTagged.size;
      root.subtreeAssignmentCount = root.children.reduce(
        (s, c) => s + c.subtreeAssignmentCount,
        0
      );
      continue;
    }
    computeCounts(root);
  }

  state.assignments = assignments;
  state.uncategorizedIds = uncategorizedIds;
  state.stats = {
    totalArticles: articles.length,
    totalVectors: articles.length,
    totalNodes: allNodes.length,
    labeledNodes: allNodes.filter((n) => n.labelingSource !== "pending").length,
    uncategorizedCount: uncategorizedIds.length,
    multiPathCount,
    avgPathsPerArticle:
      articles.length > 0
        ? Number((totalAssignedPaths / articles.length).toFixed(2))
        : 0,
  };
  syncPublicTree();
}

// ============================================================================
// Public Control API
// ============================================================================

/**
 * Loads the persisted classifier snapshot and returns the current run state.
 */
export function getClassifierState(): ClassifierPublicState {
  loadClassifierSnapshotFromDb();
  if (
    state.status === "idle" &&
    cachedTree.length === 0 &&
    process.env.NODE_ENV !== "test"
  ) {
    void syncClassifierIncremental({ triggerFullIfEmpty: true }).catch(() => {});
  }
  if (state.status === "running" && state.startedAt) {
    state.elapsedMs = Date.now() - new Date(state.startedAt).getTime();
  }
  return state;
}

/**
 * Starts a hierarchical classification run across vectorized articles.
 */
export function startClassifierRun(
  partialParams?: Partial<ClassifierParams>
): ClassifierPublicState {
  if (state.status === "running" || state.status === "paused") {
    return state;
  }

  runCounter += 1;
  const runId = runCounter;
  activeRunId = runId;
  stopRequested = false;
  pauseRequested = false;
  wakePauseWaiters();

  const params: ClassifierParams = {
    ...DEFAULT_CLASSIFIER_PARAMS,
    ...partialParams,
  };

  state.status = "running";
  state.stage = "loading_vectors";
  state.params = params;
  state.error = null;
  state.startedAt = new Date().toISOString();
  state.updatedAt = state.startedAt;
  state.elapsedMs = 0;
  state.logs = [];
  state.tree = [];
  state.uncategorizedIds = [];
  state.assignments = {};
  state.articleMeta = {};
  state.sourceProfiles = {};
  state.sourceProfiles = {};
  state.progress = { current: 0, total: 4, message: "Loading article vectors..." };
  cachedArticles = [];
  cachedTree = [];
  cachedLlmRescueMap = new Map();

  appendLog(
    "info",
    `Started spike run (depth=${params.maxDepth}, branches=${params.branchFactor}, minSize=${params.minClusterSize}, threshold=${params.softThreshold}, mode=${params.labelingMode})`
  );

  // Execute asynchronously so HTTP POST returns immediately
  void executePipeline(runId, params);
  return getClassifierState();
}

const iptcEmbeddingCache = new Map<string, Map<string, Float32Array>>();

/**
 * Embeds all IPTC Media Topics (Level 2) once and caches them per embedding model.
 */
async function buildIptcTaxonomyTree(): Promise<InternalNode[]> {
  const settings = getActiveModelSettings();
  const modelKey = settings.embeddingModel;
  let vecMap = iptcEmbeddingCache.get(modelKey);

  const allSubtopics = IPTC_MEDIA_TOPICS.flatMap((macro) =>
    macro.children.map((sub) => ({
      id: sub.id,
      text: `${macro.label} - ${sub.label}: ${sub.description}`,
    }))
  );

  if (!vecMap) {
    const baseURL = settings.useCommonServerForEmbedding
      ? settings.llmBaseUrl
      : settings.embeddingsBaseUrl || settings.llmBaseUrl;
    const apiKey = settings.useCommonServerForEmbedding
      ? settings.llmApiKey
      : settings.embeddingsApiKey || settings.llmApiKey;
    const client = createOpenAI({
      baseURL,
      apiKey: apiKey || "lm-studio",
      compatibility: "compatible",
    });

    const res = await embedMany({
      model: client.embedding(modelKey),
      values: allSubtopics.map((s) => s.text),
      abortSignal: AbortSignal.timeout(45_000),
    });

    vecMap = new Map<string, Float32Array>();
    for (let i = 0; i < allSubtopics.length; i++) {
      vecMap.set(allSubtopics[i].id, normalizeVector(res.embeddings[i]));
    }
    iptcEmbeddingCache.set(modelKey, vecMap);
  }

  const dim = vecMap.values().next().value?.length || 1024;
  return IPTC_MEDIA_TOPICS.map((macro) => {
    const children: InternalNode[] = macro.children.map((sub) => ({
      id: sub.id,
      parentId: macro.id,
      depth: 2,
      label: sub.label,
      description: sub.description,
      labelingSource: "llm",
      centroid: vecMap!.get(sub.id) || new Float32Array(dim),
      medoidTitles: [],
      topEntities: [],
      directArticleIds: [],
      softArticleIds: [],
      subtreeUniqueArticleCount: 0,
      subtreeAssignmentCount: 0,
      children: [],
    }));

    return {
      id: macro.id,
      parentId: null,
      depth: 1,
      label: macro.label,
      description: macro.description,
      labelingSource: "llm",
      centroid: computeCentroid(
        children.map((c) => c.centroid),
        dim
      ),
      medoidTitles: [],
      topEntities: [],
      directArticleIds: [],
      softArticleIds: [],
      subtreeUniqueArticleCount: 0,
      subtreeAssignmentCount: 0,
      children,
    };
  });
}

/**
 * Discovers tight emergent story micro-clusters inside an IPTC subtopic
 * using a high-similarity connected-components graph (cosine >= 0.78).
 */
function discoverTightMicroClusters(
  memberArticles: ArticleVectorItem[],
  parentNode: InternalNode,
  minStorySize: number,
  globalDocFreq: Map<string, number>,
  totalCorpusSize: number
): InternalNode[] {
  if (memberArticles.length < minStorySize * 2) return [];
  const n = memberArticles.length;
  const visited = new Uint8Array(n);
  const components: number[][] = [];
  const LINK_THRESHOLD = STORY_LINK_THRESHOLD;

  for (let i = 0; i < n; i++) {
    if (visited[i]) continue;
    const queue = [i];
    visited[i] = 1;
    const comp: number[] = [];

    while (queue.length > 0) {
      const curr = queue.shift()!;
      comp.push(curr);
      for (let j = 0; j < n; j++) {
        if (visited[j]) continue;
        if (dotProduct(memberArticles[curr].rawVector, memberArticles[j].rawVector) >= LINK_THRESHOLD) {
          visited[j] = 1;
          queue.push(j);
        }
      }
    }

    if (comp.length >= minStorySize && comp.length < n) {
      components.push(comp);
    }
  }

  const dim = memberArticles[0].rawVector.length;
  return components
    .sort((a, b) => b.length - a.length)
    .slice(0, 8)
    .map((comp, idx) => {
      const members = comp.map((i) => memberArticles[i]);
      const centroid = computeCentroid(
        members.map((m) => m.rawVector),
        dim
      );
      const ranked = members
        .map((m) => ({ item: m, sim: dotProduct(m.rawVector, centroid) }))
        .sort((a, b) => b.sim - a.sim);
      const medoidTitles = ranked.slice(0, 6).map((r) => r.item.title);
      const topEntities = extractTopEntities(members, globalDocFreq, totalCorpusSize, 6);
      const fallbackLabel = `Cluster ${idx + 1}`;

      return {
        id: `${parentNode.id}-s${idx + 1}`,
        parentId: parentNode.id,
        depth: 3,
        label: fallbackLabel,
        description: "",
        labelingSource: "pending",
        centroid,
        medoidTitles,
        topEntities,
        directArticleIds: members.map((m) => m.id),
        softArticleIds: [],
        subtreeUniqueArticleCount: members.length,
        subtreeAssignmentCount: members.length,
        children: [],
      };
    });
}

/**
 * Fetches title and meta description from a source's site_url for extra context.
 */
async function fetchSourceWebContext(siteUrl: string | null): Promise<string> {
  if (!siteUrl || !siteUrl.startsWith("http")) return "";
  try {
    const res = await fetch(siteUrl, {
      signal: AbortSignal.timeout(3000),
      headers: { "User-Agent": "ValetAI-SourceProfiler/1.0" },
    });
    if (!res.ok) return "";
    const html = (await res.text()).slice(0, 24000);
    const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const descMatch =
      html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([\s\S]*?)["']/i) ||
      html.match(/<meta[^>]+content=["']([\s\S]*?)["'][^>]+name=["']description["']/i);
    const parts: string[] = [];
    if (titleMatch?.[1]) parts.push(`Title: ${titleMatch[1].replace(/\s+/g, " ").trim()}`);
    if (descMatch?.[1]) parts.push(`Meta: ${descMatch[1].replace(/\s+/g, " ").trim()}`);
    return parts.join(" | ").slice(0, 300);
  } catch {
    return "";
  }
}

/**
 * Uses the LLM + source tagline + web context + user profile to tag a source.
 */
async function profileSourceWithAgent(
  source: { id: number; name: string; description: string | null; site_url: string | null; url: string },
  sampleTitles: string[],
  userProfile: string,
  articleCount: number
): Promise<SourceProfile> {
  const { client, modelId } = await getThinkingLlmClient();

  const needsWeb =
    !source.description ||
    source.description.trim().length < 25 ||
    source.description.trim().toLowerCase() === source.name.trim().toLowerCase();
  const webContext = needsWeb ? await fetchSourceWebContext(source.site_url || source.url) : "";

  const prompt =
    `Analyze this news/RSS source and assign 0 to 3 concise classification tags for ALL articles from this source.\n` +
    `RULES:\n` +
    `- If it is a regional/local feed (e.g. "BBC News - Shropshire", "BBC News - London"), tag it with "<Place> News" (e.g. "Shropshire News", "London News") and set "locale" to the place name. Check the User Profile to set "isLocalToUser" (true ONLY if the user lives there or follows that region).\n` +
    `- If it is a dedicated domain source (e.g. "BBC Technews", "TechCrunch"), tag it with the broad domain (e.g. "Technology").\n` +
    `- If it is a broad general news front page (e.g. "BBC News", "Reuters"), return an EMPTY tags array [] so general articles aren't over-tagged.\n\n` +
    `Source Name: ${source.name}\n` +
    `Tagline/Description: ${source.description || "none"}\n` +
    `Site URL: ${source.site_url || source.url}\n` +
    (webContext ? `Web Page Info: ${webContext}\n` : "") +
    `Sample Headlines:\n${sampleTitles.map((t) => `- ${t}`).join("\n")}\n\n` +
    `User Profile:\n${userProfile.slice(0, 500)}\n\n` +
    `Respond ONLY with valid raw JSON: {"tags": string[], "locale": string | null, "isLocalToUser": boolean, "summary": string}`;

  const res = await generateText({
    model: client(modelId),
    messages: [
      {
        role: "system",
        content:
          '/no_think\nOutput ONLY valid raw JSON matching {"tags": string[], "locale": string | null, "isLocalToUser": boolean, "summary": string}.',
      },
      { role: "user", content: `${prompt}\n/no_think` },
    ],
    temperature: 0.1,
    maxTokens: 200,
    abortSignal: AbortSignal.timeout(90_000),
  });

  const cleaned = res.text
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .replace(/```json\s*/gi, "")
    .replace(/```/g, "")
    .trim();

  const match = cleaned.match(/\{[\s\S]*\}/);
  if (match) {
    const parsed = SourceProfileLlmSchema.safeParse(JSON.parse(match[0]));
    if (parsed.success) {
      return {
        sourceId: source.id,
        name: source.name,
        tags: parsed.data.tags,
        locale: parsed.data.locale,
        isLocalToUser: parsed.data.isLocalToUser,
        summary: parsed.data.summary,
        articleCount,
      };
    }
  }
  throw new Error("LLM returned invalid source profile JSON");
}

function mapSourceTagToIptcMacro(tag: string): string | null {
  const t = tag.toLowerCase();
  if (t.includes("tech") || t.includes("ai") || t.includes("software") || t.includes("science") || t.includes("cyber")) {
    return "iptc-scitech";
  }
  if (t.includes("design") || t.includes("art") || t.includes("music") || t.includes("film") || t.includes("comic") || t.includes("humor") || t.includes("gam")) {
    return "iptc-arts";
  }
  if (t.includes("business") || t.includes("startup") || t.includes("finance") || t.includes("econ") || t.includes("market")) {
    return "iptc-economy";
  }
  if (t.includes("sport") || t.includes("football") || t.includes("rugby") || t.includes("cricket")) {
    return "iptc-sport";
  }
  if (t.includes("politic") || t.includes("gov")) {
    return "iptc-politics";
  }
  if (t.includes("war") || t.includes("conflict") || t.includes("defense")) {
    return "iptc-war";
  }
  if (t.includes("health") || t.includes("med")) {
    return "iptc-health";
  }
  if (t.includes("crime") || t.includes("law")) {
    return "iptc-crime";
  }
  return null;
}

/**
 * Integrates locale and domain source profiles directly into the unified tree:
 * - Locale tags (e.g. "Shropshire News") go under "Local".
 * - Domain tags (e.g. "Technology", "Design") attach as fallback nodes under their IPTC macro category.
 */
function integrateSourceProfilesIntoTree(
  tree: InternalNode[],
  articles: ArticleVectorItem[],
  sourceProfiles: Record<number, SourceProfile>
): {
  localeNodeBySourceId: Map<number, InternalNode[]>;
  domainFallbackBySourceId: Map<number, InternalNode[]>;
} {
  const localeBuckets = new Map<string, ArticleVectorItem[]>();
  const domainBuckets = new Map<string, { macroId: string | null; articles: ArticleVectorItem[] }>();
  const dim = articles[0]?.rawVector.length || 1024;

  for (const a of articles) {
    if (!a.source_id) continue;
    const profile = sourceProfiles[a.source_id];
    if (!profile || profile.tags.length === 0) continue;

    for (const tag of profile.tags) {
      const isLocale =
        Boolean(profile.locale) &&
        tag.toLowerCase().includes(profile.locale!.toLowerCase());
      if (isLocale) {
        const list = localeBuckets.get(tag) || [];
        list.push(a);
        localeBuckets.set(tag, list);
      } else {
        const existing = domainBuckets.get(tag) || {
          macroId: mapSourceTagToIptcMacro(tag),
          articles: [],
        };
        existing.articles.push(a);
        domainBuckets.set(tag, existing);
      }
    }
  }

  const localeNodeByTag = new Map<string, InternalNode>();
  if (localeBuckets.size > 0) {
    const parentId = "regional-local";
    const children: InternalNode[] = Array.from(localeBuckets.entries())
      .sort((a, b) => b[1].length - a[1].length)
      .map(([tag, bucket], idx) => {
        const node: InternalNode = {
          id: `${parentId}-${idx + 1}`,
          parentId,
          depth: 2,
          label: tag,
          description: `Regional coverage from sources tagged "${tag}".`,
          labelingSource: "llm",
          centroid: computeCentroid(
            bucket.map((b) => b.rawVector),
            dim
          ),
          medoidTitles: bucket.slice(0, 5).map((b) => b.title),
          topEntities: [],
          directArticleIds: bucket.map((b) => b.id),
          softArticleIds: [],
          subtreeUniqueArticleCount: 0,
          subtreeAssignmentCount: 0,
          children: [],
        };
        localeNodeByTag.set(tag, node);
        return node;
      });

    tree.push({
      id: parentId,
      parentId: null,
      depth: 1,
      label: "Local",
      description: "Regional & Local News — Locale-specific feeds identified from source profiles.",
      labelingSource: "llm",
      centroid: new Float32Array(dim),
      medoidTitles: [],
      topEntities: [],
      directArticleIds: [],
      softArticleIds: [],
      subtreeUniqueArticleCount: 0,
      subtreeAssignmentCount: 0,
      children,
    });
  }

  const domainNodeByTag = new Map<string, InternalNode>();
  const macroById = new Map<string, InternalNode>(tree.map((n) => [n.id, n]));
  const unmappedDomains: InternalNode[] = [];

  for (const [tag, entry] of domainBuckets.entries()) {
    const parentMacro = entry.macroId ? macroById.get(entry.macroId) : undefined;
    const parentId = parentMacro ? parentMacro.id : "source-domains";
    const label = parentMacro ? `General ${tag}` : tag;
    const node: InternalNode = {
      id: `${parentId}-src-${domainNodeByTag.size + 1}`,
      parentId,
      depth: 2,
      label,
      description: `Articles from "${tag}" sources that didn't match a narrower subtopic.`,
      labelingSource: "llm",
      centroid: computeCentroid(
        entry.articles.map((b) => b.rawVector),
        dim
      ),
      medoidTitles: entry.articles.slice(0, 5).map((b) => b.title),
      topEntities: [],
      directArticleIds: entry.articles.map((b) => b.id),
      softArticleIds: [],
      subtreeUniqueArticleCount: 0,
      subtreeAssignmentCount: 0,
      children: [],
    };
    domainNodeByTag.set(tag, node);
    if (parentMacro) {
      parentMacro.children.push(node);
    } else {
      unmappedDomains.push(node);
    }
  }

  if (unmappedDomains.length > 0) {
    tree.push({
      id: "source-domains",
      parentId: null,
      depth: 1,
      label: "Source Domains",
      description: "Domain-specific feeds not covered by standard IPTC categories.",
      labelingSource: "llm",
      centroid: new Float32Array(dim),
      medoidTitles: [],
      topEntities: [],
      directArticleIds: [],
      softArticleIds: [],
      subtreeUniqueArticleCount: 0,
      subtreeAssignmentCount: 0,
      children: unmappedDomains,
    });
  }

  const localeNodeBySourceId = new Map<number, InternalNode[]>();
  const domainFallbackBySourceId = new Map<number, InternalNode[]>();
  for (const profile of Object.values(sourceProfiles)) {
    const locNodes: InternalNode[] = [];
    const domNodes: InternalNode[] = [];
    for (const tag of profile.tags) {
      const ln = localeNodeByTag.get(tag);
      if (ln) locNodes.push(ln);
      const dn = domainNodeByTag.get(tag);
      if (dn) domNodes.push(dn);
    }
    if (locNodes.length > 0) localeNodeBySourceId.set(profile.sourceId, locNodes);
    if (domNodes.length > 0) domainFallbackBySourceId.set(profile.sourceId, domNodes);
  }

  return { localeNodeBySourceId, domainFallbackBySourceId };
}

let cachedLocaleMap = new Map<number, InternalNode[]>();
let cachedDomainMap = new Map<number, InternalNode[]>();
let cachedLlmRescueMap = new Map<number, string[]>();

/**
 * Computes an additive URL section boost for matching IPTC sport nodes.
 */
export function computeUrlTopicBoost(
  sourceUrl: string | null | undefined,
  nodeId: string
): number {
  if (!sourceUrl) return 0;
  let pathname: string;
  try {
    pathname = new URL(sourceUrl).pathname.toLowerCase();
  } catch {
    return 0;
  }
  const normPath = pathname.endsWith("/") ? pathname : `${pathname}/`;

  if (
    normPath.includes("/sport/football/") ||
    normPath.includes("/football/") ||
    normPath.includes("/soccer/")
  ) {
    return nodeId === "iptc-sport-football" ? 0.08 : 0;
  }
  if (
    normPath.includes("/sport/rugby/") ||
    normPath.includes("/sport/rugby-union/") ||
    normPath.includes("/sport/rugby-league/") ||
    normPath.includes("/rugby/")
  ) {
    return nodeId === "iptc-sport-rugby" ? 0.08 : 0;
  }
  if (normPath.includes("/sport/cricket/") || normPath.includes("/cricket/")) {
    return nodeId === "iptc-sport-cricket" ? 0.08 : 0;
  }
  if (
    normPath.includes("/sport/formula1/") ||
    normPath.includes("/sport/motorsport/") ||
    normPath.includes("/motorsport/")
  ) {
    return nodeId === "iptc-sport-motorsport" ? 0.08 : 0;
  }
  if (
    normPath.includes("/sport/tennis/") ||
    normPath.includes("/sport/golf/")
  ) {
    return nodeId === "iptc-sport-tennis-golf" ? 0.08 : 0;
  }
  if (
    normPath.includes("/sport/boxing/") ||
    normPath.includes("/sport/snooker/") ||
    normPath.includes("/sport/athletics/") ||
    normPath.includes("/sport/olympics/") ||
    normPath.includes("/sport/cycling/") ||
    normPath.includes("/sport/darts/") ||
    normPath.includes("/sport/horse-racing/") ||
    normPath.includes("/sport/swimming/")
  ) {
    return nodeId === "iptc-sport-other" ? 0.08 : 0;
  }
  if (normPath.includes("/sport/") || normPath.includes("/sports/")) {
    return nodeId.startsWith("iptc-sport-") ? 0.05 : 0;
  }
  return 0;
}

/**
 * Checks whether a node is an eligible Level-2 IPTC topic for semantic scoring.
 */
export function isEligibleIptcLevel2Node(
  node: Pick<ClassifierNode, "id" | "parentId" | "depth">
): boolean {
  return (
    node.depth === 2 &&
    node.parentId !== "regional-local" &&
    node.parentId !== "source-domains" &&
    node.parentId !== "emergent-uncat" &&
    !node.id.includes("-src-")
  );
}

/**
 * Synchronizes canonical IPTC and Local labels and removes spurious regional sub-clusters.
 */
export function syncCanonicalTreeLabels(nodes: ClassifierNode[]): boolean {
  const canonicalLabelById = new Map<string, string>();
  for (const macro of IPTC_MEDIA_TOPICS) {
    canonicalLabelById.set(macro.id, macro.label);
    for (const child of macro.children) {
      canonicalLabelById.set(child.id, child.label);
    }
  }

  let changed = false;
  const visit = (node: ClassifierNode, underRegional: boolean): void => {
    if (node.id === "regional-local" && node.label !== "Local") {
      node.label = "Local";
      changed = true;
    }
    const canonicalLabel = canonicalLabelById.get(node.id);
    if (canonicalLabel && node.label !== canonicalLabel) {
      node.label = canonicalLabel;
      changed = true;
    }
    const isRegionalBranch = underRegional || node.parentId === "regional-local";
    if (isRegionalBranch && node.children.length > 0) {
      node.children = [];
      changed = true;
      return;
    }
    for (const child of node.children) {
      visit(child, node.id === "regional-local");
    }
  };

  for (const root of nodes) {
    visit(root, false);
  }
  return changed;
}

function getNodePathLabels(
  node: InternalNode,
  nodeById: Map<string, InternalNode>
): string[] {
  const labels: string[] = [];
  let curr: InternalNode | undefined = node;
  while (curr) {
    labels.unshift(curr.label);
    curr = curr.parentId ? nodeById.get(curr.parentId) : undefined;
  }
  return labels;
}

function rebuildSourceNodeMapsFromTree(tree: InternalNode[]): void {
  cachedLocaleMap = new Map();
  cachedDomainMap = new Map();

  const allNodes = flattenNodes(tree);
  const localeByLabel = new Map<string, InternalNode>();
  const domainByLabel = new Map<string, InternalNode>();

  for (const node of allNodes) {
    if (node.parentId === "regional-local") {
      localeByLabel.set(node.label.trim().toLowerCase(), node);
    } else if (node.parentId === "source-domains" || node.id.includes("-src-")) {
      const lower = node.label.trim().toLowerCase();
      domainByLabel.set(lower, node);
      if (lower.startsWith("general ")) {
        domainByLabel.set(lower.slice("general ".length), node);
      }
    }
  }

  if (localeByLabel.size === 0 && domainByLabel.size === 0) return;

  try {
    const rows = db
      .prepare("SELECT id, tags_json, locale FROM sources")
      .all() as Array<{ id: number; tags_json: string | null; locale: string | null }>;

    for (const src of rows) {
      const tags = parseSourceTags(src.tags_json);
      if (tags.length === 0) continue;

      const locNodes: InternalNode[] = [];
      const domNodes: InternalNode[] = [];
      const seenLoc = new Set<string>();
      const seenDom = new Set<string>();

      for (const entry of tags) {
        const lowerTag = entry.tag.trim().toLowerCase();
        const isLocaleTag =
          Boolean(entry.isLocale) ||
          Boolean(src.locale && lowerTag.includes(src.locale.trim().toLowerCase()));

        if (isLocaleTag) {
          const matchedLocale = localeByLabel.get(lowerTag);
          if (matchedLocale && !seenLoc.has(matchedLocale.id)) {
            seenLoc.add(matchedLocale.id);
            locNodes.push(matchedLocale);
          }
        } else {
          const matchedDomain =
            domainByLabel.get(`general ${lowerTag}`) || domainByLabel.get(lowerTag);
          if (matchedDomain && !seenDom.has(matchedDomain.id)) {
            seenDom.add(matchedDomain.id);
            domNodes.push(matchedDomain);
          }
        }
      }

      if (locNodes.length > 0) cachedLocaleMap.set(src.id, locNodes);
      if (domNodes.length > 0) cachedDomainMap.set(src.id, domNodes);
    }
  } catch {
    // Ignore when sources table is unavailable in isolated unit tests
  }
}

export interface ClassifyArticleOptions {
  level2IptcNodes: InternalNode[];
  nodeById: Map<string, InternalNode>;
  localeNodes: InternalNode[];
  domainNodes: InternalNode[];
  rescueNodeIds: string[];
  emergentStoryNodes: InternalNode[];
  softThreshold: number;
  maxPathsPerArticle: number;
  softAssignment: boolean;
  allowCentroidStoryMatch?: boolean;
}

/**
 * Classifies one article vector against eligible IPTC topics and scoped source nodes.
 */
export function classifyArticleAgainstTree(
  article: {
    id: number;
    source_id: number | null;
    source_url?: string | null;
    rawVector: Float32Array;
  },
  options: ClassifyArticleOptions
): SoftPathAssignment[] {
  const {
    level2IptcNodes,
    nodeById,
    localeNodes,
    domainNodes,
    rescueNodeIds,
    emergentStoryNodes,
    softThreshold,
    maxPathsPerArticle,
    softAssignment,
    allowCentroidStoryMatch = false,
  } = options;

  const maxPaths = softAssignment ? Math.max(1, maxPathsPerArticle) : 1;

  const scored: Array<{ node: InternalNode; score: number }> = [];
  for (const node of level2IptcNodes) {
    if (node.centroid.length !== article.rawVector.length) continue;
    const rawSim = dotProduct(article.rawVector, node.centroid);
    const boost = computeUrlTopicBoost(article.source_url, node.id);
    scored.push({ node, score: Math.min(1, rawSim + boost) });
  }
  scored.sort((a, b) => b.score - a.score);

  const isSportNode = (node: InternalNode) =>
    node.parentId === "iptc-sport" || node.id.startsWith("iptc-sport-");

  const topScore = scored[0]?.score ?? 0;
  const topIsSport = scored[0] ? isSportNode(scored[0].node) : false;
  const eligible = scored.filter((s, idx) => {
    if (idx === 0) return s.score >= softThreshold;
    if (s.score < softThreshold || s.score < topScore - 0.035) return false;
    // Block spurious secondary sport tags on non-sport articles unless URL or confidence confirms sport.
    if (!topIsSport && isSportNode(s.node)) {
      const urlBoost = computeUrlTopicBoost(article.source_url, s.node.id);
      if (urlBoost <= 0 && s.score < Math.max(softThreshold + 0.08, 0.46)) {
        return false;
      }
    }
    return true;
  });

  // Enforce at most one sub-sport tag so Premier League articles do not pick up sibling sports.
  const chosen: Array<{ node: InternalNode; score: number }> = [];
  let hasSportChoice = false;
  for (const candidate of eligible) {
    if (isSportNode(candidate.node) && hasSportChoice) continue;
    chosen.push(candidate);
    if (isSportNode(candidate.node)) hasSportChoice = true;
    if (chosen.length >= maxPaths) break;
  }

  const articlePaths: SoftPathAssignment[] = [];
  const seenNodeIds = new Set<string>();

  chosen.forEach((c, idx) => {
    let targetNode = c.node;
    let targetScore = c.score;
    if (c.node.children.length > 0) {
      const directStory = c.node.children.find((st) =>
        st.directArticleIds.includes(article.id)
      );
      if (directStory) {
        targetNode = directStory;
        targetScore =
          directStory.centroid.length === article.rawVector.length
            ? dotProduct(article.rawVector, directStory.centroid)
            : c.score;
      } else if (allowCentroidStoryMatch) {
        let bestStory: { node: InternalNode; score: number } | null = null;
        for (const st of c.node.children) {
          if (/^Cluster \d+$/i.test(st.label)) continue;
          if (st.centroid.length !== article.rawVector.length) continue;
          const stScore = dotProduct(article.rawVector, st.centroid);
          if (
            stScore >= STORY_LINK_THRESHOLD &&
            (!bestStory || stScore > bestStory.score)
          ) {
            bestStory = { node: st, score: stScore };
          }
        }
        if (bestStory) {
          targetNode = bestStory.node;
          targetScore = bestStory.score;
        }
      }
    }

    if (!seenNodeIds.has(targetNode.id)) {
      seenNodeIds.add(targetNode.id);
      articlePaths.push({
        nodeId: targetNode.id,
        pathLabels: getNodePathLabels(targetNode, nodeById),
        score: Number(targetScore.toFixed(4)),
        isPrimary: idx === 0,
      });
    }
  });

  // Attach regional/locale nodes strictly from matching source profile
  if (article.source_id) {
    for (const ln of localeNodes) {
      if (seenNodeIds.has(ln.id)) continue;
      seenNodeIds.add(ln.id);
      articlePaths.push({
        nodeId: ln.id,
        pathLabels: getNodePathLabels(ln, nodeById),
        score: 1,
        isPrimary: articlePaths.length === 0,
      });
    }

    // Fall back to domain node only when no IPTC topic matched
    if (chosen.length === 0) {
      for (const dn of domainNodes) {
        if (seenNodeIds.has(dn.id)) continue;
        seenNodeIds.add(dn.id);
        articlePaths.push({
          nodeId: dn.id,
          pathLabels: getNodePathLabels(dn, nodeById),
          score: 1,
          isPrimary: articlePaths.length === 0,
        });
      }
    }
  }

  // Attach cached LLM rescue placement or emergent story cluster only if still unplaced
  if (articlePaths.length === 0) {
    for (const rescueId of rescueNodeIds) {
      const rn = nodeById.get(rescueId);
      if (!rn || seenNodeIds.has(rn.id)) continue;
      seenNodeIds.add(rn.id);
      articlePaths.push({
        nodeId: rn.id,
        pathLabels: getNodePathLabels(rn, nodeById),
        score: 0.75,
        isPrimary: articlePaths.length === 0,
      });
    }
  }

  if (articlePaths.length === 0 && emergentStoryNodes.length > 0) {
    const emNode = emergentStoryNodes.find((en) =>
      en.directArticleIds.includes(article.id)
    );
    if (emNode) {
      articlePaths.push({
        nodeId: emNode.id,
        pathLabels: getNodePathLabels(emNode, nodeById),
        score: Number(dotProduct(article.rawVector, emNode.centroid).toFixed(4)),
        isPrimary: true,
      });
    }
  }

  return articlePaths;
}

function applyIptcSoftAssignments(
  articles: ArticleVectorItem[],
  tree: InternalNode[],
  softThreshold: number,
  maxPathsPerArticle: number,
  softAssignment: boolean
): void {
  const allNodes = flattenNodes(tree);
  const nodeById = new Map<string, InternalNode>();
  for (const n of allNodes) {
    n.softArticleIds = [];
    nodeById.set(n.id, n);
  }

  const level2IptcNodes = allNodes.filter((n) => isEligibleIptcLevel2Node(n));
  const emergentStoryNodes = allNodes.filter((n) => n.parentId === "emergent-uncat");

  const assignments: Record<number, SoftPathAssignment[]> = {};
  const uncategorizedIds: number[] = [];
  let multiPathCount = 0;
  let totalAssignedPaths = 0;

  for (const article of articles) {
    const localeNodes = article.source_id
      ? cachedLocaleMap.get(article.source_id) || []
      : [];
    const domainNodes = article.source_id
      ? cachedDomainMap.get(article.source_id) || []
      : [];
    const rescueNodeIds = cachedLlmRescueMap.get(article.id) || [];

    const articlePaths = classifyArticleAgainstTree(article, {
      level2IptcNodes,
      nodeById,
      localeNodes,
      domainNodes,
      rescueNodeIds,
      emergentStoryNodes,
      softThreshold,
      maxPathsPerArticle,
      softAssignment,
      allowCentroidStoryMatch: false,
    });

    for (const pathItem of articlePaths) {
      const assignedNode = nodeById.get(pathItem.nodeId);
      if (assignedNode && !assignedNode.softArticleIds.includes(article.id)) {
        assignedNode.softArticleIds.push(article.id);
      }
    }

    if (articlePaths.length === 0) {
      uncategorizedIds.push(article.id);
      assignments[article.id] = [];
    } else {
      if (articlePaths.length > 1) multiPathCount += 1;
      totalAssignedPaths += articlePaths.length;
      assignments[article.id] = articlePaths;
    }
  }

  const computeCounts = (node: InternalNode): Set<number> => {
    const uniqueIds = new Set<number>(node.softArticleIds);
    let totalCount = node.softArticleIds.length;
    for (const child of node.children) {
      const childSet = computeCounts(child);
      for (const id of childSet) uniqueIds.add(id);
      totalCount += child.subtreeAssignmentCount;
    }
    node.subtreeUniqueArticleCount = uniqueIds.size;
    node.subtreeAssignmentCount = totalCount;
    return uniqueIds;
  };

  for (const root of tree) {
    computeCounts(root);
  }

  state.assignments = assignments;
  state.uncategorizedIds = uncategorizedIds;
  state.stats = {
    totalArticles: articles.length,
    totalVectors: articles.length,
    totalNodes: allNodes.length,
    labeledNodes: allNodes.filter((n) => n.labelingSource !== "pending").length,
    uncategorizedCount: uncategorizedIds.length,
    multiPathCount,
    avgPathsPerArticle:
      articles.length > 0
        ? Number((totalAssignedPaths / articles.length).toFixed(2))
        : 0,
  };
  syncPublicTree();
}

async function executePipeline(
  runId: number,
  params: ClassifierParams
): Promise<void> {
  try {
    // Stage 1: Load & mean-center vectors
    state.stage = "loading_vectors";
    state.progress = { current: 0, total: 1, message: "Loading & centering vectors from sqlite-vec..." };
    const articles = loadArticleVectors(params.includeOnlyCompleted);
    centerArticleVectors(articles);
    cachedArticles = articles;

    const metaMap: Record<number, ClassifierArticleMeta> = {};
    for (const a of articles) {
      metaMap[a.id] = {
        id: a.id,
        title: a.title,
        summary: a.summary,
        source_name: a.source_name,
        source_tags: [],
        created_at: a.created_at,
        published_at: a.published_at,
      };
    }
    state.articleMeta = metaMap;

    if (articles.length === 0) {
      throw new Error("No article vectors found in content_embeddings.");
    }
    appendLog("info", `Loaded ${articles.length} normalized 1024-dim article vectors.`);
    if (!(await waitIfPaused(runId))) return finalizeStopped();

    // Load persisted source tags & locales from sources table (managed on the Sources page)
    const sourceProfiles: Record<number, SourceProfile> = {};
    if (params.enableSourceTagging) {
      const sourceIds = Array.from(
        new Set(articles.map((a) => a.source_id).filter((id): id is number => id !== null))
      );
      if (sourceIds.length > 0) {
        const sourceRows = db
          .prepare(
            `SELECT id, name, tags_json, locale FROM sources WHERE id IN (${sourceIds
              .map(() => "?")
              .join(",")})`
          )
          .all(...sourceIds) as Array<{
          id: number;
          name: string;
          tags_json: string | null;
          locale: string | null;
        }>;

        for (const src of sourceRows) {
          const parsedTags = parseSourceTags(src.tags_json);
          const tagNames = parsedTags.map((t) => t.tag);
          if (tagNames.length === 0) continue;
          const srcArticles = articles.filter((a) => a.source_id === src.id);
          sourceProfiles[src.id] = {
            sourceId: src.id,
            name: src.name,
            tags: tagNames,
            locale: src.locale || null,
            isLocalToUser: false,
            summary: "",
            articleCount: srcArticles.length,
          };
          for (const a of srcArticles) {
            state.articleMeta[a.id].source_tags = tagNames;
          }
        }
        state.sourceProfiles = sourceProfiles;
        appendLog(
          "info",
          `Loaded persisted tags for ${Object.keys(sourceProfiles).length} sources.`
        );
      }
    }

    const globalDocFreq = buildGlobalEntityDocFreq(articles);
    const articleById = new Map<number, ArticleVectorItem>(articles.map((a) => [a.id, a]));

    // Stage 2: Build IPTC Media Topics framework + assign articles + discover emergent micro-clusters
    state.stage = "clustering";
    state.progress = {
      current: 0,
      total: 1,
      message: "Embedding IPTC Media Topics framework...",
    };
    const tree = await buildIptcTaxonomyTree();
    const { localeNodeBySourceId, domainFallbackBySourceId } =
      integrateSourceProfilesIntoTree(tree, articles, sourceProfiles);
    cachedLocaleMap = localeNodeBySourceId;
    cachedDomainMap = domainFallbackBySourceId;
    cachedTree = tree;
    appendLog("info", `Loaded ${tree.length} IPTC Media Topics macro categories.`);

    // Initial soft assignment onto IPTC Level 2 topics
    applyIptcSoftAssignments(
      articles,
      tree,
      params.softThreshold,
      params.maxPathsPerArticle,
      params.softAssignment
    );

    // Discover real tight story micro-clusters inside populated IPTC Level 2 topics
    const storyNodes: InternalNode[] = [];
    const minStorySize = Math.max(4, Math.floor(params.minClusterSize / 2));
    if (params.maxDepth >= 3) {
      for (const macro of tree) {
        if (
          macro.id === "regional-local" ||
          macro.id === "source-domains" ||
          macro.id === "emergent-uncat"
        ) {
          continue;
        }
        for (const sub of macro.children) {
          if (sub.id.includes("-src-")) continue;
          const members = sub.softArticleIds
            .map((id) => articleById.get(id))
            .filter((it): it is ArticleVectorItem => Boolean(it));
          const stories = discoverTightMicroClusters(
            members,
            sub,
            minStorySize,
            globalDocFreq,
            articles.length
          );
          if (stories.length > 0) {
            sub.children = stories;
            storyNodes.push(...stories);
          }
        }
      }
      appendLog(
        "info",
        `Discovered ${storyNodes.length} tight emergent story sub-clusters inside IPTC topics.`
      );
    }

    // Discover tight emergent story micro-clusters on remaining uncategorized articles
    if (state.uncategorizedIds.length >= 6) {
      const uncatArticles = state.uncategorizedIds
        .map((id) => articleById.get(id))
        .filter((it): it is ArticleVectorItem => Boolean(it));
      const emergentParent: InternalNode = {
        id: "emergent-uncat",
        parentId: null,
        depth: 1,
        label: "Emergent Stories",
        description: "Recurring stories discovered among articles outside standard IPTC topics.",
        labelingSource: "llm",
        centroid: new Float32Array(articles[0]?.rawVector.length || 1024),
        medoidTitles: [],
        topEntities: [],
        directArticleIds: [],
        softArticleIds: [],
        subtreeUniqueArticleCount: 0,
        subtreeAssignmentCount: 0,
        children: [],
      };
      const emergentStories = discoverTightMicroClusters(
        uncatArticles,
        emergentParent,
        Math.max(3, Math.floor(params.minClusterSize / 2)),
        globalDocFreq,
        articles.length
      );
      if (emergentStories.length > 0) {
        emergentStories.forEach((st) => {
          st.depth = 2;
        });
        emergentParent.children = emergentStories;
        tree.push(emergentParent);
        storyNodes.push(...emergentStories);
        appendLog(
          "info",
          `Discovered ${emergentStories.length} emergent story clusters among uncategorized articles.`
        );
      }
    }

    // Update tree counts & assignments immediately so Cluster 1, Cluster 2... appear live during Stage 3
    if (storyNodes.length > 0) {
      applyIptcSoftAssignments(
        articles,
        tree,
        params.softThreshold,
        params.maxPathsPerArticle,
        params.softAssignment
      );
    }

    if (!(await waitIfPaused(runId))) return finalizeStopped();

    // Stage 3: Label emergent Depth-3 story sub-clusters (if any)
    if (storyNodes.length > 0) {
      state.stage = "labeling";
      if (params.labelingMode === "llm") {
        const BATCH_SIZE = 8;
        state.progress = {
          current: 0,
          total: storyNodes.length,
          message: `Naming ${storyNodes.length} emergent story clusters...`,
        };
        let done = 0;
        for (let start = 0; start < storyNodes.length; start += BATCH_SIZE) {
          if (!(await waitIfPaused(runId))) return finalizeStopped();
          const batch = storyNodes.slice(start, start + BATCH_SIZE);
          try {
            const labelMap = await labelLeavesBatchWithLlm(batch);
            for (const st of batch) {
              const found = labelMap.get(st.id);
              if (found) {
                st.label = found.label;
                st.description = found.description;
                st.labelingSource = "llm";
              } else {
                st.labelingSource = "entity";
              }
            }
          } catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            appendLog("warn", `Story batch labeling fallback (${msg})`);
            for (const st of batch) st.labelingSource = "entity";
          }
          done += batch.length;
          state.progress = {
            current: done,
            total: storyNodes.length,
            message: `Named ${done}/${storyNodes.length} story clusters...`,
          };
          syncPublicTree();
        }
      } else {
        for (const st of storyNodes) {
          st.labelingSource = "entity";
          st.description = `Key entities: ${st.topEntities.slice(0, 5).join(", ")}`;
        }
      }
    }

    if (!(await waitIfPaused(runId))) return finalizeStopped();

    // Stage 4: Final soft multi-path assignment (attaches articles to Depth-3 story clusters where applicable)
    state.stage = "soft_assigning";
    state.progress = {
      current: 0,
      total: 1,
      message: "Finalizing IPTC & story assignments...",
    };
    applyIptcSoftAssignments(
      articles,
      tree,
      params.softThreshold,
      params.maxPathsPerArticle,
      params.softAssignment
    );

    // Stage 4.5: LLM Rescue Pass for remaining Uncategorized articles
    if (params.labelingMode === "llm" && state.uncategorizedIds.length > 0) {
      const uncatBatchIds = [...state.uncategorizedIds];
      const allLevel2 = flattenNodes(tree).filter(
        (n) => n.depth === 2 && n.parentId !== "regional-local" && n.parentId !== "emergent-uncat"
      );
      const nodeById = new Map<string, InternalNode>(flattenNodes(tree).map((n) => [n.id, n]));
      const catalogText = allLevel2
        .map((n) => {
          const parent = n.parentId ? nodeById.get(n.parentId)?.label : "";
          return `${n.id}: ${parent ? `${parent} > ` : ""}${n.label}`;
        })
        .join("\n");

      const { client, modelId } = await getThinkingLlmClient();

      const RESCUE_BATCH = 10;
      state.progress = {
        current: 0,
        total: uncatBatchIds.length,
        message: `Placing ${uncatBatchIds.length} uncategorized articles with LLM...`,
      };

      let rescuedTotal = 0;
      for (let start = 0; start < uncatBatchIds.length; start += RESCUE_BATCH) {
        if (!(await waitIfPaused(runId))) return finalizeStopped();
        const batchIds = uncatBatchIds.slice(start, start + RESCUE_BATCH);
        const articlesText = batchIds
          .map((aid) => {
            const art = articleById.get(aid);
            return `ID: ${aid}\nTitle: ${art?.title || ""}\nSummary: ${(art?.summary || "").slice(0, 180)}`;
          })
          .join("\n---\n");

        try {
          const res = await generateText({
            model: client(modelId),
            messages: [
              {
                role: "system",
                content:
                  '/no_think\nOutput ONLY valid raw JSON matching {"placements": [{"articleId": number, "nodeIds": string[], "suggestedCategory": {"macroLabel": string, "subLabel": string} | null}]}. Pick 1-2 existing nodeIds that fit best, or set nodeIds: [] and suggest a new category if none fit.',
              },
              {
                role: "user",
                content: `EXISTING CATEGORIES:\n${catalogText}\n\nARTICLES TO PLACE:\n${articlesText}\n\nRespond ONLY with raw JSON:\n{"placements": [...]}\n/no_think`,
              },
            ],
            temperature: 0.1,
            maxTokens: 900,
            abortSignal: AbortSignal.timeout(90_000),
          });

          const cleaned = res.text
            .replace(/<think>[\s\S]*?<\/think>/gi, "")
            .replace(/```json\s*/gi, "")
            .replace(/```/g, "")
            .trim();
          const match = cleaned.match(/\{[\s\S]*\}/);
          if (match) {
            const parsed = UncatRescueBatchSchema.safeParse(JSON.parse(match[0]));
            if (parsed.success) {
              const dim = articles[0]?.rawVector.length || 1024;
              for (const p of parsed.data.placements) {
                const validIds = p.nodeIds.filter((nid) => nodeById.has(nid));
                if (validIds.length > 0) {
                  cachedLlmRescueMap.set(p.articleId, validIds);
                  rescuedTotal += 1;
                } else if (p.suggestedCategory) {
                  const { macroLabel, subLabel } = p.suggestedCategory;
                  let macro = tree.find(
                    (m) => m.label.toLowerCase() === macroLabel.toLowerCase()
                  );
                  if (!macro) {
                    macro = {
                      id: `suggested-${tree.length + 1}`,
                      parentId: null,
                      depth: 1,
                      label: macroLabel,
                      description: `Suggested category for ${macroLabel}.`,
                      labelingSource: "llm",
                      centroid: new Float32Array(dim),
                      medoidTitles: [],
                      topEntities: [],
                      directArticleIds: [],
                      softArticleIds: [],
                      subtreeUniqueArticleCount: 0,
                      subtreeAssignmentCount: 0,
                      children: [],
                    };
                    tree.push(macro);
                    nodeById.set(macro.id, macro);
                  }
                  let sub = macro.children.find(
                    (c) => c.label.toLowerCase() === subLabel.toLowerCase()
                  );
                  if (!sub) {
                    sub = {
                      id: `${macro.id}-${macro.children.length + 1}`,
                      parentId: macro.id,
                      depth: 2,
                      label: subLabel,
                      description: `Suggested subtopic for ${subLabel}.`,
                      labelingSource: "llm",
                      centroid: articleById.get(p.articleId)?.rawVector || new Float32Array(dim),
                      medoidTitles: [],
                      topEntities: [],
                      directArticleIds: [],
                      softArticleIds: [],
                      subtreeUniqueArticleCount: 0,
                      subtreeAssignmentCount: 0,
                      children: [],
                    };
                    macro.children.push(sub);
                    nodeById.set(sub.id, sub);
                  }
                  cachedLlmRescueMap.set(p.articleId, [sub.id]);
                  rescuedTotal += 1;
                }
              }
            }
          }
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          appendLog("warn", `Uncategorized rescue batch failed: ${msg}`);
        }

        applyIptcSoftAssignments(
          articles,
          tree,
          params.softThreshold,
          params.maxPathsPerArticle,
          params.softAssignment
        );
        state.progress = {
          current: Math.min(start + RESCUE_BATCH, uncatBatchIds.length),
          total: uncatBatchIds.length,
          message: `Placed ${rescuedTotal}/${uncatBatchIds.length} uncategorized articles...`,
        };
      }
      appendLog(
        "info",
        `LLM rescue placed ${rescuedTotal}/${uncatBatchIds.length} uncategorized articles.`
      );
    }

    if (runId !== activeRunId) return;
    state.stage = "done";
    state.status = "completed";
    state.progress = {
      current: 1,
      total: 1,
      message: `Completed in ${(state.elapsedMs / 1000).toFixed(1)}s`,
    };
    appendLog(
      "info",
      `Done! ${state.stats.totalNodes} nodes, ${state.stats.multiPathCount} multi-path articles, ${state.stats.uncategorizedCount} uncategorized.`
    );
    saveClassifierSnapshotToDb();
  } catch (err) {
    if (runId !== activeRunId) return;
    const msg = err instanceof Error ? err.message : String(err);
    state.status = "error";
    state.error = msg;
    state.progress.message = `Error: ${msg}`;
    appendLog("error", `Pipeline failed: ${msg}`);
  }
}

function finalizeStopped(): void {
  state.status = "stopped";
  state.progress.message = "Stopped by user (partial results preserved)";
  appendLog("warn", "Pipeline stopped by user.");
  syncPublicTree();
  saveClassifierSnapshotToDb();
}

/**
 * Pauses the active hierarchical classification run after the current node.
 */
export function pauseClassifierRun(): ClassifierPublicState {
  if (state.status === "running") {
    pauseRequested = true;
    state.status = "paused";
    appendLog("info", "Pause requested; pausing after current node...");
  }
  return getClassifierState();
}

/**
 * Resumes a paused hierarchical classification run.
 */
export function resumeClassifierRun(): ClassifierPublicState {
  if (state.status === "paused" || pauseRequested) {
    pauseRequested = false;
    state.status = "running";
    wakePauseWaiters();
  }
  return getClassifierState();
}

/**
 * Stops the active hierarchical classification run.
 */
export function stopClassifierRun(): ClassifierPublicState {
  if (state.status === "running" || state.status === "paused") {
    stopRequested = true;
    pauseRequested = false;
    wakePauseWaiters();
    state.status = "stopped";
    appendLog("warn", "Stop requested...");
  }
  return getClassifierState();
}

/**
 * Clears cached classifier trees and resets the run state to idle.
 */
export function resetClassifierRun(): ClassifierPublicState {
  stopRequested = true;
  pauseRequested = false;
  activeRunId += 1;
  wakePauseWaiters();

  cachedArticles = [];
  cachedTree = [];
  cachedLocaleMap = new Map();
  cachedDomainMap = new Map();
  cachedLlmRescueMap = new Map();
  hasPendingCanonicalSave = false;
  state.status = "idle";
  state.stage = "idle";
  state.progress = { current: 0, total: 0, message: "Ready to start" };
  state.startedAt = null;
  state.updatedAt = null;
  state.elapsedMs = 0;
  state.error = null;
  state.logs = [];
  state.tree = [];
  state.uncategorizedIds = [];
  state.assignments = {};
  state.articleMeta = {};
  state.sourceProfiles = {};
  state.stats = {
    totalArticles: 0,
    totalVectors: 0,
    totalNodes: 0,
    labeledNodes: 0,
    uncategorizedCount: 0,
    multiPathCount: 0,
    avgPathsPerArticle: 0,
  };
  clearClassifierSnapshotInDb();
  return getClassifierState();
}

/**
 * Re-runs only Stage 4 (soft multi-path assignment) instantaneously on the
 * current tree without re-clustering or re-labeling.
 */
export function rescoreSoftAssignments(
  softThreshold: number,
  maxPathsPerArticle?: number,
  softAssignment?: boolean
): ClassifierPublicState {
  loadClassifierSnapshotFromDb();
  if (cachedTree.length === 0) {
    return getClassifierState();
  }

  syncCanonicalTreeLabels(cachedTree);
  rebuildSourceNodeMapsFromTree(cachedTree);

  try {
    const freshArticles = loadArticleVectors(state.params.includeOnlyCompleted);
    if (freshArticles.length > 0) {
      cachedArticles = freshArticles;
      for (const a of freshArticles) {
        if (!state.articleMeta[a.id]) {
          state.articleMeta[a.id] = {
            id: a.id,
            title: a.title,
            summary: a.summary,
            source_name: a.source_name,
            source_tags: [],
            created_at: a.created_at,
            published_at: a.published_at,
          };
        }
      }
    }
  } catch {
    // Preserve in-memory cachedArticles in isolated unit tests without DB tables
  }

  if (cachedArticles.length === 0) {
    return getClassifierState();
  }

  const nextMax = maxPathsPerArticle ?? state.params.maxPathsPerArticle;
  const nextSoft = softAssignment ?? state.params.softAssignment;
  state.params = {
    ...state.params,
    softThreshold,
    maxPathsPerArticle: nextMax,
    softAssignment: nextSoft,
  };
  applyIptcSoftAssignments(cachedArticles, cachedTree, softThreshold, nextMax, nextSoft);
  appendLog(
    "info",
    `Re-scored (${nextSoft ? `soft threshold=${softThreshold.toFixed(2)}, maxPaths=${nextMax}` : "hard assignment"}) → ${state.stats.multiPathCount} multi-path, ${state.stats.uncategorizedCount} uncategorized.`
  );
  saveClassifierSnapshotToDb();
  return getClassifierState();
}

/**
 * Returns the hierarchical classifier path assignments for a single article ID
 * from the active/latest classifier run state.
 */
export function getArticleClassifierPaths(articleId: number): SoftPathAssignment[] {
  loadClassifierSnapshotFromDb();
  return state.assignments[articleId] || [];
}

// ============================================================================
// SQLite Persistence & Incremental Background Sync
// ============================================================================

let lastLoadedSnapshotUpdatedAt: string | null = null;
let isIncrementalSyncRunning = false;
let hasPendingCanonicalSave = false;

function serializeCentroids(nodes: InternalNode[]): Record<string, number[]> {
  const out: Record<string, number[]> = {};
  for (const n of flattenNodes(nodes)) {
    if (n.centroid && n.centroid.length > 0) {
      out[n.id] = Array.from(n.centroid);
    }
  }
  return out;
}

function hydrateInternalTree(
  nodes: ClassifierNode[],
  centroids: Record<string, number[]>
): InternalNode[] {
  return nodes.map((n) => ({
    ...n,
    centroid: centroids[n.id] ? Float32Array.from(centroids[n.id]) : new Float32Array(0),
    children: hydrateInternalTree(n.children || [], centroids),
  }));
}

function saveClassifierSnapshotToDb(): void {
  if (process.env.NODE_ENV === "test") return;
  try {
    const nowIso = new Date().toISOString();
    const centroidsJson = JSON.stringify(serializeCentroids(cachedTree));
    const tx = db.transaction(() => {
      db.prepare(
        `INSERT INTO classifier_snapshot (
           id, status, params_json, tree_json, stats_json, uncategorized_json, logs_json, centroids_json, updated_at
         ) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           status = excluded.status,
           params_json = excluded.params_json,
           tree_json = excluded.tree_json,
           stats_json = excluded.stats_json,
           uncategorized_json = excluded.uncategorized_json,
           logs_json = excluded.logs_json,
           centroids_json = excluded.centroids_json,
           updated_at = excluded.updated_at`
      ).run(
        state.status,
        JSON.stringify(state.params),
        JSON.stringify(state.tree),
        JSON.stringify(state.stats),
        JSON.stringify(state.uncategorizedIds),
        JSON.stringify(state.logs.slice(-150)),
        centroidsJson,
        nowIso
      );

      db.prepare("DELETE FROM classifier_article_paths").run();
      const existingContentRows = db.prepare("SELECT id FROM content").all() as Array<{ id: number }>;
      const existingIds = new Set(existingContentRows.map((r) => r.id));
      const insertPath = db.prepare(
        "INSERT OR REPLACE INTO classifier_article_paths (content_id, paths_json, updated_at) VALUES (?, ?, ?)"
      );
      for (const [idStr, paths] of Object.entries(state.assignments)) {
        const cid = Number(idStr);
        if (existingIds.has(cid)) {
          insertPath.run(cid, JSON.stringify(paths), nowIso);
        }
      }
    });
    tx();
    lastLoadedSnapshotUpdatedAt = nowIso;
    hasPendingCanonicalSave = false;
    state.updatedAt = nowIso;
  } catch {
    // Table may not exist in isolated unit tests without full migrations
  }
}

function clearClassifierSnapshotInDb(): void {
  if (process.env.NODE_ENV === "test") return;
  try {
    db.prepare("DELETE FROM classifier_snapshot WHERE id = 1").run();
    db.prepare("DELETE FROM classifier_article_paths").run();
    lastLoadedSnapshotUpdatedAt = null;
    hasPendingCanonicalSave = false;
  } catch {
    // Ignore if table doesn't exist in unit tests
  }
}

function loadClassifierSnapshotFromDb(): void {
  if (process.env.NODE_ENV === "test") return;
  if (state.status === "running" || state.status === "paused") return;
  try {
    const snap = db
      .prepare("SELECT * FROM classifier_snapshot WHERE id = 1")
      .get() as
      | {
          status: ClassifierRunStatus;
          params_json: string;
          tree_json: string;
          stats_json: string;
          uncategorized_json: string;
          logs_json: string;
          centroids_json: string;
          updated_at: string;
        }
      | undefined;

    if (!snap) return;
    if (
      state.tree.length > 0 &&
      lastLoadedSnapshotUpdatedAt &&
      snap.updated_at <= lastLoadedSnapshotUpdatedAt
    ) {
      return;
    }

    const parsedTree = JSON.parse(snap.tree_json) as ClassifierNode[];
    const centroids = JSON.parse(snap.centroids_json || "{}") as Record<string, number[]>;
    cachedTree = hydrateInternalTree(parsedTree, centroids);
    const labelsChanged = syncCanonicalTreeLabels(cachedTree);
    if (labelsChanged) {
      hasPendingCanonicalSave = true;
    }
    rebuildSourceNodeMapsFromTree(cachedTree);

    state.tree = cachedTree.map(stripInternalFields);
    state.params = { ...DEFAULT_CLASSIFIER_PARAMS, ...JSON.parse(snap.params_json) };
    state.stats = JSON.parse(snap.stats_json);
    state.uncategorizedIds = JSON.parse(snap.uncategorized_json || "[]");
    state.logs = JSON.parse(snap.logs_json || "[]");
    state.status = snap.status === "running" || snap.status === "paused" ? "completed" : snap.status;
    state.stage = state.tree.length > 0 ? "done" : "idle";
    state.updatedAt = snap.updated_at;

    const allNodes = flattenNodes(cachedTree);
    const nodeById = new Map(allNodes.map((n) => [n.id, n]));

    const pathRows = db
      .prepare("SELECT content_id, paths_json FROM classifier_article_paths")
      .all() as Array<{ content_id: number; paths_json: string }>;
    const assignments: Record<number, SoftPathAssignment[]> = {};
    cachedLlmRescueMap = new Map();

    for (const row of pathRows) {
      const parsedPaths = JSON.parse(row.paths_json) as SoftPathAssignment[];
      const rescueIds: string[] = [];

      for (const p of parsedPaths) {
        let targetNode = nodeById.get(p.nodeId);
        if (!targetNode && p.nodeId.startsWith("regional-local-")) {
          const parentId = p.nodeId.replace(/-s\d+$/, "");
          targetNode = nodeById.get(parentId);
          if (targetNode) p.nodeId = targetNode.id;
        }
        if (targetNode) {
          if (labelsChanged) {
            p.pathLabels = getNodePathLabels(targetNode, nodeById);
          }
          if (p.score === 0.75 && isEligibleIptcLevel2Node(targetNode)) {
            rescueIds.push(targetNode.id);
          }
        }
      }

      if (rescueIds.length > 0) {
        cachedLlmRescueMap.set(row.content_id, rescueIds);
      }
      assignments[row.content_id] = parsedPaths;
    }
    state.assignments = assignments;

    if (labelsChanged) {
      recomputeTreeStatsFromAssignments();
    }

    // Hydrate articleMeta for UI cards
    const metaRows = db
      .prepare(
        `SELECT c.id, c.raw_text, c.analysis_json, c.created_at, c.published_at,
                COALESCE(s.name, 'Direct Ingestion') as source_name
         FROM content c
         LEFT JOIN sources s ON s.id = c.source_id`
      )
      .all() as Array<{
      id: number;
      raw_text: string;
      analysis_json: string | null;
      created_at: string;
      published_at: string | null;
      source_name: string;
    }>;
    const metaMap: Record<number, ClassifierArticleMeta> = {};
    for (const r of metaRows) {
      let title = "";
      let summary = "";
      if (r.analysis_json) {
        try {
          const parsed = JSON.parse(r.analysis_json);
          title = typeof parsed.title === "string" ? parsed.title.trim() : "";
          summary = typeof parsed.summary === "string" ? parsed.summary.trim() : "";
        } catch {}
      }
      if (!title) title = (r.raw_text || "Untitled").split("\n")[0].slice(0, 100).trim();
      metaMap[r.id] = {
        id: r.id,
        title,
        summary,
        source_name: r.source_name,
        source_tags: [],
        created_at: r.created_at,
        published_at: r.published_at,
      };
    }
    state.articleMeta = metaMap;
    lastLoadedSnapshotUpdatedAt = snap.updated_at;
  } catch {
    // Table may not exist in isolated unit tests
  }
}

function recomputeTreeStatsFromAssignments(): void {
  const allNodes = flattenNodes(cachedTree);
  const nodeById = new Map(allNodes.map((n) => [n.id, n]));
  for (const n of allNodes) {
    n.softArticleIds = [];
  }

  let multiPathCount = 0;
  let totalAssignedPaths = 0;
  for (const [idStr, paths] of Object.entries(state.assignments)) {
    const aid = Number(idStr);
    if (paths.length > 1) multiPathCount += 1;
    totalAssignedPaths += paths.length;
    for (const p of paths) {
      const node = nodeById.get(p.nodeId);
      if (node && !node.softArticleIds.includes(aid)) {
        node.softArticleIds.push(aid);
      }
    }
  }

  const computeCounts = (node: InternalNode): Set<number> => {
    const uniqueIds = new Set<number>(node.softArticleIds);
    let totalCount = node.softArticleIds.length;
    for (const child of node.children) {
      const childSet = computeCounts(child);
      for (const id of childSet) uniqueIds.add(id);
      totalCount += child.subtreeAssignmentCount;
    }
    node.subtreeUniqueArticleCount = uniqueIds.size;
    node.subtreeAssignmentCount = totalCount;
    return uniqueIds;
  };

  for (const root of cachedTree) {
    computeCounts(root);
  }

  const knownIds = new Set<number>(state.uncategorizedIds);
  for (const [aidStr, paths] of Object.entries(state.assignments)) {
    if (paths.length > 0) {
      knownIds.add(Number(aidStr));
    }
  }
  const totalKnownArticles = knownIds.size;
  state.stats = {
    totalArticles: totalKnownArticles,
    totalVectors: totalKnownArticles,
    totalNodes: allNodes.length,
    labeledNodes: allNodes.filter((n) => n.labelingSource !== "pending").length,
    uncategorizedCount: state.uncategorizedIds.length,
    multiPathCount,
    avgPathsPerArticle:
      totalKnownArticles > 0
        ? Number((totalAssignedPaths / totalKnownArticles).toFixed(2))
        : 0,
  };
  syncPublicTree();
}

/**
 * Incrementally syncs the hierarchical classifier tree with database changes:
 * - Prunes articles removed when a source or item is deleted.
 * - Assigns newly arrived vectorized articles against eligible IPTC centroids and scoped source profiles.
 * - Optionally triggers a full initial run if no tree exists yet and enough vectors exist.
 */
export async function syncClassifierIncremental(
  options?: { triggerFullIfEmpty?: boolean }
): Promise<void> {
  if (isIncrementalSyncRunning) return;
  if (state.status === "running" || state.status === "paused") return;

  isIncrementalSyncRunning = true;
  try {
    loadClassifierSnapshotFromDb();

    if (cachedTree.length === 0) {
      if (options?.triggerFullIfEmpty) {
        const countRow = db
          .prepare(
            state.params.includeOnlyCompleted
              ? `SELECT COUNT(*) as cnt FROM content c INNER JOIN content_embeddings ce ON ce.content_id = c.id WHERE c.status = 'completed'`
              : `SELECT COUNT(*) as cnt FROM content c INNER JOIN content_embeddings ce ON ce.content_id = c.id`
          )
          .get() as { cnt: number } | undefined;
        if ((countRow?.cnt || 0) >= state.params.minClusterSize) {
          startClassifierRun(state.params);
        }
      }
      return;
    }

    const labelsChanged = syncCanonicalTreeLabels(cachedTree) || hasPendingCanonicalSave;
    rebuildSourceNodeMapsFromTree(cachedTree);

    const dbArticles = loadArticleVectors(state.params.includeOnlyCompleted);
    const dbById = new Map(dbArticles.map((a) => [a.id, a]));

    let removedCount = 0;
    for (const idStr of Object.keys(state.assignments)) {
      const aid = Number(idStr);
      if (!dbById.has(aid)) {
        delete state.assignments[aid];
        delete state.articleMeta[aid];
        removedCount += 1;
      }
    }

    const nextUncat: number[] = [];
    for (const aid of state.uncategorizedIds) {
      if (dbById.has(aid)) {
        nextUncat.push(aid);
      } else {
        delete state.articleMeta[aid];
        removedCount += 1;
      }
    }
    state.uncategorizedIds = nextUncat;

    const knownIds = new Set<number>([
      ...Object.keys(state.assignments).map(Number),
      ...state.uncategorizedIds,
    ]);
    const newArticles = dbArticles.filter((a) => !knownIds.has(a.id));

    const allNodes = flattenNodes(cachedTree);
    const nodeById = new Map<string, InternalNode>(allNodes.map((n) => [n.id, n]));
    const level2IptcNodes = allNodes.filter(
      (n) => isEligibleIptcLevel2Node(n) && n.centroid.length > 0
    );

    let addedCount = 0;
    if (newArticles.length > 0 && level2IptcNodes.length > 0) {
      for (const article of newArticles) {
        state.articleMeta[article.id] = {
          id: article.id,
          title: article.title,
          summary: article.summary,
          source_name: article.source_name,
          source_tags: parseSourceTags(
            (
              db
                .prepare("SELECT tags_json FROM sources WHERE id = ?")
                .get(article.source_id) as { tags_json?: string } | undefined
            )?.tags_json
          ).map((t) => t.tag),
          created_at: article.created_at,
          published_at: article.published_at,
        };

        const localeNodes = article.source_id
          ? cachedLocaleMap.get(article.source_id) || []
          : [];
        const domainNodes = article.source_id
          ? cachedDomainMap.get(article.source_id) || []
          : [];

        const articlePaths = classifyArticleAgainstTree(article, {
          level2IptcNodes,
          nodeById,
          localeNodes,
          domainNodes,
          rescueNodeIds: [],
          emergentStoryNodes: [],
          softThreshold: state.params.softThreshold,
          maxPathsPerArticle: state.params.maxPathsPerArticle,
          softAssignment: state.params.softAssignment,
          allowCentroidStoryMatch: true,
        });

        if (articlePaths.length === 0) {
          state.uncategorizedIds.push(article.id);
        } else {
          state.assignments[article.id] = articlePaths;
        }
        addedCount += 1;
      }
    }

    if (addedCount > 0 || removedCount > 0 || labelsChanged) {
      recomputeTreeStatsFromAssignments();
      appendLog(
        "info",
        `Auto-synced categories: +${addedCount} new, -${removedCount} removed.`
      );
      saveClassifierSnapshotToDb();
    }
  } catch {
    // Ignore sync errors in unit tests or transient DB states
  } finally {
    isIncrementalSyncRunning = false;
  }
}
