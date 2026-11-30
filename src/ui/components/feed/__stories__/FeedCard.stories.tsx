import type { Meta, StoryObj } from "@storybook/react";
import React, { useState } from "react";
import { FeedCard } from "../FeedCard";
import { MOCK_ARTICLE_1 } from "../../common/__stories__/mockData";
import { DEFAULT_PREFERENCES } from "../../../utils/algorithm";
import type { CardDismissDirection } from "../../../utils/cardGestures";
import { ComponentAnatomy } from "../../common/__stories__/AnatomyCard";

const meta: Meta<typeof FeedCard> = {
  title: "Complex Components/FeedCard",
  component: FeedCard,
  tags: ["autodocs"],
  parameters: {
    docs: {
      description: {
        component:
          "Primary article card for the stream. Combines publisher metadata, AI triage stamps, vector voting controls, read state toggles, and swipe gestures.",
      },
    },
  },
};

export default meta;
type Story = StoryObj<typeof FeedCard>;

export const ProductionFeedCard: Story = {
  render: () => {
    const [isRead, setIsRead] = useState(Boolean(MOCK_ARTICLE_1.is_read));
    const [dismissedDirection, setDismissedDirection] = useState<CardDismissDirection | null>(null);
    return (
      <div style={{ maxWidth: 680, padding: "1.5rem", background: "var(--surface-background)" }}>
        {dismissedDirection && (
          <div style={{ marginBottom: "0.75rem" }}>
            <button
              type="button"
              className="secondary-btn"
              onClick={() => {
                setDismissedDirection(null);
                setIsRead(Boolean(MOCK_ARTICLE_1.is_read));
              }}
            >
              Reset card ({dismissedDirection})
            </button>
          </div>
        )}
        <FeedCard
          item={{ ...MOCK_ARTICLE_1, is_read: isRead }}
          preferences={DEFAULT_PREFERENCES}
          onSelect={(item) => alert(`Selected: ${item.analysis?.title || item.raw_text}`)}
          onRate={(_item, rating) => alert(`Rated: ${rating}`)}
          onToggleFollowStory={(id) => alert(`Toggled follow: #${id}`)}
          onToggleRead={(_id, nextRead) => setIsRead(nextRead)}
          onSwipeDismiss={(_item, dir) => {
            setIsRead(true);
            setDismissedDirection(dir);
          }}
          isDismissed={Boolean(dismissedDirection)}
          tumblingDirection={dismissedDirection}
        />
      </div>
    );
  },
};

export const GridLayout: Story = {
  render: () => {
    const [isRead, setIsRead] = useState(false);
    return (
      <div style={{ maxWidth: 360, padding: "1.5rem", background: "var(--surface-background)" }}>
        <FeedCard
          item={{ ...MOCK_ARTICLE_1, is_read: isRead }}
          preferences={DEFAULT_PREFERENCES}
          layoutMode="grid"
          onSelect={() => {}}
          onToggleRead={(_id, nextRead) => setIsRead(nextRead)}
        />
      </div>
    );
  },
};

export const CompactLayout: Story = {
  render: () => {
    const [isRead, setIsRead] = useState(false);
    return (
      <div style={{ maxWidth: 260, padding: "1.5rem", background: "var(--surface-background)" }}>
        <FeedCard
          item={{ ...MOCK_ARTICLE_1, is_read: isRead }}
          preferences={DEFAULT_PREFERENCES}
          layoutMode="compact"
          onSelect={() => {}}
          onToggleRead={(_id, nextRead) => setIsRead(nextRead)}
        />
      </div>
    );
  },
};

export const ReadAndVotedStates: Story = {
  render: () => (
    <div style={{ maxWidth: 680, padding: "1.5rem", display: "grid", gap: "1rem", background: "var(--surface-background)" }}>
      <FeedCard
        item={{ ...MOCK_ARTICLE_1, is_read: false }}
        preferences={{ ...DEFAULT_PREFERENCES, articleRatings: { [MOCK_ARTICLE_1.id]: "hot" } }}
        rating="hot"
        onSelect={() => {}}
      />
      <FeedCard
        item={{ ...MOCK_ARTICLE_1, id: 102, is_read: true }}
        preferences={{ ...DEFAULT_PREFERENCES, articleRatings: { 102: "not" } }}
        rating="not"
        onSelect={() => {}}
      />
    </div>
  ),
};

export const Anatomy: Story = {
  render: () => {
    return (
      <div style={{ maxWidth: 740, padding: "1rem" }}>
        <ComponentAnatomy
          level="Complex Component"
          componentName="FeedCard"
          description="Article card organism combining source identity badges, tag chips, interactive VoteControl actions, and multi-way swipe gestures."
          combined={["SourceBadge", "VoteControl"]}
          primitives={["VoteIcons"]}
          tokens={["--surface-card", "--color-accent-default", "--color-status-success", "--color-status-danger"]}
        >
          <FeedCard
            item={MOCK_ARTICLE_1}
            preferences={DEFAULT_PREFERENCES}
            onSelect={(item) => alert(`Selected: ${item.analysis?.title}`)}
          />
        </ComponentAnatomy>
      </div>
    );
  },
};
