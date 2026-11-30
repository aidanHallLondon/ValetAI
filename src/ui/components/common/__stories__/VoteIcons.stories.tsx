import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import {
  PageCheckIcon,
  PageOpenIcon,
  RawSparkleIcon,
  StarIcon,
  ThumbDownIcon,
  ThumbUpIcon,
} from "../VoteIcons";
import { ComponentAnatomy } from "./AnatomyCard";

const meta: Meta = {
  title: "Primitives/VoteIcons",
  tags: ["autodocs"],
  parameters: {
    docs: {
      description: {
        component:
          "Monochrome vector icons for voting controls and card triage gestures. Uses currentColor stroke inheritance across semantic themes.",
      },
    },
  },
};

export default meta;

export const AllIcons: StoryObj = {
  render: () => (
    <div style={{ display: "flex", flexWrap: "wrap", gap: "1.5rem", alignItems: "center" }}>
      <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", color: "var(--color-status-success)" }}>
        <ThumbUpIcon />
        <span>ThumbUpIcon (default 14px)</span>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", color: "var(--color-status-danger)" }}>
        <ThumbDownIcon />
        <span>ThumbDownIcon (default 14px)</span>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", color: "var(--color-accent-default)" }}>
        <PageOpenIcon />
        <span>PageOpenIcon (default 14px)</span>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", color: "var(--color-foreground-primary)" }}>
        <PageCheckIcon />
        <span>PageCheckIcon (default 14px)</span>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", color: "var(--color-accent-default)" }}>
        <StarIcon />
        <span>StarIcon (default 14px)</span>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", color: "var(--color-status-warning)" }}>
        <RawSparkleIcon />
        <span>RawSparkleIcon (default 14px)</span>
      </div>
    </div>
  ),
};

export const GestureScale: StoryObj = {
  render: () => (
    <div style={{ display: "flex", gap: "2rem", alignItems: "center", padding: "1rem", background: "var(--surface-card)", borderRadius: "12px", border: "1px solid var(--border-subtle)" }}>
      <span style={{ color: "var(--color-status-danger)" }}>
        <ThumbDownIcon className="gesture-thumb-lg" />
      </span>
      <span style={{ color: "var(--color-status-success)" }}>
        <ThumbUpIcon className="gesture-thumb-lg" />
      </span>
      <span style={{ color: "var(--color-accent-default)" }}>
        <PageOpenIcon className="gesture-thumb-lg" />
      </span>
      <span style={{ color: "var(--color-foreground-primary)" }}>
        <PageCheckIcon className="gesture-thumb-lg" />
      </span>
    </div>
  ),
};

export const Anatomy: StoryObj = {
  render: () => (
    <ComponentAnatomy
      level="Primitive"
      componentName="VoteIcons"
      description="Shared 24x24 monochrome SVG primitives for upvote, downvote, open-article, and mark-as-read actions."
      tokens={["--color-status-success", "--color-status-danger", "--color-accent-default", "--color-foreground-primary"]}
    >
      <div style={{ display: "inline-flex", gap: "1rem", alignItems: "center" }}>
        <ThumbDownIcon />
        <PageOpenIcon />
        <PageCheckIcon />
        <ThumbUpIcon />
      </div>
    </ComponentAnatomy>
  ),
};
