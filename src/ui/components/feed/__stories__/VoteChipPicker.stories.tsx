import type { Meta, StoryObj } from "@storybook/react";
import React, { useState } from "react";
import { VoteChipPicker } from "../VoteChipPicker";
import { ComponentAnatomy } from "../../common/__stories__/AnatomyCard";
import { DEFAULT_PREFERENCES_V2, removeRule, upsertRule, type PreferencesV2 } from "../../../../utils/preferences";

const meta: Meta<typeof VoteChipPicker> = {
  title: "Complex Components/VoteChipPicker",
  component: VoteChipPicker,
  tags: ["autodocs"],
};

export default meta;
type Story = StoryObj<typeof VoteChipPicker>;

export const Anatomy: Story = {
  render: () => (
    <div style={{ padding: "1.5rem", maxWidth: "680px" }}>
      <ComponentAnatomy
        level="Complex Component"
        componentName="VoteChipPicker"
        description="Floating post-vote chip picker letting users choose which source, topic, or entity drove their upvote or downvote."
        primitives={["Button"]}
        combined={[]}
        tokens={["--surface-card", "--border-strong", "--color-status-success-bg", "--color-status-warning-bg"]}
      />
    </div>
  ),
};

export const UpvotePicker: Story = {
  render: () => {
    const [prefs, setPrefs] = useState<PreferencesV2>(DEFAULT_PREFERENCES_V2);
    return (
      <div style={{ minHeight: "180px", padding: "1.5rem" }}>
        <VoteChipPicker
          articleTitle="Local AI inference breakthroughs on unified memory"
          direction="up"
          tokens={[
            { kind: "source", key: "hacker news", label: "Hacker News" },
            { kind: "topic", key: "ai", label: "AI" },
            { kind: "entity", key: "apple silicon", label: "Apple Silicon" },
          ]}
          preferences={prefs}
          onApplyTokenRule={(tok, action) => {
            setPrefs((curr) =>
              action
                ? upsertRule(curr, { kind: tok.kind, label: tok.label, action, insertAtTop: true })
                : removeRule(curr, `${tok.kind}:${tok.key}`)
            );
          }}
          onUndo={() => {}}
          onDismiss={() => {}}
        />
      </div>
    );
  },
};
