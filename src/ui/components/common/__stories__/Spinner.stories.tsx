import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { Spinner } from "../Spinner";

const meta: Meta<typeof Spinner> = {
  title: "Primitives/Spinner",
  component: Spinner,
  tags: ["autodocs"],
  parameters: {
    docs: {
      description: {
        component:
          "Accessible loading spinner primitive styled strictly with Valet semantic design tokens.",
      },
    },
  },
  argTypes: {
    size: {
      control: "select",
      options: ["sm", "md", "lg"],
    },
    variant: {
      control: "select",
      options: ["accent", "muted", "inverse"],
    },
    label: { control: "text" },
  },
};

export default meta;
type Story = StoryObj<typeof Spinner>;

export const Default: Story = {
  args: {
    size: "md",
    variant: "accent",
    label: "Loading",
  },
};

export const Sizes: Story = {
  render: () => (
    <div style={{ display: "flex", alignItems: "center", gap: "var(--primitive-space-4)" }}>
      <Spinner size="sm" label="Small spinner" />
      <Spinner size="md" label="Medium spinner" />
      <Spinner size="lg" label="Large spinner" />
    </div>
  ),
};

export const Variants: Story = {
  render: () => (
    <div style={{ display: "flex", alignItems: "center", gap: "var(--primitive-space-4)" }}>
      <Spinner variant="accent" label="Accent spinner" />
      <Spinner variant="muted" label="Muted spinner" />
      <div
        style={{
          padding: "var(--primitive-space-2)",
          borderRadius: "var(--primitive-radius-md)",
          background: "var(--color-accent-default)",
          display: "inline-flex",
        }}
      >
        <Spinner variant="inverse" label="Inverse spinner" />
      </div>
    </div>
  ),
};
