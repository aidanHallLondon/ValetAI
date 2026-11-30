import React from "react";

export interface ToastProps {
  /**
   * Message text or content shown inside the status toast.
   */
  message: React.ReactNode;
  /**
   * Optional action button label, such as "Undo".
   */
  actionLabel?: string;
  /**
   * Callback invoked when the action button is clicked.
   */
  onAction?: () => void;
  /**
   * Optional callback invoked when a dismiss button is clicked.
   */
  onDismiss?: () => void;
  /**
   * Optional custom class name.
   */
  className?: string;
}

/**
 * Floating status notification with an optional action button and dismiss control.
 */
export function Toast({
  message,
  actionLabel,
  onAction,
  onDismiss,
  className = "",
}: ToastProps) {
  return (
    <aside
      className={`toast undo-toast ${className}`.trim()}
      role="status"
      aria-live="polite"
    >
      <div className="toast-content">
        <span className="toast-message">{message}</span>
        {actionLabel && onAction && (
          <button
            type="button"
            className="toast-undo-btn"
            onClick={onAction}
          >
            {actionLabel}
          </button>
        )}
      </div>
      {onDismiss && (
        <button
          type="button"
          className="toast-dismiss-btn"
          onClick={onDismiss}
          aria-label="Dismiss toast"
        >
          ✕
        </button>
      )}
    </aside>
  );
}
