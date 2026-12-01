import React from "react";
import { Icon } from "./Icon";

export interface ArticlePaginationProps {
  onPrev?: () => void;
  onNext?: () => void;
  hasPrev?: boolean;
  hasNext?: boolean;
  currentIndex?: number;
  totalItems?: number;
  className?: string;
}

export function ArticlePagination({
  onPrev,
  onNext,
  hasPrev = false,
  hasNext = false,
  currentIndex,
  totalItems,
  className = "",
}: ArticlePaginationProps) {
  return (
    <div className={`article-pagination ${className}`.trim()} role="navigation" aria-label="Article pagination">
      <button
        type="button"
        className="pagination-btn prev-btn"
        onClick={onPrev}
        disabled={!hasPrev}
        title="Previous article (Left Arrow)"
        aria-label="Previous article"
      >
        <Icon name="chevron-left" size="md" strokeWidth={2.6} />
      </button>

      <button
        type="button"
        className="pagination-btn next-btn"
        onClick={onNext}
        disabled={!hasNext}
        title="Next article (Right Arrow)"
        aria-label="Next article"
      >
        <Icon name="chevron-right" size="md" strokeWidth={2.6} />
      </button>

      {typeof currentIndex === "number" && typeof totalItems === "number" && totalItems > 0 && (
        <span className="pagination-count-label">
          {currentIndex + 1} of {totalItems}
        </span>
      )}
    </div>
  );
}

