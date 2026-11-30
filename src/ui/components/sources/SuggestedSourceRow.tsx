import React from "react";

export interface SuggestedSourceData {
  id: string;
  name: string;
  description?: string;
  suitabilityScore: number;
  type?: string;
  category?: string;
  matchReason?: string;
  url: string;
  site_url?: string;
}

export interface SuggestedSourceRowProps {
  suggestion: SuggestedSourceData;
  isAnimating?: boolean;
  isAdding?: boolean;
  onAdd: (sug: any) => void;
  className?: string;
}

/**
 * AI-recommended source card displaying domain favicon, suitability match score,
 * editorial match explanation, and a 1-click addition button.
 */
export function SuggestedSourceRow({
  suggestion: sug,
  isAnimating = false,
  isAdding = false,
  onAdd,
  className = "",
}: SuggestedSourceRowProps) {
  const isSystemSug = sug.type === "system" || sug.url.startsWith("valet://");
  let domain = "";
  if (!isSystemSug) {
    try {
      const u = new URL(sug.site_url || sug.url);
      domain = u.hostname.replace(/^feeds\./, "").replace(/^bbci\./, "bbc.");
      if (domain.includes("bbc")) domain = "bbc.co.uk";
    } catch {
      domain = sug.url;
    }
  }
  const faviconUrl = isSystemSug
    ? null
    : `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=64`;
  const targetSiteLink = isSystemSug ? null : (sug.site_url || sug.url);

  return (
    <div
      className={`source-row suggested-source-row ${isAnimating ? "animating-add" : ""} ${className}`.trim()}
    >
      <div className="source-row-body">
        <div className="source-row-main">
          {/* Frameless Avatar Icon linking directly to the website (or Valet mark for system sources) */}
          {isSystemSug ? (
            <span className="source-avatar-container" title={`${sug.name} (Built-in System Source)`}>
              <svg
                className="source-avatar-img"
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
            </span>
          ) : (
            <a
              href={targetSiteLink || "#"}
              target="_blank"
              rel="noopener noreferrer"
              className="source-avatar-container"
              title={`Visit ${sug.name}: ${targetSiteLink}`}
            >
              <img
                src={faviconUrl || ""}
                alt=""
                className="source-avatar-img"
                onError={(e) => {
                  (e.target as HTMLElement).style.display = "none";
                  const fallback = (e.target as HTMLElement).nextElementSibling as HTMLElement | null;
                  if (fallback) fallback.style.display = "flex";
                }}
              />
              <div className="source-avatar-fallback" style={{ display: "none" }} aria-hidden="true">
                <svg
                  className="svg-icon"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M4 11a9 9 0 0 1 9 9" />
                  <path d="M4 4a16 16 0 0 1 16 16" />
                  <circle cx="5" cy="19" r="1" />
                </svg>
              </div>
            </a>
          )}

          {/* Main Source Info with linked title & clipped non-wrapping description */}
          <div className="source-content-col">
            <div className="source-title-row">
              {isSystemSug ? (
                <span className="source-title-link" title={sug.name}>
                  <strong className="source-display-name">{sug.name}</strong>
                </span>
              ) : (
                <a
                  href={targetSiteLink || "#"}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="source-title-link"
                  title={`Visit ${sug.name}: ${targetSiteLink}`}
                >
                  <strong className="source-display-name">{sug.name}</strong>
                </a>
              )}

              {sug.description && (
                <span className="source-description" title={sug.description}>
                  — {sug.description}
                </span>
              )}

              {/* Suitability score match badge */}
              <span
                className="source-weight-badge match-score-badge"
                title={`Suitability match score: ${sug.suitabilityScore}%`}
              >
                {sug.suitabilityScore}% Match
              </span>
            </div>
          </div>

          {/* Single Action: Compact Icon Add Button */}
          <div className="source-actions">
            <button
              type="button"
              className="primary-btn add-suggestion-btn"
              onClick={() => onAdd(sug)}
              disabled={isAdding}
              title={`Add ${sug.name} to active sources`}
              aria-label={`Add ${sug.name} to sources`}
            >
              {isAdding ? (
                <span className="spin-icon" aria-hidden="true">
                  ⟳
                </span>
              ) : (
                <svg
                  width="15"
                  height="15"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <line x1="12" y1="5" x2="12" y2="19" />
                  <line x1="5" y1="12" x2="19" y2="12" />
                </svg>
              )}
            </button>
          </div>
        </div>

        <div className="source-sub-meta suggested-source-sub-meta">
          {/* Format tag */}
          {isSystemSug ? (
            <span className="source-tag system-tag" title={`Built-in source: ${sug.url}`}>
              SYSTEM
            </span>
          ) : (
            <a
              href={sug.url}
              target="_blank"
              rel="noopener noreferrer"
              className="source-tag source-feed-link-tag"
              title={`Feed URL: ${sug.url}`}
            >
              {sug.type ? sug.type.toUpperCase() : "RSS"}
            </a>
          )}

          <span className="meta-divider">•</span>

          {/* Category */}
          <span className="source-tag category-tag">{sug.category}</span>

          <span className="meta-divider">•</span>

          {/* Match reason */}
          <span
            className="fetch-time"
            style={{ color: "var(--color-accent-default)", fontWeight: 500 }}
          >
            💡 {sug.matchReason}
          </span>
        </div>
      </div>
    </div>
  );
}
