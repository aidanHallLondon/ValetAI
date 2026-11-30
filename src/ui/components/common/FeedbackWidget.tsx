import React, { useCallback, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  MAX_FEEDBACK_IMAGES,
  type FeedbackCategory,
  type TaggedElementInfo,
} from "../../../utils/feedbackMarkdown";
import {
  clearFeedbackDraft,
  loadFeedbackDraftImages,
  loadFeedbackDraftMeta,
  saveFeedbackDraftImages,
  saveFeedbackDraftMeta,
} from "../../utils/feedbackDraftStorage";

export interface FeedbackScreenshotDraft {
  name: string;
  dataUrl: string;
}

export interface FeedbackOpenItem {
  id: string;
  category: string;
  comment: string;
  createdAt: string;
  imageCount: number;
}

export interface FeedbackWidgetProps {
  /** Current page context included automatically in saved feedback entries. */
  pageContext?: {
    view: string;
    breadcrumb?: string;
  };
  /** Optional initial open state for Storybook previews. */
  initialOpen?: boolean;
  /** Optional open feedback items for Storybook previews. */
  initialOpenItems?: FeedbackOpenItem[];
  /** Optional pre-tagged elements for Storybook previews. */
  initialTaggedElements?: TaggedElementInfo[];
  /** Optional override for Storybook so form submission does not write files. */
  onSubmitOverride?: (payload: {
    category: FeedbackCategory;
    comment: string;
    pageContext: {
      view: string;
      route: string;
      breadcrumb?: string;
      viewport?: string;
      theme?: string;
    };
    taggedElements: TaggedElementInfo[];
    images: FeedbackScreenshotDraft[];
  }) => Promise<void> | void;
  /** Optional portal target (used inside modal dialogs so feedback stays interactive in the top layer). */
  portalContainer?: HTMLElement | null;
}

const SUPPORTED_MIME = new Set(["image/png", "image/jpeg", "image/webp", "image/gif"]);

function buildElementSelector(el: Element): string {
  const htmlEl = el as HTMLElement;
  if (htmlEl.id) return `#${htmlEl.id}`;
  const testId = htmlEl.getAttribute("data-testid");
  if (testId) return `[data-testid="${testId}"]`;
  const tag = el.tagName.toLowerCase();
  const classes = Array.from(el.classList)
    .filter((c) => c && !c.startsWith("feedback-"))
    .slice(0, 2);
  return classes.length > 0 ? `${tag}.${classes.join(".")}` : tag;
}

function describeElement(el: Element): TaggedElementInfo {
  const htmlEl = el as HTMLElement;
  const selector = buildElementSelector(el);
  const tag = el.tagName.toLowerCase();
  const ariaLabel = htmlEl.getAttribute("aria-label")?.trim();
  const titleAttr = htmlEl.getAttribute("title")?.trim();
  const placeholder = (htmlEl as HTMLInputElement).placeholder?.trim();
  const label = (ariaLabel || titleAttr || placeholder || "").slice(0, 120) || undefined;

  const rawText = (htmlEl.innerText || el.textContent || "").replace(/\s+/g, " ").trim();
  const textSnippet = rawText ? rawText.slice(0, 60) : undefined;

  const landmarkEl = el.closest("header, nav, main, aside, section, dialog, form, article");
  const landmark = landmarkEl ? buildElementSelector(landmarkEl) : undefined;

  const box = el.getBoundingClientRect();
  return {
    selector,
    tag,
    ...(label ? { label } : {}),
    ...(textSnippet ? { textSnippet } : {}),
    ...(landmark ? { landmark } : {}),
    rect: {
      x: Math.round(box.left),
      y: Math.round(box.top),
      width: Math.round(box.width),
      height: Math.round(box.height),
    },
  };
}

const MAX_RAW_PASSTHROUGH_BYTES = 2 * 1024 * 1024;
const MAX_SCREENSHOT_DIMENSION_PX = 2200;

