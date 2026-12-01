import React from "react";
import { Icon } from "./Icon";

export type FeedLayoutMode = "list" | "grid" | "compact";

export interface LayoutSwitcherProps {
  /**
   * Currently active layout mode.
   */
  layoutMode: FeedLayoutMode;
  /**
   * Callback fired when layout mode changes.
   */
  onChangeLayoutMode: (mode: FeedLayoutMode) => void;
  /**
   * Optional custom wrapper class name.
   */
  className?: string;
}

/**
 * Renders a 3-mode segmented layout switcher for the article feed.
 * Toggles between list, grid, and compact layout views.
 */
export function LayoutSwitcher({
  layoutMode,
  onChangeLayoutMode,
  className = "",
}: LayoutSwitcherProps) {
  return (
    <div
      className={`layout-switcher layout-switcher-group compact-switcher ${className}`.trim()}
      role="group"
      aria-label="Reading layout mode"
    >
      <button
        type="button"
        className={`layout-toggle-btn ${layoutMode === "list" ? "active" : ""}`}
        onClick={() => onChangeLayoutMode("list")}
        title="Stream View (Editorial with summary)"
        aria-label="Stream layout"
        aria-pressed={layoutMode === "list"}
      >
        <Icon name="layout-list" size="sm" strokeWidth={2.2} className="svg-icon-sm" />
      </button>

      <button
        type="button"
        className={`layout-toggle-btn ${layoutMode === "grid" ? "active" : ""}`}
        onClick={() => onChangeLayoutMode("grid")}
        title="Grid View (Cards with summary)"
        aria-label="Grid layout"
        aria-pressed={layoutMode === "grid"}
      >
        <Icon name="layout-grid" size="sm" strokeWidth={2.2} className="svg-icon-sm" />
      </button>

      <button
        type="button"
        className={`layout-toggle-btn ${layoutMode === "compact" ? "active" : ""}`}
        onClick={() => onChangeLayoutMode("compact")}
        title="Compact Grid (Dense, title only)"
        aria-label="Compact grid layout"
        aria-pressed={layoutMode === "compact"}
      >
        <Icon name="layout-compact" size="sm" strokeWidth={2.2} className="svg-icon-sm" />
      </button>
    </div>
  );
}

