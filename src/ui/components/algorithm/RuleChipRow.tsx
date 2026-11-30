import React from "react";
import {
  formatRemainingMute,
  type ContentRule,
  type MuteDuration,
  type RuleAction,
} from "../../../utils/preferences";

export interface RuleChipRowProps {
  rule: ContentRule;
  isFirstInPriority?: boolean;
  isLastInPriority?: boolean;
  impactCount: number;
  isDragging?: boolean;
  isDragOver?: boolean;
  onChangeAction: (action: RuleAction, muteDuration?: MuteDuration) => void;
  onMove: (direction: "up" | "down") => void;
  onRemove: () => void;
  onShowInFeed?: () => void;
  onDragStart?: (e: React.DragEvent<HTMLDivElement>) => void;
  onDragOver?: (e: React.DragEvent<HTMLDivElement>) => void;
  onDrop?: (e: React.DragEvent<HTMLDivElement>) => void;
  onDragEnd?: () => void;
}

/**
 * Renders one rule row inside the unified priority list or Blocked & Snoozed section.
 */
export function RuleChipRow({
  rule,
  isFirstInPriority = false,
  isLastInPriority = false,
  impactCount,
  isDragging = false,
  isDragOver = false,
  onChangeAction,
  onMove,
  onRemove,
  onShowInFeed,
  onDragStart,
  onDragOver,
  onDrop,
  onDragEnd,
}: RuleChipRowProps) {
  const isOrderedGroup = rule.action === "more" || rule.action === "less";
  const muteLabel =
    rule.action === "block" ? formatRemainingMute(rule.expiresAt) : null;
  const countLabel = `${impactCount} ${impactCount === 1 ? "article" : "articles"}`;

  return (
    <div
      className={`rule-chip-row is-${rule.action} ${isDragging ? "is-dragging" : ""} ${
        isDragOver ? "is-drag-over" : ""
      }`}
      draggable={isOrderedGroup}
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDrop={onDrop}
      onDragEnd={onDragEnd}
    >
      <div className="rule-chip-main">
        {isOrderedGroup && (
          <div className="rule-order-controls">
            <span
              className="rule-drag-handle"
              title="Drag above or below Normal to adjust priority"
              aria-hidden="true"
            >
              ⠿
            </span>
            <div className="rule-move-group" role="group" aria-label={`Reorder ${rule.label}`}>
              <button
                type="button"
                className="rule-icon-btn"
                disabled={isFirstInPriority}
                onClick={() => onMove("up")}
                title="Move up (more of this)"
                aria-label={`Move ${rule.label} up`}
              >
                ↑
              </button>
              <button
                type="button"
                className="rule-icon-btn"
                disabled={isLastInPriority}
                onClick={() => onMove("down")}
                title="Move down (less of this)"
                aria-label={`Move ${rule.label} down`}
              >
                ↓
              </button>
            </div>
          </div>
        )}

        <span className={`rule-kind-badge is-${rule.kind}`}>{rule.kind}</span>
        <span className="rule-chip-label">{rule.label}</span>

        {muteLabel && (
          <span className="rule-mute-badge" title="Block duration">
            {muteLabel}
          </span>
        )}

        {impactCount > 0 && onShowInFeed ? (
          <button
            type="button"
            className="rule-impact-link"
            onClick={onShowInFeed}
            title={`View ${countLabel} matching ${rule.label} in Feed`}
          >
            {countLabel} →
          </button>
        ) : (
          <span className="rule-impact-text">
            {impactCount === 0 ? "No matches" : countLabel}
          </span>
        )}
      </div>

      <div className="rule-chip-actions">
        {isOrderedGroup ? (
          <button
            type="button"
            className="rule-action-pill is-block-outline"
            onClick={() => onChangeAction("block", "forever")}
            title={`Hide all ${rule.label} articles from your feed`}
          >
            Block
          </button>
        ) : (
          <>
            <select
              className="rule-mute-select"
              aria-label={`Mute duration for ${rule.label}`}
              value={
                !rule.expiresAt
                  ? "forever"
                  : formatRemainingMute(rule.expiresAt).includes("h")
                    ? "24h"
                    : Number.parseInt(formatRemainingMute(rule.expiresAt), 10) <= 8
                      ? "7d"
                      : "30d"
              }
              onChange={(e) => onChangeAction("block", e.target.value as MuteDuration)}
            >
              <option value="24h">24h</option>
              <option value="7d">7 days</option>
              <option value="30d">30 days</option>
              <option value="forever">Forever</option>
            </select>
            <button
              type="button"
              className="rule-link-btn"
              onClick={onRemove}
              title={`Unblock ${rule.label}`}
            >
              Unblock
            </button>
          </>
        )}

        <button
          type="button"
          className="rule-remove-btn"
          onClick={onRemove}
          title={`Delete rule for ${rule.label}`}
          aria-label={`Delete rule for ${rule.label}`}
        >
          <svg
            width="15"
            height="15"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <polyline points="3 6 5 6 21 6" />
            <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
            <path d="M10 11v6" />
            <path d="M14 11v6" />
            <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
          </svg>
        </button>
      </div>
    </div>
  );
}
