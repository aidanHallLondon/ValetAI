import React from "react";
import type { TagPreferencesState } from "../../utils/algorithm";
import { findRuleForToken, normalizeTagKey } from "../../utils/algorithm";
import type { FeedViewFilterMode } from "../../utils/uiStorage";
import { SegmentedRadioGroup } from "../common/SegmentedRadioGroup";
import { PageCheckIcon, RawSparkleIcon, StarIcon } from "../common/VoteIcons";
import { SteerableChip } from "../common/SteerableChip";
import { Icon } from "../common/Icon";

export interface DynamicFilterTag {
  id: string;
  type: "source" | "entity" | "tokenset" | "category";
  value: string;
  label: string;
  tokens?: string[];
}

export interface FeedFilterBarProps {
  feedViewFilter: FeedViewFilterMode;
  onChangeFeedViewFilter: (mode: FeedViewFilterMode) => void;
  followedCount: number;
  rawCount: number;
  readCount: number;
  dynamicTags: DynamicFilterTag[];
  preferences: TagPreferencesState;
  hasAnyFiltersActive: boolean;
  onClearAll: () => void;
  onRemoveDynamicTag: (tag: DynamicFilterTag) => void;
  onAdjustTagTemperature: (tagValue: string, delta: number, tagLabel: string) => void;
  onRecordVectorVote: (tokens: string[], direction: "up" | "down") => void;
  searchQuery?: string;
  onSearchChange?: (query: string) => void;
  className?: string;
  isCategoriesMode?: boolean;
  hideViewFilterPill?: boolean;
}

/**
 * Renders the filter toolbar for the article stream.
 * Displays segmented view radio buttons, entity chips, and search input.
 */
export function FeedFilterBar({
  feedViewFilter,
  onChangeFeedViewFilter,
  followedCount,
  rawCount,
  readCount,
  dynamicTags,
  preferences,
  hasAnyFiltersActive,
  onClearAll,
  onRemoveDynamicTag,
  onAdjustTagTemperature,
  onRecordVectorVote,
  searchQuery,
  onSearchChange,
  className = "",
  isCategoriesMode = false,
  hideViewFilterPill = false,
}: FeedFilterBarProps) {
  const favouritesDisabled = followedCount === 0 && feedViewFilter !== "favourites";
  const readDisabled = readCount === 0 && feedViewFilter !== "read";
  const rawDisabled = rawCount === 0 && feedViewFilter !== "raw";

  const favouritesTitle =
    followedCount > 0
      ? `Favourites (${followedCount}) — Stories you follow. Click the star icon on a card or in the Reader to add articles here.`
      : "Favourites (0) — Click the star icon on any card or in the Reader to follow a story and add articles here.";
  const readTitle =
    readCount > 0
      ? `Read (${readCount}) — Articles already read. Open an article, click Read, or swipe down on a card to add items here.`
      : "Read (0) — Open an article, click Read, or swipe down on a card to move it here.";
  const rawTitle =
    rawCount > 0
      ? `New / Raw (${rawCount}) — Newly ingested articles waiting for AI processing. Added automatically when sources fetch.`
      : "New / Raw (0) — Shows unprocessed items waiting for AI reading when sources fetch new articles.";

  return (
    <div
      className={`feed-filter-bar unified-pills-row ${className}`.trim()}
      role="group"
      aria-label="Filter tags"
    >
      {/* Mutually Exclusive View Radio Group: All | Favourites | Read | Raw */}
      {!hideViewFilterPill && (
        <SegmentedRadioGroup<FeedViewFilterMode>
          legend="Feed view filter"
          value={feedViewFilter}
          onChange={onChangeFeedViewFilter}
          options={[
            {
              value: "all",
              label: "All",
              showLabel: true,
              title: "All — Unread articles summarized and ranked by your personal algorithm.",
            },
            {
              value: "favourites",
              label: "Favourites",
              showLabel: false,
              icon: <StarIcon />,
              title: favouritesTitle,
              ariaLabel: favouritesTitle,
              disabled: favouritesDisabled,
            },
            {
              value: "read",
              label: "Read",
              showLabel: false,
              icon: <PageCheckIcon />,
              title: readTitle,
              ariaLabel: readTitle,
              disabled: readDisabled,
            },
            {
              value: "raw",
              label: "Raw",
              showLabel: false,
              icon: <RawSparkleIcon />,
              title: rawTitle,
              ariaLabel: rawTitle,
              disabled: rawDisabled,
            },
          ]}
        />
      )}

      {/* Dynamic Active Filter Pills (hidden on Categories page) */}
      {!isCategoriesMode &&
        dynamicTags.map((tag) => {
          const isTokenSet = tag.type === "tokenset";
          const tagKey = normalizeTagKey(tag.value);
          const preferredKind =
            tag.type === "source" ? "source" : tag.type === "entity" ? "entity" : "topic";
          const activeRule = findRuleForToken(preferences, tagKey, preferredKind);
          const tagTemp =
            activeRule?.action === "more"
              ? 1
              : activeRule?.action === "less"
                ? -1
                : activeRule?.action === "block"
                  ? -3
                  : 0;
          const weightLabel =
            activeRule?.action === "more"
              ? "More"
              : activeRule?.action === "less"
                ? "Less"
                : activeRule?.action === "block"
                  ? "Blocked"
                  : "Normal";
          const prefix =
            tag.type === "source"
              ? "Source:"
              : tag.type === "entity"
              ? "Entity:"
              : tag.type === "category"
              ? "Category:"
              : "Token Set:";

          return (
            <SteerableChip
              key={tag.id}
              prefix={prefix}
              label={tag.label}
              weight={tagTemp}
              weightDisplay={weightLabel}
              showWeightIcon
              isTokenSet={isTokenSet}
              onDownvote={() => {
                if (isTokenSet && tag.tokens) {
                  onRecordVectorVote(tag.tokens, "down");
                } else {
                  onAdjustTagTemperature(tag.value, -1, tag.label);
                }
              }}
              onUpvote={() => {
                if (isTokenSet && tag.tokens) {
                  onRecordVectorVote(tag.tokens, "up");
                } else {
                  onAdjustTagTemperature(tag.value, 1, tag.label);
                }
              }}
              onRemove={() => onRemoveDynamicTag(tag)}
            />
          );
        })}

      {/* Explicit "Clear all" CTA (stays in left/middle zone so right search never shifts) */}
      {!isCategoriesMode && hasAnyFiltersActive && (
        <button
          type="button"
          className="clear-all-unified-btn"
          onClick={onClearAll}
          title="Clear all active filters and return to all articles"
        >
          Clear all
        </button>
      )}

      {/* Right-pinned search input */}
      {!isCategoriesMode && typeof onSearchChange === "function" && (
        <div className="filter-bar-right-group">
          <div className="feed-search-input-wrapper">
            <span className="feed-search-icon" aria-hidden="true">
              <Icon name="search" size="xs" />
            </span>
            <input
              type="search"
              className="feed-search-input"
              placeholder="Search feed..."
              value={searchQuery || ""}
              onChange={(e) => onSearchChange(e.target.value)}
              aria-label="Search articles by keyword"
            />
            {searchQuery && (
              <button
                type="button"
                className="feed-search-clear-btn"
                onClick={() => onSearchChange("")}
                aria-label="Clear search"
                title="Clear search"
              >
                <Icon name="close" size="xs" />
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
