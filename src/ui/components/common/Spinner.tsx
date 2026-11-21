import React from "react";

export interface SpinnerProps {
  /** Visual diameter preset of the spinner. */
  size?: "sm" | "md" | "lg";
  /** Semantic color variant mapped to design tokens. */
  variant?: "accent" | "muted" | "inverse";
  /** Accessible status label announced to screen readers. */
  label?: string;
  /** Optional extra CSS classes. */
  className?: string;
}

/**
 * Renders an accessible, token-styled loading spinner primitive.
 */
export function Spinner({
  size = "md",
  variant = "accent",
  label = "Loading",
  className = "",
}: SpinnerProps) {
  return (
    <span
      className={`spinner spinner-${size} spinner-${variant} ${className}`.trim()}
      role="status"
      aria-label={label}
      title={label}
    />
  );
}
