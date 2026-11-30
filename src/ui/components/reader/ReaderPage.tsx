import React, { useEffect, useLayoutEffect, useState, useRef, useCallback, useMemo, useId } from "react";
import type { HydratedContentRecord, StoryChildArticle } from "../../../db/schema";
import type { SoftPathAssignment } from "../../../agent/hierarchical_classifier";
import { formatHumanAge, formatDateTime } from "../../utils/time";
import { FeedCard } from "../feed/FeedCard";
import { SourceBadge } from "../common/SourceBadge";
import { ArticlePagination } from "../common/ArticlePagination";
import { VoteControl } from "../common/VoteControl";
import { ThumbDownIcon, ThumbUpIcon } from "../common/VoteIcons";
import type { ReaderHeaderToolbarProps } from "../layouts/AppHeader";
import {
  CARD_GESTURE_THRESHOLDS,
  resolveReaderSwipeCommit,
  type CardGestureAxis,
  type ReaderSwipeDirection,
} from "../../utils/cardGestures";
import { closeTopLayerDialog, supportsTopLayerExit } from "../../utils/topLayerDialog";
import {
  TagPreferencesState,
  DEFAULT_PREFERENCES,
  filterCleanEntities,
} from "../../utils/algorithm";
import { BotAvatar } from "../common/BotAvatar";
import { AGENT_BOTS } from "../../utils/agents";
import { AgentLiveRequestCard } from "./AgentLiveRequestCard";
import { AgentIssueCard } from "./AgentIssueCard";
import { extractArticleNarrative, stripHeadlineRepetition, formatArticleParagraphs } from "../../utils/articleNarrative";
import { decodeHtmlEntities } from "../../../utils/text";
import { toSafeHttpUrl } from "../../utils/url";

export interface ReaderPageProps {
  item: HydratedContentRecord | null;
  items?: HydratedContentRecord[];
  preferences?: TagPreferencesState;
  presentation?: "modal" | "page";
  toolbar?: ReaderHeaderToolbarProps;
  onClose: () => void;
  onSwipeClose?: (item: HydratedContentRecord, direction: ReaderSwipeDirection) => void;
  onSelectItem?: (item: HydratedContentRecord) => void;
  onMarkRead?: (id: number, isRead?: boolean) => void;
  onToggleFollowStory?: (storyId: number) => void;
  onRate?: (item: HydratedContentRecord, rating: "hot" | "not") => void;
  onFilterBySource?: (sourceName: string) => void;
  onFilterByEntity?: (entity: string) => void;
  onFilterByCategory?: (category: string) => void;
  onOverlaySlotChange?: (el: HTMLElement | null) => void;
}

