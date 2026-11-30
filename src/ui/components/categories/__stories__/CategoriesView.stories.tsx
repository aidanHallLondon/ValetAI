import type { Meta, StoryObj } from "@storybook/react";
import React, { useState } from "react";
import { CategoriesView } from "../CategoriesView";
import type { ClassifierPublicState } from "../../../../agent/hierarchical_classifier";
import type { HydratedContentRecord } from "../../../../db/schema";
import { DEFAULT_PREFERENCES, type TagPreferencesState } from "../../../utils/algorithm";
import { ComponentAnatomy } from "../../common/__stories__/AnatomyCard";

const meta: Meta<typeof CategoriesView> = {
  title: "Layouts/CategoriesView",
  component: CategoriesView,
  tags: ["autodocs"],
  parameters: {
    layout: "fullscreen",
    docs: {
      description: {
        component:
          "Full-page category tree navigation and recent reading history workspace.",
      },
    },
  },
};

export default meta;

const SAMPLE_ITEMS: HydratedContentRecord[] = [
  {
    id: 1,
    source_id: 1,
    source_name: "Hacker News",
    source_type: "rss",
    source_url: "https://news.ycombinator.com/item?id=1",
    canonical_url: "https://example.com/local-llm",
    raw_text: "Local LLM Orchestration\nBenchmarking quantized models on unified memory.",
    status: "completed",
    is_read: true,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    published_at: new Date().toISOString(),
    analysis_json: null,
    error_message: null,
    analysis: {
      title: "Local LLM Orchestration",
      summary: "Benchmarking quantized 14B models on unified memory hardware.",
      category: "technology",
      sentiment: "positive",
      keyEntities: ["Unified Memory", "Local LLM"],
      actionItems: [],
      relevanceScore: 92,
    },
  },
  {
    id: 2,
    source_id: 2,
    source_name: "Reuters",
    source_type: "rss",
    source_url: "https://reuters.com/article-2",
    canonical_url: "https://reuters.com/article-2",
    raw_text: "Grid Battery Storage Expands\nUtility installations reach new capacity.",
    status: "completed",
    is_read: false,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    published_at: new Date().toISOString(),
    analysis_json: null,
    error_message: null,
    analysis: {
      title: "Grid Battery Storage Expands",
      summary: "Utility storage installations reach record capacity across regional grids.",
      category: "science",
      sentiment: "neutral",
      keyEntities: ["Energy Storage", "Grid"],
      actionItems: [],
      relevanceScore: 81,
    },
  },
];

const SAMPLE_STATE: ClassifierPublicState = {
  status: "completed",
  stage: "done",
  progress: { current: 2, total: 2, message: "Completed in 1.1s" },
  startedAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
  elapsedMs: 1100,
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
  logs: [],
  tree: [
    {
      id: "n-tech",
      parentId: null,
      depth: 1,
      label: "Technology",
      description: "Software, local AI inference, and hardware architecture.",
      labelingSource: "llm",
      medoidTitles: ["Local LLM Orchestration"],
      topEntities: ["Local LLM", "Unified Memory"],
      directArticleIds: [1],
      softArticleIds: [1],
      subtreeUniqueArticleCount: 1,
      subtreeAssignmentCount: 1,
      children: [],
    },
    {
      id: "n-energy",
      parentId: null,
      depth: 1,
      label: "Energy",
      description: "Grid scale storage and power systems.",
      labelingSource: "llm",
      medoidTitles: ["Grid Battery Storage Expands"],
      topEntities: ["Energy Storage", "Grid"],
      directArticleIds: [2],
      softArticleIds: [2],
      subtreeUniqueArticleCount: 1,
      subtreeAssignmentCount: 1,
      children: [],
    },
  ],
  uncategorizedIds: [],
  assignments: {
    1: [{ nodeId: "n-tech", pathLabels: ["Technology"], score: 0.88, isPrimary: true }],
    2: [{ nodeId: "n-energy", pathLabels: ["Energy"], score: 0.82, isPrimary: true }],
  },
  articleMeta: {},
  sourceProfiles: {},
  stats: {
    totalArticles: 2,
    totalVectors: 2,
    totalNodes: 2,
    labeledNodes: 2,
    uncategorizedCount: 0,
    multiPathCount: 0,
    avgPathsPerArticle: 1,
  },
};

export const Anatomy: StoryObj<typeof CategoriesView> = {
  render: () => (
    <div style={{ maxWidth: 720, padding: "1rem" }}>
      <ComponentAnatomy
        level="Layout"
        componentName="CategoriesView"
        description="Full-screen category browser pairing a draggable tree drawer with the filtered feed."
        primitives={["Input", "Button"]}
        complex={["FeedFilterBar", "FeedCard"]}
        layouts={["FeedView"]}
        tokens={["--surface-card", "--border-subtle", "--color-accent-default"]}
      />
    </div>
  ),
};

export const Default: StoryObj<typeof CategoriesView> = {
  render: () => {
    const [prefs, setPrefs] = useState<TagPreferencesState>(DEFAULT_PREFERENCES);
    return (
      <CategoriesView
        items={SAMPLE_ITEMS}
        preferences={prefs}
        initialState={SAMPLE_STATE}
        defaultDrawerOpen={true}
        onUpdatePreferences={setPrefs}
        onSelectItem={() => {}}
        activeMode="all"
        onChangeMode={() => {}}
        onOpenSettings={() => {}}
      />
    );
  },
};

export const EmptyTree: StoryObj<typeof CategoriesView> = {
  render: () => {
    const [prefs, setPrefs] = useState<TagPreferencesState>(DEFAULT_PREFERENCES);
    return (
      <CategoriesView
        items={SAMPLE_ITEMS}
        preferences={prefs}
        initialState={{ ...SAMPLE_STATE, status: "idle", tree: [], assignments: {} }}
        defaultDrawerOpen={true}
        onUpdatePreferences={setPrefs}
        onSelectItem={() => {}}
        activeMode="all"
        onChangeMode={() => {}}
        onOpenSettings={() => {}}
      />
    );
  },
};
