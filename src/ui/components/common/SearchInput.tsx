import React from "react";
import { Icon } from "./Icon";

export interface SearchInputProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  ariaLabel?: string;
  onKeyDown?: React.KeyboardEventHandler<HTMLInputElement>;
  size?: "sm" | "md";
  fullWidth?: boolean;
  className?: string;
  clearLabel?: string;
}

/**
 * Shared search input with leading search icon and optional clear button.
 * Supports compact (`sm`) and standard (`md`) sizes as well as full-width sidebar usage.
 */
export const SearchInput: React.FC<SearchInputProps> = ({
  value,
  onChange,
  placeholder = "Search...",
  ariaLabel,
  onKeyDown,
  size = "md",
  fullWidth = false,
  className = "",
  clearLabel = "Clear search",
}) => {
  const wrapperClass = [
    "valet-search-input-wrapper",
    size === "sm" ? "is-sm" : "is-md",
    fullWidth ? "is-full-width" : "",
    className,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div className={wrapperClass}>
      <span className="valet-search-icon" aria-hidden="true">
        <Icon name="search" size="xs" />
      </span>
      <input
        type="search"
        className="valet-search-input"
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={onKeyDown}
        aria-label={ariaLabel || placeholder}
      />
      {value && (
        <button
          type="button"
          className="valet-search-clear-btn"
          onClick={() => onChange("")}
          aria-label={clearLabel}
          title={clearLabel}
        >
          <Icon name="close" size="xs" />
        </button>
      )}
    </div>
  );
};
