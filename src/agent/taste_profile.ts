import { z } from "zod";
import { db, getSetting } from "../db";

const FeedPreferencesTasteSchema = z.object({
  articleVotes: z.record(z.enum(["up", "down"])).default({}),
  tokenWeights: z.record(z.number()).optional(),
  tagTemperatures: z.record(z.number()).optional(),
});

interface ClassifierTreeNode {
  id: string;
  label: string;
  children?: ClassifierTreeNode[];
}

const ClassifierTreeNodeSchema: z.ZodType<ClassifierTreeNode> = z.lazy(() =>
  z.object({
    id: z.string(),
    label: z.string(),
    children: z.array(ClassifierTreeNodeSchema).optional(),
  })
);

const ClassifierTreeSchema = z.array(ClassifierTreeNodeSchema);
const CentroidsMapSchema = z.record(z.array(z.number()));

function bufferToFloat32Array(buf: Buffer): Float32Array {
  const byteOffset = buf.byteOffset;
  const byteLength = buf.byteLength;
  const floatLen = Math.floor(byteLength / 4);
  if (byteOffset % 4 === 0) {
    return new Float32Array(buf.buffer, byteOffset, floatLen);
  }
  const copy = Buffer.from(buf);
  return new Float32Array(copy.buffer, copy.byteOffset, floatLen);
}

function normalizeVec(v: Float32Array): Float32Array {
  let norm = 0;
  for (let i = 0; i < v.length; i++) norm += v[i] * v[i];
  norm = Math.sqrt(norm);
  if (norm === 0) return v;
  const out = new Float32Array(v.length);
  for (let i = 0; i < v.length; i++) out[i] = v[i] / norm;
  return out;
}

function dot(a: Float32Array, b: Float32Array): number {
  const len = Math.min(a.length, b.length);
  let sum = 0;
  for (let i = 0; i < len; i++) sum += a[i] * b[i];
  return sum;
}

/**
 * Computes semantic taste scores [-1, 1] for vectorized articles.
 * Builds taste centroids from read history, article votes, and category votes.
 */
export function computeArticleTasteScores(): Record<number, number> {
  const scores: Record<number, number> = {};
  try {
    const rawPrefs = getSetting<unknown>("feedPreferences", {});
    const parsedPrefs = FeedPreferencesTasteSchema.safeParse(rawPrefs);
    const prefs = parsedPrefs.success
      ? parsedPrefs.data
      : { articleVotes: {}, tokenWeights: {}, tagTemperatures: {} };
    const articleVotes = prefs.articleVotes;
    const tokenWeights: Record<string, number> =
      prefs.tokenWeights || prefs.tagTemperatures || {};

    const rows = db
      .prepare(
        `SELECT c.id, c.is_read, ce.embedding
         FROM content c
         INNER JOIN content_embeddings ce ON ce.content_id = c.id`
      )
      .all() as Array<{ id: number; is_read: number; embedding: Buffer }>;

    if (rows.length === 0) return scores;

    const vecMap = new Map<number, Float32Array>();
    let dim = 0;
    for (const r of rows) {
      const vec = normalizeVec(bufferToFloat32Array(r.embedding));
      if (vec.length > 0) {
        vecMap.set(r.id, vec);
        if (dim === 0) dim = vec.length;
      }
    }
    if (dim === 0) return scores;

    const posSum = new Float32Array(dim);
    const negSum = new Float32Array(dim);
    let posWeight = 0;
    let negWeight = 0;

    // 1. Implicit read signal (+0.3) & explicit article votes (+/-1.0)
    for (const r of rows) {
      const vec = vecMap.get(r.id);
      if (!vec) continue;
      const vote = articleVotes[String(r.id)];
      if (vote === "up") {
        for (let i = 0; i < dim; i++) posSum[i] += vec[i] * 1.0;
        posWeight += 1.0;
      } else if (vote === "down") {
        for (let i = 0; i < dim; i++) negSum[i] += vec[i] * 1.0;
        negWeight += 1.0;
      } else if (r.is_read) {
        for (let i = 0; i < dim; i++) posSum[i] += vec[i] * 0.3;
        posWeight += 0.3;
      }
    }

    // 2. Explicit category votes from classifier_snapshot centroids
    try {
      const snap = db
        .prepare("SELECT tree_json, centroids_json FROM classifier_snapshot WHERE id = 1")
        .get() as { tree_json: string; centroids_json: string } | undefined;
      if (snap) {
        const parsedTree = ClassifierTreeSchema.safeParse(JSON.parse(snap.tree_json));
        const parsedCentroids = CentroidsMapSchema.safeParse(
          JSON.parse(snap.centroids_json || "{}")
        );
        const tree = parsedTree.success ? parsedTree.data : [];
        const centroids = parsedCentroids.success ? parsedCentroids.data : {};

        const visit = (nodes: ClassifierTreeNode[]) => {
          for (const n of nodes) {
            const key = n.label.trim().toLowerCase();
            const w = tokenWeights[key] ?? 0;
            const rawC = centroids[n.id];
            if (w !== 0 && Array.isArray(rawC) && rawC.length === dim) {
              const cVec = normalizeVec(Float32Array.from(rawC));
              const mag = Math.min(1.5, Math.abs(w) * 0.5);
              if (w > 0) {
                for (let i = 0; i < dim; i++) posSum[i] += cVec[i] * mag;
                posWeight += mag;
              } else {
                for (let i = 0; i < dim; i++) negSum[i] += cVec[i] * mag;
                negWeight += mag;
              }
            }
            if (Array.isArray(n.children)) visit(n.children);
          }
        };
        visit(tree);
      }
    } catch {
      // Classifier snapshot table may not exist yet
    }

    if (posWeight === 0 && negWeight === 0) {
      return scores;
    }

    const posCentroid = posWeight > 0 ? normalizeVec(posSum) : null;
    const negCentroid = negWeight > 0 ? normalizeVec(negSum) : null;

    for (const [id, vec] of vecMap.entries()) {
      const posSim = posCentroid ? Math.max(0, dot(vec, posCentroid)) : 0;
      const negSim = negCentroid ? Math.max(0, dot(vec, negCentroid)) : 0;
      const raw = Math.max(-1, Math.min(1, posSim - negSim));
      scores[id] = Number(raw.toFixed(4));
    }
  } catch {
    // Ignore DB errors in isolated tests
  }
  return scores;
}
