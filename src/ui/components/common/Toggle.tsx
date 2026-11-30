import React from "react";

export interface ToggleProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label?: React.ReactNode;
  ariaLabel?: string;
  disabled?: boolean;
  id?: string;
  size?: "sm" | "md";
  className?: string;
}

export function Toggle({
  checked,
  onChange,
  label,
  ariaLabel,
  disabled = false,
  id,
  size = "md",
  className = "",
}: ToggleProps) {
  const toggleId = id || (typeof label === "string" ? label.toLowerCase().replace(/\s+/g, "-") : undefined);
  const labelId = toggleId ? `${toggleId}-label` : undefined;

  return (
    <div
      className={`toggle-wrapper valet-toggle-wrapper valet-toggle-${size} ${disabled ? "is-disabled" : ""} ${className}`.trim()}
    >
      <button
        type="button"
        id={toggleId}
        role="switch"
        aria-checked={checked}
        aria-labelledby={label && labelId ? labelId : undefined}
        aria-label={!label ? ariaLabel || "Toggle setting" : ariaLabel}
        disabled={disabled}
        className={`valet-toggle ${checked ? "is-checked" : ""}`}
        onClick={() => !disabled && onChange(!checked)}
      >
        <span className="valet-toggle-thumb" aria-hidden="true" />
      </button>
      {label && (
        <span
          id={labelId}
          className="valet-form-label"
          onClick={() => !disabled && onChange(!checked)}
        >
          {label}
        </span>
      )}
    </div>
  );
}

