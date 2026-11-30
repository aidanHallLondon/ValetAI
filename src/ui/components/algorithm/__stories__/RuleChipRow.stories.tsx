import type { Meta, StoryObj } from "@storybook/react";
import React, { useState } from "react";
import { RuleChipRow } from "../RuleChipRow";
import { ComponentAnatomy } from "../../common/__stories__/AnatomyCard";
import type { ContentRule } from "../../../../utils/preferences";

const meta: Meta<typeof RuleChipRow> = {
  title: "Complex Components/RuleChipRow",
  component: RuleChipRow,
  tags: ["autodocs"],
};

export default meta;
type Story = StoryObj<typeof RuleChipRow>;

const SAMPLE_RULE: ContentRule = {
  key: "topic:ai",
  kind: "topic",
  label: "AI",
  action: "more",
  rank: 0,
  createdAt: "2026-11-30T10:00:00.000Z",
  updatedAt: "2026-11-30T10:00:00.000Z",
};

export const Anatomy: Story = {
  render: () => (
    <div style={{ padding: "1.5rem", maxWidth: "680px" }}>
      <ComponentAnatomy
        level="Complex Component"
        componentName="RuleChipRow"
        description="Draggable More, Less, or Block rule row with relative priority controls, mute duration selector, and feed impact count."
        primitives={["Button", "Select"]}
        combined={["Badge"]}
        tokens={["--surface-subtle", "--border-subtle", "--color-status-success-bg", "--color-status-danger-bg"]}
      />
    </div>
  ),
};

export const Interactive: Story = {
  render: () => {
    const [rule, setRule] = useState<ContentRule>(SAMPLE_RULE);
    return (
      <div style={{ padding: "1.5rem", maxWidth: "740px" }}>
        <RuleChipRow
          rule={rule}
          isFirstInPriority={true}
          isLastInPriority={false}
          impactCount={14}
          onChangeAction={(action, duration) =>
            setRule((prev) => ({
              ...prev,
              action,
              expiresAt:
                action === "block" && duration === "7d"
                  ? new Date(Date.now() + 7 * 86400_000).toISOString()
                  : undefined,
            }))
          }
          onMove={() => {}}
          onRemove={() => {}}
          onShowInFeed={() => {}}
        />
      </div>
    );
  },
};
