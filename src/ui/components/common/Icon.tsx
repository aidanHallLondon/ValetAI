import React from "react";

export type IconUseCaseGroup =
  | "Navigation & Shell"
  | "Feed Reading & Voting"
  | "Layout & View Modes"
  | "Sources & Pipeline Controls"
  | "System Status & Feedback";

export type IconSize = "xs" | "sm" | "md" | "lg";

export type IconName =
  | "brand-mark"
  | "feed"
  | "settings"
  | "menu"
  | "chevron-left"
  | "chevron-right"
  | "chevron-down"
  | "close"
  | "thumb-up"
  | "thumb-down"
  | "page-check"
  | "page-open"
  | "star"
  | "raw-sparkle"
  | "multi-source"
  | "external-link"
  | "rss"
  | "layout-list"
  | "layout-grid"
  | "layout-compact"
  | "search"
  | "plus"
  | "refresh"
  | "tag"
  | "pause"
  | "play"
  | "trash"
  | "drag-handle"
  | "eye"
  | "eye-off"
  | "alert-triangle"
  | "feedback-chat"
  | "check"
  | "info";

export const STANDARD_ICON_CLASS = "valet-icon";

export interface IconMetadata {
  name: IconName;
  group: IconUseCaseGroup;
  actualMeaning: string;
  semanticMeaning: string;
  usedIn: string[];
  styleClass: string;
  isStandardStyle: boolean;
}

export const ICON_GROUPS: IconUseCaseGroup[] = [
  "Navigation & Shell",
  "Feed Reading & Voting",
  "Layout & View Modes",
  "Sources & Pipeline Controls",
  "System Status & Feedback",
];

