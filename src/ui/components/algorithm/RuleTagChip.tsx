import React, { useEffect, useRef } from "react";
import {
  formatRemainingMute,
  type ContentRule,
  type MuteDuration,
  type RuleAction,
} from "../../../utils/preferences";

export interface RuleTagChipProps {
  rule: ContentRule;
  rankInZone: number;
  totalInZone: number;
  impactCount: number;
  isDragging?: boolean;
  insertSide?: "before" | "after" | null;
  isAnyDragging?: boolean;
  isOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  onChangeAction: (action: RuleAction, muteDuration?: MuteDuration) => void;
  onRemove: () => void;
  onShowInFeed?: () => void;
  onDragStart?: (e: React.DragEvent<HTMLDivElement>) => void;
  onDragOver?: (e: React.DragEvent<HTMLDivElement>) => void;
  onDrop?: (e: React.DragEvent<HTMLDivElement>) => void;
  onDragEnd?: () => void;
}

/**
 * Compact draggable rule tag with ghost state, insertion bar, and a single unified hover/tap popover.
 */
export function RuleTagChip({
  rule,
  rankInZone,
  totalInZone,
  impactCount,
  isDragging = false,
  insertSide = null,
  isAnyDragging = false,
  isOpen = false,
  onOpenChange,
  onChangeAction,
  onRemove,
  onShowInFeed,
  onDragStart,
  onDragOver,
  onDrop,
  onDragEnd,
}: RuleTagChipProps) {
  const closeTimerRef = useRef<number | null>(null);

  const clearCloseTimer = () => {
    if (closeTimerRef.current !== null && typeof window !== "undefined") {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  };

  useEffect(() => () => clearCloseTimer(), []);

  const handleMouseEnter = () => {
    if (isAnyDragging) return;
    clearCloseTimer();
    onOpenChange?.(true);
  };

  const handleMouseLeave = () => {
    clearCloseTimer();
    if (typeof window !== "undefined") {
      closeTimerRef.current = window.setTimeout(() => {
        onOpenChange?.(false);
      }, 160);
    }
  };

  const countLabel = `${impactCount} ${impactCount === 1 ? "article" : "articles"}`;
  const muteLabel = rule.action === "block" ? formatRemainingMute(rule.expiresAt) : null;
  const statusDescription =
    rule.action === "more"
      ? `Boosted (#${rankInZone + 1} of ${totalInZone})`
      : rule.action === "less"
        ? `Reduced (#${rankInZone + 1} of ${totalInZone})`
        : `Blocked (${muteLabel})`;

  return (
    <div
      className={`rule-tag-chip is-${rule.action} ${impactCount === 0 ? "is-no-matches" : ""} ${
        isDragging ? "is-ghost" : ""
      } ${
        insertSide === "before" ? "insert-before" : insertSide === "after" ? "insert-after" : ""
      }`}
      draggable
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      onDragStart={(e) => {
        clearCloseTimer();
        onOpenChange?.(false);
        onDragStart?.(e);
      }}
      onDragOver={onDragOver}
      onDrop={onDrop}
      onDragEnd={onDragEnd}
    >
      <button
        type="button"
        className="rule-tag-chip-btn"
        aria-expanded={isOpen}
        onClick={() => onOpenChange?.(!isOpen)}
      >
        <span className="rule-tag-handle" aria-hidden="true">
          ⠿
        </span>
        <span className="rule-tag-kind">{rule.kind}</span>
        <span className="rule-tag-name">{rule.label}</span>
        {muteLabel && muteLabel !== "Forever" && (
          <span className="rule-tag-mute">{muteLabel}</span>
        )}
      </button>

      {/* Single unified hover/tap popover (one open at a time, stays open when hovered) */}
      {isOpen && !isAnyDragging && (
        <div
          className="rule-tag-menu"
          role="dialog"
          aria-label={`Details and actions for ${rule.label}`}
          onMouseEnter={handleMouseEnter}
          onMouseLeave={handleMouseLeave}
        >
          <div className="rule-tag-menu-header">
            <div className="rule-tag-menu-title">
              <span className="rule-tag-kind">{rule.kind}</span>
              <span>{rule.label}</span>
            </div>
            <button
              type="button"
              className="rule-tag-menu-close"
              aria-label="Close"
              onClick={() => onOpenChange?.(false)}
            >
              ×
            </button>
          </div>
          <div className="rule-tag-menu-meta">
            {statusDescription} ·{" "}
            {impactCount === 0 ? "No matches right now" : `Affects ${countLabel}`}
          </div>

          <div className="rule-tag-menu-actions">
            {impactCount > 0 && onShowInFeed && (
              <button
                type="button"
                className="rule-tag-menu-btn is-primary"
                onClick={() => {
                  onOpenChange?.(false);
                  onShowInFeed();
                }}
              >
                Show {countLabel} →
              </button>
            )}
            {rule.action !== "block" ? (
              <button
                type="button"
                className="rule-tag-menu-btn"
                onClick={() => {
                  onOpenChange?.(false);
                  onChangeAction("block", "forever");
                }}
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
                  className="rule-tag-menu-btn"
                  onClick={() => {
                    onOpenChange?.(false);
                    onRemove();
                  }}
                >
                  Unblock
                </button>
              </>
            )}
            <button
              type="button"
              className="rule-tag-menu-btn is-danger"
              onClick={() => {
                onOpenChange?.(false);
                onRemove();
              }}
            >
              Delete rule
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
