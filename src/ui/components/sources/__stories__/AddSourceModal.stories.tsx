import type { Meta, StoryObj } from "@storybook/react";
import React, { useState } from "react";
import { AddSourceModal } from "../AddSourceModal";
import type { SourceRecord } from "../../../../db/schema";
import { Button } from "../../common/Button";

const meta: Meta<typeof AddSourceModal> = {
  title: "Complex Components/AddSourceModal",
  component: AddSourceModal,
  parameters: {
    layout: "centered",
    docs: {
      description: {
        component:
          "Source creation modal. Inspects feed URLs, auto-detects metadata, and adds active RSS or web sources.",
      },
    },
  },
  tags: ["autodocs"],
};

export default meta;
type Story = StoryObj<typeof AddSourceModal>;

export const Default: Story = {
  render: () => {
    const [isOpen, setIsOpen] = useState(true);

    return (
      <div style={{ padding: "2rem", textAlign: "center" }}>
        <Button variant="primary" onClick={() => setIsOpen(true)}>
          Open Add Source Modal
        </Button>
        <AddSourceModal
          isOpen={isOpen}
          onClose={() => setIsOpen(false)}
          onSourceAdded={(source: SourceRecord) => {
            console.log("Source added:", source);
            setIsOpen(false);
          }}
        />
      </div>
    );
  },
};

