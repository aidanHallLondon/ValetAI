import React from "react";
import { Icon } from "../common/Icon";
import { Spinner } from "../common/Spinner";
import { BrandMark } from "../common/BrandMark";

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
              <BrandMark size={38} className="source-avatar-img" />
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
                <Icon name="rss" size="sm" className="svg-icon" />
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
                <Spinner size="sm" label={`Adding ${sug.name}`} />
              ) : (
                <Icon name="plus" size="sm" strokeWidth={2.5} />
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
            style={{ color: "var(--color-accent-default)", fontWeight: 500, display: "inline-flex", alignItems: "center", gap: 4 }}
          >
            <Icon name="lightbulb" size="xs" /> {sug.matchReason}
          </span>
        </div>
      </div>
    </div>
  );
}