export const ICON_REGISTRY: IconMetadata[] = [
  // Navigation & Shell
  {
    name: "brand-mark",
    group: "Navigation & Shell",
    actualMeaning: "Valet V monogram rounded square",
    semanticMeaning: "Application brand mark returning to Feed with Categories closed",
    usedIn: ["AppHeader"],
    styleClass: "brand-mark",
    isStandardStyle: false,
  },
  {
    name: "feed",
    group: "Navigation & Shell",
    actualMeaning: "Folded newspaper sheet",
    semanticMeaning: "Switch main view to article Feed",
    usedIn: ["AppHeader"],
    styleClass: "switcher-svg-icon",
    isStandardStyle: false,
  },
  {
    name: "settings",
    group: "Navigation & Shell",
    actualMeaning: "Six-tooth gear cog",
    semanticMeaning: "Switch main view to Settings Command Center",
    usedIn: ["AppHeader"],
    styleClass: "switcher-svg-icon",
    isStandardStyle: false,
  },
  {
    name: "menu",
    group: "Navigation & Shell",
    actualMeaning: "Three horizontal lines",
    semanticMeaning: "Open collapsed Categories or Settings sidebar drawer",
    usedIn: ["AppHeader"],
    styleClass: "drawer-toggle-icon",
    isStandardStyle: false,
  },
  {
    name: "chevron-left",
    group: "Navigation & Shell",
    actualMeaning: "Left-pointing angle bracket",
    semanticMeaning: "Collapse drawer sidebar or go to previous article",
    usedIn: ["AppHeader", "ArticlePagination", "CommandCenter"],
    styleClass: "drawer-toggle-chevron / pagination-btn",
    isStandardStyle: false,
  },
  {
    name: "chevron-right",
    group: "Navigation & Shell",
    actualMeaning: "Right-pointing angle bracket",
    semanticMeaning: "Advance to next article in Reader",
    usedIn: ["ArticlePagination", "ReaderPage"],
    styleClass: "pagination-btn",
    isStandardStyle: false,
  },
  {
    name: "chevron-down",
    group: "Navigation & Shell",
    actualMeaning: "Downward angle bracket",
    semanticMeaning: "Expand or inspect status popover and category titles",
    usedIn: ["CategoriesView"],
    styleClass: "category-caret",
    isStandardStyle: false,
  },
  {
    name: "close",
    group: "Navigation & Shell",
    actualMeaning: "Diagonal X cross",
    semanticMeaning: "Close active modal, dialog, popover, or Reader overlay",
    usedIn: ["Modal", "AppHeader", "FeedbackWidget"],
    styleClass: "feedback-close-btn / valet-modal-close-btn",
    isStandardStyle: false,
  },

  // Feed Reading & Voting
  {
    name: "thumb-up",
    group: "Feed Reading & Voting",
    actualMeaning: "Hand with thumb raised",
    semanticMeaning: "Upvote article topics or boosted card swipe right action",
    usedIn: ["VoteIcons", "VoteControl", "FeedCard", "ConceptVoteRow"],
    styleClass: "vote-thumb-icon",
    isStandardStyle: false,
  },
  {
    name: "thumb-down",
    group: "Feed Reading & Voting",
    actualMeaning: "Hand with thumb lowered",
    semanticMeaning: "Downvote article topics or card swipe left action",
    usedIn: ["VoteIcons", "VoteControl", "FeedCard", "ConceptVoteRow"],
    styleClass: "vote-thumb-icon",
    isStandardStyle: false,
  },
  {
    name: "page-check",
    group: "Feed Reading & Voting",
    actualMeaning: "Document sheet with checkmark",
    semanticMeaning: "Read filter view or swipe-down Mark as Read action",
    usedIn: ["VoteIcons", "FeedFilterBar", "FeedCard", "ReaderPage"],
    styleClass: "vote-thumb-icon",
    isStandardStyle: false,
  },
  {
    name: "page-open",
    group: "Feed Reading & Voting",
    actualMeaning: "Document sheet with upward arrow",
    semanticMeaning: "Swipe-up gesture to open article in Reader overlay",
    usedIn: ["VoteIcons", "FeedCard"],
    styleClass: "vote-thumb-icon",
    isStandardStyle: false,
  },
  {
    name: "star",
    group: "Feed Reading & Voting",
    actualMeaning: "Five-point star outline",
    semanticMeaning: "Favourites filter view or follow multi-article story thread",
    usedIn: ["VoteIcons", "FeedFilterBar", "FeedCard", "ReaderPage"],
    styleClass: "vote-thumb-icon",
    isStandardStyle: false,
  },
  {
    name: "raw-sparkle",
    group: "Feed Reading & Voting",
    actualMeaning: "Four-point AI sparkle",
    semanticMeaning: "New / Raw unprocessed ingested articles filter view",
    usedIn: ["VoteIcons", "FeedFilterBar"],
    styleClass: "vote-thumb-icon",
    isStandardStyle: false,
  },
  {
    name: "multi-source",
    group: "Feed Reading & Voting",
    actualMeaning: "Stacked overlapping document frames",
    semanticMeaning: "Clustered story with multiple contributing sources and article count",
    usedIn: ["SourceBadge"],
    styleClass: "source-badge-multi-icon",
    isStandardStyle: false,
  },
  {
    name: "external-link",
    group: "Feed Reading & Voting",
    actualMeaning: "Square box with top-right arrow",
    semanticMeaning: "Open original publisher article in a new browser tab",
    usedIn: ["AppHeader", "ReaderPage"],
    styleClass: "header-tool-btn external-btn",
    isStandardStyle: false,
  },
  {
    name: "rss",
    group: "Feed Reading & Voting",
    actualMeaning: "Broadcast corner waves and dot",
    semanticMeaning: "RSS feed provenance fallback or link to source feed XML",
    usedIn: ["AppHeader", "SourceBadge", "SourceItemRow", "SuggestedSourceRow"],
    styleClass: "svg-icon / header-tool-btn rss-btn",
    isStandardStyle: false,
  },

  // Layout & View Modes
  {
    name: "layout-list",
    group: "Layout & View Modes",
    actualMeaning: "Two stacked horizontal rectangles",
    semanticMeaning: "Switch feed to editorial Stream list layout",
    usedIn: ["LayoutSwitcher"],
    styleClass: "svg-icon-sm",
    isStandardStyle: false,
  },
  {
    name: "layout-grid",
    group: "Layout & View Modes",
    actualMeaning: "2x2 square grid",
    semanticMeaning: "Switch feed to medium Grid card layout",
    usedIn: ["LayoutSwitcher"],
    styleClass: "svg-icon-sm",
    isStandardStyle: false,
  },
  {
    name: "layout-compact",
    group: "Layout & View Modes",
    actualMeaning: "3x3 dense square matrix",
    semanticMeaning: "Switch feed to Compact multi-column card layout",
    usedIn: ["LayoutSwitcher"],
    styleClass: "svg-icon-sm",
    isStandardStyle: false,
  },
  {
    name: "search",
    group: "Layout & View Modes",
    actualMeaning: "Magnifying glass",
    semanticMeaning: "Keyword search input indicator in header and Settings",
    usedIn: ["AppHeader", "FeedFilterBar"],
    styleClass: "valet-icon",
    isStandardStyle: true,
  },

  // Sources & Pipeline Controls
  {
    name: "plus",
    group: "Sources & Pipeline Controls",
    actualMeaning: "Plus cross symbol",
    semanticMeaning: "Add suggested feed or create a new source",
    usedIn: ["SuggestedSourceRow", "GathererSection"],
    styleClass: "add-suggestion-btn",
    isStandardStyle: false,
  },
  {
    name: "refresh",
    group: "Sources & Pipeline Controls",
    actualMeaning: "Circular arrow loop",
    semanticMeaning: "Re-fetch RSS source, suggestions, or server models",
    usedIn: ["SourceItemRow", "SuggestedSourcesList", "GathererSection", "AiSection"],
    styleClass: "svg-icon-sm / suggested-icon-btn",
    isStandardStyle: false,
  },
  {
    name: "tag",
    group: "Sources & Pipeline Controls",
    actualMeaning: "Price tag with eyelet",
    semanticMeaning: "Run AI tagging or inspect taxonomy tags on a source",
    usedIn: ["SourceItemRow", "ConceptVoteRow"],
    styleClass: "svg-icon-sm",
    isStandardStyle: false,
  },
  {
    name: "pause",
    group: "Sources & Pipeline Controls",
    actualMeaning: "Two vertical bars",
    semanticMeaning: "Pause a source schedule or background processing",
    usedIn: ["SourceItemRow", "SystemStatusSection", "PauseToggle"],
    styleClass: "svg-icon-sm",
    isStandardStyle: false,
  },
  {
    name: "play",
    group: "Sources & Pipeline Controls",
    actualMeaning: "Right-pointing triangle",
    semanticMeaning: "Enable source, resume processing, or start pipeline stage",
    usedIn: ["SourceItemRow", "SystemStatusSection", "PipelineTableRow"],
    styleClass: "svg-icon-sm",
    isStandardStyle: false,
  },
  {
    name: "trash",
    group: "Sources & Pipeline Controls",
    actualMeaning: "Trash bin with lid",
    semanticMeaning: "Delete source or remove database row",
    usedIn: ["SourceItemRow", "GathererSection", "PipelineTableRow"],
    styleClass: "svg-icon-sm danger-icon-btn",
    isStandardStyle: false,
  },
  {
    name: "drag-handle",
    group: "Sources & Pipeline Controls",
    actualMeaning: "2x5 dotted grip column",
    semanticMeaning: "Pointer drag handle for reordering priority or floating dialog",
    usedIn: ["SourceItemRow", "FeedbackWidget"],
    styleClass: "drag-handle-svg",
    isStandardStyle: false,
  },
  {
    name: "eye",
    group: "Sources & Pipeline Controls",
    actualMeaning: "Open eye outline",
    semanticMeaning: "Visible / unmuted topic state or inspect prompt preview",
    usedIn: ["ConceptVoteRow", "PipelineTableRow"],
    styleClass: "valet-icon",
    isStandardStyle: true,
  },
  {
    name: "eye-off",
    group: "Sources & Pipeline Controls",
    actualMeaning: "Eye outline with diagonal slash",
    semanticMeaning: "Muted or hidden topic/entity filter state",
    usedIn: ["ConceptVoteRow"],
    styleClass: "valet-icon",
    isStandardStyle: true,
  },

  // System Status & Feedback
  {
    name: "alert-triangle",
    group: "System Status & Feedback",
    actualMeaning: "Warning triangle with exclamation mark",
    semanticMeaning: "Engine warning, offline AI server, or failing PM2 worker",
    usedIn: ["SystemStatusSection", "ContextualStatusBanner", "NotificationBanner"],
    styleClass: "contextual-status-alert-icon",
    isStandardStyle: false,
  },
  {
    name: "feedback-chat",
    group: "System Status & Feedback",
    actualMeaning: "Speech bubble outline",
    semanticMeaning: "Open floating Feedback & Suggestions panel",
    usedIn: ["FeedbackWidget"],
    styleClass: "feedback-edge-tab",
    isStandardStyle: false,
  },
  {
    name: "check",
    group: "System Status & Feedback",
    actualMeaning: "Single checkmark stroke",
    semanticMeaning: "Confirmation, read article state, or healthy check",
    usedIn: ["Toast", "FeedCard", "AppHeader"],
    styleClass: "valet-icon",
    isStandardStyle: true,
  },
  {
    name: "info",
    group: "System Status & Feedback",
    actualMeaning: "Circle containing lowercase i",
    semanticMeaning: "Informational notice or diagnostic hint",
    usedIn: ["NotificationBanner", "SystemStatusSection"],
    styleClass: "valet-icon",
    isStandardStyle: true,
  },
];

