import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  removeRule,
  upsertRule,
  type TagPreferencesState,
} from "../../utils/algorithm";
import { Icon } from "../common/Icon";
import { Spinner } from "../common/Spinner";

const QUICK_TOPIC_IDEAS = [
  "AI",
  "UX & Design",
  "Technology",
  "Science",
  "Security",
  "Startups",
  "Programming",
  "World News",
  "Local UK",
  "Culture",
];

export interface SuggestionTopicBarProps {
  preferences?: TagPreferencesState;
  onUpdatePreferences?: (nextPrefs: TagPreferencesState) => void;
  onTopicAdded?: (label: string) => Promise<void> | void;
  compact?: boolean;
}

/**
 * Shared UI allowing users to add short topic ideas as My Algorithm priority tags
 * to improve and steer Suggested Subscriptions (used on both the Feed and Subscriptions page).
 */
export function SuggestionTopicBar({
  preferences: controlledPreferences,
  onUpdatePreferences,
  onTopicAdded,
  compact = false,
}: SuggestionTopicBarProps) {
  const [topicIdea, setTopicIdea] = useState("");
  const [isAddingInline, setIsAddingInline] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isRefreshingList, setIsRefreshingList] = useState(false);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [localPrefs, setLocalPrefs] = useState<TagPreferencesState | undefined>(
    controlledPreferences
  );

  useEffect(() => {
    if (controlledPreferences) {
      setLocalPrefs(controlledPreferences);
      return;
    }
    let cancelled = false;
    fetch("/api/preferences")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data?.preferences) {
          setLocalPrefs(data.preferences);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [controlledPreferences]);

  useEffect(() => {
    if (isAddingInline) {
      inputRef.current?.focus();
    }
  }, [isAddingInline]);

  useEffect(() => {
    const handleRefreshed = () => {
      setIsRefreshingList(false);
    };
    window.addEventListener("valet:content-refreshed", handleRefreshed);
    return () => {
      window.removeEventListener("valet:content-refreshed", handleRefreshed);
    };
  }, []);

  const activePrefs = controlledPreferences ?? localPrefs;

  const promotedRules = useMemo(
    () =>
      Object.values(activePrefs?.rules || {})
        .filter((r) => r.kind !== "source" && r.action === "more")
        .sort((a, b) => a.rank - b.rank),
    [activePrefs]
  );

  const promotedMap = useMemo(
    () => new Map(promotedRules.map((r) => [r.label.trim().toLowerCase(), r])),
    [promotedRules]
  );

  const persistPrefs = async (nextPrefs: TagPreferencesState) => {
    setLocalPrefs(nextPrefs);
    setIsRefreshingList(true);
    if (onUpdatePreferences) {
      onUpdatePreferences(nextPrefs);
      // Fallback timeout in case valet:content-refreshed isn't emitted (e.g. Storybook)
      window.setTimeout(() => setIsRefreshingList(false), 3000);
      return;
    }
    await fetch("/api/preferences", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(nextPrefs),
    });
    window.dispatchEvent(new Event("valet:content-refresh"));
  };

  const handleToggleOrAddTopic = async (rawLabel: string) => {
    const label = rawLabel.trim();
    if (!label || isSubmitting) return;
    setIsSubmitting(true);
    try {
      let basePrefs = activePrefs;
      if (!basePrefs) {
        const prefRes = await fetch("/api/preferences");
        const prefData = prefRes.ok ? await prefRes.json() : {};
        basePrefs = prefData.preferences;
      }
      const existing = promotedMap.get(label.toLowerCase());
      if (existing) {
        const nextPrefs = removeRule(basePrefs!, existing.key);
        await persistPrefs(nextPrefs);
        setStatusNote(`Removed "${existing.label}" — suggestions updated`);
        await onTopicAdded?.(existing.label);
      } else {
        const nextPrefs = upsertRule(basePrefs!, {
          kind: "topic",
          label,
          action: "more",
          insertAtTop: true,
        });
        await persistPrefs(nextPrefs);
        setTopicIdea("");
        setIsAddingInline(false);
        setStatusNote(`Prioritizing "${label}" in Suggested Subscriptions`);
        await onTopicAdded?.(label);
      }
    } finally {
      setIsSubmitting(false);
      if (!onUpdatePreferences) {
        setIsRefreshingList(false);
      }
    }
  };

  const quickIdeasToShow = QUICK_TOPIC_IDEAS.filter(
    (tag) => !promotedMap.has(tag.toLowerCase())
  );

  const hasValidInput = Boolean(topicIdea.trim());

  return (
    <div
      className={`suggestion-topic-bar ${compact ? "is-compact" : ""}`}
      style={{
        background: "var(--surface-card)",
        border: "1px solid var(--border-subtle)",
        borderRadius: "var(--primitive-radius-md)",
        padding: compact ? "10px 12px" : "12px 14px",
        marginBottom: "14px",
        display: "flex",
        flexDirection: "column",
        gap: "8px",
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "8px",
          flexWrap: "wrap",
        }}
      >
        <span
          style={{
            fontSize: "0.85rem",
            fontWeight: 600,
            color: "var(--color-foreground-primary)",
            display: "inline-flex",
            alignItems: "center",
            gap: "6px",
          }}
        >
          <Icon name="tag" size="xs" />
          <span>Suggest tags you&apos;re interested in</span>
        </span>
        <span
          style={{
            fontSize: "0.75rem",
            color: isRefreshingList
              ? "var(--color-accent-default)"
              : "var(--color-foreground-muted)",
            display: "inline-flex",
            alignItems: "center",
            gap: "6px",
            fontWeight: isRefreshingList ? 600 : 400,
          }}
        >
          {isRefreshingList ? (
            <>
              <Spinner size="sm" variant="accent" />
              <span>Refreshing suggestions…</span>
            </>
          ) : (
            statusNote || "Click a tag or add your own to steer suggestions"
          )}
        </span>
      </div>

      <div style={{ display: "flex", flexWrap: "wrap", gap: "6px", alignItems: "center" }}>
        {promotedRules.map((rule) => (
          <button
            key={rule.key}
            type="button"
            className="entity-chip-btn is-active"
            disabled={isSubmitting}
            onClick={() => void handleToggleOrAddTopic(rule.label)}
            title={`Click to remove "${rule.label}" from priority tags`}
          >
            {`✓ ${rule.label}`}
          </button>
        ))}

        {quickIdeasToShow.map((tag) => (
          <button
            key={tag}
            type="button"
            className="entity-chip-btn"
            disabled={isSubmitting}
            onClick={() => void handleToggleOrAddTopic(tag)}
            title={`Add "${tag}" as a priority tag`}
          >
            {`+ ${tag}`}
          </button>
        ))}

        {isAddingInline ? (
          <form
            className="suggestion-inline-tag-form"
            onSubmit={(e) => {
              e.preventDefault();
              void handleToggleOrAddTopic(topicIdea);
            }}
          >
            <input
              ref={inputRef}
              type="text"
              className="suggestion-inline-tag-input"
              maxLength={32}
              placeholder="Short tag…"
              aria-label="Add a topic or tag for feed suggestions"
              value={topicIdea}
              onChange={(e) => setTopicIdea(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  setTopicIdea("");
                  setIsAddingInline(false);
                }
              }}
            />
            <button
              type="submit"
              className="suggestion-inline-tag-submit"
              disabled={!hasValidInput || isSubmitting}
            >
              {isSubmitting ? "Adding…" : "Add"}
            </button>
            <button
              type="button"
              className="suggestion-inline-tag-cancel"
              aria-label="Cancel adding tag"
              onClick={() => {
                setTopicIdea("");
                setIsAddingInline(false);
              }}
            >
              <Icon name="close" size="xs" />
            </button>
          </form>
        ) : (
          <button
            type="button"
            className="entity-chip-btn suggestion-add-tag-trigger"
            onClick={() => setIsAddingInline(true)}
            title="Add a custom short tag"
          >
            + Add tag
          </button>
        )}
      </div>
    </div>
  );
}
