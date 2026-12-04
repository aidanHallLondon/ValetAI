import React, { useState, useEffect, useCallback } from "react";
import type { SourceRecord } from "../../../db/schema";
import { SuggestedSourceRow, type SuggestedSourceData } from "./SuggestedSourceRow";
import { useToast } from "../../context/ToastContext";
import { EmptyState } from "../common/EmptyState";
import { Icon } from "../common/Icon";
import { SuggestionTopicBar } from "./SuggestionTopicBar";

export type SuggestedSource = SuggestedSourceData;

export interface SuggestedSourcesListProps {
  sources: SourceRecord[];
  onSourceAdded: (createdSource: SourceRecord) => Promise<void> | void;
  onViewInFeed?: () => void;
}

/**
 * Displays AI-curated feed suggestions tailored to user preferences and reading habits.
 */
export function SuggestedSourcesList({
  sources,
  onSourceAdded,
  onViewInFeed,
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
            <span>Suggested Subscriptions</span>
            {suggestedSources.length > 0 && (
              <span className="suggested-sources-count">
                {suggestedSources.length}
              </span>
            )}
          </h3>
          <p className="muted" style={{ margin: "3px 0 0", fontSize: "0.85rem" }}>
            Curated feeds matched to your About Me preferences, My Algorithm tags, and reading interests.
          </p>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
          {onViewInFeed && (
            <button
              type="button"
              className="secondary-btn"
              onClick={onViewInFeed}
              title="Open Subscriptions → Suggested Subscriptions in the feed"
            >
              View in Feed
            </button>
          )}
          <button
            type="button"
            className="secondary-btn suggested-icon-btn"
            onClick={fetchSuggestions}
            disabled={isLoadingSuggestions}
            title="Refresh suggested sources"
            aria-label="Refresh suggested sources"
          >
            <Icon
              name="refresh"
              size="sm"
              strokeWidth={2.2}
              className={isLoadingSuggestions ? "spin-icon" : ""}
            />
          </button>
        </div>
      </div>

      <SuggestionTopicBar
        compact
        onTopicAdded={async (label) => {
          toast.success(`Added "${label}" as a priority tag in My Algorithm`);
          await fetchSuggestions();
        }}
      />

      {suggestedSources.length === 0 ? (
        <EmptyState
          className="sources-empty-state"
          title={
            isLoadingSuggestions
              ? "Scoring potential feeds against your preferences…"
              : "All suggested subscriptions have been added or none match at this time."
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
