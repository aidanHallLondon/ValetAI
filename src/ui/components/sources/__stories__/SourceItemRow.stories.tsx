import type { Meta, StoryObj } from "@storybook/react";
import React, { useState } from "react";
import { SourceItemRow } from "../SourceItemRow";
import { ComponentAnatomy } from "../../common/__stories__/AnatomyCard";
import type { SourceRecord, SourceTagEntry } from "../../../../db/schema";

const meta: Meta<typeof SourceItemRow> = {
  title: "Complex Components/SourceItemRow",
  component: SourceItemRow,
  tags: ["autodocs"],
  parameters: {
    docs: {
      description: {
        component:
          "Draggable source row. Displays feed favicon, sticky/auto source tags, two-row action controls, and a right-aligned metadata footer.",
      },
    },
  },
};

export default meta;
type Story = StoryObj<typeof SourceItemRow>;

const mockSource: SourceRecord = {
  id: 1,
  name: "Ars Technica",
  url: "https://feeds.arstechnica.com/arstechnica/index",
  site_url: "https://arstechnica.com",
  type: "rss",
  enabled: true,
  description: "Technology news and analysis",
  tags_json: JSON.stringify([
    { tag: "Technology", origin: "auto" },
    { tag: "Deep Reads", origin: "manual" },
  ] satisfies SourceTagEntry[]),
  last_fetched_at: new Date(Date.now() - 1000 * 60 * 8).toISOString(),
  last_fetch_count: 4,
  last_fetch_latency_ms: 415,
  created_at: new Date().toISOString(),
};

export const HealthySource: Story = {
  render: () => {
    const [weight, setWeight] = useState(2);
    const [enabled, setEnabled] = useState(true);
    const [tags, setTags] = useState<SourceTagEntry[]>([
      { tag: "Technology", origin: "auto" },
      { tag: "Deep Reads", origin: "manual" },
    ]);

    return (
      <div style={{ padding: "1.5rem", maxWidth: "800px" }}>
        <SourceItemRow
          source={{ ...mockSource, enabled, tags_json: JSON.stringify(tags) }}
          items={[]}
          weight={weight}
          onVoteUp={() => setWeight((w) => w + 1)}
          onVoteDown={() => setWeight((w) => w - 1)}
          onRetag={() => {}}
          onAddTag={(_id, tag) =>
            setTags((prev) => [...prev, { tag, origin: "manual" }])
          }
          onRemoveTag={(_id, tag) =>
            setTags((prev) => prev.filter((t) => t.tag !== tag))
          }
          onRefresh={() => {}}
          onToggle={() => setEnabled((e) => !e)}
          onDelete={() => {}}
        />
      </div>
    );
  },
};

export const RetaggingSource: Story = {
  render: () => (
    <div style={{ padding: "1.5rem", maxWidth: "800px" }}>
      <SourceItemRow
        source={{
          ...mockSource,
          id: 3,
          name: "BBC News - Shropshire",
          description: "BBC News - Shropshire",
          tags_json: JSON.stringify([
            { tag: "Shropshire News", origin: "auto", isLocale: true },
          ] satisfies SourceTagEntry[]),
        }}
        items={[]}
        weight={3}
        isRetagging={true}
        onVoteUp={() => {}}
        onVoteDown={() => {}}
        onRetag={() => {}}
        onAddTag={() => {}}
        onRemoveTag={() => {}}
        onRefresh={() => {}}
        onToggle={() => {}}
        onDelete={() => {}}
      />
    </div>
  ),
};

export const PausedSource: Story = {
  render: () => (
    <div style={{ padding: "1.5rem", maxWidth: "800px" }}>
      <SourceItemRow
        source={{
          ...mockSource,
          id: 2,
          name: "BBC News",
          url: "https://feeds.bbci.co.uk/news/rss.xml",
          tags_json: "[]",
          enabled: false,
        }}
        items={[]}
        weight={0}
        onVoteUp={() => {}}
        onVoteDown={() => {}}
        onRetag={() => {}}
        onAddTag={() => {}}
        onRemoveTag={() => {}}
        onRefresh={() => {}}
        onToggle={() => {}}
        onDelete={() => {}}
      />
    </div>
  ),
};

export const Anatomy: Story = {
  render: () => (
    <ComponentAnatomy
      level="Complex Component"
      componentName="SourceItemRow"
      description="Combines drag handle, favicon link, sticky/auto source tags, two-row action tray, and a right-aligned metadata footer."
      primitives={["Badge", "Button", "Spinner"]}
      tokens={["--surface-card", "--surface-subtle", "--border-subtle", "--color-accent-default", "--primitive-radius-md"]}
    />
  ),
};
