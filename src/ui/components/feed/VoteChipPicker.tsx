import React, { useEffect, useState } from "react";
import type { ArticleTagToken } from "../../../utils/ranking";
import { findRuleForToken, type PreferencesV2, type RuleAction } from "../../../utils/preferences";

export interface VoteChipPickerProps {
  articleTitle: string;
  direction: "up" | "down";
  tokens: ArticleTagToken[];
  preferences: PreferencesV2;
  onApplyTokenRule: (token: ArticleTagToken, action: RuleAction | null) => void;
  onUndo: () => void;
  onDismiss: () => void;
}

/**
 * Floating chip picker shown after a card vote so users can steer specific topics, entities, or sources.
 */
export function VoteChipPicker({
  articleTitle,
  direction,
  tokens,
  preferences,
  onApplyTokenRule,
  onUndo,
  onDismiss,
}: VoteChipPickerProps) {
  const [interacted, setInteracted] = useState(false);

  useEffect(() => {
    const delayMs = interacted ? 7000 : 5000;
    const timer = window.setTimeout(() => {
      onDismiss();
    }, delayMs);
    return () => window.clearTimeout(timer);
  }, [interacted, tokens, preferences, onDismiss]);

  const targetAction: RuleAction = direction === "up" ? "more" : "less";
  const visibleTokens = tokens.slice(0, 5);

  return (
    <div
      className="vote-chip-picker"
      role="region"
      aria-label="Choose topics or source to adjust"
    >
      <div className="vote-chip-picker-header">
        <span className="vote-chip-picker-title">
          {direction === "up" ? "Liked" : "Disliked"}{" "}
          <strong>{articleTitle.slice(0, 42)}{articleTitle.length > 42 ? "…" : ""}</strong>
        </span>
        <div className="vote-chip-picker-actions">
          <button
            type="button"
            className="vote-chip-picker-undo"
            onClick={onUndo}
          >
            Undo
          </button>
          <button
            type="button"
            className="vote-chip-picker-close"
            onClick={onDismiss}
            aria-label="Close topic picker"
            title="Dismiss"
          >
            ×
          </button>
        </div>
      </div>

      {visibleTokens.length > 0 && (
        <div className="vote-chip-picker-chips">
          <span className="vote-chip-picker-prompt">
            {direction === "up" ? "See more of:" : "See less of:"}
          </span>
          {visibleTokens.map((tok) => {
            const activeRule = findRuleForToken(preferences, tok.key, tok.kind);
            const isSelected = activeRule?.action === targetAction;
            return (
              <button
                key={`${tok.kind}:${tok.key}`}
                type="button"
                className={`vote-chip-btn ${isSelected ? `is-active is-${targetAction}` : ""}`}
                aria-pressed={isSelected}
                onClick={() => {
                  setInteracted(true);
                  onApplyTokenRule(tok, isSelected ? null : targetAction);
                }}
              >
                <span className="vote-chip-kind">{tok.kind}</span>
                <span>{tok.label}</span>
                {isSelected && <span aria-hidden="true">✓</span>}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
