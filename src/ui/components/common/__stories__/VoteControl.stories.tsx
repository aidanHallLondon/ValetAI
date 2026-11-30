import type { Meta, StoryObj } from "@storybook/react";
import React, { useState } from "react";
import { VoteControl } from "../VoteControl";
import { ComponentAnatomy } from "./AnatomyCard";

const meta: Meta<typeof VoteControl> = {
  title: "Combined Components/VoteControl",
  component: VoteControl,
  tags: ["autodocs"],
  parameters: {
    docs: {
      description: {
        component:
          "Dual-state voting control. Includes upvote and downvote buttons for concept temperature and vector steering.",
      },
    },
  },
};

export default meta;
type Story = StoryObj<typeof VoteControl>;

export const Anatomy: Story = {
  render: () => (
    <ComponentAnatomy
      level="Combined Component"
      componentName="VoteControl"
      description="Interactive circular upvote and downvote pair providing tactile feedback for algorithmic affinity training."
      tokens={["--color-status-success", "--color-status-danger", "--color-foreground-inverse"]}
    >
      <VoteControl onVote={() => {}} vote="hot" />
    </ComponentAnatomy>
  ),
};

export const Interactive: Story = {
  render: () => {
    const [vote, setVote] = useState<"hot" | "not" | null>(null);
    return (
      <div style={{ display: "flex", alignItems: "center", gap: "1rem" }}>
        <VoteControl
          vote={vote}
          onVote={(dir) => setVote((prev) => (prev === dir ? null : dir))}
        />
        <span style={{ fontSize: "0.85rem", color: "var(--color-foreground-secondary)" }}>
          Current status: <strong>{vote || "neutral"}</strong>
        </span>
      </div>
    );
  },
};

export const Upvoted: Story = {
  args: {
    vote: "hot",
    onVote: () => {},
  },
};

export const Downvoted: Story = {
  args: {
    vote: "not",
    onVote: () => {},
  },
};

export const WithCenterSlot: Story = {
  render: () => {
    const [weight, setWeight] = useState(2);
    const [isRead, setIsRead] = useState(false);

    return (
      <div style={{ display: "flex", gap: "2rem", alignItems: "center", flexWrap: "wrap" }}>
        <VoteControl
          className="source-vote-group"
          vote={weight > 0 ? "up" : weight < 0 ? "down" : null}
          onVote={(dir) => setWeight((w) => w + (dir === "hot" ? 1 : -1))}
          centerSlot={
            <span className={`source-weight-badge ${weight > 0 ? "weight-positive" : weight < 0 ? "weight-negative" : "weight-neutral"}`}>
              {weight > 0 ? `+${weight}` : weight}
            </span>
          }
        />
        <VoteControl
          vote={isRead ? "up" : null}
          onVote={() => {}}
          centerSlot={
            <button
              type="button"
              className={`vote-btn-read ${isRead ? "is-active" : ""}`}
              onClick={() => setIsRead((r) => !r)}
            >
              {isRead ? "✓ Read" : "Read"}
            </button>
          }
        />
      </div>
    );
  },
};