const SIZE_PX_MAP: Record<IconSize, number> = {
  xs: 12,
  sm: 15,
  md: 18,
  lg: 22,
};

export interface IconProps {
  /** Catalogued Valet icon identifier. */
  name: IconName;
  /** Standard scale token sizing (`xs` 12px, `sm` 15px, `md` 18px, `lg` 22px). */
  size?: IconSize;
  /** Custom SVG stroke width override. */
  strokeWidth?: number;
  /** Optional accessible label when icon is not decorative. */
  label?: string;
  /** Additional CSS class names appended after `valet-icon`. */
  className?: string;
}

function renderIconGeometry(name: IconName): React.ReactNode {
  switch (name) {
    case "brand-mark":
      return (
        <>
          <rect x="3" y="3" width="18" height="18" rx="4" />
          <polyline points="8 9 12 15.5 16 9" />
        </>
      );
    case "feed":
      return (
        <>
          <path d="M4 22h16a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v16a2 2 0 0 1-2 2Zm0 0a2 2 0 0 1-2-2v-9c0-1.1.9-2 2-2h2" />
          <path d="M18 14h-8" />
          <path d="M15 18h-5" />
          <path d="M10 6h8v4h-8V6Z" />
        </>
      );
    case "settings":
      return (
        <>
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.6 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.6a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
        </>
      );
    case "menu":
      return (
        <>
          <line x1="4" y1="6" x2="20" y2="6" />
          <line x1="4" y1="12" x2="20" y2="12" />
          <line x1="4" y1="18" x2="20" y2="18" />
        </>
      );
    case "chevron-left":
      return <polyline points="15 18 9 12 15 6" />;
    case "chevron-right":
      return <polyline points="9 18 15 12 9 6" />;
    case "chevron-down":
      return <polyline points="6 9 12 15 18 9" />;
    case "close":
      return (
        <>
          <line x1="18" y1="6" x2="6" y2="18" />
          <line x1="6" y1="6" x2="18" y2="18" />
        </>
      );
    case "thumb-up":
      return (
        <>
          <path d="M7 10v12" />
          <path d="M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z" />
        </>
      );
    case "thumb-down":
      return (
        <>
          <path d="M17 14V2" />
          <path d="M9 18.12 10 14H4.17a2 2 0 0 1-1.92-2.56l2.33-8A2 2 0 0 1 6.5 2H20a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-2.76a2 2 0 0 0-1.79 1.11L12 22a3.13 3.13 0 0 1-3-3.88Z" />
        </>
      );
    case "page-check":
      return (
        <>
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z" />
          <path d="M14 2v6h6" />
          <path d="m9 15 2 2 4-4" />
        </>
      );
    case "page-open":
      return (
        <>
          <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z" />
          <path d="M14 2v6h6" />
          <path d="M12 18v-6" />
          <path d="m9 15 3-3 3 3" />
        </>
      );
    case "star":
      return (
        <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
      );
    case "raw-sparkle":
      return (
        <>
          <path d="M11 3a.6.6 0 0 1 1.12 0l1.46 4.46a2 2 0 0 0 1.26 1.26L19.3 10.18a.6.6 0 0 1 0 1.12l-4.46 1.46a2 2 0 0 0-1.26 1.26L12.12 18.48a.6.6 0 0 1-1.12 0l-1.46-4.46a2 2 0 0 0-1.26-1.26L3.82 11.3a.6.6 0 0 1 0-1.12l4.46-1.46a2 2 0 0 0 1.26-1.26Z" />
          <path d="M19 3v3" />
          <path d="M20.5 4.5h-3" />
        </>
      );
    case "multi-source":
      return (
        <>
          <rect x="2" y="7" width="15" height="14" rx="2" ry="2" />
          <path d="M6 3h13a2 2 0 0 1 2 2v13" />
        </>
      );
    case "external-link":
      return (
        <>
          <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
          <polyline points="15 3 21 3 21 9" />
          <line x1="10" y1="14" x2="21" y2="3" />
        </>
      );
    case "rss":
      return (
        <>
          <path d="M4 11a9 9 0 0 1 9 9" />
          <path d="M4 4a16 16 0 0 1 16 16" />
          <circle cx="5" cy="19" r="1.25" fill="currentColor" />
        </>
      );
    case "layout-list":
      return (
        <>
          <rect x="3" y="4" width="18" height="6.5" rx="1.5" />
          <rect x="3" y="13.5" width="18" height="6.5" rx="1.5" />
        </>
      );
    case "layout-grid":
      return (
        <>
          <rect x="3" y="3" width="7.5" height="7.5" rx="1.5" />
          <rect x="13.5" y="3" width="7.5" height="7.5" rx="1.5" />
          <rect x="13.5" y="13.5" width="7.5" height="7.5" rx="1.5" />
          <rect x="3" y="13.5" width="7.5" height="7.5" rx="1.5" />
        </>
      );
    case "layout-compact":
      return (
        <>
          <rect x="3" y="3" width="4.5" height="4.5" rx="1" />
          <rect x="9.75" y="3" width="4.5" height="4.5" rx="1" />
          <rect x="16.5" y="3" width="4.5" height="4.5" rx="1" />
          <rect x="3" y="9.75" width="4.5" height="4.5" rx="1" />
          <rect x="9.75" y="9.75" width="4.5" height="4.5" rx="1" />
          <rect x="16.5" y="9.75" width="4.5" height="4.5" rx="1" />
          <rect x="3" y="16.5" width="4.5" height="4.5" rx="1" />
          <rect x="9.75" y="16.5" width="4.5" height="4.5" rx="1" />
          <rect x="16.5" y="16.5" width="4.5" height="4.5" rx="1" />
        </>
      );
    case "search":
      return (
        <>
          <circle cx="11" cy="11" r="7" />
          <line x1="21" y1="21" x2="16.65" y2="16.65" />
        </>
      );
    case "plus":
      return (
        <>
          <line x1="12" y1="5" x2="12" y2="19" />
          <line x1="5" y1="12" x2="19" y2="12" />
        </>
      );
    case "refresh":
      return (
        <>
          <path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
          <path d="M3 3v5h5" />
          <path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16" />
          <path d="M16 21h5v-5" />
        </>
      );
    case "tag":
      return (
        <>
          <path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z" />
          <circle cx="7.5" cy="7.5" r="1" fill="currentColor" />
        </>
      );
    case "pause":
      return (
        <>
          <rect x="6" y="4" width="4" height="16" />
          <rect x="14" y="4" width="4" height="16" />
        </>
      );
    case "play":
      return <polygon points="6 4 20 12 6 20 6 4" />;
    case "trash":
      return (
        <>
          <polyline points="3 6 5 6 21 6" />
          <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
          <line x1="10" y1="11" x2="10" y2="17" />
          <line x1="14" y1="11" x2="14" y2="17" />
        </>
      );
    case "drag-handle":
      return (
        <>
          <circle cx="9" cy="5" r="1.2" fill="currentColor" />
          <circle cx="15" cy="5" r="1.2" fill="currentColor" />
          <circle cx="9" cy="10" r="1.2" fill="currentColor" />
          <circle cx="15" cy="10" r="1.2" fill="currentColor" />
          <circle cx="9" cy="15" r="1.2" fill="currentColor" />
          <circle cx="15" cy="15" r="1.2" fill="currentColor" />
          <circle cx="9" cy="20" r="1.2" fill="currentColor" />
          <circle cx="15" cy="20" r="1.2" fill="currentColor" />
        </>
      );
    case "eye":
      return (
        <>
          <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z" />
          <circle cx="12" cy="12" r="3" />
        </>
      );
    case "eye-off":
      return (
        <>
          <path d="M9.88 9.88a3 3 0 1 0 4.24 4.24" />
          <path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68" />
          <path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61" />
          <line x1="2" y1="2" x2="22" y2="22" />
        </>
      );
    case "alert-triangle":
      return (
        <>
          <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
          <line x1="12" y1="9" x2="12" y2="13" />
          <line x1="12" y1="17" x2="12.01" y2="17" />
        </>
      );
    case "feedback-chat":
      return (
        <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
      );
    case "check":
      return <polyline points="20 6 9 17 4 12" />;
    case "info":
      return (
        <>
          <circle cx="12" cy="12" r="10" />
          <line x1="12" y1="16" x2="12" y2="12" />
          <line x1="12" y1="8" x2="12.01" y2="8" />
        </>
      );
  }
}

/**
 * Renders a Valet monochrome system SVG icon at a consistent tokenized size.
 */
export function Icon({
  name,
  size = "sm",
  strokeWidth = 2.15,
  label,
  className = "",
}: IconProps) {
  const px = SIZE_PX_MAP[size];
  const isDecorative = !label;

  return (
    <svg
      className={`${STANDARD_ICON_CLASS} ${STANDARD_ICON_CLASS}-${size} ${className}`.trim()}
      width={px}
      height={px}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      role={isDecorative ? undefined : "img"}
      aria-label={label}
      aria-hidden={isDecorative ? "true" : undefined}
    >
      {renderIconGeometry(name)}
    </svg>
  );
}
