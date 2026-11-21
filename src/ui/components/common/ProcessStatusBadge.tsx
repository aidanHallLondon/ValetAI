import React, { useEffect, useState } from "react";

interface ProcessInfo {
  name: string;
  running: boolean;
  status: string;
  mode: string;
}

interface ProcessHealthResponse {
  processes: ProcessInfo[];
  allHealthy: boolean;
  downProcesses: string[];
}

export function ProcessStatusBadge() {
  const [health, setHealth] = useState<ProcessHealthResponse | null>(null);

  useEffect(() => {
    let active = true;
    const fetchHealth = async () => {
      try {
        const res = await fetch("/api/system/processes");
        if (!res.ok) return;
        const contentType = res.headers.get("content-type") || "";
        if (!contentType.includes("application/json")) return;
        const data = (await res.json()) as ProcessHealthResponse;
        if (active && Array.isArray(data?.processes)) {
          setHealth(data);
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
  }, []);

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
      className="pause-toggle header-pause-btn"
      role="status"
      aria-live="polite"
      title={tooltipLines.join("\n")}
      style={{
        background: "rgba(245, 158, 11, 0.14)",
        borderColor: "rgba(245, 158, 11, 0.45)",
        color: "#f59e0b",
        cursor: "default",
        fontSize: "0.75rem",
        fontWeight: 600,
        gap: "5px",
      }}
    >
      <span aria-hidden="true">⚠</span>
      <span>{labelNames} off</span>
    </span>
  );
}
