import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { RuleTagChip } from "../RuleTagChip";
import { ComponentAnatomy } from "../../common/__stories__/AnatomyCard";
import type { ContentRule } from "../../../../utils/preferences";

const meta: Meta<typeof RuleTagChip> = {
  title: "Complex Components/RuleTagChip",
  component: RuleTagChip,
  tags: ["autodocs"],
};

export default meta;
type Story = StoryObj<typeof RuleTagChip>;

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
        componentName="RuleTagChip"
        description="Compact draggable rule tag with ghost state, insertion bar, rich hover tooltip, and click action menu."
        primitives={["Button", "Select"]}
        combined={[]}
        tokens={["--surface-card", "--border-subtle", "--color-status-success-bg", "--color-status-warning-bg", "--color-status-danger-bg"]}
      />
    </div>
  ),
};

export const States: Story = {
  render: () => (
    <div style={{ padding: "2.5rem 1.5rem", display: "flex", gap: "0.65rem", flexWrap: "wrap" }}>
      <RuleTagChip
        rule={SAMPLE_RULE}
        rankInZone={0}
        totalInZone={3}
        impactCount={12}
        isOpen={true}
        onChangeAction={() => {}}
        onRemove={() => {}}
        onShowInFeed={() => {}}
      />
      <RuleTagChip
        rule={{ ...SAMPLE_RULE, key: "topic:politics", label: "Politics", action: "less" }}
        rankInZone={0}
        totalInZone={2}
        impactCount={4}
        insertSide="before"
        onChangeAction={() => {}}
        onRemove={() => {}}
      />
      <RuleTagChip
        rule={{
          ...SAMPLE_RULE,
          key: "topic:celebrity",
          label: "Celebrity",
          action: "block",
          expiresAt: new Date(Date.now() + 7 * 86400_000).toISOString(),
        }}
        rankInZone={0}
        totalInZone={1}
        impactCount={0}
        onChangeAction={() => {}}
        onRemove={() => {}}
      />
    </div>
  ),
};
