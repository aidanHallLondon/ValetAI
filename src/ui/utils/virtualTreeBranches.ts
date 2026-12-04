import type { ClassifierNode } from "../../agent/hierarchical_classifier";
import type { HydratedContentRecord } from "../../db/schema";
import {
  canonicalizeTokenKey,
  type PreferencesV2,
  type RuleKind,
} from "../../utils/preferences";
import { filterCleanEntities } from "../../utils/ranking";

export const SOURCES_BRANCH_ID = "__sources_root__";
export const ENTITIES_BRANCH_ID = "__entities_root__";

function collectTreeLabelSet(nodes: ClassifierNode[], out: Set<string>): void {
  for (const node of nodes) {
    out.add(canonicalizeTokenKey(node.label));
    if (node.children?.length) {
      collectTreeLabelSet(node.children, out);
    }
  }
}

/**
 * Infers rule kind for a tree node ID (source, entity, or topic).
 */
export function getRuleKindForTreeNode(nodeId: string): RuleKind {
  if (nodeId === SOURCES_BRANCH_ID || nodeId.startsWith("__source__:")) {
    return "source";
  }
  if (nodeId === ENTITIES_BRANCH_ID || nodeId.startsWith("__entity__:")) {
    return "entity";
  }
  return "topic";
}

/**
 * Returns true if a node ID belongs to a deterministic virtual branch (Sources or Entities).
 */
export function isVirtualTreeNodeId(nodeId: string): boolean {
  return (
    nodeId === SOURCES_BRANCH_ID ||
    nodeId === ENTITIES_BRANCH_ID ||
    nodeId.startsWith("__source__:") ||
    nodeId.startsWith("__entity__:")
  );
}

/**
 * Builds deterministic Sources and Entities & Other Tags branches alongside the topic tree.
 */
export function buildVirtualTreeBranches(
  items: HydratedContentRecord[],
  topicTree: ClassifierNode[],
  preferences?: PreferencesV2
): ClassifierNode[] {
  const existingTopicLabels = new Set<string>();
  collectTreeLabelSet(topicTree, existingTopicLabels);

  const sourceBuckets = new Map<string, { label: string; ids: number[] }>();
  const entityBuckets = new Map<string, { label: string; ids: number[] }>();

  for (const item of items) {
    if (item.source_name && item.source_name.trim()) {
      const sLabel = item.source_name.trim();
      const sKey = canonicalizeTokenKey(sLabel);
      const bucket = sourceBuckets.get(sKey) ?? { label: sLabel, ids: [] };
      bucket.ids.push(item.id);
      sourceBuckets.set(sKey, bucket);
    }

    for (const ent of filterCleanEntities(item.analysis?.keyEntities, item.source_name)) {
      const eKey = canonicalizeTokenKey(ent);
      if (!eKey || existingTopicLabels.has(eKey)) continue;
      const bucket = entityBuckets.get(eKey) ?? { label: ent, ids: [] };
      if (!bucket.ids.includes(item.id)) {
        bucket.ids.push(item.id);
      }
      entityBuckets.set(eKey, bucket);
    }
  }

  // Include any custom My Algorithm entity/topic rules not already in the main topic tree
  const ruledKeys = new Set<string>();
  if (preferences?.rules) {
    for (const rule of Object.values(preferences.rules)) {
      if (rule.kind === "source") continue;
      const canon = canonicalizeTokenKey(rule.label);
      if (!canon || existingTopicLabels.has(canon) || sourceBuckets.has(canon)) continue;
      ruledKeys.add(canon);
      if (!entityBuckets.has(canon)) {
        entityBuckets.set(canon, { label: rule.label, ids: [] });
      }
    }
  }

  const sourceChildren: ClassifierNode[] = Array.from(sourceBuckets.entries())
    .sort((a, b) => {
      if (a[0] === "suggested subscriptions" && b[0] !== "suggested subscriptions") return -1;
      if (b[0] === "suggested subscriptions" && a[0] !== "suggested subscriptions") return 1;
      return b[1].ids.length - a[1].ids.length || a[1].label.localeCompare(b[1].label);
    })
    .map(([key, bucket]) => ({
      id: `__source__:${key}`,
      parentId: SOURCES_BRANCH_ID,
      depth: 2,
      label: bucket.label,
      description: `Articles from ${bucket.label}`,
      labelingSource: "entity",
      medoidTitles: [],
      topEntities: [],
      directArticleIds: bucket.ids,
      softArticleIds: [],
      subtreeUniqueArticleCount: bucket.ids.length,
      subtreeAssignmentCount: bucket.ids.length,
      children: [],
    }));

  const allSourceArticleIds = Array.from(
    new Set(sourceChildren.flatMap((c) => c.directArticleIds))
  );

  const sourcesBranch: ClassifierNode = {
    id: SOURCES_BRANCH_ID,
    parentId: null,
    depth: 1,
    label: "Subscriptions",
    description: "Articles grouped deterministically by feed source.",
    labelingSource: "entity",
    medoidTitles: [],
    topEntities: [],
    directArticleIds: allSourceArticleIds,
    softArticleIds: [],
    subtreeUniqueArticleCount: allSourceArticleIds.length,
    subtreeAssignmentCount: allSourceArticleIds.length,
    children: sourceChildren,
  };

  const entityEntries = Array.from(entityBuckets.entries())
    .filter(([key, bucket]) => bucket.ids.length > 0 || ruledKeys.has(key))
    .sort((a, b) => {
      const aRuled = ruledKeys.has(a[0]) ? 1 : 0;
      const bRuled = ruledKeys.has(b[0]) ? 1 : 0;
      if (bRuled !== aRuled) return bRuled - aRuled;
      return b[1].ids.length - a[1].ids.length || a[1].label.localeCompare(b[1].label);
    })
    .slice(0, 60);

  const entityChildren: ClassifierNode[] = entityEntries.map(([key, bucket]) => ({
    id: `__entity__:${key}`,
    parentId: ENTITIES_BRANCH_ID,
    depth: 2,
    label: bucket.label,
    description: `Articles mentioning ${bucket.label}`,
    labelingSource: "entity",
    medoidTitles: [],
    topEntities: [],
    directArticleIds: bucket.ids,
    softArticleIds: [],
    subtreeUniqueArticleCount: bucket.ids.length,
    subtreeAssignmentCount: bucket.ids.length,
    children: [],
  }));

  const allEntityArticleIds = Array.from(
    new Set(entityChildren.flatMap((c) => c.directArticleIds))
  );

  const entitiesBranch: ClassifierNode = {
    id: ENTITIES_BRANCH_ID,
    parentId: null,
    depth: 1,
    label: "Tagged",
    description: "Named entities and custom tags outside the main topic tree.",
    labelingSource: "entity",
    medoidTitles: [],
    topEntities: [],
    directArticleIds: allEntityArticleIds,
    softArticleIds: [],
    subtreeUniqueArticleCount: allEntityArticleIds.length,
    subtreeAssignmentCount: allEntityArticleIds.length,
    children: entityChildren,
  };

  const branches: ClassifierNode[] = [];
  if (sourceChildren.length > 0) branches.push(sourcesBranch);
  if (entityChildren.length > 0) branches.push(entitiesBranch);
  return branches;
}
