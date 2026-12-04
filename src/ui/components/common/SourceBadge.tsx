import React from "react";
import { Icon } from "./Icon";
import { BrandMark } from "./BrandMark";

export interface SourceBadgeProps {
  sourceName?: string;
  sources?: string[];
  faviconUrl?: string | null;
  domain?: string;
  isCluster?: boolean;
  clusterCount?: number;
  articleCount?: number;
  onClick?: (e: React.MouseEvent) => void;
  className?: string;
  title?: string;
  size?: "sm" | "md";
}

export function SourceBadge({
  sourceName,
  sources,
  faviconUrl,
  domain,
  isCluster = false,
  clusterCount = 0,
  articleCount,
  onClick,
  className = "",
  title: customTitle,
  size = "md",
}: SourceBadgeProps) {
  const isMultiSource = !isCluster && Boolean(sources && sources.length > 1);
  const hasMultipleArticles = typeof articleCount === "number" && articleCount > 1;
  const isInteractive = Boolean(onClick);

  // Compute domain favicon if not explicitly provided
  const isSystemDomain =
    domain === "system" ||
    sourceName === "Valet Feedback" ||
    sourceName === "App Status" ||
    sourceName === "Valet Status" ||
    sourceName === "Suggested Subscriptions" ||
    sourceName === "Suggested Sources";
  let effectiveFavicon = isSystemDomain ? null : faviconUrl;
  if (!isSystemDomain && !effectiveFavicon && domain) {
    effectiveFavicon = `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=64`;
  }

  // Determine tooltip and accessible label
  let effectiveTitle = customTitle;
  let ariaLabel = "";

  if (!effectiveTitle) {
    if (isCluster) {
      effectiveTitle = `${clusterCount + 1} clustered coverage sources. Click to open story view.`;
      ariaLabel = `Story cluster: ${clusterCount + 1} sources`;
    } else if (isMultiSource && sources) {
      if (hasMultipleArticles) {
        effectiveTitle = `${articleCount} articles from ${sources.join(", ")}`;
        ariaLabel = `${articleCount} articles from ${sources.length} sources: ${sources.join(", ")}`;
      } else {
        effectiveTitle = `Multiple coverage sources: ${sources.join(", ")}`;
        ariaLabel = `Sources: ${sources.join(", ")}`;
      }
    } else if (sourceName) {
      if (hasMultipleArticles) {
        effectiveTitle = `${sourceName} (${articleCount} articles)`;
        ariaLabel = `Source: ${sourceName}, ${articleCount} articles`;
      } else {
        effectiveTitle = onClick ? `Filter feed by ${sourceName}` : sourceName;
        ariaLabel = `Source: ${sourceName}`;
      }
    }
  }

  const badgeContent = (
    <>
      {isCluster ? (
        <>
          <span className="source-badge-cluster-icon" aria-hidden="true">
            ✦
          </span>
          <span className="source-badge-cluster-count">
            +{clusterCount}
          </span>
        </>
      ) : isMultiSource ? (
        <>
          <Icon
            name="multi-source"
            size="xs"
            strokeWidth={2.3}
            className="source-badge-multi-icon"
          />
          <span className="source-badge-multi-pill">
            {hasMultipleArticles ? articleCount : sources?.length || 2}
          </span>
        </>
      ) : (
        <>
          {effectiveFavicon ? (
            <img
              src={effectiveFavicon}
              alt=""
              className="source-badge-favicon"
              draggable={false}
              onError={(e) => {
                (e.target as HTMLElement).style.display = "none";
              }}
            />
          ) : isSystemDomain ? (
            <BrandMark size="xs" className="source-badge-favicon" />
          ) : (
            <span className="source-badge-fallback" aria-hidden="true">
              <Icon name="newspaper" size="xs" />
            </span>
          )}
          {sourceName && (
            <span className="source-badge-name" title={sourceName}>
              {sourceName}
            </span>
          )}
          {hasMultipleArticles && (
            <span className="source-badge-multi-pill">
              {articleCount}
            </span>
          )}
        </>
      )}
    </>
  );

  const classes = [
    "source-badge",
    isCluster ? "is-cluster" : isMultiSource ? "is-multi" : "is-single",
    isInteractive ? "is-interactive" : "is-static",
    size === "sm" ? "size-sm" : "size-md",
    className,
  ]
    .filter(Boolean)
    .join(" ");

  if (isInteractive) {
    return (
      <button
        type="button"
        className={classes}
        onClick={onClick}
        title={effectiveTitle}
        aria-label={ariaLabel || effectiveTitle}
      >
        {badgeContent}
      </button>
    );
  }

  return (
    <span
      className={classes}
      title={effectiveTitle}
      aria-label={ariaLabel || effectiveTitle}
    >
      {badgeContent}
    </span>
  );
}

