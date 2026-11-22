import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import { ProcessStatusBadge, type ProcessHealthResponse } from "../ProcessStatusBadge";
import { ComponentAnatomy } from "./AnatomyCard";

const meta: Meta<typeof ProcessStatusBadge> = {
  title: "Combined Components/ProcessStatusBadge",
  component: ProcessStatusBadge,
  tags: ["autodocs"],
  parameters: {
    docs: {
      description: {
        component:
          "Displays a warning badge in the header when background PM2 or dev services stop.",
      },
    },
  },
};

export default meta;

const AGENT_DOWN_HEALTH: ProcessHealthResponse = {
  allHealthy: false,
  downProcesses: ["agent"],
  processes: [
    { name: "ui", running: true, status: "online", mode: "pm2" },
    { name: "agent", running: false, status: "not running", mode: "none" },
    { name: "gatherer", running: true, status: "scheduled (cron)", mode: "pm2" },
  ],
};

const MULTI_DOWN_HEALTH: ProcessHealthResponse = {
  allHealthy: false,
  downProcesses: ["agent", "gatherer"],
  processes: [
    { name: "ui", running: true, status: "online", mode: "dev" },
    { name: "agent", running: false, status: "not running", mode: "none" },
    { name: "gatherer", running: false, status: "not running", mode: "none" },
  ],
};

const ALL_HEALTHY: ProcessHealthResponse = {
  allHealthy: true,
  downProcesses: [],
  processes: [
    { name: "ui", running: true, status: "online", mode: "pm2" },
    { name: "agent", running: true, status: "online", mode: "pm2" },
    { name: "gatherer", running: true, status: "scheduled (cron)", mode: "pm2" },
  ],
};

export const Anatomy: StoryObj<typeof ProcessStatusBadge> = {
  render: () => (
    <div style={{ maxWidth: 640, padding: "1rem" }}>
      <ComponentAnatomy
        level="Combined Component"
        componentName="ProcessStatusBadge"
        description="Status indicator that warns users when background workers stop running."
        primitives={["Badge"]}
        tokens={[
          "--color-status-warning-bg",
          "--color-status-warning-border",
          "--color-status-warning",
        ]}
      >
        <ProcessStatusBadge health={AGENT_DOWN_HEALTH} />
      </ComponentAnatomy>
    </div>
  ),
};

export const AgentDown: StoryObj<typeof ProcessStatusBadge> = {
  render: () => <ProcessStatusBadge health={AGENT_DOWN_HEALTH} />,
};

export const MultipleProcessesDown: StoryObj<typeof ProcessStatusBadge> = {
  render: () => <ProcessStatusBadge health={MULTI_DOWN_HEALTH} />,
};

export const AllHealthy: StoryObj<typeof ProcessStatusBadge> = {
  render: () => (
    <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
      <ProcessStatusBadge health={ALL_HEALTHY} />
      <span style={{ fontSize: "0.85rem", color: "var(--color-foreground-muted)" }}>
        Badge stays hidden while all background processes run.
      </span>
    </div>
  ),
};
