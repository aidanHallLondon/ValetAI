import type { Meta, StoryObj } from "@storybook/react";
import React, { useState } from "react";
import { TriStateFilterMenu } from "../TriStateFilterMenu";
import { ComponentAnatomy } from "./AnatomyCard";
import type { TriStateFilterMode } from "../../../utils/uiStorage";

const meta: Meta<typeof TriStateFilterMenu> = {
  title: "Combined Components/TriStateFilterMenu",
  component: TriStateFilterMenu,
  tags: ["autodocs"],
  parameters: {
    docs: {
      description: {
        component:
          "Anchored dropdown pill allowing users to switch a feed filter between Off, Include, and Only.",
      },
    },
  },
};

export default meta;
type Story = StoryObj<typeof TriStateFilterMenu>;

export const InteractiveToolbar: Story = {
  render: () => {
    const [favouritesMode, setFavouritesMode] = useState<TriStateFilterMode>("include");
    const [readMode, setReadMode] = useState<TriStateFilterMode>("off");
    const [rawMode, setRawMode] = useState<TriStateFilterMode>("only");

    return (
      <div
        style={{
          padding: "2rem",
          display: "flex",
          gap: "0.75rem",
          flexWrap: "wrap",
          alignItems: "center",
          background: "var(--surface-background)",
        }}
      >
        <TriStateFilterMenu
          label="Favourites"
          icon="★"
          count={12}
          value={favouritesMode}
          onChange={setFavouritesMode}
          optionLabels={{
            off: "Hide favourites",
            include: "Include favourites",
            only: "Only favourites",
          }}
        />
        <TriStateFilterMenu
          label="Read"
          count={31}
          value={readMode}
          onChange={setReadMode}
          optionLabels={{
            off: "Hide read",
            include: "Include read",
            only: "Only read",
          }}
        />
        <TriStateFilterMenu
          label="Raw"
          count={8}
          value={rawMode}
          onChange={setRawMode}
          optionLabels={{
            off: "Hide raw",
            include: "Include raw",
            only: "Only raw",
          }}
        />
      </div>
    );
  },
};

export const Anatomy: Story = {
  render: () => (
    <ComponentAnatomy
      level="Combined Component"
      componentName="TriStateFilterMenu"
      description="Compact dropdown trigger and native auto-dismiss popover with off, include, and only radio options."
      primitives={["Native Popover", "CSS Anchor Positioning"]}
      tokens={[
        "--surface-card",
        "--border-subtle",
        "--color-accent-default",
        "--color-accent-subtle",
        "--color-foreground-primary",
      ]}
    />
  ),
};
