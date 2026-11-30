import React from "react";
import { ThumbDownIcon, ThumbUpIcon } from "./VoteIcons";

export interface SteerableChipProps {
  /**
   * Optional category prefix label shown before the bold tag name.
   */
  prefix?: string;
  /**
   * Primary tag or category label.
   */
  label: string;
  /**
   * Optional hover tooltip on the label span.
   */
  labelTitle?: string;
  /**
   * Current steering weight used for warm/cool tinting and badge visibility.
   */
  weight?: number;
  /**
   * Optional formatted weight text overriding the signed numeric display.
   */
  weightDisplay?: string;
  /**
   * Show thumbs up/down icon beside the weight badge.
   */
  showWeightIcon?: boolean;
  /**
   * Apply token-set styling when representing a compound tag set.
   */
  isTokenSet?: boolean;
  /**
   * Callback invoked when clicking the inline downvote button.
   */
  onDownvote: () => void;
  /**
   * Callback invoked when clicking the inline upvote button.
   */
  onUpvote: () => void;
  /**
   * Callback invoked when clicking the remove filter button.
   */
  onRemove: () => void;
  downvoteTitle?: string;
  downvoteAriaLabel?: string;
  upvoteTitle?: string;
  upvoteAriaLabel?: string;
  removeTitle?: string;
  removeAriaLabel?: string;
  className?: string;
}

/**
 * Interactive filter pill displaying a tag, steering weight, inline vote steppers, and remove action.
 */
export function SteerableChip({
  prefix,
  label,
  labelTitle,
  weight = 0,
  weightDisplay,
  showWeightIcon = false,
  isTokenSet = false,
  onDownvote,
  onUpvote,
  onRemove,
  downvoteTitle,
  downvoteAriaLabel,
  upvoteTitle,
  upvoteAriaLabel,
  removeTitle,
  removeAriaLabel,
  className = "",
}: SteerableChipProps) {
  const formattedWeight = weightDisplay ?? (weight > 0 ? `+${weight}` : `${weight}`);

  return (
    <span
      className={`steerable-chip filter-pill-btn pill-primary pill-dynamic ${
        isTokenSet ? "pill-tokenset" : ""
      } ${weight > 0 ? "pill-temp-warm" : weight < 0 ? "pill-temp-cool" : ""} ${className}`.trim()}
    >
      <span className="pill-tag-label" title={labelTitle}>
        {prefix ? `${prefix} ` : null}
        <strong>{label}</strong>
        {weight !== 0 && (
          <span className="pill-temp-indicator">
            {showWeightIcon ? (weight > 0 ? <ThumbUpIcon /> : <ThumbDownIcon />) : null}
            {showWeightIcon ? " " : null}
            {formattedWeight}
          </span>
        )}
      </span>

      <span className="pill-inline-steer">
        <button
          type="button"
          className="pill-steer-btn cool"
          onClick={(e) => {
            e.stopPropagation();
            onDownvote();
          }}
          title={downvoteTitle || `Downvote ${label}`}
          aria-label={downvoteAriaLabel || `Downvote ${label}`}
        >
          <ThumbDownIcon />
        </button>
        <button
          type="button"
          className="pill-steer-btn hot"
          onClick={(e) => {
            e.stopPropagation();
            onUpvote();
          }}
          title={upvoteTitle || `Upvote ${label}`}
          aria-label={upvoteAriaLabel || `Upvote ${label}`}
        >
          <ThumbUpIcon />
        </button>
      </span>

      <button
        type="button"
        className="pill-remove-btn"
        onClick={(e) => {
          e.stopPropagation();
          onRemove();
        }}
        title={removeTitle || `Remove filter ${label}`}
        aria-label={removeAriaLabel || `Remove filter for ${label}`}
      >
        ✕
      </button>
    </span>
  );
}