function optimizeImageDataUrl(
  rawDataUrl: string,
  originalName: string
): Promise<FeedbackScreenshotDraft> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const w = img.naturalWidth || 0;
        const h = img.naturalHeight || 0;
        if (!w || !h) {
          resolve({ name: originalName, dataUrl: rawDataUrl });
          return;
        }
        const scale = Math.min(1, MAX_SCREENSHOT_DIMENSION_PX / Math.max(w, h));
        const targetW = Math.max(1, Math.round(w * scale));
        const targetH = Math.max(1, Math.round(h * scale));
        const canvas = document.createElement("canvas");
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          resolve({ name: originalName, dataUrl: rawDataUrl });
          return;
        }
        ctx.drawImage(img, 0, 0, targetW, targetH);

        let exported = canvas.toDataURL("image/webp", 0.88);
        let nextExt = "webp";
        if (!exported.startsWith("data:image/webp")) {
          exported = canvas.toDataURL("image/jpeg", 0.88);
          nextExt = "jpg";
        }

        if (exported.length > 0 && exported.length < rawDataUrl.length) {
          const baseName = originalName.replace(/\.[^.]+$/, "") || "screenshot";
          resolve({ name: `${baseName}.${nextExt}`, dataUrl: exported });
        } else {
          resolve({ name: originalName, dataUrl: rawDataUrl });
        }
      } catch {
        resolve({ name: originalName, dataUrl: rawDataUrl });
      }
    };
    img.onerror = () => resolve({ name: originalName, dataUrl: rawDataUrl });
    img.src = rawDataUrl;
  });
}

function readFileAsDataUrl(file: File): Promise<FeedbackScreenshotDraft | null> {
  if (!SUPPORTED_MIME.has(file.type)) {
    return Promise.resolve(null);
  }
  const fileName = file.name || "screenshot.png";
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== "string") {
        resolve(null);
        return;
      }
      const rawDataUrl = reader.result;
      if (file.type === "image/gif" || file.size <= MAX_RAW_PASSTHROUGH_BYTES) {
        resolve({ name: fileName, dataUrl: rawDataUrl });
        return;
      }
      void optimizeImageDataUrl(rawDataUrl, fileName).then(resolve);
    };
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(file);
  });
}

function clampPosition(left: number, top: number, el: HTMLElement | null): { left: number; top: number } {
  if (typeof window === "undefined") return { left, top };
  const width = el?.offsetWidth || 390;
  const height = el?.offsetHeight || 420;
  const maxLeft = Math.max(8, window.innerWidth - width - 8);
  const maxTop = Math.max(8, window.innerHeight - height - 8);
  return {
    left: Math.max(8, Math.min(left, maxLeft)),
    top: Math.max(8, Math.min(top, maxTop)),
  };
}

/**
 * Floating edge button and draggable dialog that saves UI feedback and screenshots to SQLite.
 */
