import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import type { SystemEngineHealthResponse } from "../../utils/engineHealth";

export interface SystemHealthContextValue {
  health: SystemEngineHealthResponse | null;
  isPaused: boolean;
  isRefreshing: boolean;
  isTogglingPause: boolean;
  isRetryingFailed: boolean;
  refreshHealth: (forceRefresh?: boolean) => Promise<void>;
  togglePause: (nextPaused?: boolean) => Promise<void>;
  retryFailed: () => Promise<void>;
}

const NOOP_CONTEXT: SystemHealthContextValue = {
  health: null,
  isPaused: false,
  isRefreshing: false,
  isTogglingPause: false,
  isRetryingFailed: false,
  refreshHealth: async () => {},
  togglePause: async () => {},
  retryFailed: async () => {},
};

const SystemHealthContext = createContext<SystemHealthContextValue>(NOOP_CONTEXT);

/**
 * Provides shared live engine health, pause state, and recovery actions across the UI shell.
 */
export function SystemHealthProvider({ children }: { children: React.ReactNode }) {
  const [health, setHealth] = useState<SystemEngineHealthResponse | null>(null);
  const [isPaused, setIsPaused] = useState<boolean>(false);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [isTogglingPause, setIsTogglingPause] = useState<boolean>(false);
  const [isRetryingFailed, setIsRetryingFailed] = useState<boolean>(false);

  const consecutiveErrorsRef = useRef(0);
  const retryFollowUpTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const refreshHealth = useCallback(async (forceRefresh = false) => {
    if (forceRefresh) setIsRefreshing(true);
    try {
      const url = forceRefresh ? "/api/system/processes?refresh=1" : "/api/system/processes";
      const res = await fetch(url);
      if (!res.ok) {
        consecutiveErrorsRef.current += 1;
      } else {
        const contentType = res.headers.get("content-type") || "";
        if (!contentType.includes("application/json")) return;
        const data = (await res.json()) as SystemEngineHealthResponse;
        if (Array.isArray(data?.processes)) {
          consecutiveErrorsRef.current = 0;
          setHealth(data);
          if (typeof data.isPaused === "boolean") {
            setIsPaused(data.isPaused);
          }
          return;
        }
      }
    } catch {
      consecutiveErrorsRef.current += 1;
    } finally {
      if (forceRefresh) setIsRefreshing(false);
    }

    if (consecutiveErrorsRef.current >= 2) {
      setHealth({
        allHealthy: false,
        downProcesses: ["ui"],
        failingProcesses: [],
        aiServer: { online: false, url: "" },
        isPaused: false,
        checkedAt: new Date().toISOString(),
        processes: [
          {
            name: "ui",
            running: false,
            status: "unreachable",
            mode: "none",
            health: "down",
            issue: "UI API backend is not responding",
          },
          { name: "agent", running: false, status: "unknown", mode: "none", health: "down" },
          { name: "gatherer", running: false, status: "unknown", mode: "none", health: "down" },
        ],
        warnings: [
          {
            engine: "ui",
            severity: "error",
            summary: "UI server unreachable",
            detail: "Cannot reach `/api/system/processes`. Check `pm2 status` or restart the server.",
          },
        ],
      });
    }
  }, []);

  useEffect(() => {
    void refreshHealth(false);
    const pollTimer = setInterval(() => {
      void refreshHealth(false);
    }, 15_000);
    const handleHealthRefresh = () => {
      void refreshHealth(true);
    };
    window.addEventListener("valet:health-refresh", handleHealthRefresh);
    return () => {
      clearInterval(pollTimer);
      window.removeEventListener("valet:health-refresh", handleHealthRefresh);
      if (retryFollowUpTimerRef.current) {
        clearTimeout(retryFollowUpTimerRef.current);
        retryFollowUpTimerRef.current = null;
      }
    };
  }, [refreshHealth]);

  useEffect(() => {
    const syncPause = async () => {
      try {
        const res = await fetch("/api/system/pause");
        if (!res.ok) return;
        const contentType = res.headers.get("content-type") || "";
        if (!contentType.includes("application/json")) return;
        const data = await res.json();
        if (typeof data?.paused === "boolean") {
          setIsPaused(data.paused);
        }
      } catch {}
    };
    const timer = setInterval(syncPause, 5_000);
    return () => clearInterval(timer);
  }, []);

  const togglePause = useCallback(
    async (explicitPaused?: boolean) => {
      if (isTogglingPause) return;
      const nextState = typeof explicitPaused === "boolean" ? explicitPaused : !isPaused;
      setIsTogglingPause(true);
      setIsPaused(nextState);
      try {
        const res = await fetch("/api/system/pause", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ paused: nextState }),
        });
        if (res.ok) {
          const data = await res.json();
          setIsPaused(Boolean(data.paused));
          await refreshHealth(true);
          window.dispatchEvent(new CustomEvent("valet:content-refresh"));
        } else {
          setIsPaused(!nextState);
        }
      } catch {
        setIsPaused(!nextState);
      } finally {
        setIsTogglingPause(false);
      }
    },
    [isPaused, isTogglingPause, refreshHealth]
  );

  const retryFailed = useCallback(async () => {
    if (isRetryingFailed) return;
    setIsRetryingFailed(true);
    try {
      const res = await fetch("/api/system/retry-failed", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ limit: 10 }),
      });
      if (res.ok) {
        await refreshHealth(true);
        window.dispatchEvent(new CustomEvent("valet:content-refresh"));
        if (retryFollowUpTimerRef.current) {
          clearTimeout(retryFollowUpTimerRef.current);
        }
        retryFollowUpTimerRef.current = setTimeout(() => {
          retryFollowUpTimerRef.current = null;
          void refreshHealth(true);
          window.dispatchEvent(new CustomEvent("valet:content-refresh"));
        }, 6000);
      }
    } catch {
      // Ignore transient network errors
    } finally {
      setIsRetryingFailed(false);
    }
  }, [isRetryingFailed, refreshHealth]);

  return (
    <SystemHealthContext.Provider
      value={{
        health,
        isPaused,
        isRefreshing,
        isTogglingPause,
        isRetryingFailed,
        refreshHealth,
        togglePause,
        retryFailed,
      }}
    >
      {children}
    </SystemHealthContext.Provider>
  );
}

/**
 * Reads shared engine health state and actions from SystemHealthProvider.
 */
export function useSystemHealth(): SystemHealthContextValue {
  return useContext(SystemHealthContext);
}
