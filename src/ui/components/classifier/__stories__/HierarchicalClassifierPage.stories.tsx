import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { HierarchicalClassifierPage } from "../HierarchicalClassifierPage";
import type { ClassifierPublicState } from "../../../../agent/hierarchical_classifier";
import type { HydratedContentRecord } from "../../../../db/schema";

const meta: Meta<typeof HierarchicalClassifierPage> = {
  title: "Layouts/HierarchicalClassifierPage",
  component: HierarchicalClassifierPage,
  tags: ["autodocs"],
  parameters: {
    layout: "fullscreen",
  },
};

export default meta;

const SAMPLE_ITEMS: HydratedContentRecord[] = [
  {
    id: 1,
    source_id: 1,
    source_name: "Hacker News",
    source_type: "rss",
    source_url: "https://news.ycombinator.com",
    canonical_url: "https://example.com/local-llm-agents",
    raw_text: "Running multi-agent workflows locally on unified memory hardware.",
    status: "completed",
    is_read: false,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    published_at: new Date().toISOString(),
    analysis_json: null,
    error_message: null,
    analysis: {
      title: "Local Multi-Agent Workflows on Unified Memory",
      summary: "Benchmarking quantized 14B models for local agent orchestration.",
      category: "technology",
      sentiment: "positive",
      keyEntities: ["Unified Memory", "Local LLM", "Agents"],
      actionItems: [],
      relevanceScore: 92,
    },
  },
];

const SAMPLE_STATE: ClassifierPublicState = {
  status: "completed",
  stage: "done",
  progress: { current: 1, total: 1, message: "Completed in 1.4s" },
  startedAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
  elapsedMs: 1400,
  error: null,
  params: {
    maxDepth: 3,
    branchFactor: 8,
    minClusterSize: 8,
    softAssignment: true,
    softThreshold: 0.36,
    maxPathsPerArticle: 3,
    labelingMode: "llm",
    includeOnlyCompleted: true,
    enableSourceTagging: true,
  },
  logs: [
    { ts: new Date().toISOString(), level: "info", message: "Loaded 1 normalized vector." },
    { ts: new Date().toISOString(), level: "info", message: 'LLM labeled n-1 -> "AI & Local Inference"' },
  ],
  tree: [
    {
      id: "n-1",
      parentId: null,
      depth: 1,
      label: "AI & Local Inference",
      description: "On-device LLMs, quantized models, and agentic pipelines.",
      labelingSource: "llm",
      medoidTitles: ["Local Multi-Agent Workflows on Unified Memory"],
      topEntities: ["Local LLM", "Unified Memory", "Agents"],
      directArticleIds: [1],
      softArticleIds: [1],
      subtreeUniqueArticleCount: 1,
      subtreeAssignmentCount: 1,
      children: [],
    },
  ],
  uncategorizedIds: [],
  assignments: {
    1: [
      {
        nodeId: "n-1",
        pathLabels: ["AI & Local Inference"],
        score: 0.84,
        isPrimary: true,
      },
    ],
  },
  articleMeta: {},
  sourceProfiles: {},
  stats: {
    totalArticles: 1,
    totalVectors: 1,
    totalNodes: 1,
    labeledNodes: 1,
    uncategorizedCount: 0,
    multiPathCount: 0,
    avgPathsPerArticle: 1,
  },
};

export const Default: StoryObj<typeof HierarchicalClassifierPage> = {
  render: () => (
    <HierarchicalClassifierPage
      items={SAMPLE_ITEMS}
      initialState={SAMPLE_STATE}
      onSelectItem={(item) => alert(`Selected article #${item.id}`)}
    />
  ),
};
