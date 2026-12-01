import React from "react";
import { Icon } from "./Icon";

export interface VoteIconProps {
  className?: string;
}

/**
 * Render a monochrome thumbs-up SVG icon for upvote controls (colorable via CSS).
 */
export function ThumbUpIcon({ className = "" }: VoteIconProps) {
  return <Icon name="thumb-up" size="sm" className={`vote-thumb-icon ${className}`.trim()} />;
}

/**
 * Render a monochrome thumbs-down SVG icon for downvote controls (colorable via CSS).
 */
export function ThumbDownIcon({ className = "" }: VoteIconProps) {
  return <Icon name="thumb-down" size="sm" className={`vote-thumb-icon ${className}`.trim()} />;
}

/**
 * Render a monochrome page-with-check SVG icon for mark-as-read gestures (colorable via CSS).
 */
export function PageCheckIcon({ className = "" }: VoteIconProps) {
  return <Icon name="page-check" size="sm" className={`vote-thumb-icon ${className}`.trim()} />;
}

/**
 * Render a monochrome page-with-up-arrow SVG icon for open-article gestures (colorable via CSS).
 */
export function PageOpenIcon({ className = "" }: VoteIconProps) {
  return <Icon name="page-open" size="sm" className={`vote-thumb-icon ${className}`.trim()} />;
}

/**
 * Render a monochrome five-point star SVG icon for favourites filters (colorable via CSS).
 */
export function StarIcon({ className = "" }: VoteIconProps) {
  return <Icon name="star" size="sm" className={`vote-thumb-icon ${className}`.trim()} />;
}

/**
 * Render a monochrome sparkle SVG icon representing new and raw items (colorable via CSS).
 */
export function RawSparkleIcon({ className = "" }: VoteIconProps) {
  return <Icon name="raw-sparkle" size="sm" className={`vote-thumb-icon ${className}`.trim()} />;
}
