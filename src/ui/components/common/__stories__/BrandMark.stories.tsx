import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { BrandMark } from "../BrandMark";
import { ComponentAnatomy } from "./AnatomyCard";

const meta: Meta<typeof BrandMark> = {
  title: "Primitives/BrandMark",
  component: BrandMark,
  tags: ["autodocs"],
  parameters: {
    docs: {
      description: {
        component:
          "Canonical Valet V brand mark used in the application header and built-in system source badges.",
      },
    },
  },
  argTypes: {
    size: {
      control: "select",
      options: ["xs", "sm", "md", "lg"],
    },
  },
};

export default meta;
type Story = StoryObj<typeof BrandMark>;

export const Default: Story = {
  args: {
    size: "lg",
  },
};

export const Sizes: Story = {
  render: () => (
    <div style={{ display: "flex", gap: "1.5rem", alignItems: "center", padding: "1rem" }}>
      {(["xs", "sm", "md", "lg"] as const).map((sz) => (
        <div key={sz} style={{ display: "flex", alignItems: "center", gap: "8px" }}>
          <BrandMark size={sz} />
          <code>{sz}</code>
        </div>
      ))}
    </div>
  ),
};

export const Anatomy: Story = {
  render: () => (
    <ComponentAnatomy
      level="Primitive"
      componentName="BrandMark"
      description="Multi-tone Valet V monogram badge (#046090 tile with crisp white V stroke)."
      tokens={["#046090", "#ffffff"]}
    >
      <div style={{ display: "flex", gap: "1rem", alignItems: "center" }}>
        <BrandMark size="lg" label="Valet" />
        <BrandMark size="xs" label="Valet System Source" />
      </div>
    </ComponentAnatomy>
  ),
};
