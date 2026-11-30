import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { FeedbackWidget } from "../FeedbackWidget";
import { ComponentAnatomy } from "./AnatomyCard";

const meta: Meta<typeof FeedbackWidget> = {
  title: "Complex Components/FeedbackWidget",
  component: FeedbackWidget,
  tags: ["autodocs"],
  parameters: {
    docs: {
      description: {
        component:
          "Permanent floating edge tab and draggable comments dialog supporting element tagging and screenshot uploads for AI agent processing.",
      },
    },
  },
};

export default meta;
type Story = StoryObj<typeof FeedbackWidget>;

export const Anatomy: Story = {
  render: () => (
    <div style={{ padding: "1.5rem", maxWidth: "680px" }}>
      <ComponentAnatomy
        level="Complex Component"
        componentName="FeedbackWidget"
        description="Floating edge trigger, non-modal draggable dialog, DOM element tagger, and screenshot uploader storing feedback in SQLite for AI agents."
        primitives={["Button", "Textarea"]}
        combined={["Badge"]}
        tokens={["--surface-card", "--surface-subtle", "--border-strong", "--color-accent-default"]}
      />
    </div>
  ),
};

export const DefaultEdgeTab: Story = {
  render: () => (
    <div style={{ minHeight: "360px", padding: "1.5rem", background: "var(--surface-background)" }}>
      <p style={{ color: "var(--color-foreground-secondary)", margin: 0 }}>
        The floating edge tab stays pinned to the bottom-right edge across all views.
      </p>
      <FeedbackWidget
        pageContext={{ view: "feed", breadcrumb: "All Articles" }}
        onSubmitOverride={async () => {}}
      />
    </div>
  ),
};

export const OpenDialogWithOpenItems: Story = {
  render: () => (
    <div style={{ minHeight: "540px", padding: "1.5rem", background: "var(--surface-background)" }}>
      <FeedbackWidget
        initialOpen={true}
        pageContext={{ view: "feed", breadcrumb: "All Articles" }}
        initialOpenItems={[
          {
            id: "fb-demo-1",
            category: "suggestion",
            comment: "Remove the diminished styling for read cards",
            createdAt: "2026-11-30T11:18:00.000Z",
            imageCount: 0,
          },
          {
            id: "fb-demo-2",
            category: "suggestion",
            comment: "It should be easy to see the open feedback items",
            createdAt: "2026-11-30T11:52:00.000Z",
            imageCount: 1,
          },
        ]}
        onSubmitOverride={async () => {}}
      />
    </div>
  ),
};

export const OpenDialogWithTags: Story = {
  render: () => (
    <div style={{ minHeight: "540px", padding: "1.5rem", background: "var(--surface-background)" }}>
      <FeedbackWidget
        initialOpen={true}
        pageContext={{ view: "command", breadcrumb: "Thinking › Models & Server" }}
        initialTaggedElements={[
          {
            selector: ".process-status-badge.is-healthy",
            tag: "button",
            label: "System status",
            textSnippet: "Active",
            landmark: "header.app-header",
          },
        ]}
        onSubmitOverride={async () => {}}
      />
    </div>
  ),
};
