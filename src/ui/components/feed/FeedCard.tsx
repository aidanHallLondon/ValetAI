import React, { useState, useRef, useEffect } from "react";
import type { HydratedContentRecord } from "../../../db/schema";
import { formatDateTime, formatHumanAge } from "../../utils/time";
import { SourceBadge } from "../common/SourceBadge";
import { PageCheckIcon, PageOpenIcon, ThumbDownIcon, ThumbUpIcon } from "../common/VoteIcons";
import { VoteControl } from "../common/VoteControl";
import { Icon } from "../common/Icon";
import { extractArticleNarrative } from "../../utils/articleNarrative";
import { classifyAppStatusItem } from "../../utils/statusAlertPriority";
import type { SettingsTab } from "../../utils/settingsNavigation";
import { useSystemHealth } from "../../context/SystemHealthContext";
import {
  TagPreferencesState,
  calculateArticleEffectiveScore,
  filterCleanEntities,
  getArticleVote,
  ArticleScoreResult,
} from "../../utils/algorithm";
import {
  CARD_GESTURE_THRESHOLDS,
  computeAxisHintDelayMs,
  loadGestureAxisUsage,
  readHintDelayTokens,
  recordGestureAxisUsage,
  resolveCardGestureAction,
  resolveCardGestureCommit,
  resolveVoteSwipeDirection,
  type CardDismissDirection,
  type CardGestureAxis,
  type CardGestureDirection,
} from "../../utils/cardGestures";

export interface FeedCardExtraTag {
  label: string;
  tooltip?: string;
  active?: boolean;
  onClick?: (event?: React.MouseEvent) => void;
}

export interface FeedCardProps {
  item: HydratedContentRecord;
  preferences: TagPreferencesState;
  scoreData?: ArticleScoreResult;
  onSelect: (item: HydratedContentRecord) => void;
  onFilterBySource?: (sourceName: string, event?: React.MouseEvent) => void;
  onFilterByEntity?: (entity: string, event?: React.MouseEvent) => void;
  onToggleFollowStory?: (storyId: number) => void;
  onToggleRead?: (id: number, isRead: boolean) => void;
  layoutMode?: "list" | "grid" | "compact";
  rating?: "hot" | "not" | null;
  onRate?: (item: HydratedContentRecord, rating: "hot" | "not") => void;
  onAdjustTagTemperature?: (tagName: string, delta: number) => void;
  onSwipeDismiss?: (item: HydratedContentRecord, direction: CardGestureDirection) => void;
  onOpenSettingsTab?: (tab: SettingsTab) => void;
  isDismissed?: boolean;
  tumblingDirection?: CardDismissDirection | null;
  isCollapsing?: boolean;
  extraTags?: FeedCardExtraTag[];
}