export function ReaderPage({
  item,
  items = [],
  preferences,
  presentation = "modal",
  toolbar,
  onClose,
  onSwipeClose,
  onSelectItem,
  onMarkRead,
  onToggleFollowStory,
  onRate,
  onFilterBySource,
  onFilterByEntity,
  onFilterByCategory,
  onOverlaySlotChange,
}: ReaderPageProps) {
  const [renderedItem, setRenderedItem] = useState<HydratedContentRecord | null>(item);
  const [activeItem, setActiveItem] = useState<HydratedContentRecord | null>(item);

  const [activeBotRequest, setActiveBotRequest] = useState<{
    bot: "reader" | "organiser" | "curator";
    botName: string;
    startedAt: string;
    model?: string;
    promptPreview?: string;
    stage: string;
  } | null>(null);
  const [lastPrompt, setLastPrompt] = useState<string | null>(null);
  const [lastResponse, setLastResponse] = useState<string | null>(null);
  const [classifierPaths, setClassifierPaths] = useState<SoftPathAssignment[]>([]);
  const [isRetrying, setIsRetrying] = useState(false);
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const overlaySlotRef = useRef<HTMLDivElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const lastScrolledIdRef = useRef<number | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const onOverlaySlotChangeRef = useRef(onOverlaySlotChange);
  onOverlaySlotChangeRef.current = onOverlaySlotChange;
  const handleOverlaySlotRef = useCallback((el: HTMLDivElement | null) => {
    overlaySlotRef.current = el;
    onOverlaySlotChangeRef.current?.(el);
  }, []);
  const titleId = useId();

  // Swipe gesture states inside the overlay reader modal
  const [dragOffset, setDragOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [activeAxis, setActiveAxis] = useState<CardGestureAxis | null>(null);
  const [swipeExitDir, setSwipeExitDir] = useState<ReaderSwipeDirection | null>(null);
  const isPointerDownRef = useRef<boolean>(false);
  const lockedAxisRef = useRef<CardGestureAxis | null>(null);
  const suppressNextClickRef = useRef<boolean>(false);
  const swipeCloseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const startPosRef = useRef<{
    x: number;
    y: number;
    time: number;
    startedOnHeader: boolean;
    startedAtTop: boolean;
  }>({ x: 0, y: 0, time: 0, startedOnHeader: false, startedAtTop: false });

  useEffect(() => {
    return () => {
      if (swipeCloseTimerRef.current) {
        clearTimeout(swipeCloseTimerRef.current);
      }
    };
  }, []);

  const detailsAbortRef = useRef<AbortController | null>(null);

  const fetchDetails = useCallback(async (id: number) => {
    detailsAbortRef.current?.abort();
    const controller = new AbortController();
    detailsAbortRef.current = controller;
    try {
      const res = await fetch(`/api/content/${id}`, { signal: controller.signal });
      if (!res.ok || controller.signal.aborted) return;
      const data = await res.json();
      if (controller.signal.aborted) return;
      if (data?.item) {
        setActiveItem(data.item);
        setActiveBotRequest(data.activeBotRequest || null);
        setLastPrompt(data.last_prompt || data.item.last_prompt || null);
        setLastResponse(data.last_response || data.item.last_response || null);
        setClassifierPaths(Array.isArray(data.classifierPaths) ? data.classifierPaths : []);
      }
    } catch { }
  }, []);

  useEffect(() => {
    return () => {
      detailsAbortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    setHeroImgFailed(false);
    if (!item) {
      detailsAbortRef.current?.abort();
      if (presentation === "page") {
        setRenderedItem(null);
        setActiveItem(null);
        setActiveBotRequest(null);
        setClassifierPaths([]);
      }
      return;
    }
    setRenderedItem(item);
    setActiveItem(item);
    setClassifierPaths([]);
    fetchDetails(item.id);
  }, [item?.id, presentation, fetchDetails]);

  const hierarchicalTags = useMemo(() => {
    const tagMap = new Map<string, { label: string; tooltip: string; score: number }>();
    for (const p of classifierPaths) {
      p.pathLabels.forEach((label, idx) => {
        const key = label.toLowerCase();
        const pathSoFar = p.pathLabels.slice(0, idx + 1).join(" › ");
        const existing = tagMap.get(key);
        if (!existing || p.score > existing.score) {
          tagMap.set(key, {
            label,
            tooltip: `${pathSoFar} — ${Math.round(p.score * 100)}% confidence (${p.score.toFixed(2)})`,
            score: p.score,
          });
        }
      });
    }
    return Array.from(tagMap.values());
  }, [classifierPaths]);

  // Polling while a bot is actively running
  useEffect(() => {
    if (!item || !activeItem) return;
    const isRunning =
      Boolean(activeBotRequest) ||
      activeItem.status === "processing" ||
      activeItem.status === "pending" ||
      activeItem.reader_status === "processing" ||
      activeItem.organiser_status === "processing" ||
      activeItem.curator_status === "processing";

    if (!isRunning) return;

    const interval = setInterval(() => {
      fetchDetails(activeItem.id);
    }, 1200);

    return () => clearInterval(interval);
  }, [
    item,
    activeItem?.id,
    activeBotRequest,
    activeItem?.status,
    activeItem?.reader_status,
    activeItem?.organiser_status,
    activeItem?.curator_status,
    fetchDetails,
  ]);

  const baseItem = item ?? renderedItem;
  const displayItem =
    activeItem && baseItem && activeItem.id === baseItem.id
      ? {
          ...activeItem,
          child_articles: activeItem.child_articles || baseItem.child_articles,
          sources: activeItem.sources || baseItem.sources,
        }
      : baseItem;

  const handleRetryAnalysis = async () => {
    if (!displayItem) return;
    setIsRetrying(true);
    try {
      await fetch(`/api/content/${displayItem.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "pending", reader_status: "pending" }),
      });
      await fetchDetails(displayItem.id);
    } catch { }
    setIsRetrying(false);
  };

  // Mark read when opened
  useEffect(() => {
    if (item && displayItem && !displayItem.is_read) {
      if (onMarkRead) {
        onMarkRead(displayItem.id, true);
      } else {
        fetch(`/api/content/${displayItem.id}/read`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ is_read: true }),
        }).catch(() => {});
      }
    }
  }, [item?.id, displayItem?.id, onMarkRead]);

  // Native modal <dialog> open/close orchestration & scroll reset on item change
  useLayoutEffect(() => {
    if (presentation !== "modal") return;
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (item) {
      dialog.removeAttribute("data-closing");
      setSwipeExitDir(null);
      setDragOffset({ x: 0, y: 0 });
      setActiveAxis(null);
      if (!dialog.open) {
        if (typeof dialog.showModal === "function") {
          dialog.showModal();
        } else {
          dialog.setAttribute("open", "");
        }
        scrollRef.current?.focus({ preventScroll: true });
      }
      const slotEl = overlaySlotRef.current as (HTMLDivElement & { showPopover?: () => void }) | null;
      if (slotEl && typeof slotEl.showPopover === "function") {
        try {
          slotEl.showPopover();
        } catch {
          // Already open in top layer
        }
      }
      if (scrollRef.current && lastScrolledIdRef.current !== item.id) {
        lastScrolledIdRef.current = item.id;
        scrollRef.current.scrollTop = 0;
      }
    } else {
      lastScrolledIdRef.current = null;
      const slotEl = overlaySlotRef.current as (HTMLDivElement & { hidePopover?: () => void }) | null;
      if (slotEl && typeof slotEl.hidePopover === "function") {
        try {
          slotEl.hidePopover();
        } catch {
          // Already hidden
        }
      }
      if (dialog.open) {
        void closeTopLayerDialog(dialog);
      } else {
        setRenderedItem(null);
        setActiveItem(null);
      }
    }
  }, [item, presentation]);

  // Native modal close, Esc cancel animation fallback, and Safari closedby="any" light-dismiss
  useEffect(() => {
    if (presentation !== "modal") return;
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleCancel = (e: Event) => {
      if (dialog.querySelector('[data-valet-feedback-ui="true"] [role="dialog"]')) {
        e.preventDefault();
        return;
      }
      if (!supportsTopLayerExit()) {
        e.preventDefault();
        void closeTopLayerDialog(dialog);
      }
    };

    const handleClose = () => {
      if (swipeCloseTimerRef.current) {
        clearTimeout(swipeCloseTimerRef.current);
        swipeCloseTimerRef.current = null;
      }
      const slotEl = overlaySlotRef.current as (HTMLDivElement & { hidePopover?: () => void }) | null;
      if (slotEl && typeof slotEl.hidePopover === "function") {
        try {
          slotEl.hidePopover();
        } catch {
          // Already hidden
        }
      }
      dialog.returnValue = "";
      isPointerDownRef.current = false;
      lockedAxisRef.current = null;
      setSwipeExitDir(null);
      setIsDragging(false);
      setDragOffset({ x: 0, y: 0 });
      setActiveAxis(null);
      setRenderedItem(null);
      setActiveItem(null);
      setActiveBotRequest(null);
      setClassifierPaths([]);
      onCloseRef.current();
    };

    dialog.addEventListener("cancel", handleCancel);
    dialog.addEventListener("close", handleClose);

    let cleanupOutside: (() => void) | undefined;
    if (typeof HTMLDialogElement !== "undefined" && !("closedBy" in HTMLDialogElement.prototype)) {
      let pressedOutside = false;
      const isOutside = (ev: PointerEvent) => {
        if ((ev.target as Element | null)?.closest?.('[data-valet-feedback-ui="true"]')) {
          return false;
        }
        const r = dialog.getBoundingClientRect();
        return ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom;
      };
      const onPointerDown = (ev: PointerEvent) => {
        if (ev.target !== dialog) {
          pressedOutside = false;
          return;
        }
        pressedOutside = isOutside(ev);
      };
      const onPointerUp = (ev: PointerEvent) => {
        if (pressedOutside && ev.target === dialog && isOutside(ev)) {
          void closeTopLayerDialog(dialog);
        }
        pressedOutside = false;
      };
      dialog.addEventListener("pointerdown", onPointerDown);
      dialog.addEventListener("pointerup", onPointerUp);
      cleanupOutside = () => {
        dialog.removeEventListener("pointerdown", onPointerDown);
        dialog.removeEventListener("pointerup", onPointerUp);
      };
    }

    return () => {
      dialog.removeEventListener("cancel", handleCancel);
      dialog.removeEventListener("close", handleClose);
      cleanupOutside?.();
    };
  }, [presentation]);

  const handleRequestClose = useCallback(() => {
    if (presentation !== "modal") {
      onCloseRef.current();
      return;
    }
    const dialog = dialogRef.current;
    if (dialog?.open) {
      void closeTopLayerDialog(dialog);
    } else {
      onCloseRef.current();
    }
  }, [presentation]);

  // Find index for next/previous navigation
  const currentIndex = items.findIndex((i) => i.id === item?.id);
  const hasPrev = currentIndex > 0;
  const hasNext = currentIndex !== -1 && currentIndex < items.length - 1;

  const goToPrev = useCallback(() => {
    if (hasPrev && onSelectItem) {
      onSelectItem(items[currentIndex - 1]);
    }
  }, [hasPrev, currentIndex, items, onSelectItem]);

  const goToNext = useCallback(() => {
    if (hasNext && onSelectItem) {
      onSelectItem(items[currentIndex + 1]);
    }
  }, [hasNext, currentIndex, items, onSelectItem]);

  // Keyboard navigation: ArrowLeft/ArrowRight, and Escape in non-modal page fallback
  useEffect(() => {
    if (!item) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT")) {
        return;
      }
      if (e.key === "Escape" && presentation === "page") {
        onCloseRef.current();
      } else if (e.key === "ArrowLeft") {
        goToPrev();
      } else if (e.key === "ArrowRight") {
        goToNext();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [item, presentation, goToPrev, goToNext]);

  const handleSurfacePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (presentation !== "modal" || swipeExitDir || e.button !== 0) return;

    const target = e.target as HTMLElement | null;
    if (
      target?.closest(
        "button, a, input, select, textarea, summary, details, pre, code, .related-cards-grid .feed-card, [role='button']"
      )
    ) {
      return;
    }

    const startedOnHeader = Boolean(target?.closest(".reader-dialog-header"));
    const startedAtTop = (scrollRef.current?.scrollTop ?? 0) <= 1;

    suppressNextClickRef.current = false;
    isPointerDownRef.current = true;
    lockedAxisRef.current = null;
    startPosRef.current = {
      x: e.clientX,
      y: e.clientY,
      time: performance.now(),
      startedOnHeader,
      startedAtTop,
    };
    setActiveAxis(null);
  };

  const handleSurfacePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isPointerDownRef.current || presentation !== "modal" || swipeExitDir) return;

    const diffX = e.clientX - startPosRef.current.x;
    const diffY = e.clientY - startPosRef.current.y;

    if (lockedAxisRef.current === null) {
      const absX = Math.abs(diffX);
      const absY = Math.abs(diffY);

      if (absX > CARD_GESTURE_THRESHOLDS.lockDistancePx && absX > absY * 1.15) {
        lockedAxisRef.current = "horizontal";
        suppressNextClickRef.current = true;
        if (typeof window !== "undefined") {
          window.getSelection()?.removeAllRanges();
        }
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {}
        setActiveAxis("horizontal");
        setIsDragging(true);
      } else if (
        diffY > CARD_GESTURE_THRESHOLDS.lockDistancePx &&
        absY > absX &&
        (startPosRef.current.startedOnHeader || startPosRef.current.startedAtTop)
      ) {
        lockedAxisRef.current = "vertical";
        suppressNextClickRef.current = true;
        if (typeof window !== "undefined") {
          window.getSelection()?.removeAllRanges();
        }
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {}
        setActiveAxis("vertical");
        setIsDragging(true);
      } else if (absY > CARD_GESTURE_THRESHOLDS.lockDistancePx) {
        isPointerDownRef.current = false;
        setActiveAxis(null);
        return;
      }
    }

    if (lockedAxisRef.current === "horizontal") {
      setDragOffset({ x: Math.max(-260, Math.min(260, diffX)), y: 0 });
    } else if (lockedAxisRef.current === "vertical") {
      setDragOffset({ x: 0, y: Math.max(0, Math.min(240, diffY)) });
    }
  };

  const handleSurfacePointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isPointerDownRef.current) return;
    isPointerDownRef.current = false;
    setIsDragging(false);

    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {}

    const activeLocked = lockedAxisRef.current;
    lockedAxisRef.current = null;

    if (e.type !== "pointercancel" && activeLocked && displayItem) {
      const rawDx = activeLocked === "horizontal" ? e.clientX - startPosRef.current.x : 0;
      const rawDy = activeLocked === "vertical" ? e.clientY - startPosRef.current.y : 0;
      const elapsedMs = performance.now() - startPosRef.current.time;
      const commitDir = resolveReaderSwipeCommit(
        rawDx,
        rawDy,
        elapsedMs,
        activeLocked,
        startPosRef.current.startedOnHeader || startPosRef.current.startedAtTop
      );

      if (commitDir) {
        suppressNextClickRef.current = true;
        setActiveAxis(null);
        setSwipeExitDir(commitDir);
        onSwipeClose?.(displayItem, commitDir);

        const prefersReducedMotion =
          typeof window !== "undefined" &&
          typeof window.matchMedia === "function" &&
          window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        const exitDelayMs = prefersReducedMotion ? 150 : 260;

        if (swipeCloseTimerRef.current) {
          clearTimeout(swipeCloseTimerRef.current);
        }
        swipeCloseTimerRef.current = setTimeout(() => {
          swipeCloseTimerRef.current = null;
          const dialog = dialogRef.current;
          if (dialog?.open) {
            dialog.close();
          } else {
            onCloseRef.current();
          }
        }, exitDelayMs);
        return;
      }
    }

    if (activeLocked) {
      suppressNextClickRef.current = true;
      setTimeout(() => {
        suppressNextClickRef.current = false;
      }, 80);
    }

    setDragOffset({ x: 0, y: 0 });
    setActiveAxis(null);
  };

  if (presentation === "page" && !displayItem) return null;

  const headlineTitle = displayItem ? extractArticleNarrative(displayItem).headline : "";

  const handleContentClick = (e: React.MouseEvent) => {
    if (suppressNextClickRef.current) {
      suppressNextClickRef.current = false;
      return;
    }

    // If text was selected, do not trigger click
    const selection = window.getSelection()?.toString().trim();
    if (selection && selection.length > 0) return;

    // Do not intercept clicks on buttons, links, or chips
    const target = e.target as HTMLElement;
    if (target.closest("button") || target.closest("a") || target.closest(".entity-chip-btn")) {
      return;
    }

    const safeDirectUrl = toSafeHttpUrl(displayItem?.canonical_url || displayItem?.source_url);
    if (safeDirectUrl) {
      window.open(safeDirectUrl, "_blank", "noopener,noreferrer");
    }
  };

  const renderArticleContent = () => {
    if (!displayItem) return null;

    const analysis = displayItem.analysis;
    const narrative = extractArticleNarrative(displayItem);
    const title = narrative.headline;
    const summaryText = narrative.opening;
    const sourceName = displayItem.source_name || "Direct Ingestion";
    const ageDisplay = formatHumanAge(displayItem.published_at || displayItem.created_at);
    const childArticles: StoryChildArticle[] = displayItem.child_articles || [];

    const hasIssue =
      displayItem.status === "failed" ||
      displayItem.reader_status === "failed" ||
      Boolean(displayItem.error_message);

    // Favicon & Direct Link
    let domain = "";
    const directLink = toSafeHttpUrl(displayItem.canonical_url || displayItem.source_url);
    const rssLink = toSafeHttpUrl(
      displayItem.source_feed_url ||
        (displayItem.source_type === "rss" ? displayItem.source_url : null)
    );
    if (directLink) {
      try {
        const u = new URL(directLink);
        domain = u.hostname.replace(/^feeds\./, "").replace(/^bbci\./, "bbc.");
        if (domain.includes("bbc")) domain = "bbc.co.uk";
      } catch {
        domain = "";
      }
    }
    const faviconUrl = domain
      ? `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=64`
      : null;

    // Clean full article text into paragraphs without headline or summary repetition
    let bodyText = decodeHtmlEntities(displayItem.raw_text).trim();
    bodyText = stripHeadlineRepetition(bodyText, title);
    if (summaryText) {
      bodyText = stripHeadlineRepetition(bodyText, summaryText);
    }
    const paragraphs = formatArticleParagraphs(bodyText);

    // Normalize string for comparison
    const normalizeForComparison = (str: string) =>
      str.toLowerCase().replace(/[^a-z0-9]/g, "");

    const normSummary = normalizeForComparison(summaryText);
    const normBody = normalizeForComparison(bodyText);

    const isBodyDuplicateOfSummary =
      normSummary.length > 0 &&
      (normBody === normSummary ||
        (normBody.length <= normSummary.length + 30 &&
          (normSummary.includes(normBody) || normBody.includes(normSummary))));

    const showFullReport = bodyText.length > 0 && !isBodyDuplicateOfSummary;

    return (
      <article className="reader-container">
        {/* Hero Image at Top (Clickable with visual cue) */}
        {displayItem.image_url && !heroImgFailed && (
          <div
            className="reader-hero-wrapper"
            onClick={handleContentClick}
            title="Click to open original article in new tab"
          >
            <img
              src={displayItem.image_url}
              alt=""
              className="reader-hero-image"
              draggable={false}
              onError={() => {
                setHeroImgFailed(true);
              }}
            />
            <span className="reader-hero-badge">
              Open article in new tab ↗
            </span>
          </div>
        )}

        {/* Clean Source Metadata Row (NO excess border line) */}
        <div className="reader-meta-row-clean">
          <SourceBadge
            sourceName={sourceName}
            domain={domain}
            faviconUrl={faviconUrl}
            onClick={
              onFilterBySource
                ? (e) => {
                  e.stopPropagation();
                  onFilterBySource(sourceName);
                }
                : undefined
            }
          />
          <span className="reader-meta-dot" aria-hidden="true">·</span>
          <time
            className="reader-meta-age"
            dateTime={displayItem.published_at || displayItem.created_at}
          >
            {ageDisplay}
          </time>
          {rssLink && (
            <>
              <span className="reader-meta-dot" aria-hidden="true">·</span>
              <a
                href={rssLink}
                target="_blank"
                rel="noopener noreferrer"
                className="reader-meta-rss-link"
                title={`Open RSS feed for ${sourceName}`}
                aria-label={`Open RSS feed for ${sourceName}`}
              >
                <svg
                  width="12"
                  height="12"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M4 11a9 9 0 0 1 9 9" />
                  <path d="M4 4a16 16 0 0 1 16 16" />
                  <circle cx="5" cy="19" r="1.5" fill="currentColor" />
                </svg>
                <span>RSS</span>
              </a>
            </>
          )}
        </div>

        {/* Live Bot Request in Progress Card */}
        {activeBotRequest && (
          <AgentLiveRequestCard
            bot={activeBotRequest.bot}
            botName={activeBotRequest.botName}
            stage={activeBotRequest.stage}
            model={activeBotRequest.model}
            promptPreview={activeBotRequest.promptPreview}
          />
        )}

        {/* Issue / Failure Inspection Card */}
        {hasIssue && !activeBotRequest && (
          <AgentIssueCard
            errorMessage={displayItem.error_message}
            isRetrying={isRetrying}
            onRetry={handleRetryAnalysis}
            lastPrompt={lastPrompt || displayItem.last_prompt}
            lastResponse={lastResponse || displayItem.last_response}
          />
        )}

        {/* Headline (Clickable) */}
        <h1
          id={titleId}
          className="reader-page-title"
          onClick={handleContentClick}
          title="Click to open original article in new tab"
        >
          {title}
        </h1>

        {/* Executive Summary (Clean Lead text without card box or subtitle, with inline icon) */}
        {summaryText && (
          <div
            className="reader-exec-summary-lead"
            onClick={handleContentClick}
            title="Click to open original article in new tab"
          >
            <span className="exec-summary-inline-icon" aria-hidden="true">
              ✨
            </span>
            <p className="exec-summary-text">{summaryText}</p>
          </div>
        )}

        {/* Key Action Items / Takeaways */}
        {analysis && analysis.actionItems && analysis.actionItems.length > 0 && (
          <section className="reader-card-section takeaways-section">
            <h2 className="reader-section-heading">Key Takeaways & Impact</h2>
            <ul className="reader-takeaways-list">
              {analysis.actionItems.map((item, idx) => (
                <li key={idx}>{decodeHtmlEntities(item)}</li>
              ))}
            </ul>
          </section>
        )}

        {/* Full Readable Text Content (hidden if identical to Executive Summary) */}
        {showFullReport && (
          <section
            className="reader-card-section full-text-section"
            onClick={handleContentClick}
            title="Click to open original article in new tab"
          >
            <h2 className="reader-section-heading">Full Report</h2>
            <div className="reader-article-prose">
              {paragraphs.length > 0 ? (
                paragraphs.map((p, idx) => <p key={idx}>{p}</p>)
              ) : (
                <p>{bodyText}</p>
              )}
            </div>
          </section>
        )}

        {/* Related Coverage & Child Stories at the Bottom (with anchor ID for toolbar cluster scrolling) */}
        {childArticles.length > 0 && (
          <section
            id="reader-clusters"
            className="reader-card-section related-stories-section"
          >
            <div className="related-stories-header">
              <h2 className="reader-section-heading">
                Related Coverage & Story Updates ({childArticles.length})
              </h2>
              <span className="related-subtitle">
                Reports collated from multiple feeds & updates for this thread
              </span>
            </div>

            <div className="related-cards-grid">
              {childArticles.map((ch) => {
                const found = items.find((i) => i.id === ch.id);
                const childRecord: HydratedContentRecord = found || {
                  id: ch.id,
                  source_id: ch.source_id ?? null,
                  source_name: ch.source_name ?? null,
                  source_url: ch.source_url ?? null,
                  raw_text: ch.summary || ch.title,
                  published_at: ch.published_at ?? null,
                  image_url: ch.image_url ?? null,
                  status: "completed",
                  is_read: false,
                  analysis: {
                    title: ch.title,
                    summary: ch.summary || "",
                    category: "general" as const,
                    sentiment: "neutral" as const,
                    keyEntities: [],
                    actionItems: [],
                    relevanceScore: 70,
                  },
                  analysis_json: null,
                  error_message: null,
                  created_at: ch.published_at || new Date().toISOString(),
                  updated_at: ch.published_at || new Date().toISOString(),
                };

                return (
                  <FeedCard
                    key={ch.id}
                    item={childRecord}
                    preferences={preferences || DEFAULT_PREFERENCES}
                    layoutMode="list"
                    onSelect={(selected) => {
                      if (onSelectItem) {
                        onSelectItem(selected);
                      } else {
                        const safeChildUrl = toSafeHttpUrl(ch.source_url);
                        if (safeChildUrl) {
                          window.open(safeChildUrl, "_blank", "noopener,noreferrer");
                        }
                      }
                    }}
                    onFilterBySource={onFilterBySource}
                    onFilterByEntity={onFilterByEntity}
                    onToggleFollowStory={onToggleFollowStory}
                    onRate={onRate}
                  />
                );
              })}
            </div>
          </section>
        )}

        {/* Reader Footer: Hierarchical Topics, Entities & Topics, and Debug Timings */}
        <footer className="reader-footer">
          {/* Hierarchical Classifier Topics */}
          {hierarchicalTags.length > 0 && (
            <div className="reader-footer-entities">
              <h3 className="reader-footer-label">Hierarchical Topics</h3>
              <div className="tags-container">
                {hierarchicalTags.map((tag) => (
                  <button
                    key={tag.label}
                    type="button"
                    className="entity-chip-btn"
                    title={`${tag.tooltip} — Click to filter feed`}
                    onClick={() => onFilterByCategory?.(tag.label)}
                  >
                    {tag.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Entities & Topics */}
          {(() => {
            const cleanEntities = filterCleanEntities(
              analysis?.keyEntities,
              displayItem.source_name
            );
            if (cleanEntities.length === 0) return null;
            return (
              <div className="reader-footer-entities">
                <h3 className="reader-footer-label">Entities &amp; Topics</h3>
                <div className="tags-container">
                  {cleanEntities.map((ent) => (
                    <button
                      key={ent}
                      type="button"
                      className="entity-chip-btn"
                      title={`Filter feed by "${ent}"`}
                      onClick={() => onFilterByEntity?.(ent)}
                    >
                      {ent}
                    </button>
                  ))}
                </div>
              </div>
            );
          })()}

          {/* Debug Processing Timings Banner in Footer */}
          {displayItem.processing_time_ms ? (
            <div className="reader-timing-banner footer-debug">
              <div className="timing-banner-main">
                <span className="timing-banner-icon" aria-hidden="true">⏱</span>
                <span className="timing-banner-label">Processing Time:</span>
                <strong className="timing-banner-value">
                  {(displayItem.processing_time_ms / 1000).toFixed(2)}s
                </strong>
                <span className="timing-banner-note">
                  · Sent {formatHumanAge(displayItem.created_at || displayItem.updated_at)} ({formatDateTime(displayItem.created_at || displayItem.updated_at)})
                </span>
              </div>
              {(() => {
                try {
                  const timings = displayItem.stage_timings
                    ? JSON.parse(displayItem.stage_timings)
                    : null;
                  if (!timings) return null;
                  return (
                    <div className="timing-stage-chips">
                      {typeof timings.scout === "number" && (
                        <span className="timing-stage-chip scout">
                          <BotAvatar bot="scout" size="xs" />
                          <span>{AGENT_BOTS.scout.name}:</span>
                          <strong>{(timings.scout / 1000).toFixed(2)}s</strong>
                        </span>
                      )}
                      {typeof timings.reader === "number" && (
                        <span className="timing-stage-chip reader">
                          <BotAvatar bot="reader" size="xs" />
                          <span>{AGENT_BOTS.reader.name}:</span>
                          <strong>{(timings.reader / 1000).toFixed(2)}s</strong>
                        </span>
                      )}
                      {typeof timings.organiser === "number" && (
                        <span className="timing-stage-chip organiser">
                          <BotAvatar bot="organiser" size="xs" />
                          <span>{AGENT_BOTS.organiser.name}:</span>
                          <strong>{(timings.organiser / 1000).toFixed(2)}s</strong>
                        </span>
                      )}
                      {typeof timings.curator === "number" && (
                        <span className="timing-stage-chip curator">
                          <BotAvatar bot="curator" size="xs" />
                          <span>{AGENT_BOTS.curator.name}:</span>
                          <strong>{(timings.curator / 1000).toFixed(2)}s</strong>
                        </span>
                      )}
                      {typeof timings.embed === "number" && (
                        <span className="timing-stage-chip embed">
                          <span className="timing-chip-icon">⚡</span>
                          <span>Embedding:</span>
                          <strong>{(timings.embed / 1000).toFixed(2)}s</strong>
                        </span>
                      )}
                    </div>
                  );
                } catch {
                  return null;
                }
              })()}
            </div>
          ) : (
            <div className="reader-timing-banner footer-debug">
              <div className="timing-banner-main">
                <span className="timing-banner-icon" aria-hidden="true">⏱</span>
                <span className="timing-banner-label">Sent for processing:</span>
                <strong className="timing-banner-value">
                  {formatDateTime(displayItem.created_at || displayItem.updated_at)}
                </strong>
                <span className="timing-banner-note">
                  ({formatHumanAge(displayItem.created_at || displayItem.updated_at)})
                </span>
              </div>
            </div>
          )}
        </footer>
      </article>
    );
  };

  if (presentation === "page") {
    return (
      <div className="reader-page" role="main" aria-label={`Article Reader: ${headlineTitle}`}>
        {renderArticleContent()}
      </div>
    );
  }

  const isHorizontalLeft = activeAxis === "horizontal" && dragOffset.x < 0;
  const isHorizontalRight = activeAxis === "horizontal" && dragOffset.x > 0;
  const isDownPull = activeAxis === "vertical" && dragOffset.y > 0;
  const isSwipeArmed =
    dragOffset.x < -CARD_GESTURE_THRESHOLDS.horizontalCommitPx ||
    dragOffset.x > CARD_GESTURE_THRESHOLDS.horizontalCommitPx ||
    dragOffset.y > CARD_GESTURE_THRESHOLDS.downCommitPx;
  const showSwipeOverlay = Boolean(isDragging || swipeExitDir);
  const showingLeft = isHorizontalLeft || swipeExitDir === "left";
  const showingRight = isHorizontalRight || swipeExitDir === "right";
  const showingDown = isDownPull || swipeExitDir === "down";

  return (
    <dialog
      ref={dialogRef}
      className="reader-page reader-dialog"
      aria-labelledby={displayItem ? titleId : undefined}
      aria-label={!displayItem ? "Article Reader" : undefined}
      {...({ closedby: "any" } as React.DialogHTMLAttributes<HTMLDialogElement>)}
    >
      {displayItem && (
        <div
          className={`reader-dialog-surface ${isDragging ? "is-dragging" : ""} ${
            isHorizontalLeft ? "is-swiping-left" : ""
          } ${isHorizontalRight ? "is-swiping-right" : ""} ${
            isDownPull ? "is-swiping-down" : ""
          } ${swipeExitDir ? `is-swipe-exiting-${swipeExitDir}` : ""}`}
          onPointerDown={handleSurfacePointerDown}
          onPointerMove={handleSurfacePointerMove}
          onPointerUp={handleSurfacePointerEnd}
          onPointerCancel={handleSurfacePointerEnd}
          onDragStart={(e) => e.preventDefault()}
          style={
            !swipeExitDir && (isDragging || dragOffset.x !== 0 || dragOffset.y !== 0)
              ? {
                  transform:
                    dragOffset.x !== 0
                      ? `translate3d(${dragOffset.x}px, 0, 0) rotate(${dragOffset.x * 0.02}deg)`
                      : `translate3d(0, ${dragOffset.y}px, 0)`,
                  transition: isDragging ? "none" : undefined,
                }
              : undefined
          }
        >
          {showSwipeOverlay && (showingLeft || showingRight || showingDown) && (
            <div
              className={`reader-swipe-overlay ${showingDown ? "is-swiping-down" : ""}`}
              aria-hidden="true"
            >
              {showingLeft && (
                <span className={`reader-swipe-badge is-left ${isSwipeArmed || swipeExitDir ? "is-armed" : ""}`}>
                  <ThumbDownIcon />
                  <span>Downvote</span>
                </span>
              )}
              {showingRight && (
                <span className={`reader-swipe-badge is-right ${isSwipeArmed || swipeExitDir ? "is-armed" : ""}`}>
                  <ThumbUpIcon />
                  <span>Upvote</span>
                </span>
              )}
              {showingDown && (
                <span className={`reader-swipe-badge is-down ${isSwipeArmed || swipeExitDir ? "is-armed" : ""}`}>
                  <span>↓ Close</span>
                </span>
              )}
            </div>
          )}

          <header className="reader-dialog-header">
            <div className="reader-drag-handle" aria-hidden="true" />
            <div className="reader-dialog-toolbar">
              {toolbar ? (
                <div className="header-reader-left-group">
                  <ArticlePagination
                    hasPrev={toolbar.hasPrev}
                    hasNext={toolbar.hasNext}
                    currentIndex={toolbar.currentIndex}
                    totalItems={toolbar.totalItems}
                    onPrev={toolbar.onPrev}
                    onNext={toolbar.onNext}
                  />
                  <VoteControl
                    vote={toolbar.vote}
                    onVote={toolbar.onVote || (() => {})}
                  />
                </div>
              ) : (
                <div className="header-reader-left-group" />
              )}

              <div className="header-reader-right-group">
                {toolbar && (
                  <>
                    {Boolean(toolbar.onToggleFollow) && (
                      <button
                        type="button"
                        className={`header-tool-btn fav-btn ${toolbar.isFollowed ? "active" : ""}`}
                        onClick={toolbar.onToggleFollow}
                        title={
                          toolbar.isFollowed
                            ? "Following this story thread (Click to unfollow)"
                            : "Follow this story thread"
                        }
                        aria-pressed={toolbar.isFollowed}
                        aria-label="Follow story thread"
                      >
                        <span aria-hidden="true">{toolbar.isFollowed ? "★" : "☆"}</span>
                      </button>
                    )}

                    <button
                      type="button"
                      className={`header-tool-btn read-btn ${toolbar.isRead ? "read" : "unread"}`}
                      onClick={toolbar.onToggleRead}
                      title={toolbar.isRead ? "Mark as unread" : "Mark as read"}
                      aria-label={toolbar.isRead ? "Mark as unread" : "Mark as read"}
                    >
                      <span className="read-btn-dot" aria-hidden="true">
                        {toolbar.isRead ? "✓" : "●"}
                      </span>
                      <span className="read-btn-label">
                        {toolbar.isRead ? "Read" : "Unread"}
                      </span>
                    </button>

                    {Boolean(toolbar.clusterCount && toolbar.clusterCount > 0) && (
                      <button
                        type="button"
                        className="header-tool-btn cluster-btn"
                        onClick={toolbar.onScrollToClusters}
                        title={`View ${toolbar.clusterCount} related story updates`}
                        aria-label="Scroll to clustered coverage"
                      >
                        <span className="cluster-icon" aria-hidden="true">❖</span>
                        <span className="cluster-badge-count">+{toolbar.clusterCount}</span>
                      </button>
                    )}

                    {toSafeHttpUrl(toolbar.directUrl) && (
                      <a
                        href={toSafeHttpUrl(toolbar.directUrl)!}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="header-tool-btn external-btn"
                        title="Open original article in new window"
                        aria-label="Open original article in new window"
                      >
                        <svg
                          width="15"
                          height="15"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2.2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          aria-hidden="true"
                        >
                          <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
                          <polyline points="15 3 21 3 21 9" />
                          <line x1="10" y1="14" x2="21" y2="3" />
                        </svg>
                      </a>
                    )}

                    {toSafeHttpUrl(toolbar.rssUrl) && (
                      <a
                        href={toSafeHttpUrl(toolbar.rssUrl)!}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="header-tool-btn rss-btn"
                        title="Open RSS Feed"
                        aria-label="Open RSS Feed"
                      >
                        <svg
                          width="15"
                          height="15"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2.4"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          aria-hidden="true"
                        >
                          <path d="M4 11a9 9 0 0 1 9 9" />
                          <path d="M4 4a16 16 0 0 1 16 16" />
                          <circle cx="5" cy="19" r="1.5" fill="currentColor" />
                        </svg>
                      </a>
                    )}
                  </>
                )}

                <button
                  type="button"
                  className="header-tool-btn close-btn bold-close"
                  onClick={handleRequestClose}
                  title="Close reader (Esc)"
                  aria-label="Close reader"
                >
                  <svg
                    width="15"
                    height="15"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <line x1="18" y1="6" x2="6" y2="18" />
                    <line x1="6" y1="6" x2="18" y2="18" />
                  </svg>
                </button>
              </div>
            </div>
          </header>

          <div ref={scrollRef} className="reader-dialog-scroll" tabIndex={-1}>
            {renderArticleContent()}
          </div>
        </div>
      )}
      <div
        ref={handleOverlaySlotRef}
        {...({ popover: "manual" } as React.HTMLAttributes<HTMLDivElement>)}
        className="reader-dialog-overlay-slot"
      />
    </dialog>
  );
}

