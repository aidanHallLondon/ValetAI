import React, { useState } from "react";
import type { SourceRecord, HydratedContentRecord, SourceTagEntry } from "../../../db/schema";
import { formatHumanAge } from "../../utils/time";
import { Spinner } from "../common/Spinner";
import { Icon } from "../common/Icon";
import { BrandMark } from "../common/BrandMark";
import { toSafeHttpUrl } from "../../utils/url";
import { VoteControl } from "../common/VoteControl";

function parseRowTags(tagsJson: string | null | undefined): SourceTagEntry[] {
  if (!tagsJson) return [];
  try {
    const parsed = JSON.parse(tagsJson);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (t): t is SourceTagEntry =>
        Boolean(t && typeof t.tag === "string" && (t.origin === "auto" || t.origin === "manual"))
    );
  } catch {
    return [];
  }
}

export interface SourceItemRowProps {
  source: SourceRecord;
  items: HydratedContentRecord[];
  weight: number;
  isDragging?: boolean;
  isPulse?: boolean;
  transformStyle?: string;
  transitionStyle?: string;
  zIndexStyle?: number;
  rowRef?: (el: HTMLDivElement | null) => void;
  onDragStart?: (e: React.PointerEvent<HTMLDivElement>, id: number) => void;
  onDragMove?: (e: React.PointerEvent<HTMLDivElement>) => void;
  onDragEnd?: (e: React.PointerEvent<HTMLDivElement>) => void;
  onVoteUp: (id: number) => void;
  onVoteDown: (id: number) => void;
  onRefresh: (id: number) => void;
  isRefreshing?: boolean;
  onRetag?: (id: number) => void;
  isRetagging?: boolean;
  onAddTag?: (id: number, tag: string) => void;
  onRemoveTag?: (id: number, tag: string) => void;
  onToggle: (id: number) => void;
  onDelete: (id: number) => void;
  onNavigateToFeedWithTag?: (
    name: string,
    type: "source" | "category" | "entity",
    filterMode?: "all" | "unread"
  ) => void;
  onNavigateToDb?: () => void;
}

/**
 * Interactive draggable source row presenting feed health, unread counts,
 * algorithm weighting slider, and lifecycle actions (refresh, pause, delete).
 */