export function FeedCard({
  item,
  preferences,
  scoreData,
  onSelect,
  onFilterBySource,
  onFilterByEntity,
  onToggleFollowStory,
  onToggleRead,
  layoutMode = "list",
  rating = null,
  onRate,
  onSwipeDismiss,
  onOpenSettingsTab,
  isDismissed = false,
  tumblingDirection = null,
  isCollapsing = false,
  extraTags = [],
}: FeedCardProps) {
  const analysis = item.analysis;
  const isRaw = item.status === "pending" || item.status === "processing";
  const narrative = extractArticleNarrative(item);
  const title = narrative.headline;
  const summary = narrative.opening;
  const sourceName = item.source_name || "Direct Ingestion";
  const statusAlert = classifyAppStatusItem(item);
  const isPinnedStatusAlert = Boolean(
    statusAlert && (statusAlert.kind === "error" || statusAlert.kind === "warning")
  );
  const systemHealth = useSystemHealth();
  const agentProc = systemHealth.health?.processes?.find((p) => p.name === "agent");
  const canRetryFailedAgents = Boolean(
    statusAlert?.isAgent &&
    systemHealth.health?.aiServer?.online !== false &&
    (agentProc?.recentFailures ?? 0) > 0
  );

  const isSuggestedSourceItem = item.source_url === "valet://system/suggestions";
  const suggestedMeta = React.useMemo(() => {
    if (!isSuggestedSourceItem) return null;
    const text = item.raw_text || "";
    const matchLine = (prefix: string) => {
      const m = text.match(new RegExp(`^${prefix}:\\s*(.+)$`, "m"));
      return m ? m[1].trim() : "";
    };
    const feedUrl = matchLine("Feed URL");
    const siteUrl = matchLine("Site URL");
    let domain = "";
    try {
      domain = new URL(siteUrl || feedUrl).hostname.replace(/^www\./, "");
    } catch {
      domain = "";
    }
    return {
      feedUrl,
      siteUrl,
      domain,
      category: matchLine("Category"),
      suggestionId: matchLine("Suggestion ID"),
      suitability: matchLine("Suitability"),
    };
  }, [isSuggestedSourceItem, item.raw_text]);

  const renderSuggestionHero = (compactMode = false) => {
    if (!isSuggestedSourceItem || !suggestedMeta) return null;
    const catKey = (suggestedMeta.category || "").toLowerCase();
    const toneClass = catKey.includes("design") || catKey.includes("ux")
      ? "tone-violet"
      : catKey.includes("science")
        ? "tone-emerald"
        : catKey.includes("security")
          ? "tone-amber"
          : catKey.includes("culture") || catKey.includes("writing")
            ? "tone-rose"
            : catKey.includes("news") || catKey.includes("europe") || catKey.includes("uk")
              ? "tone-teal"
              : "tone-blue";

    const matchPct = Math.max(
      0,
      Math.min(100, parseInt(suggestedMeta.suitability, 10) || 0)
    );

    return (
      <div className={`feed-suggestion-hero ${toneClass} ${compactMode ? "is-compact" : ""}`}>
        <div className="feed-suggestion-hero-main">
          <div className="feed-suggestion-hero-icon-tile">
            {item.image_url && !imageFailed ? (
              <img
                src={item.image_url}
                alt=""
                className="feed-suggestion-favicon"
                loading="lazy"
                draggable={false}
                onError={() => setImageFailed(true)}
              />
            ) : (
              <span className="feed-suggestion-initial" aria-hidden="true">
                {(title.trim()[0] || "S").toUpperCase()}
              </span>
            )}
          </div>
          <div className="feed-suggestion-hero-meta">
            {suggestedMeta.domain && (
              <span className="feed-suggestion-domain">{suggestedMeta.domain}</span>
            )}
            {suggestedMeta.suitability && (
              <span className="feed-suggestion-match-pill">
                {suggestedMeta.suitability} match
              </span>
            )}
          </div>
        </div>
        {suggestedMeta.suitability && (
          <div
            className="feed-suggestion-match-bar-track"
            role="progressbar"
            aria-label={`Match score ${matchPct}%`}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={matchPct}
          >
            <div
              className="feed-suggestion-match-bar-fill"
              style={{ width: `${matchPct}%` }}
            />
          </div>
        )}
      </div>
    );
  };
  const [suggestionStatus, setSuggestionStatus] = useState<
    "idle" | "subscribing" | "subscribed" | "dismissing" | "dismissed"
  >("idle");

  // Story threading, multi-source aggregation & follow state
  const isFollowed = Boolean(item.is_followed);
  const childArticles = item.child_articles || [];
  const hasChildArticles = childArticles.length > 0;
  const totalArticleCount = 1 + childArticles.length;
  const sourcesList = item.sources && item.sources.length > 0 ? item.sources : [sourceName];
  const isMultiSource = sourcesList.length > 1;
  const badgeArticleCount = totalArticleCount > 1 ? totalArticleCount : undefined;
  const handleSourceBadgeClick = isMultiSource
    ? (e: React.MouseEvent) => {
      e.stopPropagation();
      onSelect(item);
    }
    : onFilterBySource
      ? (e: React.MouseEvent) => {
        e.stopPropagation();
        onFilterBySource(sourceName);
      }
      : undefined;

  // Compute effective relevance score & plain-language reasons
  const score = scoreData || calculateArticleEffectiveScore(item, preferences);

  // Determine current active vote state
  const activeVote =
    getArticleVote(preferences, item.id) ||
    (rating === "hot" ? "up" : rating === "not" ? "down" : null);
  const isUpvoted = activeVote === "up";
  const isDownvoted = activeVote === "down";

  // Compute human-readable relative age
  const ageDisplay = formatHumanAge(item.published_at || item.created_at);
  const [imageFailed, setImageFailed] = useState(false);
  useEffect(() => {
    setImageFailed(false);
  }, [item.image_url]);

  // Favicon URL from domain
  let domain = "";
  if (item.source_url) {
    try {
      const u = new URL(item.source_url);
      domain = u.hostname.replace(/^feeds\./, "").replace(/^bbci\./, "bbc.");
      if (domain.includes("bbc")) domain = "bbc.co.uk";
    } catch {
      domain = "";
    }
  }
  const faviconUrl = domain
    ? `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=64`
    : null;

  // Extract clean key entity tags for the footer (excluding stopwords and duplicates of extraTags)
  const extraTagSet = new Set(extraTags.map((t) => t.label.trim().toLowerCase()));
  const cardTags = filterCleanEntities(analysis?.keyEntities, item.source_name)
    .filter((ent) => !extraTagSet.has(ent.toLowerCase()))
    .slice(0, 4);

  // Swipe / Drag gesture handling & axis-progressive press-down hint state
  const [dragOffset, setDragOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isPressed, setIsPressed] = useState<boolean>(false);
  const [showHorizontalHints, setShowHorizontalHints] = useState<boolean>(false);
  const [showVerticalHints, setShowVerticalHints] = useState<boolean>(false);
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [activeAxis, setActiveAxis] = useState<CardGestureAxis | null>(null);
  const [localTumbling, setLocalTumbling] = useState<CardDismissDirection | null>(null);
  const [showWhyPopover, setShowWhyPopover] = useState(false);

  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const articleRef = useRef<HTMLElement | null>(null);
  const startPosRef = useRef<{
    x: number;
    y: number;
    time: number;
    pointerType: string;
  }>({ x: 0, y: 0, time: 0, pointerType: "mouse" });
  const lockedAxisRef = useRef<CardGestureAxis | null>(null);
  const isPointerDownRef = useRef<boolean>(false);
  const suppressNextClickRef = useRef<boolean>(false);
  const horizHintTimerRef = useRef<number | null>(null);
  const vertHintTimerRef = useRef<number | null>(null);

  const clearHintTimers = () => {
    if (typeof window === "undefined") return;
    if (horizHintTimerRef.current !== null) {
      window.clearTimeout(horizHintTimerRef.current);
      horizHintTimerRef.current = null;
    }
    if (vertHintTimerRef.current !== null) {
      window.clearTimeout(vertHintTimerRef.current);
      vertHintTimerRef.current = null;
    }
  };

  useEffect(() => () => clearHintTimers(), []);

  // If dismissed from parent props or locally
  const effectiveTumble = tumblingDirection || localTumbling;

  // Reset local state if parent undoes dismissal
  useEffect(() => {
    if (!tumblingDirection && !isDismissed) {
      setLocalTumbling(null);
      setDragOffset({ x: 0, y: 0 });
      setActiveAxis(null);
      setIsPressed(false);
    }
  }, [tumblingDirection, isDismissed]);

  // Prevent dismissed cards from receiving Tab focus during the pause window
  useEffect(() => {
    const articleEl = articleRef.current;
    if (articleEl) {
      articleEl.inert = Boolean(effectiveTumble);
    }
  }, [effectiveTumble]);

  const handoffFocusOnDismiss = () => {
    if (typeof document === "undefined") return;
    const activeEl = document.activeElement as HTMLElement | null;
    const wrapperEl = wrapperRef.current;
    if (!activeEl || !wrapperEl || !wrapperEl.contains(activeEl)) return;

    let isKeyboardFocus = false;
    try {
      isKeyboardFocus = Boolean(activeEl.matches?.(":focus-visible"));
    } catch {
      isKeyboardFocus = false;
    }

    if (!isKeyboardFocus) {
      activeEl.blur();
      return;
    }

    const streamEl = wrapperEl.closest(".feed-stream") as HTMLElement | null;
    if (streamEl) {
      const cards = Array.from(
        streamEl.querySelectorAll<HTMLElement>(".feed-card-wrapper:not(.is-dismissed)")
      );
      const currentIdx = cards.indexOf(wrapperEl);
      const nextCard =
        (currentIdx !== -1 ? cards[currentIdx + 1] ?? cards[currentIdx - 1] : cards[0]) ?? null;
      const nextTarget = nextCard?.querySelector<HTMLElement>(".title-link-btn, button") ?? streamEl;
      nextTarget.focus({ preventScroll: true });
      return;
    }

    activeEl.blur();
  };

  // Ensure press hints never stay stuck if the window loses focus during a hold
  useEffect(() => {
    if (!isPressed) return;
    const resetPress = () => {
      clearHintTimers();
      isPointerDownRef.current = false;
      lockedAxisRef.current = null;
      setIsPressed(false);
      setShowHorizontalHints(false);
      setShowVerticalHints(false);
      setIsDragging(false);
      setActiveAxis(null);
      setDragOffset({ x: 0, y: 0 });
    };
    window.addEventListener("blur", resetPress);
    return () => window.removeEventListener("blur", resetPress);
  }, [isPressed]);

  const handlePointerDown = (e: React.PointerEvent<HTMLElement>) => {
    if (effectiveTumble || isPinnedStatusAlert) return;
    // Allow title button to initiate card gestures while excluding inner control buttons/chips
    const target = e.target as HTMLElement | null;
    if (
      target?.closest(
        "button:not(.title-link-btn), a, input, select, textarea, [role='button']"
      )
    ) {
      return;
    }
    if (e.button !== 0) return;

    clearHintTimers();
    setShowHorizontalHints(false);
    setShowVerticalHints(false);
    suppressNextClickRef.current = false;
    isPointerDownRef.current = true;
    lockedAxisRef.current = null;
    startPosRef.current = {
      x: e.clientX,
      y: e.clientY,
      time: performance.now(),
      pointerType: e.pointerType || "mouse",
    };
    setActiveAxis(null);
    setIsPressed(true);

    if (typeof window !== "undefined") {
      const { baseDelayMs, shortDelayMs } = readHintDelayTokens();
      const usage = loadGestureAxisUsage();
      const horizDelay = computeAxisHintDelayMs(usage.horizontal, baseDelayMs, shortDelayMs);
      const vertDelay = computeAxisHintDelayMs(usage.vertical, baseDelayMs, shortDelayMs);
      horizHintTimerRef.current = window.setTimeout(() => {
        horizHintTimerRef.current = null;
        if (isPointerDownRef.current && !lockedAxisRef.current) {
          setShowHorizontalHints(true);
        }
      }, horizDelay);
      vertHintTimerRef.current = window.setTimeout(() => {
        vertHintTimerRef.current = null;
        if (isPointerDownRef.current && !lockedAxisRef.current) {
          setShowVerticalHints(true);
        }
      }, vertDelay);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLElement>) => {
    if (!isPointerDownRef.current || effectiveTumble) return;

    const diffX = e.clientX - startPosRef.current.x;
    const diffY = e.clientY - startPosRef.current.y;

    if (lockedAxisRef.current === null) {
      const absX = Math.abs(diffX);
      const absY = Math.abs(diffY);
      if (absY > CARD_GESTURE_THRESHOLDS.lockDistancePx && absY > absX) {
        clearHintTimers();
        if (startPosRef.current.pointerType === "touch") {
          // Keep vertical touch scrolling smooth instead of locking vertical card drag
          isPointerDownRef.current = false;
          setIsPressed(false);
          setShowHorizontalHints(false);
          setShowVerticalHints(false);
          setActiveAxis(null);
          return;
        }
        lockedAxisRef.current = "vertical";
        suppressNextClickRef.current = true;
        try {
          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        } catch { }
        setActiveAxis("vertical");
        setIsDragging(true);
      } else if (absX > CARD_GESTURE_THRESHOLDS.lockDistancePx) {
        clearHintTimers();
        lockedAxisRef.current = "horizontal";
        suppressNextClickRef.current = true;
        try {
          (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        } catch { }
        setActiveAxis("horizontal");
        setIsDragging(true);
      }
    }

    if (lockedAxisRef.current === "horizontal") {
      const clampedX = Math.max(
        -CARD_GESTURE_THRESHOLDS.horizontalMaxDragPx,
        Math.min(CARD_GESTURE_THRESHOLDS.horizontalMaxDragPx, diffX)
      );
      setDragOffset({ x: clampedX, y: 0 });
    } else if (lockedAxisRef.current === "vertical") {
      const clampedY = Math.max(
        -CARD_GESTURE_THRESHOLDS.verticalMaxDragPx,
        Math.min(CARD_GESTURE_THRESHOLDS.verticalMaxDragPx, diffY)
      );
      setDragOffset({ x: 0, y: clampedY });
    }
  };

  const handlePointerLeave = () => {
    if (isPointerDownRef.current && !lockedAxisRef.current) {
      clearHintTimers();
      isPointerDownRef.current = false;
      setIsPressed(false);
      setShowHorizontalHints(false);
      setShowVerticalHints(false);
      setActiveAxis(null);
    }
  };

  const handlePointerEnd = (e: React.PointerEvent<HTMLElement>) => {
    clearHintTimers();
    setIsPressed(false);
    setShowHorizontalHints(false);
    setShowVerticalHints(false);
    if (!isPointerDownRef.current) return;
    isPointerDownRef.current = false;
    setIsDragging(false);

    try {
      if ((e.currentTarget as HTMLElement).hasPointerCapture(e.pointerId)) {
        (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
      }
    } catch { }

    const activeLockedAxis = lockedAxisRef.current;

    if (e.type !== "pointercancel" && activeLockedAxis) {
      const rawDx = activeLockedAxis === "horizontal" ? e.clientX - startPosRef.current.x : 0;
      const rawDy = activeLockedAxis === "vertical" ? e.clientY - startPosRef.current.y : 0;
      const elapsedMs = performance.now() - startPosRef.current.time;
      const commitDirection = resolveCardGestureCommit(
        rawDx,
        rawDy,
        elapsedMs,
        activeLockedAxis
      );

      if (commitDirection) {
        recordGestureAxisUsage(commitDirection);
        suppressNextClickRef.current = true;
        lockedAxisRef.current = null;
        setActiveAxis(null);

        if (resolveCardGestureAction(commitDirection) === "open") {
          setDragOffset({ x: 0, y: 0 });
          setTimeout(() => {
            suppressNextClickRef.current = false;
          }, 80);
          onSelect(item);
          return;
        }

        setLocalTumbling(commitDirection);
        onSwipeDismiss?.(item, commitDirection);
        return;
      }
    }

    if (activeLockedAxis) {
      suppressNextClickRef.current = true;
      setTimeout(() => {
        suppressNextClickRef.current = false;
      }, 80);
    }

    setDragOffset({ x: 0, y: 0 });
    setActiveAxis(null);
    lockedAxisRef.current = null;
  };

  const handleTitleClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    clearHintTimers();
    setIsPressed(false);
    setShowHorizontalHints(false);
    setShowVerticalHints(false);
    if (suppressNextClickRef.current || effectiveTumble) {
      suppressNextClickRef.current = false;
      return;
    }
    onSelect(item);
  };

  const isUpvoteArmed = dragOffset.x > CARD_GESTURE_THRESHOLDS.horizontalCommitPx;
  const isDownvoteArmed = dragOffset.x < -CARD_GESTURE_THRESHOLDS.horizontalCommitPx;
  const isReadArmed = dragOffset.y > CARD_GESTURE_THRESHOLDS.downCommitPx;
  const isOpenArmed = dragOffset.y < CARD_GESTURE_THRESHOLDS.upCommitPx;
  const isSwipingLeft = activeAxis === "horizontal" && dragOffset.x < 0;
  const isSwipingRight = activeAxis === "horizontal" && dragOffset.x > 0;
  const isSwipeArmed = isDownvoteArmed || isUpvoteArmed;
  const isSwipingUp = activeAxis === "vertical" && dragOffset.y < 0;
  const isSwipingDown = activeAxis === "vertical" && dragOffset.y > 0;
  const isVerticalReadSlot =
    isSwipingDown || effectiveTumble === "down" || effectiveTumble === "read";
  const isVerticalOpenSlot = isSwipingUp;

  const totalAdjustment = score.sourceMultiplier * score.ruleMultiplier - 1;
  const isWarmArticle = totalAdjustment > 0.05;
  const isCoolArticle = totalAdjustment < -0.05;
  const isHorizontalHintsVisible = showHorizontalHints || activeAxis === "horizontal";
  const isVerticalHintsVisible = showVerticalHints || activeAxis === "vertical";
  const hasVisualHeader =
    isSuggestedSourceItem || Boolean(item.image_url && !imageFailed);

  return (
    <div
      ref={wrapperRef}
      data-card-id={item.id}
      className={`feed-card-wrapper feed-card-wrapper-${layoutMode} ${effectiveTumble ? "is-dismissed" : ""
        } ${isCollapsing ? "is-collapsing" : ""}`}
    >
      {/* Swipe Action Revealer / Pause Slot Backdrop */}
      <div
        className={`swipe-action-backdrop ${effectiveTumble === "read" ? "is-read-slot" : ""
          }`}
        aria-hidden="true"
      >
        {isVerticalReadSlot ? (
          <button
            type="button"
            className={`swipe-action-indicator swipe-read ${isReadArmed || effectiveTumble === "read" || effectiveTumble === "down"
              ? "active"
              : ""
              }`}
            style={{
              opacity:
                effectiveTumble === "read" || effectiveTumble === "down"
                  ? 1
                  : dragOffset.y > 0
                    ? Math.min(
                      1,
                      Math.max(0.2, dragOffset.y / CARD_GESTURE_THRESHOLDS.downCommitPx)
                    )
                    : 0.2,
              pointerEvents: effectiveTumble === "read" || item.is_read ? "auto" : undefined,
              cursor: effectiveTumble === "read" || item.is_read ? "pointer" : undefined,
            }}
            onClick={(e) => {
              e.stopPropagation();
              onToggleRead?.(item.id, !item.is_read);
            }}
            title={item.is_read ? "Click to mark as unread" : "Click to mark as read"}
            aria-label={item.is_read ? "Mark as unread" : "Mark as read"}
          >
            <span className="swipe-icon">
              <Icon name="check" size="xs" />
            </span>
            <span className="swipe-label">
              {effectiveTumble === "read" ? "Marked read" : "Mark Read"}
            </span>
          </button>
        ) : isVerticalOpenSlot ? (
          <div
            className={`swipe-action-indicator swipe-open ${isOpenArmed ? "active" : ""}`}
            style={{
              opacity: Math.min(
                1,
                Math.max(
                  0.2,
                  Math.abs(dragOffset.y) / Math.abs(CARD_GESTURE_THRESHOLDS.upCommitPx)
                )
              ),
            }}
          >
            <span className="swipe-icon">
              <Icon name="arrow-up" size="xs" />
            </span>
            <span className="swipe-label">Open</span>
          </div>
        ) : (
          <div
            className={`swipe-backdrop-glow ${isSwipingLeft || effectiveTumble === "left"
              ? "is-left"
              : isSwipingRight || effectiveTumble === "right"
                ? "is-right"
                : ""
              } ${isSwipeArmed || effectiveTumble === "left" || effectiveTumble === "right"
                ? "is-armed"
                : ""
              }`}
          />
        )}
      </div>

      <article
        ref={articleRef}
        className={`feed-card feed-card-${layoutMode} ${item.is_read ? "is-read" : "is-unread"
          } ${!hasVisualHeader ? "has-no-image" : ""} ${hasChildArticles ? "is-cluster" : ""} ${isCoolArticle && !isPinnedStatusAlert ? "is-dampened" : ""
          } ${isPinnedStatusAlert && statusAlert ? `feed-card-status-alert is-status-${statusAlert.kind}` : ""
          } ${isUpvoted ? "rated-up" : ""} ${isDownvoted ? "rated-down" : ""} ${isDragging ? "is-dragging" : ""
          } ${isPressed ? "is-pressed" : ""} ${isSwipingLeft ? "is-swiping-left" : ""
          } ${isSwipingRight ? "is-swiping-right" : ""} ${isSwipeArmed ? "is-swipe-armed" : ""
          } ${isSwipingUp ? "is-swiping-up" : ""} ${isSwipingDown ? "is-swiping-down" : ""
          } ${isOpenArmed ? "is-open-armed" : ""} ${isReadArmed ? "is-read-armed" : ""
          } ${effectiveTumble ? `is-tumbling-${effectiveTumble}` : ""}`}
        onClick={(e) => {
          setIsPressed(false);
          if (
            suppressNextClickRef.current ||
            Math.abs(dragOffset.x) > 10 ||
            Math.abs(dragOffset.y) > 10 ||
            lockedAxisRef.current ||
            effectiveTumble
          ) {
            suppressNextClickRef.current = false;
            e.stopPropagation();
            return;
          }
          onSelect(item);
        }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
        onPointerLeave={handlePointerLeave}
        onDragStart={(e) => e.preventDefault()}
        style={
          !effectiveTumble && (isDragging || dragOffset.x !== 0 || dragOffset.y !== 0)
            ? {
              transform:
                dragOffset.x !== 0
                  ? `translate3d(${dragOffset.x}px, 0, 0) rotate(${dragOffset.x * 0.04
                  }deg)`
                  : dragOffset.y !== 0
                    ? `translate3d(0, ${dragOffset.y}px, 0) scale(0.985)`
                    : undefined,
              transition: isDragging ? "none" : undefined,
            }
            : undefined
        }
      >
        {/* Press-down 4-way Swipe & Tap Hints */}
        {isPressed && !effectiveTumble && (isHorizontalHintsVisible || isVerticalHintsVisible) && (
          <div
            className={`card-gesture-hints ${activeAxis ? "is-dragging-active" : ""} ${activeAxis ? `is-axis-${activeAxis}` : ""
              } ${isSwipingLeft ? "is-swiping-left" : ""} ${isSwipingRight ? "is-swiping-right" : ""
              } ${isSwipeArmed ? "is-swipe-armed" : ""} ${isSwipingUp ? "is-swiping-up" : ""
              } ${isSwipingDown ? "is-swiping-down" : ""} ${isOpenArmed ? "is-open-armed" : ""
              } ${isReadArmed ? "is-read-armed" : ""}`}
            aria-hidden="true"
          >
            {isVerticalHintsVisible && (
              <span
                className={`gesture-hint gesture-hint-top ${isOpenArmed ? "is-armed" : isSwipingUp ? "is-focused" : ""
                  }`}
              >
                <span className="hint-icon">
                  <PageOpenIcon className="gesture-thumb-lg" />
                </span>
              </span>
            )}

            {isHorizontalHintsVisible && (
              <span
                className={`gesture-hint gesture-hint-left ${isDownvoteArmed
                  ? "is-armed"
                  : isSwipingLeft
                    ? "is-focused"
                    : ""
                  }`}
              >
                <span className="hint-icon">
                  <ThumbDownIcon className="gesture-thumb-lg" />
                </span>
              </span>
            )}

            {(showHorizontalHints || showVerticalHints) && (
              <span className="gesture-hint gesture-hint-center">
                <span>Tap to open</span>
              </span>
            )}

            {isHorizontalHintsVisible && (
              <span
                className={`gesture-hint gesture-hint-right ${isUpvoteArmed
                  ? "is-armed"
                  : isSwipingRight
                    ? "is-focused"
                    : ""
                  }`}
              >
                <span className="hint-icon">
                  <ThumbUpIcon className="gesture-thumb-lg" />
                </span>
              </span>
            )}

            {isVerticalHintsVisible && (
              <span
                className={`gesture-hint gesture-hint-bottom ${isReadArmed ? "is-armed" : isSwipingDown ? "is-focused" : ""
                  }`}
              >
                <span className="hint-icon">
                  <PageCheckIcon className="gesture-thumb-lg" />
                </span>
              </span>
            )}
          </div>
        )}
        {/* Main Content Layout: compact (top smaller image + title only), grid (top image + body), list (left thumbnail + text) */}
        {layoutMode === "compact" ? (
          <div className="feed-compact-content">
            {isSuggestedSourceItem
              ? renderSuggestionHero(true)
              : item.image_url && !imageFailed && (
                <div className="feed-compact-image-wrapper">
                  <img
                    src={item.image_url}
                    alt=""
                    className="feed-compact-img"
                    loading="lazy"
                    draggable={false}
                    onError={() => {
                      setImageFailed(true);
                    }}
                  />
                </div>
              )}
            <div className="feed-compact-body">
              <div className="feed-card-meta-top">
                {isRaw && (
                  <span className="raw-content-pill" title="Unprocessed raw ingested content">
                    Raw
                  </span>
                )}
                <SourceBadge
                  sourceName={sourceName}
                  sources={sourcesList}
                  faviconUrl={faviconUrl}
                  articleCount={badgeArticleCount}
                  onClick={handleSourceBadgeClick}
                />
                {isPinnedStatusAlert && statusAlert && (
                  <span className={`feed-status-alert-pill is-${statusAlert.kind}`}>
                    {statusAlert.badgeLabel}
                  </span>
                )}
                <span className="meta-dot" aria-hidden="true">
                  ·
                </span>
                <time
                  className="meta-age"
                  dateTime={item.published_at || item.created_at}
                  title={formatDateTime(item.created_at)}
                >
                  {ageDisplay}
                </time>
              </div>
              <h2 className="feed-card-title">
                <button
                  type="button"
                  className="title-link-btn"
                  onClick={handleTitleClick}
                >
                  {title}
                </button>
              </h2>
              {(isSuggestedSourceItem || !hasVisualHeader) && summary && (
                <p className="feed-card-summary">{summary}</p>
              )}
            </div>
          </div>
        ) : layoutMode === "grid" ? (
          <div className="feed-grid-content">
            {isSuggestedSourceItem
              ? renderSuggestionHero(false)
              : item.image_url && !imageFailed && (
                <div className="feed-grid-image-wrapper">
                  <img
                    src={item.image_url}
                    alt=""
                    className="feed-grid-img"
                    loading="lazy"
                    draggable={false}
                    onError={() => {
                      setImageFailed(true);
                    }}
                  />
                </div>
              )}
            <div className="feed-grid-body">
              <div className="feed-card-narrative">
                <div className="feed-card-meta-top">
                  {isRaw && (
                    <span className="raw-content-pill" title="Unprocessed raw ingested content">
                      Raw
                    </span>
                  )}
                  <SourceBadge
                    sourceName={sourceName}
                    sources={sourcesList}
                    faviconUrl={faviconUrl}
                    articleCount={badgeArticleCount}
                    onClick={handleSourceBadgeClick}
                  />
                  {isPinnedStatusAlert && statusAlert && (
                    <span className={`feed-status-alert-pill is-${statusAlert.kind}`}>
                      {statusAlert.badgeLabel}
                    </span>
                  )}
                  <span className="meta-dot" aria-hidden="true">
                    ·
                  </span>
                  <time
                    className="meta-age"
                    dateTime={item.published_at || item.created_at}
                    title={new Date(item.created_at + "Z").toLocaleString()}
                  >
                    {ageDisplay}
                  </time>
                </div>
                <h2 className="feed-card-title">
                  <button
                    type="button"
                    className="title-link-btn"
                    onClick={handleTitleClick}
                  >
                    {title}
                  </button>
                </h2>
                {summary && <p className="feed-card-summary">{summary}</p>}
              </div>
            </div>
          </div>
        ) : (
          <div className="feed-list-content">
            {item.image_url && !imageFailed && (
              <div className="feed-list-image-wrapper">
                <img
                  src={item.image_url}
                  alt=""
                  className="feed-list-img"
                  loading="lazy"
                  draggable={false}
                  onError={() => {
                    setImageFailed(true);
                  }}
                />
              </div>
            )}
            <div className="feed-list-body">
              <div className="feed-card-narrative">
                <div className="feed-card-meta-top">
                  {isRaw && (
                    <span className="raw-content-pill" title="Unprocessed raw ingested content">
                      Raw
                    </span>
                  )}
                  <SourceBadge
                    sourceName={sourceName}
                    sources={sourcesList}
                    faviconUrl={faviconUrl}
                    articleCount={badgeArticleCount}
                    onClick={handleSourceBadgeClick}
                  />
                  {isPinnedStatusAlert && statusAlert && (
                    <span className={`feed-status-alert-pill is-${statusAlert.kind}`}>
                      {statusAlert.badgeLabel}
                    </span>
                  )}
                  <span className="meta-dot" aria-hidden="true">
                    ·
                  </span>
                  <time
                    className="meta-age"
                    dateTime={item.published_at || item.created_at}
                    title={new Date(item.created_at + "Z").toLocaleString()}
                  >
                    {ageDisplay}
                  </time>
                </div>
                <h2 className="feed-card-title">
                  <button
                    type="button"
                    className="title-link-btn"
                    onClick={handleTitleClick}
                  >
                    {title}
                  </button>
                </h2>
                {summary && <p className="feed-card-summary">{summary}</p>}
              </div>
            </div>
          </div>
        )}

        {/* Card Footer: Entity tags on left, Vote buttons on right */}
        <footer
          className={`feed-card-footer ${layoutMode === "compact"
            ? "feed-footer-compact"
            : layoutMode === "grid"
              ? "feed-footer-grid"
              : "feed-footer-list"
            }`}
        >
          <div className="feed-card-bottom-row">
            {layoutMode !== "compact" && (cardTags.length > 0 || extraTags.length > 0) && (
              <div className="feed-card-tags">
                {cardTags.map((entity) => (
                  <button
                    key={entity}
                    type="button"
                    className="entity-chip-btn"
                    onClick={(e) => {
                      e.stopPropagation();
                      onFilterByEntity?.(entity, e);
                    }}
                    title={`Filter by tag: ${entity} (tap to up/downvote in filter bar)`}
                  >
                    {entity}
                  </button>
                ))}
                {extraTags.map((tag) => (
                  <button
                    key={tag.label}
                    type="button"
                    className={`entity-chip-btn ${tag.active ? "is-active" : ""}`}
                    aria-current={tag.active ? "location" : undefined}
                    onClick={(e) => {
                      e.stopPropagation();
                      tag.onClick?.(e);
                    }}
                    title={tag.tooltip || tag.label}
                  >
                    {tag.label}
                  </button>
                ))}
              </div>
            )}

            {/* Action area: dedicated resolution CTAs for pinned status alerts or suggested sources, Vote & Read controls otherwise */}
            {isSuggestedSourceItem && suggestedMeta ? (
              <div
                className="vote-buttons-group"
                role="group"
                aria-label="Suggested source actions"
              >
                <button
                  type="button"
                  className={`icon-action-btn ${suggestionStatus === "subscribed" ? "is-active" : ""}`}
                  title={
                    suggestionStatus === "subscribing"
                      ? "Subscribing…"
                      : suggestionStatus === "subscribed"
                        ? "Subscribed"
                        : `Subscribe to ${title}`
                  }
                  aria-label={`Subscribe to ${title}`}
                  disabled={
                    suggestionStatus === "subscribing" ||
                    suggestionStatus === "subscribed" ||
                    !suggestedMeta.feedUrl
                  }
                  onClick={async (e) => {
                    e.stopPropagation();
                    if (!suggestedMeta.feedUrl) return;
                    setSuggestionStatus("subscribing");
                    try {
                      const res = await fetch("/api/sources", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                          name: title,
                          url: suggestedMeta.feedUrl,
                          site_url: suggestedMeta.siteUrl || undefined,
                          type: "rss",
                          description: summary,
                        }),
                      });
                      if (res.ok || res.status === 409) {
                        setSuggestionStatus("subscribed");
                        setLocalTumbling("right");
                        window.dispatchEvent(new Event("valet:content-refresh"));
                      } else {
                        setSuggestionStatus("idle");
                      }
                    } catch {
                      setSuggestionStatus("idle");
                    }
                  }}
                >
                  <Icon name={suggestionStatus === "subscribed" ? "check" : "plus"} size="xs" />
                </button>
                <button
                  type="button"
                  className="icon-action-btn"
                  title={`Dismiss ${title}`}
                  aria-label={`Dismiss ${title}`}
                  disabled={suggestionStatus === "dismissing" || suggestionStatus === "dismissed"}
                  onClick={async (e) => {
                    e.stopPropagation();
                    setSuggestionStatus("dismissing");
                    try {
                      await fetch("/api/sources/suggestions/dismiss", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                          id: suggestedMeta.suggestionId || undefined,
                          url: suggestedMeta.feedUrl || undefined,
                        }),
                      });
                    } catch {
                      // Non-fatal
                    }
                    setSuggestionStatus("dismissed");
                    setLocalTumbling("left");
                    window.dispatchEvent(new Event("valet:content-refresh"));
                  }}
                >
                  <Icon name="close" size="xs" />
                </button>
              </div>
            ) : isPinnedStatusAlert && statusAlert ? (
              <div
                className="feed-status-alert-actions"
                role="group"
                aria-label="System alert actions"
              >
                {statusAlert.isPaused ? (
                  <>
                    <button
                      type="button"
                      className="feed-status-alert-primary-btn"
                      disabled={systemHealth.isTogglingPause}
                      onClick={(e) => {
                        e.stopPropagation();
                        void systemHealth.togglePause(false);
                      }}
                    >
                      <Icon name="play" size="xs" />
                      <span>{systemHealth.isTogglingPause ? "Resuming…" : "Resume"}</span>
                    </button>
                    {onOpenSettingsTab && (
                      <button
                        type="button"
                        className="feed-status-alert-link-btn"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenSettingsTab("status");
                        }}
                      >
                        {statusAlert.actionLabel}
                      </button>
                    )}
                  </>
                ) : (
                  <>
                    {canRetryFailedAgents && (
                      <button
                        type="button"
                        className="feed-status-alert-primary-btn"
                        disabled={systemHealth.isRetryingFailed}
                        onClick={(e) => {
                          e.stopPropagation();
                          void systemHealth.retryFailed();
                        }}
                      >
                        {systemHealth.isRetryingFailed ? "Retrying…" : "Retry failed"}
                      </button>
                    )}
                    {onOpenSettingsTab && (
                      <button
                        type="button"
                        className={
                          canRetryFailedAgents
                            ? "feed-status-alert-link-btn"
                            : "feed-status-alert-primary-btn"
                        }
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenSettingsTab(statusAlert.targetTab);
                        }}
                      >
                        {statusAlert.actionLabel}
                      </button>
                    )}
                  </>
                )}
              </div>
            ) : (
              <div
                className="vote-buttons-group"
                role="group"
                aria-label="Article rating and read actions"
              >
                <VoteControl
                  vote={activeVote}
                  onVote={(dir) => {
                    if (effectiveTumble) return;
                    if (onSwipeDismiss) {
                      handoffFocusOnDismiss();
                      setIsPressed(false);
                      setIsDragging(false);
                      setActiveAxis(null);
                      setDragOffset({ x: 0, y: 0 });
                      const swipeDirection = resolveVoteSwipeDirection(dir);
                      setLocalTumbling(swipeDirection);
                      onSwipeDismiss(item, swipeDirection);
                      return;
                    }
                    onRate?.(item, dir);
                  }}
                  downTitle="Show less like this"
                  upTitle="Show more like this"
                  downAriaLabel="Vote down on article"
                  upAriaLabel="Vote up on article"
                  ariaLabel="Article rating"
                  centerSlot={
                    <button
                      type="button"
                      className={`vote-btn-read ${item.is_read ? "is-active" : ""}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (effectiveTumble) return;
                        if (!item.is_read) {
                          handoffFocusOnDismiss();
                        }
                        onToggleRead?.(item.id, !item.is_read);
                      }}
                      title={item.is_read ? "Mark as unread" : "Mark as read"}
                      aria-label={item.is_read ? "Mark as unread" : "Mark as read"}
                      aria-pressed={Boolean(item.is_read)}
                    >
                      {item.is_read ? (
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                          <Icon name="check" size="xs" /> Read
                        </span>
                      ) : (
                        "Read"
                      )}
                    </button>
                  }
                />

                {item.story_id && (
                  <button
                    type="button"
                    className={`story-follow-btn ${isFollowed ? "is-following" : ""}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleFollowStory?.(item.story_id!);
                    }}
                    title={isFollowed ? "Following this story (click to unfollow)" : "Follow this story thread"}
                    aria-label={isFollowed ? "Unfollow story" : "Follow story"}
                  >
                    <Icon name="star" size="xs" />
                  </button>
                )}

                {score.reasons.length > 0 && (
                  <div className="why-this-wrapper">
                    <button
                      type="button"
                      className={`why-this-btn ${showWhyPopover ? "is-open" : ""}`}
                      aria-expanded={showWhyPopover}
                      aria-label="Why am I seeing this?"
                      title="Why am I seeing this?"
                      onClick={(e) => {
                        e.stopPropagation();
                        setShowWhyPopover((prev) => !prev);
                      }}
                    >
                      ?
                    </button>
                    {showWhyPopover && (
                      <div
                        className="why-this-popover"
                        role="dialog"
                        aria-label="Why you see this article"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="why-this-popover-header">
                          <span>Why you see this</span>
                          <button
                            type="button"
                            className="why-this-close"
                            aria-label="Close explanation"
                            onClick={() => setShowWhyPopover(false)}
                          >
                            ×
                          </button>
                        </div>
                        <ul className="why-this-reasons">
                          {score.reasons.map((reason, idx) => (
                            <li key={idx}>{reason}</li>
                          ))}
                        </ul>
                        {onOpenSettingsTab && (
                          <button
                            type="button"
                            className="why-this-manage-link"
                            onClick={() => {
                              setShowWhyPopover(false);
                              onOpenSettingsTab("algorithm");
                            }}
                          >
                            Manage My Rules →
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </footer >
      </article >
    </div >
  );
}
