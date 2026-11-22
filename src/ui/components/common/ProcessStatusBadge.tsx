import React, { useEffect, useState } from "react";

export interface ProcessInfo {
  name: string;
  running: boolean;
  status: string;
  mode: string;
}

export interface ProcessHealthResponse {
  processes: ProcessInfo[];
  allHealthy: boolean;
  downProcesses: string[];
}

export interface ProcessStatusBadgeProps {
  /** Controlled health payload for Storybook previews or external state. */
  health?: ProcessHealthResponse | null;
  className?: string;
}

/**
 * Polls background process health and renders a warning badge when services stop.
 */
export function ProcessStatusBadge({
  health: controlledHealth,
  className = "",
}: ProcessStatusBadgeProps) {
  const [internalHealth, setInternalHealth] = useState<ProcessHealthResponse | null>(null);
  const isControlled = controlledHealth !== undefined;
  const health = isControlled ? controlledHealth : internalHealth;

  useEffect(() => {
    if (isControlled) return;
    let active = true;
    const fetchHealth = async () => {
      try {
        const res = await fetch("/api/system/processes");
        if (!res.ok) return;
        const contentType = res.headers.get("content-type") || "";
        if (!contentType.includes("application/json")) return;
        const data = (await res.json()) as ProcessHealthResponse;
        if (active && Array.isArray(data?.processes)) {
          setInternalHealth(data);
        }
      } catch {
        // Ignore transient network/Storybook errors
      }
    };

    void fetchHealth();
    const timer = setInterval(fetchHealth, 15_000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [isControlled]);

  if (!health || health.allHealthy || health.downProcesses.length === 0) {
    return null;
  }

  const labelNames = health.downProcesses
    .map((n) => n.charAt(0).toUpperCase() + n.slice(1))
    .join(", ");

  const tooltipLines = [
    "Background process warning:",
    ...health.processes.map(
      (p) => `• ${p.name}: ${p.running ? `running (${p.status})` : "NOT RUNNING"}`
    ),
    "",
    "Run `npm start` (pm2 start ecosystem.config.js) to start all background services.",
  ];

  return (
    <span
      className={`process-status-badge ${className}`.trim()}
      role="status"
      aria-live="polite"
      title={tooltipLines.join("\n")}
    >
      <span aria-hidden="true">⚠</span>
      <span>{labelNames} off</span>
    </span>
  );
}