export function SourceItemRow({
  source: src,
  items,
  weight,
  isDragging = false,
  isPulse = false,
  transformStyle,
  transitionStyle,
  zIndexStyle,
  rowRef,
  onDragStart,
  onDragMove,
  onDragEnd,
  onVoteUp,
  onVoteDown,
  onRefresh,
  isRefreshing = false,
  onRetag,
  isRetagging = false,
  onAddTag,
  onRemoveTag,
  onToggle,
  onDelete,
  onNavigateToFeedWithTag,
  onNavigateToDb,
}: SourceItemRowProps) {
  const [isAddingTag, setIsAddingTag] = useState(false);
  const [newTagText, setNewTagText] = useState("");
  const sourceTags = parseRowTags(src.tags_json);
  const isSystemSrc = src.type === "system" || src.url.startsWith("valet://");
  let domain = "";
  if (!isSystemSrc) {
    try {
      const u = new URL(src.url);
      domain = u.hostname.replace(/^feeds\./, "").replace(/^bbci\./, "bbc.");
      if (domain.includes("bbc")) domain = "bbc.co.uk";
    } catch {
      domain = src.url;
    }
  }
  const faviconUrl = isSystemSrc
    ? null
    : `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=64`;

  // Content counts and failure detection for this source
  const sourceItems = items.filter((i) => i.source_id === src.id);
  const totalArticles = sourceItems.length;
  const unreadArticles = sourceItems.filter((i) => !i.is_read).length;
  const latestItem = sourceItems[0];
  const hasFailed = latestItem?.status === "failed";
  const isFeedUnhealthy = Boolean(
    !isSystemSrc &&
    ((src.fetch_error_count && src.fetch_error_count > 0) ||
    src.last_error_message)
  );
  const targetSiteLink = isSystemSrc ? null : (src.site_url || src.url);

  return (
    <div
      ref={rowRef}
      className={`source-item-row source-row ${isSystemSrc ? "is-system-source" : ""} ${isDragging ? "is-dragging" : ""} ${isPulse ? "new-source-pulse" : ""} ${isRetagging ? "is-retagging" : ""}`}
      style={{
        transform: transformStyle,
        transition: transitionStyle,
        zIndex: zIndexStyle,
      }}
    >
      {/* Full-height left drag strip */}
      <div
        className="source-drag-handle"
        onPointerDown={(e) => onDragStart?.(e, src.id)}
        onPointerMove={onDragMove}
        onPointerUp={onDragEnd}
        onPointerCancel={onDragEnd}
        title="Drag to reorder source priority and reweight"
        aria-label={`Drag handle for ${src.name}`}
      >
        <Icon name="drag-handle" size="sm" className="drag-handle-svg" />
      </div>

      <div className="source-row-body">
        <div className="source-row-main">

      {/* Frameless Avatar Icon linking directly to the website (or built-in Valet mark for system sources) */}
      {isSystemSrc ? (
        <span className="source-avatar-container" title={`${src.name} (Built-in System Source)`}>
          <BrandMark size={38} className="source-avatar-img" />
        </span>
      ) : (
        <a
          href={toSafeHttpUrl(targetSiteLink) || "#"}
          target={toSafeHttpUrl(targetSiteLink) ? "_blank" : undefined}
          rel="noopener noreferrer"
          className="source-avatar-container"
          title={`Visit ${src.name}: ${targetSiteLink}`}
        >
          <img
            src={faviconUrl || ""}
            alt=""
            className="source-avatar-img"
            onError={(e) => {
              (e.target as HTMLElement).style.display = "none";
              const fallback = (e.target as HTMLElement).nextElementSibling as HTMLElement | null;
              if (fallback) fallback.style.display = "flex";
            }}
          />
          <div className="source-avatar-fallback" style={{ display: "none" }} aria-hidden="true">
            <Icon name="rss" size="sm" className="svg-icon" />
          </div>
        </a>
      )}

      {/* Main Source Info with linked title & clipped non-wrapping description */}
      <div className="source-content-col">
        <div className="source-title-row">
          {isSystemSrc ? (
            <button
              type="button"
              className="source-title-link source-title-btn"
              onClick={() => onNavigateToFeedWithTag?.(src.name, "source", "all")}
              title={`Open ${src.name} items in Feed`}
            >
              <strong className="source-display-name">{src.name}</strong>
            </button>
          ) : (
            <a
              href={toSafeHttpUrl(targetSiteLink) || "#"}
              target={toSafeHttpUrl(targetSiteLink) ? "_blank" : undefined}
              rel="noopener noreferrer"
              className="source-title-link"
              title={`Visit ${src.name}: ${targetSiteLink}`}
            >
              <strong className="source-display-name">{src.name}</strong>
            </a>
          )}

          {src.description && (
            <span className="source-description" title={src.description}>
              — {src.description}
            </span>
          )}

          {!src.enabled && (
            <span className="source-tag paused-tag">PAUSED</span>
          )}
        </div>

        {/* Source Tags Row (auto + sticky manual tags) */}
        {(sourceTags.length > 0 || onAddTag || isRetagging) && (
          <div className="source-tags-row">
            {isRetagging && (
              <Spinner
                size="md"
                variant="accent"
                label={`Finding tags for ${src.name}`}
              />
            )}
            {sourceTags.map((entry) => (
              <span
                key={entry.tag}
                className={`source-tag-chip ${entry.origin === "manual" ? "is-manual" : "is-auto"}`}
                title={
                  entry.origin === "manual"
                    ? "Manual sticky tag (preserved on retag)"
                    : "Auto-tagged by Source Bot"
                }
              >
                <span>{entry.tag}</span>
                {onRemoveTag && (
                  <button
                    type="button"
                    className="source-tag-remove"
                    onClick={() => onRemoveTag(src.id, entry.tag)}
                    aria-label={`Remove tag ${entry.tag}`}
                    title={`Remove tag ${entry.tag}`}
                  >
                    ×
                  </button>
                )}
              </span>
            ))}

            {onAddTag &&
              (isAddingTag ? (
                <form
                  className="source-tag-add-form"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const trimmed = newTagText.trim();
                    if (trimmed) {
                      onAddTag(src.id, trimmed);
                    }
                    setNewTagText("");
                    setIsAddingTag(false);
                  }}
                >
                  <input
                    type="text"
                    className="source-tag-input"
                    aria-label="New source tag"
                    value={newTagText}
                    onChange={(e) => setNewTagText(e.target.value)}
                    placeholder="New tag..."
                    autoFocus
                    onBlur={() => {
                      if (!newTagText.trim()) setIsAddingTag(false);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Escape") {
                        setNewTagText("");
                        setIsAddingTag(false);
                      }
                    }}
                  />
                </form>
              ) : (
                <button
                  type="button"
                  className="source-tag-add-btn"
                  onClick={() => setIsAddingTag(true)}
                  title="Add manual sticky tag"
                >
                  + Tag
                </button>
              ))}
          </div>
        )}
      </div>

      {/* Per-Source Action Buttons: Single middle-aligned row with Combined Voting + Actions */}
      <div className="source-actions">
        <VoteControl
          className="source-vote-group"
          ariaLabel={`Adjust weighting for ${src.name}`}
          vote={weight > 0 ? "up" : weight < 0 ? "down" : null}
          onVote={(dir) => (dir === "hot" ? onVoteUp(src.id) : onVoteDown(src.id))}
          downTitle={`Downvote / move down ${src.name} (Current: ${
            weight > 0 ? `+${weight}` : weight
          })`}
          upTitle={`Upvote / move up ${src.name} (Current: ${
            weight > 0 ? `+${weight}` : weight
          })`}
          downAriaLabel={`Downvote ${src.name}`}
          upAriaLabel={`Upvote ${src.name}`}
          centerSlot={
            <span
              className={`source-weight-badge ${
                weight > 0
                  ? "weight-positive"
                  : weight < 0
                  ? "weight-negative"
                  : "weight-neutral"
              }`}
              title={`Algorithm weighting: ${weight > 0 ? `+${weight}` : weight}`}
            >
              {weight > 0 ? `+${weight}` : weight}
            </span>
          }
        />

        <div className="source-actions-primary">
          {/* Per-source Retag button */}
          {onRetag && (
            <button
              type="button"
              className={`secondary-btn icon-action-btn ${isRetagging ? "is-busy" : ""}`}
              onClick={() => onRetag(src.id)}
              disabled={isRetagging}
              title={isRetagging ? `Tagging ${src.name}…` : `Retag ${src.name} with Source Bot`}
              aria-label={isRetagging ? `Tagging ${src.name}` : `Retag ${src.name}`}
            >
              {isRetagging ? (
                <Spinner size="sm" variant="accent" label={`Tagging ${src.name}`} />
              ) : (
                <Icon name="tag" size="sm" className="svg-icon-sm" />
              )}
            </button>
          )}

          {/* Per-source Refresh button */}
          <button
            type="button"
            className="secondary-btn icon-action-btn"
            onClick={() => onRefresh(src.id)}
            disabled={isRefreshing}
            title={`Fetch latest items from ${src.name}`}
            aria-label={`Refresh ${src.name}`}
          >
            <Icon
              name="refresh"
              size="sm"
              className={`svg-icon-sm ${isRefreshing ? "spin-icon" : ""}`}
            />
          </button>

          {/* Enable / Disable Toggle Icon Button */}
          <button
            type="button"
            className={`secondary-btn icon-action-btn ${src.enabled ? "btn-active-toggle" : "btn-paused-toggle"}`}
            onClick={() => onToggle(src.id)}
            title={src.enabled ? `Pause ${src.name}` : `Enable ${src.name}`}
            aria-label={src.enabled ? `Disable ${src.name}` : `Enable ${src.name}`}
          >
            {src.enabled ? (
              <Icon name="pause" size="sm" className="svg-icon-sm" />
            ) : (
              <Icon name="play" size="sm" className="svg-icon-sm" />
            )}
          </button>

          {/* Delete Icon Button */}
          <button
            type="button"
            className="secondary-btn icon-action-btn danger-icon-btn"
            onClick={() => onDelete(src.id)}
            title={`Delete ${src.name}`}
            aria-label={`Delete ${src.name}`}
          >
            <Icon name="trash" size="sm" className="svg-icon-sm" />
          </button>
        </div>
      </div>
      </div>

      {/* Card Footer: Right-aligned source metadata & health */}
      <div className="source-sub-meta">
        {(() => {
          if (!src.last_fetched_at) {
            return <span className="fetch-time">Never checked</span>;
          }
          const relTime = formatHumanAge(src.last_fetched_at);
          const count = src.last_fetch_count || 0;
          if (count > 0) {
            return (
              <span className="fetch-time">
                fetched {relTime} <span className="new-count-badge">({count} new)</span>
              </span>
            );
          }
          return <span className="fetch-time">checked {relTime}</span>;
        })()}

        <span className="meta-divider">•</span>

        {isSystemSrc ? (
          <span className="source-tag system-tag" title={`System source: ${src.url}`}>
            SYSTEM
          </span>
        ) : (
          <a
            href={toSafeHttpUrl(src.url) || "#"}
            target={toSafeHttpUrl(src.url) ? "_blank" : undefined}
            rel="noopener noreferrer"
            className="source-tag source-feed-link-tag"
            title={`View raw feed / endpoint: ${src.url}`}
          >
            {src.type === "rss" ? "RSS" : src.type.toUpperCase()}
          </a>
        )}

        <span className="meta-divider">•</span>

        <span className="source-article-counts">
          <button
            type="button"
            className="source-count-btn unread-btn"
            onClick={() =>
              onNavigateToFeedWithTag?.(src.name, "source", "unread")
            }
            title={`Filter Feed to unread articles from ${src.name}`}
          >
            {unreadArticles} unread
          </button>
          <span className="meta-slash" aria-hidden="true">
            /
          </span>
          <button
            type="button"
            className="source-count-btn total-btn"
            onClick={() =>
              onNavigateToFeedWithTag?.(src.name, "source", "all")
            }
            title={`Filter Feed to all articles from ${src.name}`}
          >
            {totalArticles} total
          </button>
        </span>

        {isFeedUnhealthy && (
          <>
            <span className="meta-divider">•</span>
            <span
              className="source-health-badge unhealthy"
              title={src.last_error_message || `Feed failed with HTTP ${src.last_http_status || "error"}`}
            >
              <Icon name="alert-triangle" size="xs" />
              <span>
                {src.last_http_status ? `HTTP ${src.last_http_status}` : "Unhealthy"}
                {src.fetch_error_count && src.fetch_error_count > 1 ? ` (${src.fetch_error_count} fails)` : ""}
              </span>
            </span>
          </>
        )}

        {src.last_fetch_latency_ms !== null && src.last_fetch_latency_ms !== undefined && !isFeedUnhealthy && (
          <>
            <span className="meta-divider">•</span>
            <span className="source-latency-tag" title="Last fetch response duration">
              {src.last_fetch_latency_ms < 1000
                ? `${src.last_fetch_latency_ms}ms`
                : `${(src.last_fetch_latency_ms / 1000).toFixed(1)}s`}
            </span>
          </>
        )}

        {hasFailed && (
          <>
            <span className="meta-divider">•</span>
            <button
              type="button"
              className="failure-alert-link"
              onClick={() => onNavigateToDb?.()}
              title="Click to view failure logs and raw data in the Library page"
            >
              <Icon name="alert-triangle" size="xs" />
              <span>Failed: {latestItem.error_message || "Processing error"}</span>
              <span className="view-log-tag">View in Library logs →</span>
            </button>
          </>
        )}
      </div>
      </div>
    </div>
  );
}
