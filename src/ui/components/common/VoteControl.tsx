import React from "react";
import { ThumbDownIcon, ThumbUpIcon } from "./VoteIcons";

export interface VoteControlProps {
  vote?: "hot" | "not" | "up" | "down" | null;
  onVote: (direction: "hot" | "not") => void;
  size?: "sm" | "md";
  centerSlot?: React.ReactNode;
  downTitle?: string;
  upTitle?: string;
  downAriaLabel?: string;
  upAriaLabel?: string;
  stopPropagation?: boolean;
  className?: string;
  ariaLabel?: string;
}

export function VoteControl({
  vote,
  onVote,
  size = "md",
  centerSlot,
  downTitle,
  upTitle,
  downAriaLabel = "Downvote",
  upAriaLabel = "Upvote",
  stopPropagation = true,
  className = "",
  ariaLabel = "Article rating",
}: VoteControlProps) {
  const isUpvoted = vote === "hot" || vote === "up";
  const isDownvoted = vote === "not" || vote === "down";

  return (
    <div
      className={`vote-buttons-group vote-control ${size === "sm" ? "size-sm" : ""} ${className}`.trim()}
      role="group"
      aria-label={ariaLabel}
    >
      <button
        type="button"
        className={`vote-circle-btn vote-btn-down ${isDownvoted ? "is-active" : ""}`}
        onClick={(e) => {
          if (stopPropagation) e.stopPropagation();
          onVote("not");
        }}
        title={
          downTitle ||
          (isDownvoted
            ? "Downvoted (Click to remove vote)"
            : "Downvote (Not interested)")
        }
        aria-pressed={isDownvoted}
        aria-label={downAriaLabel}
      >
        <ThumbDownIcon />
      </button>

      {centerSlot}

      <button
        type="button"
        className={`vote-circle-btn vote-btn-up ${isUpvoted ? "is-active" : ""}`}
        onClick={(e) => {
          if (stopPropagation) e.stopPropagation();
          onVote("hot");
        }}
        title={
          upTitle ||
          (isUpvoted
            ? "Upvoted (Click to remove vote)"
            : "Upvote (High interest)")
        }
        aria-pressed={isUpvoted}
        aria-label={upAriaLabel}
      >
        <ThumbUpIcon />
      </button>
    </div>
  );
}

