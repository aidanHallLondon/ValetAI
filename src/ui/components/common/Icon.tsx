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
  | "stop"
  | "trash"
  | "drag-handle"
  | "copy"
  | "paste"
  | "upload"
  | "download"
  | "eye"
  | "eye-off"
  | "alert-triangle"
  | "feedback-chat"
  | "check"
  | "info"
  | "sun"
  | "moon"
  | "monitor"
  | "font-size"
  | "folder"
  | "circle"
  | "help-circle"
  | "target"
  | "paperclip"
  | "bolt"
  | "sliders"
  | "antenna"
  | "git-branch"
  | "palette"
  | "layers"
  | "clock"
  | "chevron-up"
  | "arrow-up"
  | "arrow-down"
  | "newspaper"
  | "lightbulb"
  | "plug"
  | "brain"
  | "server"
  | "ruler"
  | "user"
  | "shield"
  | "book-open"
  | "bar-chart"
  | "ban"
  | "hourglass";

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
    name: "stop",
    group: "Sources & Pipeline Controls",
    actualMeaning: "Rounded square stop symbol",
    semanticMeaning: "Stop active article or pipeline processing",
    usedIn: ["PipelineTableRow"],
    styleClass: "valet-icon",
    isStandardStyle: true,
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
    name: "copy",
    group: "Sources & Pipeline Controls",
    actualMeaning: "Two overlapping document sheets",
    semanticMeaning: "Copy a bot's model fallback chain to clipboard",
    usedIn: ["BotRoutingSection"],
    styleClass: "valet-icon",
    isStandardStyle: true,
  },
  {
    name: "paste",
    group: "Sources & Pipeline Controls",
    actualMeaning: "Clipboard with top clip",
    semanticMeaning: "Paste copied model fallback chain onto a compatible bot",
    usedIn: ["BotRoutingSection"],
    styleClass: "valet-icon",
    isStandardStyle: true,
  },
  {
    name: "upload",
    group: "Sources & Pipeline Controls",
    actualMeaning: "Tray with upward arrow",
    semanticMeaning: "Export feeds as OPML XML",
    usedIn: ["GathererSection"],
    styleClass: "valet-icon",
    isStandardStyle: true,
  },
  {
    name: "download",
    group: "Sources & Pipeline Controls",
    actualMeaning: "Tray with downward arrow",
    semanticMeaning: "Import feeds from an OPML XML file",
    usedIn: ["GathererSection"],
    styleClass: "valet-icon",
    isStandardStyle: true,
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
    name: "sun",
    group: "Navigation & Shell",
    actualMeaning: "Sun with radial rays",
    semanticMeaning: "Light color theme mode",
    usedIn: ["ThemeToggle"],
    styleClass: "valet-icon",
    isStandardStyle: true,
  },
  {
    name: "moon",
    group: "Navigation & Shell",
    actualMeaning: "Crescent moon",
    semanticMeaning: "Dark color theme mode",
    usedIn: ["ThemeToggle"],
    styleClass: "valet-icon",
    isStandardStyle: true,
  },
  {
    name: "monitor",
    group: "Navigation & Shell",
    actualMeaning: "Desktop display monitor",
    semanticMeaning: "System auto color theme mode",
    usedIn: ["ThemeToggle"],
    styleClass: "valet-icon",
    isStandardStyle: true,
  },
  {
    name: "font-size",
    group: "Navigation & Shell",
    actualMeaning: "Capital letter A typography glyph",
    semanticMeaning: "Cycle UI reading font size scale",
    usedIn: ["FontSizeToggle"],
    styleClass: "valet-icon",
    isStandardStyle: true,
  },
  {
    name: "folder",
    group: "Navigation & Shell",
    actualMeaning: "Tabbed folder container",
    semanticMeaning: "All articles root view in Categories sidebar",
    usedIn: ["CategoriesView"],
    styleClass: "valet-icon",
    isStandardStyle: true,
  },
  {
    name: "circle",
    group: "Navigation & Shell",
    actualMeaning: "Hollow circle outline",
    semanticMeaning: "Uncategorized items filter in Categories sidebar",
    usedIn: ["CategoriesView"],
    styleClass: "valet-icon",
    isStandardStyle: true,
  },
  {
    name: "help-circle",
    group: "System Status & Feedback",
    actualMeaning: "Question mark inside circle",
    semanticMeaning: "Contextual help or unknown status indicator",
    usedIn: ["UI Help / Unknown State"],
    styleClass: "valet-icon",
    isStandardStyle: true,
  },
  {
    name: "target",
    group: "System Status & Feedback",
    actualMeaning: "Crosshair target reticle",
    semanticMeaning: "Pick or display a tagged DOM element in FeedbackWidget",
    usedIn: ["FeedbackWidget"],
    styleClass: "valet-icon",
    isStandardStyle: true,
  },
  {
    name: "paperclip",
    group: "System Status & Feedback",
    actualMeaning: "Wire paperclip",
    semanticMeaning: "Attach image files or indicate attached screenshots",
    usedIn: ["FeedbackWidget"],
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
  {
    name: "bolt",
    group: "System Status & Feedback",
    actualMeaning: "Lightning bolt",
    semanticMeaning: "System status, fast LLM, or vector scan speed",
    usedIn: ["NavigationSidebar", "ReaderPage", "CuratorAgentTab", "AiSection"],
    styleClass: "valet-icon",
    isStandardStyle: true,
  },
  {
    name: "sliders",
    group: "Navigation & Shell",
    actualMeaning: "Three horizontal tuning sliders",
    semanticMeaning: "My Algorithm rules and ranking preferences",
    usedIn: ["NavigationSidebar"],
    styleClass: "valet-icon",
    isStandardStyle: true,
  },
  {
    name: "antenna",
    group: "Sources & Pipeline Controls",
    actualMeaning: "Broadcast signal antenna",
    semanticMeaning: "Sources & Gatherer ingestion feeds",
    usedIn: ["NavigationSidebar", "AssistantAgentTab"],
    styleClass: "valet-icon",
    isStandardStyle: true,
  },
  {
    name: "git-branch",
    group: "Navigation & Shell",
    actualMeaning: "Branching taxonomy tree nodes",
    semanticMeaning: "Hierarchical Classifier taxonomy tree",
    usedIn: ["NavigationSidebar"],
    styleClass: "valet-icon",
    isStandardStyle: true,
  },
  {
    name: "palette",
    group: "Navigation & Shell",
    actualMeaning: "Artist paint palette",
    semanticMeaning: "Design System & Storybook library",
    usedIn: ["NavigationSidebar"],
    styleClass: "valet-icon",
    isStandardStyle: true,
  },
  {
    name: "layers",
    group: "Feed Reading & Voting",
    actualMeaning: "Stacked diamond layers",
    semanticMeaning: "Story cluster or All Roles overview",
    usedIn: ["AppHeader", "ReaderPage", "AiSection"],
    styleClass: "valet-icon",
    isStandardStyle: true,
  },
  {
    name: "clock",
    group: "System Status & Feedback",
    actualMeaning: "Analog clock face",
    semanticMeaning: "Processing duration or bot timing telemetry",
    usedIn: ["FeedCardMetaRow", "ReaderPage"],
    styleClass: "valet-icon",
    isStandardStyle: true,
  },
  {
    name: "chevron-up",
    group: "Navigation & Shell",
    actualMeaning: "Upward angle bracket",
    semanticMeaning: "Collapse expanded drawer or section",
    usedIn: ["StoryClusterDrawer"],
    styleClass: "valet-icon",
    isStandardStyle: true,
  },
  {
    name: "arrow-up",
    group: "Feed Reading & Voting",
    actualMeaning: "Upward arrow",
    semanticMeaning: "Move rule up or open reader swipe indicator",
    usedIn: ["FeedCard", "AiSection"],
    styleClass: "valet-icon",
    isStandardStyle: true,
  },
  {
    name: "arrow-down",
    group: "Feed Reading & Voting",
    actualMeaning: "Downward arrow",
    semanticMeaning: "Move rule down or close reader hint",
    usedIn: ["ReaderPage", "AiSection"],
    styleClass: "valet-icon",
    isStandardStyle: true,
  },
  {
    name: "newspaper",
    group: "Feed Reading & Voting",
    actualMeaning: "Newspaper broadsheet",
    semanticMeaning: "Article item, empty feed state, or cluster report",
    usedIn: ["FeedView", "StoryClusterDrawer", "PipelineTableRow"],
    styleClass: "valet-icon",
    isStandardStyle: true,
  },
  {
    name: "lightbulb",
    group: "System Status & Feedback",
    actualMeaning: "Glowing lightbulb",
    semanticMeaning: "AI match reason or helpful suggestion",
    usedIn: ["SuggestedSourceRow"],
    styleClass: "valet-icon",
    isStandardStyle: true,
  },
  {
    name: "plug",
    group: "Sources & Pipeline Controls",
    actualMeaning: "Electrical power plug",
    semanticMeaning: "Test AI server connection",
    usedIn: ["AiSection"],
    styleClass: "valet-icon",
    isStandardStyle: true,
  },
  {
    name: "brain",
    group: "Sources & Pipeline Controls",
    actualMeaning: "Stylized brain outline",
    semanticMeaning: "Thinking / Analyst LLM role",
    usedIn: ["AiSection"],
    styleClass: "valet-icon",
    isStandardStyle: true,
  },
  {
    name: "server",
    group: "Sources & Pipeline Controls",
    actualMeaning: "Stacked server rack",
    semanticMeaning: "Available models inventory on AI server",
    usedIn: ["AiSection"],
    styleClass: "valet-icon",
    isStandardStyle: true,
  },
  {
    name: "ruler",
    group: "Sources & Pipeline Controls",
    actualMeaning: "Drafting triangle ruler",
    semanticMeaning: "Embedding vector space configuration",
    usedIn: ["AiSection"],
    styleClass: "valet-icon",
    isStandardStyle: true,
  },
  {
    name: "user",
    group: "Navigation & Shell",
    actualMeaning: "Person head and shoulders",
    semanticMeaning: "User profile & About Me directives",
    usedIn: ["AboutMeTab", "AssistantAgentTab"],
    styleClass: "valet-icon",
    isStandardStyle: true,
  },
  {
    name: "shield",
    group: "System Status & Feedback",
    actualMeaning: "Protective shield",
    semanticMeaning: "Supervisor audit & prompt safety check",
    usedIn: ["AboutMeTab", "AssistantAgentTab"],
    styleClass: "valet-icon",
    isStandardStyle: true,
  },
  {
    name: "book-open",
    group: "Feed Reading & Voting",
    actualMeaning: "Open book pages",
    semanticMeaning: "Library articles analyzed or reading history",
    usedIn: ["AssistantAgentTab", "CuratorAgentTab"],
    styleClass: "valet-icon",
    isStandardStyle: true,
  },
  {
    name: "bar-chart",
    group: "System Status & Feedback",
    actualMeaning: "Three vertical bar columns",
    semanticMeaning: "Synthesized telemetry & usage metrics",
    usedIn: ["AssistantAgentTab"],
    styleClass: "valet-icon",
    isStandardStyle: true,
  },
  {
    name: "ban",
    group: "System Status & Feedback",
    actualMeaning: "Circle with diagonal slash",
    semanticMeaning: "Blocked or triage-discarded item",
    usedIn: ["PipelineTableRow"],
    styleClass: "valet-icon",
    isStandardStyle: true,
  },
  {
    name: "hourglass",
    group: "System Status & Feedback",
    actualMeaning: "Sand hourglass",
    semanticMeaning: "Queued / waiting in processing pipeline",
    usedIn: ["PipelineTableRow"],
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
    case "stop":
      return <rect x="5" y="5" width="14" height="14" rx="2" ry="2" fill="currentColor" stroke="none" />;
    case "copy":
      return (
        <>
          <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
          <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
        </>
      );
    case "paste":
      return (
        <>
          <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
          <rect x="8" y="2" width="8" height="4" rx="1" ry="1" />
        </>
      );
    case "upload":
      return (
        <>
          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
          <polyline points="17 8 12 3 7 8" />
          <line x1="12" y1="3" x2="12" y2="15" />
        </>
      );
    case "download":
      return (
        <>
          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
          <polyline points="7 10 12 15 17 10" />
          <line x1="12" y1="15" x2="12" y2="3" />
        </>
      );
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
    case "sun":
      return (
        <>
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v2" />
          <path d="M12 20v2" />
          <path d="m4.93 4.93 1.41 1.41" />
          <path d="m17.66 17.66 1.41 1.41" />
          <path d="M2 12h2" />
          <path d="M20 12h2" />
          <path d="m6.34 17.66-1.41 1.41" />
          <path d="m19.07 4.93-1.41 1.41" />
        </>
      );
    case "moon":
      return <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />;
    case "monitor":
      return (
        <>
          <rect x="2" y="3" width="20" height="14" rx="2" />
          <line x1="8" y1="21" x2="16" y2="21" />
          <line x1="12" y1="17" x2="12" y2="21" />
        </>
      );
    case "font-size":
      return (
        <>
          <path d="M4 20 11 4l7 16" />
          <path d="M6.5 14h9" />
        </>
      );
    case "folder":
      return (
        <path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z" />
      );
    case "circle":
      return <circle cx="12" cy="12" r="8" />;
    case "help-circle":
      return (
        <>
          <circle cx="12" cy="12" r="10" />
          <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" />
          <line x1="12" y1="17" x2="12.01" y2="17" />
        </>
      );
    case "target":
      return (
        <>
          <circle cx="12" cy="12" r="10" />
          <circle cx="12" cy="12" r="6" />
          <circle cx="12" cy="12" r="2" />
        </>
      );
    case "paperclip":
      return (
        <path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48" />
      );
    case "bolt":
      return <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />;
    case "sliders":
      return (
        <>
          <line x1="4" y1="21" x2="4" y2="14" />
          <line x1="4" y1="10" x2="4" y2="3" />
          <line x1="12" y1="21" x2="12" y2="12" />
          <line x1="12" y1="8" x2="12" y2="3" />
          <line x1="20" y1="21" x2="20" y2="16" />
          <line x1="20" y1="12" x2="20" y2="3" />
          <line x1="1" y1="14" x2="7" y2="14" />
          <line x1="9" y1="8" x2="15" y2="8" />
          <line x1="17" y1="16" x2="23" y2="16" />
        </>
      );
    case "antenna":
      return (
        <>
          <path d="M4.9 19.1C1 15.2 1 8.8 4.9 4.9" />
          <path d="M7.8 16.2c-2.3-2.3-2.3-6.1 0-8.5" />
          <circle cx="12" cy="12" r="2" />
          <path d="M16.2 7.8c2.3 2.3 2.3 6.1 0 8.5" />
          <path d="M19.1 4.9C23 8.8 23 15.1 19.1 19" />
        </>
      );
    case "git-branch":
      return (
        <>
          <line x1="6" y1="3" x2="6" y2="15" />
          <circle cx="18" cy="6" r="3" />
          <circle cx="6" cy="18" r="3" />
          <path d="M18 9a9 9 0 0 1-9 9" />
        </>
      );
    case "palette":
      return (
        <>
          <circle cx="13.5" cy="6.5" r=".5" fill="currentColor" />
          <circle cx="17.5" cy="10.5" r=".5" fill="currentColor" />
          <circle cx="8.5" cy="7.5" r=".5" fill="currentColor" />
          <circle cx="6.5" cy="12.5" r=".5" fill="currentColor" />
          <path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2z" />
        </>
      );
    case "layers":
      return (
        <>
          <polygon points="12 2 2 7 12 12 22 7 12 2" />
          <polyline points="2 17 12 22 22 17" />
          <polyline points="2 12 12 17 22 12" />
        </>
      );
    case "clock":
      return (
        <>
          <circle cx="12" cy="12" r="10" />
          <polyline points="12 6 12 12 16 14" />
        </>
      );
    case "chevron-up":
      return <polyline points="18 15 12 9 6 15" />;
    case "arrow-up":
      return (
        <>
          <line x1="12" y1="19" x2="12" y2="5" />
          <polyline points="5 12 12 5 19 12" />
        </>
      );
    case "arrow-down":
      return (
        <>
          <line x1="12" y1="5" x2="12" y2="19" />
          <polyline points="19 12 12 19 5 12" />
        </>
      );
    case "newspaper":
      return (
        <>
          <path d="M4 22h16a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v16a2 2 0 0 1-2 2Zm0 0a2 2 0 0 1-2-2v-9c0-1.1.9-2 2-2h2" />
          <path d="M18 14h-8" />
          <path d="M15 18h-5" />
          <path d="M10 6h8v4h-8V6Z" />
        </>
      );
    case "lightbulb":
      return (
        <>
          <path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5" />
          <path d="M9 18h6" />
          <path d="M10 22h4" />
        </>
      );
    case "plug":
      return (
        <>
          <path d="M12 22v-5" />
          <path d="M9 8V2" />
          <path d="M15 8V2" />
          <path d="M18 8v5a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4V8Z" />
        </>
      );
    case "brain":
      return (
        <>
          <path d="M9.5 2A2.5 2.5 0 0 1 12 4.5v15a2.5 2.5 0 0 1-4.96.44 2.5 2.5 0 0 1-2.96-3.08 3 3 0 0 1-.34-5.58 2.5 2.5 0 0 1 1.32-4.24 2.5 2.5 0 0 1 1.98-3A2.5 2.5 0 0 1 9.5 2Z" />
          <path d="M14.5 2A2.5 2.5 0 0 0 12 4.5v15a2.5 2.5 0 0 0 4.96.44 2.5 2.5 0 0 0 2.96-3.08 3 3 0 0 0 .34-5.58 2.5 2.5 0 0 0-1.32-4.24 2.5 2.5 0 0 0-1.98-3A2.5 2.5 0 0 0 14.5 2Z" />
        </>
      );
    case "server":
      return (
        <>
          <rect x="2" y="2" width="20" height="8" rx="2" ry="2" />
          <rect x="2" y="14" width="20" height="8" rx="2" ry="2" />
          <line x1="6" y1="6" x2="6.01" y2="6" />
          <line x1="6" y1="18" x2="6.01" y2="18" />
        </>
      );
    case "ruler":
      return (
        <path d="M21.3 15.3a2.4 2.4 0 0 1 0 3.4l-2.6 2.6a2.4 2.4 0 0 1-3.4 0L2.7 8.7a2.41 2.41 0 0 1 0-3.4l2.6-2.6a2.41 2.41 0 0 1 3.4 0Z" />
      );
    case "user":
      return (
        <>
          <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" />
          <circle cx="12" cy="7" r="4" />
        </>
      );
    case "shield":
      return <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />;
    case "book-open":
      return (
        <>
          <path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z" />
          <path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z" />
        </>
      );
    case "bar-chart":
      return (
        <>
          <line x1="18" y1="20" x2="18" y2="10" />
          <line x1="12" y1="20" x2="12" y2="4" />
          <line x1="6" y1="20" x2="6" y2="14" />
        </>
      );
    case "ban":
      return (
        <>
          <circle cx="12" cy="12" r="10" />
          <line x1="4.93" y1="4.93" x2="19.07" y2="19.07" />
        </>
      );
    case "hourglass":
      return (
        <>
          <path d="M5 22h14" />
          <path d="M5 2h14" />
          <path d="M17 22v-4.172a2 2 0 0 0-.586-1.414L12 12l-4.414 4.414A2 2 0 0 0 7 17.828V22" />
          <path d="M7 2v4.172a2 2 0 0 0 .586 1.414L12 12l4.414-4.414A2 2 0 0 0 17 6.172V2" />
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
