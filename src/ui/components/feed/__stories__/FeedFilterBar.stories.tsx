import type { Meta, StoryObj } from "@storybook/react";
import React, { useState } from "react";
import { FeedFilterBar, DynamicFilterTag } from "../FeedFilterBar";
import { ComponentAnatomy } from "../../common/__stories__/AnatomyCard";
import { DEFAULT_ALGORITHM_PREFERENCES } from "../../../utils/algorithm";
import type { TagPreferencesState } from "../../../utils/algorithm";
import type { FeedViewFilterMode } from "../../../utils/uiStorage";

const meta: Meta<typeof FeedFilterBar> = {
  title: "Complex Components/FeedFilterBar",
  component: FeedFilterBar,
  tags: ["autodocs"],
  parameters: {
    docs: {
      description: {
        component:
          "Filter toolbar for the article stream. Features a segmented radio group for All, Favourites, Read, and Raw views, steerable entity chips, and keyword search.",
      },
    },
  },
};

export default meta;
type Story = StoryObj<typeof FeedFilterBar>;

export const DefaultToolbar: Story = {
  render: () => {
    const [viewFilter, setViewFilter] = useState<FeedViewFilterMode>("all");
    const [searchQuery, setSearchQuery] = useState<string>("");
    const [tags, setTags] = useState<DynamicFilterTag[]>([
      { id: "1", type: "entity", value: "Anthropic", label: "Anthropic" },
      { id: "2", type: "source", value: "Ars Technica", label: "Ars Technica" },
    ]);

    const preferences: TagPreferencesState = {
      ...DEFAULT_ALGORITHM_PREFERENCES,
      rules: {
        "entity:anthropic": {
          key: "entity:anthropic",
          kind: "entity",
          label: "Anthropic",
          action: "more",
          rank: 0,
          createdAt: "2026-11-30T10:00:00.000Z",
          updatedAt: "2026-11-30T10:00:00.000Z",
        },
      },
    };

    const hasFilters =
      tags.length > 0 || Boolean(searchQuery.trim()) || viewFilter !== "all";

    return (
      <div style={{ padding: "1.5rem", background: "var(--surface-background)" }}>
        <FeedFilterBar
          feedViewFilter={viewFilter}
          onChangeFeedViewFilter={setViewFilter}
          followedCount={12}
          rawCount={42}
          readCount={15}
          dynamicTags={tags}
          preferences={preferences}
          hasAnyFiltersActive={hasFilters}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          onClearAll={() => {
            setTags([]);
            setSearchQuery("");
            setViewFilter("all");
          }}
          onRemoveDynamicTag={(t) => setTags((prev) => prev.filter((x) => x.id !== t.id))}
          onAdjustTagTemperature={() => {}}
          onRecordVectorVote={() => {}}
        />
      </div>
    );
  },
};

export const Anatomy: Story = {
  render: () => (
    <ComponentAnatomy
      level="Complex Component"
      componentName="FeedFilterBar"
      description="Combines view radio segments, steerable entity chips, and keyword search."
      primitives={["VoteIcons"]}
      combined={["SteerableChip", "SegmentedRadioGroup"]}
      tokens={["--surface-card", "--border-subtle", "--color-accent-default", "--color-foreground-primary"]}
    />
  ),
};
