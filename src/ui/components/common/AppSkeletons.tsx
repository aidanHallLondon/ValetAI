import React from "react";

/**
 * Shimmering skeleton layout for the Feed cards area while initial content loads.
 */
export function FeedSkeleton({ count = 6 }: { count?: number }) {
  return (
    <div className="valet-skeleton-feed" aria-busy="true" aria-label="Loading articles">
      <div className="valet-skeleton-toolbar">
        <div className="valet-skel-pill valet-skel-shimmer" style={{ width: "160px", height: "28px" }} />
        <div className="valet-skel-pill valet-skel-shimmer" style={{ width: "92px", height: "28px" }} />
      </div>
      <div className="valet-skeleton-cards-grid">
        {Array.from({ length: count }).map((_, idx) => (
          <div key={idx} className="valet-skeleton-card">
            <div className="valet-skeleton-card-top">
              <div className="valet-skel-pill valet-skel-shimmer" style={{ width: "96px", height: "20px" }} />
              <div className="valet-skel-line valet-skel-shimmer" style={{ width: "54px", height: "12px" }} />
            </div>
            <div className="valet-skel-line valet-skel-shimmer" style={{ width: "92%", height: "18px" }} />
            <div className="valet-skel-line valet-skel-shimmer" style={{ width: "68%", height: "18px" }} />
            <div className="valet-skeleton-card-body">
              <div className="valet-skel-line valet-skel-shimmer" style={{ width: "100%", height: "12px" }} />
              <div className="valet-skel-line valet-skel-shimmer" style={{ width: "95%", height: "12px" }} />
              <div className="valet-skel-line valet-skel-shimmer" style={{ width: "74%", height: "12px" }} />
            </div>
            <div className="valet-skeleton-card-tags">
              <div className="valet-skel-pill valet-skel-shimmer" style={{ width: "72px", height: "20px" }} />
              <div className="valet-skel-pill valet-skel-shimmer" style={{ width: "86px", height: "20px" }} />
              <div className="valet-skel-pill valet-skel-shimmer" style={{ width: "64px", height: "20px" }} />
            </div>
            <div className="valet-skeleton-card-footer">
              <div className="valet-skel-pill valet-skel-shimmer" style={{ width: "120px", height: "26px" }} />
              <div className="valet-skel-pill valet-skel-shimmer" style={{ width: "68px", height: "26px" }} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Shimmering skeleton rows for the Categories sidebar tree while loading.
 */
export function SidebarTreeSkeleton({ rows = 8 }: { rows?: number }) {
  return (
    <div className="valet-skeleton-sidebar" aria-hidden="true">
      {Array.from({ length: rows }).map((_, idx) => (
        <div key={idx} className="valet-skeleton-sidebar-row">
          <div
            className="valet-skel-line valet-skel-shimmer"
            style={{ width: `${55 + ((idx * 17) % 35)}%`, height: "14px" }}
          />
        </div>
      ))}
    </div>
  );
}

/**
 * Shimmering skeleton layout for Settings / Command Center while lazy bundle loads.
 */
export function CommandCenterSkeleton() {
  return (
    <div className="valet-skeleton-command" aria-busy="true" aria-label="Loading settings">
      <aside className="valet-skeleton-command-nav">
        <SidebarTreeSkeleton rows={10} />
      </aside>
      <main className="valet-skeleton-command-main">
        <div className="valet-skel-line valet-skel-shimmer" style={{ width: "220px", height: "26px" }} />
        <div className="valet-skeleton-panel">
          <div className="valet-skel-line valet-skel-shimmer" style={{ width: "40%", height: "16px" }} />
          <div className="valet-skel-line valet-skel-shimmer" style={{ width: "85%", height: "13px" }} />
          <div className="valet-skel-line valet-skel-shimmer" style={{ width: "70%", height: "13px" }} />
        </div>
        <div className="valet-skeleton-panel">
          <div className="valet-skel-line valet-skel-shimmer" style={{ width: "32%", height: "16px" }} />
          <div className="valet-skel-line valet-skel-shimmer" style={{ width: "92%", height: "13px" }} />
          <div className="valet-skel-line valet-skel-shimmer" style={{ width: "78%", height: "13px" }} />
        </div>
      </main>
    </div>
  );
}
