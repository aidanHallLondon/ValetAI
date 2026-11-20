import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { SuggestedSourcesList } from "../SuggestedSourcesList";

const meta: Meta<typeof SuggestedSourcesList> = {
  title: "Complex Components/SuggestedSourcesList",
  component: SuggestedSourcesList,
  parameters: {
    layout: "padded",
    docs: {
      description: {
        component:
          "Suggested feeds panel. Displays recommended feeds matching user preferences and reading interests.",
      },
    },
  },
  tags: ["autodocs"],
};

export default meta;
type Story = StoryObj<typeof SuggestedSourcesList>;

export const Default: Story = {
  args: {
    sources: [],
    onSourceAdded: (source) => {
      console.log("Suggested source accepted:", source);
    },
  },
};

