import React from "react";

export interface VoteIconProps {
  className?: string;
}

/**
 * Render a monochrome thumbs-up SVG icon for upvote controls.
 */
export function ThumbUpIcon({ className = "" }: VoteIconProps) {
  return (
    <svg
      className={`vote-thumb-icon ${className}`.trim()}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.15}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M7 10v12" />
      <path d="M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z" />
    </svg>
  );
}

/**
 * Render a monochrome thumbs-down SVG icon for downvote controls.
 */
export function ThumbDownIcon({ className = "" }: VoteIconProps) {
  return (
    <svg
      className={`vote-thumb-icon ${className}`.trim()}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.15}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M17 14V2" />
      <path d="M9 18.12 10 14H4.17a2 2 0 0 1-1.92-2.56l2.33-8A2 2 0 0 1 6.5 2H20a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-2.76a2 2 0 0 0-1.79 1.11L12 22a3.13 3.13 0 0 1-3-3.88Z" />
    </svg>
  );
}

/**
 * Render a monochrome page-with-check SVG icon for mark-as-read gestures.
 */
export function PageCheckIcon({ className = "" }: VoteIconProps) {
  return (
    <svg
      className={`vote-thumb-icon ${className}`.trim()}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.15}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z" />
      <path d="M14 2v6h6" />
      <path d="m9 15 2 2 4-4" />
    </svg>
  );
}

/**
 * Render a monochrome page-with-up-arrow SVG icon for open-article gestures.
 */
export function PageOpenIcon({ className = "" }: VoteIconProps) {
  return (
    <svg
      className={`vote-thumb-icon ${className}`.trim()}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.15}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z" />
      <path d="M14 2v6h6" />
      <path d="M12 18v-6" />
      <path d="m9 15 3-3 3 3" />
    </svg>
  );
}

/**
 * Render a monochrome five-point star SVG icon for favourites filters.
 */
export function StarIcon({ className = "" }: VoteIconProps) {
  return (
    <svg
      className={`vote-thumb-icon ${className}`.trim()}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.15}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
    </svg>
  );
}

/**
 * Render a monochrome sparkle SVG icon representing new and raw items.
 */
export function RawSparkleIcon({ className = "" }: VoteIconProps) {
  return (
    <svg
      className={`vote-thumb-icon ${className}`.trim()}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.15}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M11 3a.6.6 0 0 1 1.12 0l1.46 4.46a2 2 0 0 0 1.26 1.26L19.3 10.18a.6.6 0 0 1 0 1.12l-4.46 1.46a2 2 0 0 0-1.26 1.26L12.12 18.48a.6.6 0 0 1-1.12 0l-1.46-4.46a2 2 0 0 0-1.26-1.26L3.82 11.3a.6.6 0 0 1 0-1.12l4.46-1.46a2 2 0 0 0 1.26-1.26Z" />
      <path d="M19 3v3" />
      <path d="M20.5 4.5h-3" />
    </svg>
  );
}