export function FeedbackWidget({
  pageContext = { view: "feed" },
  initialOpen = false,
  initialOpenItems = [],
  initialTaggedElements = [],
  onSubmitOverride,
  portalContainer = null,
}: FeedbackWidgetProps) {
  const persistDraft =
    !onSubmitOverride && !initialOpen && initialTaggedElements.length === 0;
  const [initialDraft] = useState(() => (persistDraft ? loadFeedbackDraftMeta() : null));

  const category: FeedbackCategory = "suggestion";
  const [isOpen, setIsOpen] = useState(() => initialDraft?.isOpen ?? initialOpen);
  const [comment, setComment] = useState(() => initialDraft?.comment ?? "");
  const [taggedElements, setTaggedElements] = useState<TaggedElementInfo[]>(() =>
    initialDraft?.taggedElements.length ? initialDraft.taggedElements : initialTaggedElements,
  );
  const [images, setImages] = useState<FeedbackScreenshotDraft[]>([]);
  const [imagesHydrated, setImagesHydrated] = useState(!persistDraft);
  const [isPickingElement, setIsPickingElement] = useState(false);
  const [hoverPreview, setHoverPreview] = useState<{
    selector: string;
    rect: { left: number; top: number; width: number; height: number };
  } | null>(null);
  const [isDraggingHandle, setIsDraggingHandle] = useState(false);
  const [isFileDragOver, setIsFileDragOver] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [statusBanner, setStatusBanner] = useState<{ kind: "success" | "error"; text: string } | null>(null);
  const [openCount, setOpenCount] = useState<number | null>(null);
  const [openItems, setOpenItems] = useState<FeedbackOpenItem[]>(initialOpenItems);
  const [showOpenItems, setShowOpenItems] = useState(true);
  const [liveAnnouncement, setLiveAnnouncement] = useState("");

  const [position, setPosition] = useState<{ left: number; top: number }>(() => {
    if (initialDraft?.position) return initialDraft.position;
    if (typeof window === "undefined") return { left: 24, top: 80 };
    return {
      left: Math.max(12, window.innerWidth - 406),
      top: Math.max(12, window.innerHeight - 480),
    };
  });

  const dialogRef = useRef<HTMLDivElement | null>(null);
  const handleRef = useRef<HTMLButtonElement | null>(null);
  const edgeBtnRef = useRef<HTMLButtonElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const dragOffsetRef = useRef<{ x: number; y: number } | null>(null);
  const autoCloseTimerRef = useRef<number | null>(null);
  const titleId = useId();

  const clearAutoCloseTimer = useCallback(() => {
    if (autoCloseTimerRef.current !== null && typeof window !== "undefined") {
      window.clearTimeout(autoCloseTimerRef.current);
      autoCloseTimerRef.current = null;
    }
  }, []);

  useEffect(() => () => clearAutoCloseTimer(), [clearAutoCloseTimer]);

  // Hydrate persisted screenshot attachments from IndexedDB across page reloads
  useEffect(() => {
    if (!persistDraft) return;
    let active = true;
    loadFeedbackDraftImages().then((storedImages) => {
      if (!active) return;
      if (storedImages.length > 0) {
        setImages((prev) => (prev.length > 0 ? prev : storedImages));
      }
      setImagesHydrated(true);
    });
    return () => {
      active = false;
    };
  }, [persistDraft]);

  // Persist draft metadata (open state, category, text, tagged elements, position) across reloads
  useEffect(() => {
    if (!persistDraft) return;
    saveFeedbackDraftMeta({
      isOpen,
      category,
      comment,
      taggedElements,
      position,
      updatedAt: Date.now(),
    });
  }, [persistDraft, isOpen, category, comment, taggedElements, position]);

  // Persist screenshot drafts after initial IndexedDB hydration completes
  useEffect(() => {
    if (!persistDraft || !imagesHydrated) return;
    void saveFeedbackDraftImages(images);
  }, [persistDraft, imagesHydrated, images]);

  // Fetch open count and open items when not in Storybook override mode
  const refreshOpenItems = useCallback(() => {
    if (onSubmitOverride) return Promise.resolve();
    return fetch("/api/feedback?status=open&limit=50")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!data) return;
        if (typeof data.openCount === "number") {
          setOpenCount(data.openCount);
        }
        if (Array.isArray(data.items)) {
          setOpenItems(
            data.items.map(
              (item: {
                id: string;
                category: string;
                comment: string;
                createdAt: string;
                images?: unknown[];
              }) => ({
                id: item.id,
                category: item.category,
                comment: item.comment,
                createdAt: item.createdAt,
                imageCount: Array.isArray(item.images) ? item.images.length : 0,
              })
            )
          );
        }
      })
      .catch(() => { });
  }, [onSubmitOverride]);

  useEffect(() => {
    void refreshOpenItems();
  }, [refreshOpenItems, isOpen]);

  const announce = useCallback((msg: string) => {
    setLiveAnnouncement(msg);
  }, []);

  // Re-clamp floating dialog position on open, viewport resize, or content size growth
  useEffect(() => {
    if (!isOpen || typeof window === "undefined") return;
    const reclamp = () => {
      setPosition((prev) => clampPosition(prev.left, prev.top, dialogRef.current));
    };
    reclamp();
    window.addEventListener("resize", reclamp);
    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined" && dialogRef.current) {
      observer = new ResizeObserver(reclamp);
      observer.observe(dialogRef.current);
    }
    return () => {
      window.removeEventListener("resize", reclamp);
      observer?.disconnect();
    };
  }, [isOpen, taggedElements.length, images.length, Boolean(statusBanner)]);

  // Opt-in DOM element click-to-tag picker
  useEffect(() => {
    if (!isPickingElement || !isOpen) {
      setHoverPreview(null);
      return;
    }

    const handlePointerMove = (e: PointerEvent) => {
      const target = e.target as Element | null;
      if (!target || target.closest('[data-valet-feedback-ui="true"]')) {
        setHoverPreview(null);
        return;
      }
      const box = target.getBoundingClientRect();
      setHoverPreview({
        selector: buildElementSelector(target),
        rect: { left: box.left, top: box.top, width: box.width, height: box.height },
      });
    };

    const handleCaptureClick = (e: MouseEvent) => {
      const target = e.target as Element | null;
      if (!target || target.closest('[data-valet-feedback-ui="true"]')) {
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      const info = describeElement(target);
      setTaggedElements((prev) => {
        if (prev.some((item) => item.selector === info.selector)) return prev;
        return [...prev, info].slice(0, 10);
      });
      setIsPickingElement(false);
      setHoverPreview(null);
      announce(`Tagged element ${info.selector}`);
    };

    document.addEventListener("pointermove", handlePointerMove, true);
    document.addEventListener("click", handleCaptureClick, true);
    return () => {
      document.removeEventListener("pointermove", handlePointerMove, true);
      document.removeEventListener("click", handleCaptureClick, true);
    };
  }, [isPickingElement, isOpen, announce]);

  // Global Escape handler: cancel picking first, else close dialog
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (isPickingElement) {
        e.preventDefault();
        setIsPickingElement(false);
        setHoverPreview(null);
      } else {
        clearAutoCloseTimer();
        setStatusBanner(null);
        setIsOpen(false);
        edgeBtnRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, isPickingElement, clearAutoCloseTimer]);

  const handleDragPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (
      e.button !== 0 ||
      !dialogRef.current ||
      (e.target as HTMLElement).closest(".feedback-close-btn")
    ) {
      return;
    }
    const rect = dialogRef.current.getBoundingClientRect();
    dragOffsetRef.current = { x: e.clientX - rect.left, y: e.clientY - rect.top };
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDraggingHandle(true);
  };

  const handleDragPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragOffsetRef.current || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
    const next = clampPosition(
      e.clientX - dragOffsetRef.current.x,
      e.clientY - dragOffsetRef.current.y,
      dialogRef.current
    );
    setPosition(next);
  };

  const handleDragEnd = () => {
    dragOffsetRef.current = null;
    setIsDraggingHandle(false);
  };

  const handleDragKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    const step = 15;
    let dx = 0;
    let dy = 0;
    if (e.key === "ArrowLeft") dx = -step;
    else if (e.key === "ArrowRight") dx = step;
    else if (e.key === "ArrowUp") dy = -step;
    else if (e.key === "ArrowDown") dy = step;
    else return;

    e.preventDefault();
    setPosition((prev) => clampPosition(prev.left + dx, prev.top + dy, dialogRef.current));
  };

  const appendImageFiles = async (files: FileList | File[]) => {
    clearAutoCloseTimer();
    const list = Array.from(files);
    if (list.length === 0) return;
    const remainingSlots = MAX_FEEDBACK_IMAGES - images.length;
    if (remainingSlots <= 0) {
      setStatusBanner({
        kind: "error",
        text: `Maximum ${MAX_FEEDBACK_IMAGES} images per entry.`,
      });
      return;
    }

    const parsed = await Promise.all(list.slice(0, remainingSlots).map(readFileAsDataUrl));
    const valid = parsed.filter((item): item is FeedbackScreenshotDraft => Boolean(item));
    if (valid.length === 0) {
      setStatusBanner({
        kind: "error",
        text: "Only PNG, JPEG, WebP, or GIF images are supported.",
      });
      return;
    }
    setImages((prev) => [...prev, ...valid].slice(0, MAX_FEEDBACK_IMAGES));
    setStatusBanner(null);
  };

  const handlePasteImageClick = async () => {
    if (
      typeof navigator === "undefined" ||
      !navigator.clipboard ||
      typeof navigator.clipboard.read !== "function"
    ) {
      textareaRef.current?.focus();
      setStatusBanner({
        kind: "error",
        text: "Clipboard access unavailable — press Cmd+V (or Ctrl+V) to paste an image.",
      });
      return;
    }

    try {
      const items = await navigator.clipboard.read();
      const pastedFiles: File[] = [];
      const extMap: Record<string, string> = {
        "image/jpeg": "jpg",
        "image/png": "png",
        "image/webp": "webp",
        "image/gif": "gif",
      };
      for (const item of items) {
        const mime = item.types.find((type) => SUPPORTED_MIME.has(type));
        if (!mime) continue;
        const blob = await item.getType(mime);
        const ext = extMap[mime] || "png";
        pastedFiles.push(new File([blob], `pasted-image.${ext}`, { type: mime }));
      }
      if (pastedFiles.length === 0) {
        setStatusBanner({
          kind: "error",
          text: "No image in clipboard. Copy an image first or press Cmd+V.",
        });
        return;
      }
      await appendImageFiles(pastedFiles);
    } catch {
      textareaRef.current?.focus();
      setStatusBanner({
        kind: "error",
        text: "Clipboard permission blocked — press Cmd+V (or Ctrl+V) inside the dialog to paste.",
      });
    }
  };

  const handlePaste = (e: React.ClipboardEvent) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    const pastedImages: File[] = [];
    for (const item of Array.from(items)) {
      if (item.kind === "file" && item.type.startsWith("image/")) {
        const file = item.getAsFile();
        if (file) pastedImages.push(file);
      }
    }
    if (pastedImages.length > 0) {
      e.preventDefault();
      void appendImageFiles(pastedImages);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!comment.trim() && images.length === 0) return;
    setIsSubmitting(true);
    setStatusBanner(null);

    const route =
      typeof window !== "undefined"
        ? `${window.location.pathname}${window.location.search}${window.location.hash}`
        : "/";
    const viewport =
      typeof window !== "undefined" ? `${window.innerWidth}x${window.innerHeight}` : undefined;
    const theme =
      typeof document !== "undefined"
        ? document.documentElement.getAttribute("data-theme") || undefined
        : undefined;

    const payload = {
      category,
      comment: comment.trim(),
      pageContext: {
        view: pageContext.view,
        route,
        ...(pageContext.breadcrumb ? { breadcrumb: pageContext.breadcrumb } : {}),
        ...(viewport ? { viewport } : {}),
        ...(theme ? { theme } : {}),
      },
      taggedElements,
      images,
    };

    try {
      if (onSubmitOverride) {
        await onSubmitOverride(payload);
        setOpenCount((prev) => (prev ?? 0) + 1);
      } else {
        const res = await fetch("/api/feedback", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data?.error || `HTTP ${res.status}`);
        }
        if (typeof data?.openCount === "number") {
          setOpenCount(data.openCount);
        }
        void refreshOpenItems();
      }

      clearAutoCloseTimer();
      setComment("");
      setTaggedElements([]);
      setImages([]);
      setIsPickingElement(false);
      if (persistDraft) {
        void clearFeedbackDraft();
      }
      setStatusBanner({ kind: "success", text: "Feedback saved ✓" });
      announce("Feedback saved");
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("valet:content-refresh"));
        autoCloseTimerRef.current = window.setTimeout(() => {
          autoCloseTimerRef.current = null;
          setStatusBanner(null);
          setIsOpen(false);
        }, 1400);
      }
    } catch (err) {
      setStatusBanner({
        kind: "error",
        text: err instanceof Error ? err.message : "Failed to save feedback.",
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const hasDraftContent = Boolean(
    comment.trim() || taggedElements.length > 0 || images.length > 0,
  );

  const handleClearDraft = () => {
    clearAutoCloseTimer();
    setComment("");
    setTaggedElements([]);
    setImages([]);
    setIsPickingElement(false);
    setStatusBanner(null);
    if (persistDraft) {
      void clearFeedbackDraft();
    }
    announce("Feedback draft cleared");
  };

  const widgetNode = (
    <div className="feedback-widget-root" data-valet-feedback-ui="true">
      <div className="visually-hidden" aria-live="polite">
        {liveAnnouncement}
      </div>

      {/* Permanent Edge Tab Trigger */}
      <button
        ref={edgeBtnRef}
        type="button"
        className="feedback-edge-tab"
        aria-label={isOpen ? "Close feedback panel" : "Open feedback panel"}
        aria-expanded={isOpen}
        onClick={() => {
          clearAutoCloseTimer();
          setStatusBanner(null);
          setIsOpen((prev) => {
            const next = !prev;
            if (!next) setIsPickingElement(false);
            return next;
          });
        }}
      >
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.1"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
        </svg>
        <span>Feedback</span>
        {hasDraftContent && !isOpen && (
          <span
            className="feedback-draft-dot"
            title="Unsaved feedback draft"
            aria-hidden="true"
          />
        )}
        {openCount !== null && openCount > 0 && (
          <span className="feedback-edge-count" title={`${openCount} open feedback entries`}>
            {openCount}
          </span>
        )}
      </button>

      {/* Element Picker Highlight Overlay */}
      {isOpen && isPickingElement && hoverPreview && (
        <div
          className="feedback-pick-highlight"
          data-valet-feedback-ui="true"
          style={{
            left: `${hoverPreview.rect.left}px`,
            top: `${hoverPreview.rect.top}px`,
            width: `${Math.max(8, hoverPreview.rect.width)}px`,
            height: `${Math.max(8, hoverPreview.rect.height)}px`,
          }}
        >
          <span className="feedback-pick-badge">{hoverPreview.selector}</span>
        </div>
      )}

      {/* Draggable Non-Modal Feedback Dialog */}
      {isOpen && (
        <div
          ref={dialogRef}
          role="dialog"
          aria-modal="false"
          aria-labelledby={titleId}
          className="feedback-dialog"
          data-valet-feedback-ui="true"
          style={{ left: `${position.left}px`, top: `${position.top}px` }}
          onPaste={handlePaste}
        >
          <div
            className={`feedback-dialog-header ${isDraggingHandle ? "dragging" : ""}`}
            title="Drag to move"
            onPointerDown={handleDragPointerDown}
            onPointerMove={handleDragPointerMove}
            onPointerUp={handleDragEnd}
            onPointerCancel={handleDragEnd}
            onLostPointerCapture={handleDragEnd}
          >
            <div className="feedback-header-left">
              <button
                ref={handleRef}
                type="button"
                className="feedback-drag-handle"
                aria-label="Move feedback dialog. Use arrow keys to move."
                onKeyDown={handleDragKeyDown}
              >
                <span aria-hidden="true">⠿</span>
              </button>
              <h3 id={titleId} className="feedback-dialog-title">
                Feedback &amp; Suggestions
              </h3>
            </div>

            <div className="feedback-header-actions">
              <button
                type="button"
                className="feedback-close-btn"
                aria-label="Close feedback panel"
                onClick={() => {
                  clearAutoCloseTimer();
                  setStatusBanner(null);
                  setIsPickingElement(false);
                  setIsOpen(false);
                  edgeBtnRef.current?.focus();
                }}
              >
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.6"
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

          {openItems.length > 0 && (
            <section className="feedback-open-items" aria-label="Open feedback items">
              <button
                type="button"
                className="feedback-open-items-toggle"
                aria-expanded={showOpenItems}
                onClick={() => setShowOpenItems((prev) => !prev)}
              >
                <span>Open items ({openItems.length})</span>
                <span aria-hidden="true">{showOpenItems ? "▾" : "▸"}</span>
              </button>
              {showOpenItems && (
                <ul className="feedback-open-items-list">
                  {openItems.map((item) => (
                    <li key={item.id} className="feedback-open-item" title={item.comment || item.id}>
                      <span className="feedback-open-item-text">
                        {item.comment.split(/\r?\n/)[0] || `(${item.category} with screenshot)`}
                      </span>
                      {item.imageCount > 0 && (
                        <span className="feedback-open-item-meta" aria-label={`${item.imageCount} screenshots`}>
                          📎 {item.imageCount}
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}

          <form className="feedback-dialog-form" onSubmit={handleSubmit}>
            <div
              className={`feedback-dialog-body ${isFileDragOver ? "is-drag-over" : ""}`}
              onDragOver={(e) => {
                e.preventDefault();
                setIsFileDragOver(true);
              }}
              onDragLeave={() => setIsFileDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsFileDragOver(false);
                if (e.dataTransfer.files?.length) {
                  void appendImageFiles(e.dataTransfer.files);
                }
              }}
            >
              {/* Action Tools: Tag UI + Attach + Paste Image */}
              <div className="feedback-tools-row">
                <button
                  type="button"
                  className={`feedback-action-btn ${isPickingElement ? "is-picking" : ""}`}
                  aria-pressed={isPickingElement}
                  onClick={() => {
                    clearAutoCloseTimer();
                    if (statusBanner?.kind === "success") {
                      setStatusBanner(null);
                    }
                    setIsPickingElement((prev) => !prev);
                  }}
                  title="Click an element on the page to attach its selector"
                >
                  <span aria-hidden="true">🎯</span>
                  <span>{isPickingElement ? "Click any element… (Esc)" : "Tag UI"}</span>
                </button>

                <button
                  type="button"
                  className="feedback-action-btn"
                  onClick={() => fileInputRef.current?.click()}
                  title="Attach image files"
                >
                  <span aria-hidden="true">📎</span>
                  <span>Attach</span>
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  multiple
                  style={{ display: "none" }}
                  onChange={(e) => {
                    if (e.target.files?.length) {
                      void appendImageFiles(e.target.files);
                      e.target.value = "";
                    }
                  }}
                />
                <button
                  type="button"
                  className="feedback-action-btn"
                  onClick={() => void handlePasteImageClick()}
                  title="Paste an image from your clipboard (or press Cmd+V)"
                >
                  <span aria-hidden="true">📋</span>
                  <span>Paste image</span>
                </button>
              </div>

              {/* Automatic Page Context */}
              <div className="feedback-context-bar">
                <span>Captured context:</span>
                <span className="feedback-context-pill">
                  {pageContext.breadcrumb
                    ? `${pageContext.view} › ${pageContext.breadcrumb}`
                    : pageContext.view}
                </span>
              </div>

              {/* Tagged DOM Elements */}
              {taggedElements.length > 0 && (
                <div className="feedback-tagged-list" aria-label="Tagged elements">
                  {taggedElements.map((el) => (
                    <span key={el.selector} className="feedback-tagged-chip" title={el.label || el.selector}>
                      <span className="feedback-tagged-label">🎯 {el.selector}</span>
                      <button
                        type="button"
                        className="feedback-chip-remove"
                        aria-label={`Remove tagged element ${el.selector}`}
                        onClick={() =>
                          setTaggedElements((prev) => prev.filter((item) => item.selector !== el.selector))
                        }
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              )}

              {/* Comment Textarea */}
              <div>
                <label htmlFor="feedback-comment-input" className="visually-hidden">
                  Comment
                </label>
                <textarea
                  ref={textareaRef}
                  id="feedback-comment-input"
                  name="comment"
                  className="feedback-textarea"
                  value={comment}
                  onChange={(e) => {
                    clearAutoCloseTimer();
                    if (statusBanner?.kind === "success") {
                      setStatusBanner(null);
                    }
                    setComment(e.target.value);
                  }}
                  placeholder="Describe what to change, fix, or improve…"
                />
              </div>

              {/* Attached Image Thumbnails */}
              {images.length > 0 && (
                <div className="feedback-thumbs-grid" aria-label="Attached images">
                  {images.map((img, idx) => (
                    <div key={`${img.name}-${idx}`} className="feedback-thumb-item">
                      <img src={img.dataUrl} alt={img.name} className="feedback-thumb-img" />
                      <button
                        type="button"
                        className="feedback-thumb-remove"
                        aria-label={`Remove image ${img.name}`}
                        onClick={() =>
                          setImages((prev) => prev.filter((_, itemIdx) => itemIdx !== idx))
                        }
                      >
                        ×
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {/* Save Confirmation / Validation Feedback */}
              {statusBanner && (
                <div
                  role="status"
                  aria-live="polite"
                  className={`feedback-status-banner is-${statusBanner.kind}`}
                >
                  {statusBanner.text}
                </div>
              )}
            </div>

            <div className="feedback-dialog-footer">
              <div className="feedback-footer-actions">
                {hasDraftContent && (
                  <button
                    type="button"
                    className="feedback-action-btn"
                    onClick={handleClearDraft}
                    disabled={isSubmitting}
                  >
                    Clear
                  </button>
                )}
                <button
                  type="submit"
                  className="feedback-submit-btn"
                  disabled={isSubmitting || (!comment.trim() && images.length === 0)}
                >
                  {isSubmitting ? "Saving…" : "Save Feedback"}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );

  return portalContainer ? createPortal(widgetNode, portalContainer) : widgetNode;
}
