import React from "react";

export interface PillToggleProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  count?: number;
  title?: string;
  id?: string;
  disabled?: boolean;
  className?: string;
}

/**
 * Renders a generic pill toggle with a status dot, label, and optional counter.
 */
export function PillToggle({
  checked,
  onChange,
  label,
  count,
  title,
  id,
  disabled = false,
  className = "",
}: PillToggleProps) {
  const toggleId = id || `pill-toggle-${label.toLowerCase().replace(/\s+/g, "-")}`;

  return (
    <label
      htmlFor={toggleId}
      className={`pill-toggle ${checked ? "is-active" : "is-inactive"} ${
        disabled ? "is-disabled" : ""
      } ${className}`.trim()}
      title={title}
    >
      <input
        type="checkbox"
        id={toggleId}
        className="pill-toggle-checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        aria-label={label}
      />
      <span className="pill-toggle-dot" aria-hidden="true" />
      <span className="pill-toggle-label">{label}</span>
      {count !== undefined && count > 0 && (
        <span
          className="pill-toggle-counter"
          title={`${count} items`}
          aria-label={`${count} items`}
        >
          {count}
        </span>
      )}
    </label>
  );
}

