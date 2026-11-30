import type { Meta, StoryObj } from "@storybook/react";
import React, { useState } from "react";
import { SegmentedRadioGroup } from "../SegmentedRadioGroup";
import { ComponentAnatomy } from "./AnatomyCard";
import { PageCheckIcon, RawSparkleIcon, StarIcon } from "../VoteIcons";
import type { FeedViewFilterMode } from "../../../utils/uiStorage";

const meta: Meta<typeof SegmentedRadioGroup> = {
  title: "Combined Components/SegmentedRadioGroup",
  component: SegmentedRadioGroup,
  tags: ["autodocs"],
  parameters: {
    docs: {
      description: {
        component:
          "Native segmented radio group supporting text labels and icon-only segments with roving arrow-key navigation.",
      },
    },
  },
};

export default meta;
type Story = StoryObj<typeof SegmentedRadioGroup>;

export const FeedFilterSegments: Story = {
  render: () => {
    const [mode, setMode] = useState<FeedViewFilterMode>("all");

    return (
      <div
        style={{
          padding: "1.5rem",
          display: "flex",
          gap: "1rem",
          alignItems: "center",
          background: "var(--surface-background)",
        }}
      >
        <SegmentedRadioGroup
          legend="Feed visibility filter"
          value={mode}
          onChange={setMode}
          options={[
            { value: "all", label: "All", showLabel: true, title: "All unread articles" },
            {
              value: "favourites",
              label: "Favourites",
              showLabel: false,
              icon: <StarIcon />,
              title: "Favourites (12)",
              ariaLabel: "Favourites (12)",
            },
            {
              value: "read",
              label: "Read",
              showLabel: false,
              icon: <PageCheckIcon />,
              title: "Read (24)",
              ariaLabel: "Read (24)",
            },
            {
              value: "raw",
              label: "Raw",
              showLabel: false,
              icon: <RawSparkleIcon />,
              title: "New / Raw (6)",
              ariaLabel: "New / Raw (6)",
            },
          ]}
        />
        <span style={{ fontSize: "0.85rem", color: "var(--color-foreground-secondary)" }}>
          Active: <strong>{mode}</strong>
        </span>
      </div>
    );
  },
};

export const Anatomy: Story = {
  render: () => (
    <ComponentAnatomy
      level="Combined Component"
      componentName="SegmentedRadioGroup"
      description="Native radio fieldset with visually hidden legend, text or icon-only labels, and :checked styling."
      primitives={["VoteIcons"]}
      tokens={[
        "--surface-elevated",
        "--surface-card",
        "--border-subtle",
        "--color-accent-default",
        "--color-foreground-primary",
      ]}
    />
  ),
};
