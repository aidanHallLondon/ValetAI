import type { Meta, StoryObj } from "@storybook/react";
import React, { useState } from "react";
import { Toast } from "../Toast";
import { Button } from "../Button";
import { ComponentAnatomy } from "./AnatomyCard";

const meta: Meta<typeof Toast> = {
  title: "Combined Components/Toast",
  component: Toast,
  tags: ["autodocs"],
  parameters: {
    docs: {
      description: {
        component:
          "Floating status toast notification with optional action button and dismiss control.",
      },
    },
  },
};

export default meta;
type Story = StoryObj<typeof Toast>;

export const Interactive: Story = {
  render: () => {
    const [visible, setVisible] = useState(true);
    return (
      <div style={{ minHeight: "120px", padding: "1rem" }}>
        <Button variant="secondary" onClick={() => setVisible(true)}>
          Show Toast
        </Button>
        {visible && (
          <Toast
            message='👍 Marked read & Upvoted "Autonomous Compiler Agents"'
            actionLabel="Undo"
            onAction={() => setVisible(false)}
            onDismiss={() => setVisible(false)}
          />
        )}
      </div>
    );
  },
};

export const Anatomy: Story = {
  render: () => (
    <ComponentAnatomy
      level="Combined Component"
      componentName="Toast"
      description="Status notification bar combining a concise message, optional undo button, and dismiss action."
      tokens={["--surface-overlay", "--color-accent-default", "--color-foreground-primary", "--border-subtle"]}
    />
  ),
};
