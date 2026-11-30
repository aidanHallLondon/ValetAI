import React from "react";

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
    sourceName === "Valet Status";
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
          <svg
            className="source-badge-multi-icon"
            width="13"
            height="13"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.3"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <rect x="2" y="7" width="15" height="14" rx="2" ry="2" />
            <path d="M6 3h13a2 2 0 0 1 2 2v13" />
          </svg>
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
            <svg
              className="source-badge-favicon"
              width="14"
              height="14"
              viewBox="0 0 38 38"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              aria-hidden="true"
            >
              <rect x="2" y="2" width="34" height="34" rx="8" fill="#046090" />
              <path
                d="M11.5 12.5L18.6 22.8L25.5 12.5"
                stroke="#ffffff"
                strokeWidth="3.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          ) : (
            <span className="source-badge-fallback" aria-hidden="true">
              📰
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

