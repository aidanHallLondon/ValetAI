import React from "react";

export type BrandMarkSize = "xs" | "sm" | "md" | "lg";

const SIZE_MAP: Record<BrandMarkSize, number> = {
  xs: 14,
  sm: 20,
  md: 28,
  lg: 38,
};

export interface BrandMarkProps {
  size?: BrandMarkSize | number;
  className?: string;
  label?: string;
}

/**
 * Canonical Valet V brand mark component (used in AppHeader and built-in system sources).
 */
export function BrandMark({
  size = "lg",
  className = "",
  label,
}: BrandMarkProps) {
  const px = typeof size === "number" ? size : SIZE_MAP[size];
  const isDecorative = !label;

  return (
    <svg
      className={`valet-brand-mark ${className}`.trim()}
      width={px}
      height={px}
      viewBox="0 0 38 38"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role={isDecorative ? undefined : "img"}
      aria-label={label}
      aria-hidden={isDecorative ? "true" : undefined}
    >
      <rect x="2.5" y="1.7" width="32" height="32" rx="6.7" fill="#046090" />
      <path
        d="M11.5101 12.5762L18.6295 22.7913L25.5425 12.5762"
        stroke="#ffffff"
        strokeWidth="3.78947"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
