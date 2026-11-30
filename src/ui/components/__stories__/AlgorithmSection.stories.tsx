import type { Meta, StoryObj } from "@storybook/react";
import React, { useState } from "react";
import { AlgorithmSection } from "../AlgorithmSection";
import { MOCK_ITEMS } from "../common/__stories__/mockData";
import type { SourceRecord } from "../../../db/schema";
import { ComponentAnatomy } from "../common/__stories__/AnatomyCard";
import {
  DEFAULT_PREFERENCES,
  type AlgorithmPreferences,
} from "../../utils/algorithm";

const meta: Meta<typeof AlgorithmSection> = {
  title: "Layouts/AlgorithmSection",
  component: AlgorithmSection,
  tags: ["autodocs"],
  parameters: {
    layout: "fullscreen",
    docs: {
      description: {
        component:
          "Ranking controls view for tuning concept weights, compound rules, and muted topics.",
      },
    },
  },
};

export default meta;
type Story = StoryObj<typeof AlgorithmSection>;

const SAMPLE_SOURCES: SourceRecord[] = [
  {
    id: 1,
    name: "MIT Technology Review",
    url: "https://www.technologyreview.com/feed/",
    type: "rss",
    enabled: true,
    description: "Emerging technology and computing research.",
    site_url: "https://www.technologyreview.com",
    last_fetch_count: 12,
    last_fetched_at: new Date(Date.now() - 3600000).toISOString(),
    created_at: new Date(Date.now() - 86400000 * 10).toISOString(),
  },
  {
    id: 2,
    name: "BBC News",
    url: "https://feeds.bbci.co.uk/news/rss.xml",
    type: "rss",
    enabled: true,
    description: "Global news headlines.",
    site_url: "https://www.bbc.co.uk/news",
    last_fetch_count: 24,
    last_fetched_at: new Date(Date.now() - 1800000).toISOString(),
    created_at: new Date(Date.now() - 86400000 * 10).toISOString(),
  },
];

const SAMPLE_PREFS: AlgorithmPreferences = {
  ...DEFAULT_PREFERENCES,
  tokenWeights: {
    ai: 2,
    "artificial intelligence": 2,
    semiconductors: 1,
    sport: -3,
  },
  tagTemperatures: {
    ai: 2,
    "artificial intelligence": 2,
    semiconductors: 1,
    sport: -3,
  },
  tokenMuted: {
    sport: true,
  },
  tagMuted: {
    sport: true,
  },
  tokenSetWeights: {
    "ai+semiconductors": 2,
  },
  comboTemperatures: {
    "ai+semiconductors": 2,
  },
};

export const Anatomy: Story = {
  render: () => {
    const [preferences, setPreferences] = useState<AlgorithmPreferences>(SAMPLE_PREFS);

    return (
      <div style={{ padding: "1.5rem", background: "var(--surface-background)" }}>
        <ComponentAnatomy
          level="Layout"
          componentName="AlgorithmSection"
          description="Tuning console for personal concept weights, muted topics, and compound ranking rules."
          complex={["ConceptVoteRow", "CompoundRuleItem"]}
          primitives={["VoteIcons"]}
          tokens={["--surface-card", "--color-accent-default", "--border-subtle"]}
        >
          <AlgorithmSection
            items={MOCK_ITEMS}
            sources={SAMPLE_SOURCES}
            preferences={preferences}
            onUpdatePreferences={setPreferences}
          />
        </ComponentAnatomy>
      </div>
    );
  },
};

export const Default: Story = {
  render: () => {
    const [preferences, setPreferences] = useState<AlgorithmPreferences>(SAMPLE_PREFS);

    return (
      <div style={{ padding: "1.5rem", background: "var(--surface-background)" }}>
        <AlgorithmSection
          items={MOCK_ITEMS}
          sources={SAMPLE_SOURCES}
          preferences={preferences}
          onUpdatePreferences={setPreferences}
        />
      </div>
    );
  },
};
