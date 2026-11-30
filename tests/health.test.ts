import { describe, it, expect, beforeAll, afterAll } from "vitest";
import type { Server } from "node:http";
import { app } from "../src/ui";

describe("Health Check Endpoints", () => {
  let server: Server;
  let baseUrl: string;

  beforeAll(async () => {
    await new Promise<void>((resolve) => {
      server = app.listen(0, () => {
        const addr = server.address();
        if (typeof addr === "object" && addr) {
          baseUrl = `http://localhost:${addr.port}`;
        }
        resolve();
      });
    });
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => {
      server.close(() => resolve());
    });
  });

  it("GET /healthz returns HTTP 200 with ok status and metrics", async () => {
    const res = await fetch(`${baseUrl}/healthz`);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.status).toBe("ok");
    expect(data.database).toBe("healthy");
    expect(typeof data.uptimeSeconds).toBe("number");
    expect(data.memory).toBeDefined();
    expect(data.timestamp).toBeDefined();
  });

  it("GET /api/health returns HTTP 200 with identical health payload", async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.status).toBe("ok");
    expect(data.database).toBe("healthy");
  });

  it("GET and POST /api/system/pause toggle background processing state", async () => {
    // 1. Initial status check
    const initialRes = await fetch(`${baseUrl}/api/system/pause`);
    expect(initialRes.status).toBe(200);
    const initialData = await initialRes.json();
    expect(typeof initialData.paused).toBe("boolean");

    // 2. Pause the system
    const pauseRes = await fetch(`${baseUrl}/api/system/pause`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ paused: true }),
    });
    expect(pauseRes.status).toBe(200);
    const pauseData = await pauseRes.json();
    expect(pauseData.paused).toBe(true);

    // 3. Resume the system
    const resumeRes = await fetch(`${baseUrl}/api/system/pause`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ paused: false }),
    });
    expect(resumeRes.status).toBe(200);
    const resumeData = await resumeRes.json();
    expect(resumeData.paused).toBe(false);
  });

  it("GET /api/system/processes returns process health list and flags", async () => {
    const res = await fetch(`${baseUrl}/api/system/processes`);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(Array.isArray(data.processes)).toBe(true);
    expect(data.processes.length).toBe(3);
    expect(typeof data.allHealthy).toBe("boolean");
    expect(Array.isArray(data.downProcesses)).toBe(true);
  });

  it("POST /api/system/retry-failed validates limit bounds with HTTP 400", async () => {
    const zeroRes = await fetch(`${baseUrl}/api/system/retry-failed`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ limit: 0 }),
    });
    expect(zeroRes.status).toBe(400);

    const overRes = await fetch(`${baseUrl}/api/system/retry-failed`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ limit: 101 }),
    });
    expect(overRes.status).toBe(400);
  });

  it("GET /api/system/status-card-image/:variant serves Valet status SVGs and validates variants", async () => {
    const okRes = await fetch(`${baseUrl}/api/system/status-card-image/paused`);
    expect(okRes.status).toBe(200);
    expect(okRes.headers.get("content-type")).toContain("image/svg+xml");
    const svg = await okRes.text();
    expect(svg).toContain("Background Processing Paused");

    const badRes = await fetch(`${baseUrl}/api/system/status-card-image/unknown`);
    expect(badRes.status).toBe(400);
  });

  it("GET /api/preferences/taste-scores returns bounded taste scores object", async () => {
    const res = await fetch(`${baseUrl}/api/preferences/taste-scores`);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.scores).toBeDefined();
    expect(typeof data.scores).toBe("object");
    for (const val of Object.values(data.scores as Record<string, number>)) {
      expect(typeof val).toBe("number");
      expect(val).toBeGreaterThanOrEqual(-1);
      expect(val).toBeLessThanOrEqual(1);
    }
  });
});

