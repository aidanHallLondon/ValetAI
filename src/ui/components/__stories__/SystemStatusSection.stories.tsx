import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import type { SystemEngineHealthResponse } from "../../../utils/engineHealth";
import { SystemStatusSection } from "../SystemStatusSection";

const meta: Meta<typeof SystemStatusSection> = {
  title: "Sections/SystemStatusSection",
  component: SystemStatusSection,
  tags: ["autodocs"],
  parameters: {
    docs: {
      description: {
        component:
          "Default Settings Status overview aggregating engine health, background pause controls, and direct remediation actions.",
      },
    },
  },
};

export default meta;

const ALL_HEALTHY: SystemEngineHealthResponse = {
  allHealthy: true,
  downProcesses: [],
  failingProcesses: [],
  aiServer: { online: true, url: "http://localhost:1234/v1" },
  warnings: [],
  isPaused: false,
  checkedAt: "2026-11-29T14:00:00.000Z",
  processes: [
    { name: "ui", running: true, status: "online", mode: "pm2", health: "healthy" },
    { name: "agent", running: true, status: "online", mode: "pm2", health: "healthy" },
    { name: "gatherer", running: true, status: "scheduled (cron)", mode: "pm2", health: "healthy" },
  ],
};

export const AllHealthy: StoryObj<typeof SystemStatusSection> = {
  render: () => {
    const [paused, setPaused] = React.useState(false);
    return (
      <SystemStatusSection
        health={ALL_HEALTHY}
        isPaused={paused}
        onTogglePause={setPaused}
        onNavigateToTab={() => {}}
        onRefresh={() => {}}
      />
    );
  },
};

export const PausedState: StoryObj<typeof SystemStatusSection> = {
  render: () => {
    const [paused, setPaused] = React.useState(true);
    return (
      <SystemStatusSection
        health={{ ...ALL_HEALTHY, isPaused: paused }}
        isPaused={paused}
        onTogglePause={setPaused}
        onNavigateToTab={() => {}}
        onRefresh={() => {}}
      />
    );
  },
};

export const AgentRecovering: StoryObj<typeof SystemStatusSection> = {
  render: () => {
    const [paused, setPaused] = React.useState(false);
    return (
      <SystemStatusSection
        isPaused={paused}
        onTogglePause={setPaused}
        onRetryFailed={() => {}}
        onNavigateToTab={() => {}}
        onRefresh={() => {}}
        health={{
          allHealthy: paused,
          downProcesses: [],
          failingProcesses: paused ? [] : ["agent"],
          isPaused: paused,
          checkedAt: "2026-11-29T14:00:00.000Z",
          processes: [
            { name: "ui", running: true, status: "online", mode: "pm2", health: "healthy" },
            {
              name: "agent",
              running: true,
              status: "online",
              mode: "pm2",
              health: paused ? "healthy" : "degraded",
              recentFailures: 10,
              issue: paused
                ? undefined
                : "Last 10 articles failed before your server test. AI server is verified — retry failed articles or wait for the next article to clear.",
            },
            {
              name: "gatherer",
              running: true,
              status: "scheduled (cron)",
              mode: "pm2",
              health: "healthy",
            },
          ],
          aiServer: {
            online: true,
            url: "http://localhost:1234/v1",
          },
          warnings: paused
            ? []
            : [
                {
                  engine: "agent",
                  severity: "warning",
                  summary: "Agent recovering",
                  detail:
                    "Last 10 articles failed before your server test. AI server is verified — retry failed articles or wait for the next article to clear.",
                },
              ],
        }}
      />
    );
  },
};

export const AgentAndServerError: StoryObj<typeof SystemStatusSection> = {
  render: () => {
    const [paused, setPaused] = React.useState(false);
    return (
      <SystemStatusSection
        isPaused={paused}
        onTogglePause={setPaused}
        onNavigateToTab={() => {}}
        onRefresh={() => {}}
        health={{
          allHealthy: paused,
          downProcesses: [],
          failingProcesses: paused ? [] : ["agent"],
          isPaused: paused,
          checkedAt: "2026-11-29T14:00:00.000Z",
          processes: [
            { name: "ui", running: true, status: "online", mode: "pm2", health: "healthy" },
            {
              name: "agent",
              running: true,
              status: "online",
              mode: "pm2",
              health: paused ? "healthy" : "failing",
              recentFailures: 5,
              issue: paused ? undefined : "Last 5 articles failed: Cannot connect to API",
            },
            {
              name: "gatherer",
              running: true,
              status: "scheduled (cron)",
              mode: "pm2",
              health: "healthy",
            },
          ],
          aiServer: {
            online: false,
            url: "http://localhost:1234/v1",
            error: "fetch failed",
          },
          warnings: paused
            ? []
            : [
                {
                  engine: "agent",
                  severity: "error",
                  summary: "Agent engine failing",
                  detail: "Last 5 articles failed: Cannot connect to API",
                },
                {
                  engine: "ai",
                  severity: "error",
                  summary: "AI server unreachable",
                  detail: "Cannot reach http://localhost:1234/v1 (fetch failed).",
                },
              ],
        }}
      />
    );
  },
};
