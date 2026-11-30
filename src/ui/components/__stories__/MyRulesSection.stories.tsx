import type { Meta, StoryObj } from "@storybook/react";
import React, { useState } from "react";
import { MyRulesSection } from "../MyRulesSection";
import { ComponentAnatomy } from "../common/__stories__/AnatomyCard";
import type { PreferencesV2 } from "../../../utils/preferences";
import type { HydratedContentRecord, SourceRecord } from "../../../db/schema";

const MOCK_ITEMS: HydratedContentRecord[] = [
  {
    id: 1,
    source_id: 1,
    source_name: "Hacker News",
    source_url: "https://news.ycombinator.com/item?id=1",
    raw_text: "Local AI inference breakthroughs on Apple Silicon",
    status: "completed",
    is_read: false,
    analysis_json: null,
    error_message: null,
    created_at: "2026-11-30T10:00:00.000Z",
    updated_at: "2026-11-30T10:00:00.000Z",
    analysis: {
      title: "Local AI inference breakthroughs on Apple Silicon",
      summary: "Faster unified-memory inference.",
      category: "AI",
      sentiment: "positive",
      keyEntities: ["Wrexham", "Apple Silicon"],
      actionItems: [],
      relevanceScore: 88,
    },
  },
];

const MOCK_SOURCES: SourceRecord[] = [
  {
    id: 1,
    name: "Hacker News",
    url: "https://news.ycombinator.com/rss",
    type: "rss",
    enabled: true,
    last_fetched_at: null,
    created_at: "2026-11-30T10:00:00.000Z",
  },
];

const meta: Meta<typeof MyRulesSection> = {
  title: "Layouts/MyRulesSection",
  component: MyRulesSection,
  tags: ["autodocs"],
};

export default meta;
type Story = StoryObj<typeof MyRulesSection>;

const INITIAL_PREFS: PreferencesV2 = {
  version: 2,
  rules: {
    "topic:ai": {
      key: "topic:ai",
      kind: "topic",
      label: "AI",
      action: "more",
      rank: 0,
      createdAt: "2026-11-30T10:00:00.000Z",
      updatedAt: "2026-11-30T10:00:00.000Z",
    },
    "entity:wrexham": {
      key: "entity:wrexham",
      kind: "entity",
      label: "Wrexham",
      action: "more",
      rank: 1,
      createdAt: "2026-11-30T10:00:00.000Z",
      updatedAt: "2026-11-30T10:00:00.000Z",
    },
    "topic:politics": {
      key: "topic:politics",
      kind: "topic",
      label: "Politics",
      action: "less",
      rank: 0,
      createdAt: "2026-11-30T10:00:00.000Z",
      updatedAt: "2026-11-30T10:00:00.000Z",
    },
    "topic:celebrity": {
      key: "topic:celebrity",
      kind: "topic",
      label: "Celebrity",
      action: "block",
      rank: 0,
      expiresAt: new Date(Date.now() + 7 * 86400_000).toISOString(),
      createdAt: "2026-11-30T10:00:00.000Z",
      updatedAt: "2026-11-30T10:00:00.000Z",
    },
  },
  articleVotes: {},
};

export const Anatomy: Story = {
  render: () => (
    <div style={{ padding: "1.5rem", maxWidth: "740px" }}>
      <ComponentAnatomy
        level="Layout"
        componentName="MyRulesSection"
        description="Plain-language feed steering page with More, Less, Block, Mute-for durations, and drag-to-reorder priority."
        primitives={["Button", "Input", "Select"]}
        combined={["Badge"]}
        complex={["RuleChipRow"]}
        tokens={["--surface-card", "--surface-subtle", "--border-subtle"]}
      />
    </div>
  ),
};

export const Interactive: Story = {
  render: () => {
    const [prefs, setPrefs] = useState<PreferencesV2>(INITIAL_PREFS);
    return (
      <div style={{ padding: "1.5rem" }}>
        <MyRulesSection
          items={MOCK_ITEMS}
          sources={MOCK_SOURCES}
          preferences={prefs}
          onUpdatePreferences={setPrefs}
          onNavigateToFeedWithTag={() => {}}
          onOpenSourcesTab={() => {}}
          initialAboutMe={{
            userPreferencesNotes:
              "I live in London and follow Wrexham AFC. Prefer deep engineering analysis over quick summaries.",
            assistantMasterDirective:
              "Prioritize deep engineering analysis and London local context. Preserve Wrexham AFC updates as an exception.",
          }}
        />
      </div>
    );
  },
};
