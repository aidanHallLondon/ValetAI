import React, { useEffect, useId } from "react";

export interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title?: React.ReactNode;
  subtitle?: React.ReactNode;
  hideHeader?: boolean;
  ariaLabelledBy?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  size?: "sm" | "md" | "lg" | "xl";
  className?: string;
  closeOnBackdrop?: boolean;
  closeOnEscape?: boolean;
}

export function Modal({
  isOpen,
  onClose,
  title,
  subtitle,
  hideHeader = false,
  ariaLabelledBy,
  children,
  footer,
  size = "md",
  className = "",
  closeOnBackdrop = true,
  closeOnEscape = true,
}: ModalProps) {
  const generatedTitleId = useId();
  const resolvedTitleId = ariaLabelledBy || (!hideHeader && title ? generatedTitleId : undefined);

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (closeOnEscape && e.key === "Escape") {
        onClose();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      document.body.style.overflow = originalOverflow;
    };
  }, [isOpen, closeOnEscape, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="modal-wrapper valet-modal-overlay"
      onClick={(e) => {
        if (closeOnBackdrop && e.target === e.currentTarget) {
          onClose();
        }
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby={resolvedTitleId}
    >
      <div className={`valet-modal-dialog valet-modal-dialog-${size} ${className}`.trim()}>
        {!hideHeader && (title || subtitle) && (
          <div className="valet-modal-header">
            <div>
              {title && (
                <h3 id={resolvedTitleId} className="valet-modal-title">
                  {title}
                </h3>
              )}
              {subtitle && <p className="valet-card-description">{subtitle}</p>}
            </div>
            <button
              type="button"
              className="valet-modal-close-btn"
              onClick={onClose}
              aria-label="Close dialog"
            >
              ✕
            </button>
          </div>
        )}

        <div className="valet-modal-body">{children}</div>

        {footer && <div className="valet-modal-footer">{footer}</div>}
      </div>
    </div>
  );
}

