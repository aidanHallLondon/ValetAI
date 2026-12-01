import React, { useState, useEffect } from "react";
import { Icon, type IconSize } from "./Icon";

export type FontSizeScale = "compact" | "standard" | "medium" | "large";

export interface FontSizeToggleProps {
  className?: string;
}

export function FontSizeToggle({ className = "" }: FontSizeToggleProps = {}) {
  const [scale, setScale] = useState<FontSizeScale>(() => {
    try {
      const stored = localStorage.getItem("valet-font-scale");
      if (stored === "compact" || stored === "medium" || stored === "large") return stored;
    } catch { }
    return "standard";
  });

  useEffect(() => {
    document.documentElement.setAttribute("data-font-size", scale);
    try {
      if (scale === "standard") {
        localStorage.removeItem("valet-font-scale");
      } else {
        localStorage.setItem("valet-font-scale", scale);
      }
    } catch { }
  }, [scale]);

  const rotateScale = () => {
    setScale((prev) => {
      if (prev === "standard") return "medium";
      if (prev === "medium") return "large";
      if (prev === "large") return "compact";
      return "standard";
    });
  };

  const getScaleInfo = (): { iconSize: IconSize; label: string; next: string } => {
    switch (scale) {
      case "compact":
        return { iconSize: "xs", label: "Compact", next: "Normal" };
      case "medium":
        return { iconSize: "md", label: "Medium", next: "Large" };
      case "large":
        return { iconSize: "lg", label: "Large", next: "Compact" };
      default:
        return { iconSize: "sm", label: "Normal", next: "Medium" };
    }
  };

  const info = getScaleInfo();

  return (
    <button
      type="button"
      className={`font-size-toggle secondary-btn rotating-tool-btn ${className}`.trim()}
      onClick={rotateScale}
      title={`Font Size: ${info.label} (Click to switch to ${info.next})`}
      aria-label={`Current font size: ${info.label}. Switch to ${info.next}`}
    >
      <Icon name="font-size" size={info.iconSize} className="font-tool-icon" />
      <span className="rotating-tool-label">{info.label}</span>
    </button>
  );
}

