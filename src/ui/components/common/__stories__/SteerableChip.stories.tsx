import type { Meta, StoryObj } from "@storybook/react";
import React, { useState } from "react";
import { SteerableChip } from "../SteerableChip";
import { ComponentAnatomy } from "./AnatomyCard";

const meta: Meta<typeof SteerableChip> = {
  title: "Combined Components/SteerableChip",
  component: SteerableChip,
  tags: ["autodocs"],
  parameters: {
    docs: {
      description: {
        component:
          "Active filter chip displaying current steering weight with inline downvote, upvote, and remove buttons.",
      },
    },
  },
};

export default meta;
type Story = StoryObj<typeof SteerableChip>;

export const Interactive: Story = {
  render: () => {
    const [weight, setWeight] = useState(2);
    const [visible, setVisible] = useState(true);

    if (!visible) {
      return (
        <button
          type="button"
          className="filter-pill-btn pill-secondary"
          onClick={() => setVisible(true)}
        >
          Restore Chip
        </button>
      );
    }

    return (
      <div style={{ padding: "1rem", display: "flex", gap: "0.75rem", flexWrap: "wrap" }}>
        <SteerableChip
          prefix="Entity:"
          label="Anthropic"
          weight={weight}
          showWeightIcon
          onDownvote={() => setWeight((w) => Math.max(-3, w - 1))}
          onUpvote={() => setWeight((w) => Math.min(3, w + 1))}
          onRemove={() => setVisible(false)}
        />
        <SteerableChip
          prefix="Token Set:"
          label="Rust + LLVM"
          weight={-1}
          isTokenSet
          showWeightIcon
          onDownvote={() => {}}
          onUpvote={() => {}}
          onRemove={() => {}}
        />
      </div>
    );
  },
};

export const Anatomy: Story = {
  render: () => (
    <ComponentAnatomy
      level="Combined Component"
      componentName="SteerableChip"
      description="Filter pill combining label prefix, steering weight badge, inline thumb steppers, and chip removal."
      primitives={["VoteIcons"]}
      tokens={["--color-accent-default", "--color-status-warning", "--border-subtle"]}
    />
  ),
};
