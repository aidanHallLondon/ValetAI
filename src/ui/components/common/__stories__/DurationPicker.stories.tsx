import type { Meta, StoryObj } from "@storybook/react";
import React, { useState } from "react";
import { DurationPicker } from "../DurationPicker";
import { ComponentAnatomy } from "./AnatomyCard";

const meta: Meta<typeof DurationPicker> = {
  title: "Combined Components/DurationPicker",
  component: DurationPicker,
  tags: ["autodocs"],
  parameters: {
    docs: {
      description: {
        component:
          "Smart max-age picker storing integer days and displaying clean days, weeks, months, or years multiples.",
      },
    },
  },
};

export default meta;
type Story = StoryObj<typeof DurationPicker>;

export const Anatomy: Story = {
  render: () => {
    const [days, setDays] = useState(30);
    return (
      <div style={{ maxWidth: 680, padding: "1rem" }}>
        <ComponentAnatomy
          level="Combined Component"
          componentName="DurationPicker"
          description="Mandatory duration control combining stepper controls, smart unit normalization, and preset chips."
          primitives={["Button", "Input", "Select", "Badge"]}
          tokens={[
            "--surface-card",
            "--surface-subtle",
            "--border-subtle",
            "--color-accent-default",
            "--color-foreground-primary",
          ]}
        >
          <DurationPicker
            days={days}
            onChange={setDays}
            label="Max Article Age (Mandatory)"
            helperText="Skips feed items published older than this window."
          />
        </ComponentAnatomy>
      </div>
    );
  },
};

export const Interactive: Story = {
  render: () => {
    const [days, setDays] = useState(30);
    return (
      <div style={{ maxWidth: 640 }}>
        <DurationPicker
          days={days}
          onChange={setDays}
          label="Max Article Age (Mandatory)"
          helperText="Try typing 14 days, 90 days, or 365 days to watch automatic unit normalization."
        />
      </div>
    );
  },
};

export const Presets: Story = {
  render: () => {
    const [days, setDays] = useState(14);
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: "1rem", maxWidth: 640 }}>
        <DurationPicker
          days={days}
          onChange={setDays}
          label="Two-Week Retention Window"
          helperText="Stores exact day counts internally while displaying weeks, months, or years."
        />
      </div>
    );
  },
};
