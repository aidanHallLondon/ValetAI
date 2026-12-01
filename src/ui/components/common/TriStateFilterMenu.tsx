import React, { useCallback, useEffect, useId, useRef, useState } from "react";
import type { TriStateFilterMode } from "../../utils/uiStorage";
import { Icon } from "./Icon";

export interface TriStateFilterMenuProps {
  label: string;
  value: TriStateFilterMode;
  onChange: (next: TriStateFilterMode) => void;
  count?: number;
  icon?: React.ReactNode;
  optionLabels?: {
    off?: string;
    include?: string;
    only?: string;
  };
  stateLabels?: {
    off?: string;
    include?: string;
    only?: string;
  };
  id?: string;
  className?: string;
}

const MODES: TriStateFilterMode[] = ["off", "include", "only"];

/**
 * Renders a compact dropdown pill toggling a filter across off, include, and only.
 */
export function TriStateFilterMenu({
  label,
  value,
  onChange,
  count,
  icon,
  optionLabels,
  stateLabels,
  id,
  className = "",
}: TriStateFilterMenuProps) {
  const generatedId = useId();
  const baseId = id || `tri-state-${generatedId}`;
  const triggerId = `${baseId}-trigger`;
  const popoverId = `${baseId}-menu`;

  const rootRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const groupRef = useRef<HTMLDivElement | null>(null);

  const enterOnOpenRef = useRef<boolean>(false);
  const pointerOpenRef = useRef<boolean>(false);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [isOpen, setIsOpen] = useState<boolean>(false);
  const [fallbackPos, setFallbackPos] = useState<{ top: number; left: number } | null>(null);

  const supportsNativePopover =
    typeof HTMLElement !== "undefined" && Object.hasOwn(HTMLElement.prototype, "popover");
  const supportsInvoker =
    typeof HTMLButtonElement !== "undefined" &&
    "commandForElement" in HTMLButtonElement.prototype;
  const supportsAnchorArea =
    typeof CSS !== "undefined" &&
    typeof CSS.supports === "function" &&
    CSS.supports("position-area: block-end");

  const resolvedStateLabels = {
    off: stateLabels?.off ?? "Off",
    include: stateLabels?.include ?? "Include",
    only: stateLabels?.only ?? "Only",
  };

  const lowerLabel = label.toLowerCase();
  const resolvedOptionLabels = {
    off: optionLabels?.off ?? `Hide ${lowerLabel}`,
    include: optionLabels?.include ?? `Include ${lowerLabel}`,
    only: optionLabels?.only ?? `Only ${lowerLabel}`,
  };

  const activeStateLabel = resolvedStateLabels[value];

  const clearCloseTimer = useCallback(() => {
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }, []);

  const getOptionButtons = useCallback((): HTMLButtonElement[] => {
    const groupEl = groupRef.current;
    if (!groupEl) return [];
    return Array.from(
      groupEl.querySelectorAll<HTMLButtonElement>("button.tri-state-filter-option")
    ).filter((btn) => !btn.disabled && btn.getAttribute("aria-disabled") !== "true");
  }, []);

  const positionFallbackPopover = useCallback(() => {
    if (supportsAnchorArea) return;
    const triggerEl = triggerRef.current;
    const popoverEl = popoverRef.current;
    if (!triggerEl || !popoverEl) return;

    const triggerRect = triggerEl.getBoundingClientRect();
    const popRect = popoverEl.getBoundingClientRect();
    const menuW = popRect.width || 168;
    const menuH = popRect.height || 120;
    const gap = 6;
    const vw = window.innerWidth || 1024;
    const vh = window.innerHeight || 768;

    let left = triggerRect.right - menuW;
    if (left < 8) left = Math.max(8, triggerRect.left);
    if (left + menuW > vw - 8) left = Math.max(8, vw - menuW - 8);

    let top = triggerRect.bottom + gap;
    if (top + menuH > vh - 8 && triggerRect.top - gap - menuH >= 8) {
      top = triggerRect.top - gap - menuH;
    }

    setFallbackPos({ top, left });
  }, [supportsAnchorArea]);

  const closeMenu = useCallback(
    (restoreFocus = false) => {
      clearCloseTimer();
      const popEl = popoverRef.current as (HTMLDivElement & { hidePopover?: () => void }) | null;
      if (supportsNativePopover && popEl?.hidePopover) {
        try {
          if (popEl.matches(":popover-open")) {
            popEl.hidePopover();
          }
        } catch {
          setIsOpen(false);
        }
      } else {
        setIsOpen(false);
      }
      if (restoreFocus) {
        triggerRef.current?.focus({ preventScroll: true });
      }
    },
    [clearCloseTimer, supportsNativePopover]
  );

  // Sync native popover toggle events, anchor fallback geometry, and keyboard entry focus
  useEffect(() => {
    const popEl = popoverRef.current;
    if (!popEl || !supportsNativePopover) return;

    const handleToggle = (event: Event) => {
      const toggleEvent = event as Event & { newState?: string };
      const nextOpen = toggleEvent.newState === "open";
      setIsOpen(nextOpen);

      if (nextOpen) {
        positionFallbackPopover();
        if (enterOnOpenRef.current) {
          enterOnOpenRef.current = false;
          requestAnimationFrame(() => {
            const firstItem = getOptionButtons()[0];
            firstItem?.focus({ preventScroll: true });
          });
        } else if (pointerOpenRef.current) {
          pointerOpenRef.current = false;
        }
      } else {
        enterOnOpenRef.current = false;
        pointerOpenRef.current = false;
      }
    };

    popEl.addEventListener("toggle", handleToggle);
    return () => {
      popEl.removeEventListener("toggle", handleToggle);
    };
  }, [getOptionButtons, positionFallbackPopover, supportsNativePopover]);

  // Fallback keyboard navigation (Up, Down, Home, End) when native focusgroup is unavailable
  useEffect(() => {
    const groupEl = groupRef.current;
    if (!groupEl) return;
    if (typeof HTMLElement !== "undefined" && "focusGroup" in HTMLElement.prototype) {
      return;
    }

    groupEl.setAttribute("role", "menu");
    const handleGroupKeyDown = (event: KeyboardEvent) => {
      if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
      const items = getOptionButtons();
      if (items.length === 0) return;

      const currentIdx = items.indexOf(document.activeElement as HTMLButtonElement);
      let nextIdx = 0;
      if (event.key === "Home") {
        nextIdx = 0;
      } else if (event.key === "End") {
        nextIdx = items.length - 1;
      } else if (currentIdx === -1) {
        nextIdx = event.key === "ArrowUp" ? items.length - 1 : 0;
      } else {
        nextIdx =
          (currentIdx + (event.key === "ArrowUp" ? -1 : 1) + items.length) % items.length;
      }

      event.preventDefault();
      event.stopImmediatePropagation();
      items[nextIdx]?.focus({ preventScroll: true });
    };

    groupEl.addEventListener("keydown", handleGroupKeyDown, true);
    return () => {
      groupEl.removeEventListener("keydown", handleGroupKeyDown, true);
      groupEl.removeAttribute("role");
    };
  }, [getOptionButtons]);

  // Dismiss menu when focus leaves widget or fallback outside click happens
  useEffect(() => {
    if (!isOpen) return;

    const handleFocusIn = (event: FocusEvent) => {
      const target = event.target as Node | null;
      if (rootRef.current && target && !rootRef.current.contains(target)) {
        closeMenu(false);
      }
    };

    const handlePointerDownOutside = (event: PointerEvent) => {
      if (supportsNativePopover) return;
      const target = event.target as Node | null;
      if (rootRef.current && target && !rootRef.current.contains(target)) {
        closeMenu(false);
      }
    };

    document.addEventListener("focusin", handleFocusIn);
    if (!supportsNativePopover) {
      document.addEventListener("pointerdown", handlePointerDownOutside);
    }
    return () => {
      document.removeEventListener("focusin", handleFocusIn);
      if (!supportsNativePopover) {
        document.removeEventListener("pointerdown", handlePointerDownOutside);
      }
    };
  }, [closeMenu, isOpen, supportsNativePopover]);

  useEffect(() => clearCloseTimer, [clearCloseTimer]);

  const handleTriggerPointerDown = () => {
    pointerOpenRef.current = true;
    enterOnOpenRef.current = false;
  };

  const handleTriggerClick = () => {
    clearCloseTimer();
    if (!supportsNativePopover) {
      setIsOpen((prev) => {
        const next = !prev;
        if (next) {
          requestAnimationFrame(() => {
            positionFallbackPopover();
            if (enterOnOpenRef.current) {
              enterOnOpenRef.current = false;
              getOptionButtons()[0]?.focus({ preventScroll: true });
            }
          });
        }
        return next;
      });
    }
  };

  const handleTriggerKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      enterOnOpenRef.current = true;
      pointerOpenRef.current = false;
      if (isOpen) {
        getOptionButtons()[0]?.focus({ preventScroll: true });
      } else {
        triggerRef.current?.click();
      }
    } else if (event.key === "Enter" || event.key === " ") {
      enterOnOpenRef.current = true;
      pointerOpenRef.current = false;
    } else if (event.key === "Escape" && isOpen) {
      event.preventDefault();
      closeMenu(true);
    }
  };

  const handleMenuKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      closeMenu(true);
    } else if (event.key === "Tab") {
      closeMenu(false);
    }
  };

  const handleSelectOption = (nextMode: TriStateFilterMode) => {
    onChange(nextMode);
    clearCloseTimer();
    closeTimerRef.current = setTimeout(() => {
      closeMenu(true);
    }, 120);
  };

  const invokerAttrs: Record<string, string> = supportsInvoker
    ? { commandfor: popoverId, command: "toggle-popover" }
    : { popovertarget: popoverId };

  return (
    <div
      ref={rootRef}
      className={`tri-state-filter-menu is-${value} ${className}`.trim()}
    >
      <button
        ref={triggerRef}
        id={triggerId}
        type="button"
        className={`tri-state-filter-trigger is-${value}`}
        aria-haspopup="menu"
        aria-expanded={isOpen}
        aria-label={`${label}: ${activeStateLabel}`}
        onPointerDown={handleTriggerPointerDown}
        onClick={handleTriggerClick}
        onKeyDown={handleTriggerKeyDown}
        {...invokerAttrs}
      >
        {icon && (
          <span className="tri-state-filter-icon" aria-hidden="true">
            {icon}
          </span>
        )}
        <span className="tri-state-filter-label">{label}</span>
        {count !== undefined && count > 0 && (
          <span className="tri-state-filter-count">({count})</span>
        )}
        <span className="tri-state-filter-state">{activeStateLabel}</span>
        <span className="tri-state-filter-chevron" aria-hidden="true">
          <Icon name="chevron-down" size="xs" />
        </span>
      </button>

      <div
        ref={popoverRef}
        id={popoverId}
        {...({ popover: "auto" } as Record<string, string>)}
        className={`tri-state-filter-popover ${!supportsNativePopover && isOpen ? "is-fallback-open" : ""}`.trim()}
        style={
          !supportsAnchorArea && fallbackPos
            ? { top: `${fallbackPos.top}px`, left: `${fallbackPos.left}px` }
            : undefined
        }
        onKeyDown={handleMenuKeyDown}
      >
        <div
          ref={groupRef}
          {...({ focusgroup: "menu nomemory" } as Record<string, string>)}
          aria-labelledby={triggerId}
          className="tri-state-filter-panel"
        >
          <div role="group" aria-label={`${label} visibility options`}>
            {MODES.map((mode) => (
              <button
                key={mode}
                type="button"
                role="menuitemradio"
                aria-checked={value === mode}
                className="tri-state-filter-option"
                onPointerMove={(e) => {
                  const target = e.currentTarget;
                  if (document.activeElement !== target) {
                    target.focus({ preventScroll: true });
                  }
                }}
                onClick={() => handleSelectOption(mode)}
              >
                <span className="tri-state-filter-option-label">
                  {resolvedOptionLabels[mode]}
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
