import React, { useState, useEffect, useCallback } from "react";
import type { SourceRecord } from "../../../db/schema";
import { SuggestedSourceRow, type SuggestedSourceData } from "./SuggestedSourceRow";
import { useToast } from "../../context/ToastContext";
import { EmptyState } from "../common/EmptyState";

export type SuggestedSource = SuggestedSourceData;

export interface SuggestedSourcesListProps {
  sources: SourceRecord[];
  onSourceAdded: (createdSource: SourceRecord) => Promise<void> | void;
}

/**
 * Displays AI-curated feed suggestions tailored to user preferences and reading habits.
 */
export function SuggestedSourcesList({
  sources,
  onSourceAdded,
}: SuggestedSourcesListProps) {
  const toast = useToast();
  const [suggestedSources, setSuggestedSources] = useState<SuggestedSource[]>([]);
  const [isLoadingSuggestions, setIsLoadingSuggestions] = useState(false);
  const [addingSugId, setAddingSugId] = useState<string | null>(null);
  const [animatingSugId, setAnimatingSugId] = useState<string | null>(null);

  const fetchSuggestions = useCallback(async () => {
    setIsLoadingSuggestions(true);
    try {
      const res = await fetch("/api/sources/suggestions");
      if (res.ok) {
        const data = await res.json();
        setSuggestedSources(data.suggestions || []);
      }
    } catch (err) {
      console.error("Failed to load suggested sources:", err);
    } finally {
      setIsLoadingSuggestions(false);
    }
  }, []);

  useEffect(() => {
    fetchSuggestions();
  }, [fetchSuggestions, sources]);

  const handleAddSuggestedSource = async (sug: SuggestedSource) => {
    if (addingSugId) return;
    setAddingSugId(sug.id);
    setAnimatingSugId(sug.id);

    try {
      // Trigger smooth upward exit animation
      await new Promise((r) => setTimeout(r, 220));

      const res = await fetch("/api/sources", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: sug.name,
          url: sug.url,
          type: sug.type || "rss",
          description: sug.description,
          site_url: sug.site_url || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to add source");

      const createdSource: SourceRecord | undefined = data.source;
      if (createdSource) {
        await onSourceAdded(createdSource);
      }

      setSuggestedSources((prev) => prev.filter((s) => s.id !== sug.id));
      toast.success(`Source "${sug.name}" added to active sources`);
    } catch (err) {
      console.error("Failed to add suggested source:", err);
      toast.error(err instanceof Error ? err.message : "Failed to add suggestion");
    } finally {
      setAddingSugId(null);
      setAnimatingSugId(null);
    }
  };

  return (
    <div className="suggested-sources-list-container suggested-sources-container">
      <div className="suggested-sources-header">
        <div className="section-title-wrapper">
          <h3 style={{ margin: 0, display: "flex", alignItems: "center", gap: "8px" }}>
            <span>Suggested Sources</span>
            {suggestedSources.length > 0 && (
              <span className="suggested-sources-count">
                {suggestedSources.length}
              </span>
            )}
          </h3>
          <p className="muted" style={{ margin: "3px 0 0", fontSize: "0.85rem" }}>
            Curated feeds matched to your About Me preferences, local news, and reading interests.
          </p>
        </div>
        <button
          type="button"
          className="secondary-btn suggested-icon-btn"
          onClick={fetchSuggestions}
          disabled={isLoadingSuggestions}
          title="Refresh suggested sources"
          aria-label="Refresh suggested sources"
        >
          <svg
            className={isLoadingSuggestions ? "spin-icon" : ""}
            width="15"
            height="15"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <polyline points="23 4 23 10 17 10" />
            <path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10" />
          </svg>
        </button>
      </div>

      {suggestedSources.length === 0 ? (
        <EmptyState
          className="sources-empty-state"
          title={
            isLoadingSuggestions
              ? "Scoring potential feeds against your preferences…"
              : "All suggested sources have been added or none match at this time."
          }
        />
      ) : (
        <div className="sources-list suggested-sources-list">
          {suggestedSources.map((sug) => (
            <SuggestedSourceRow
              key={sug.id}
              suggestion={sug}
              isAnimating={animatingSugId === sug.id}
              isAdding={addingSugId === sug.id}
              onAdd={handleAddSuggestedSource}
            />
          ))}
        </div>
      )}
    </div>
  );
}
