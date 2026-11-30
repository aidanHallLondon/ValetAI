# Valet Outstanding Tasks

This document lists active tasks.
Move completed tasks to `docs/completed.md`.

---

## Critical Bugs

- [ ] **Fix `content.status` SQLite `CHECK` Constraint:** Add migration `011` rebuilding `content` to permit `'triage_discarded'`. Run `PRAGMA foreign_keys = OFF` outside `db.transaction()` before swapping tables, preserve triggers and indexes, and update `src/db/index.ts`.

---

## Architecture & Reliability Backlog

- [ ] **Decouple UI, Agent, and Gatherer Processes:** Route `ui` triggers for `agent`, `assistant`, `classifier`, `story_clusterer`, `source_tagger`, `taxonomy_curator`, and `gatherer` refresh through an async SQLite job queue. Move shared pure helpers (`src/ui/utils/algorithm.ts`, `normalizeCanonicalUrl`, RSS/HTML parsers) into `src/utils/` and merge `DEFAULT_MODEL_SETTINGS` into `src/config.ts`.
- [ ] **Expand Zod Validation Coverage:** Add Zod schemas to remaining Express mutation routes in `src/ui/routes/*.ts` and `getSetting<T>` reads. Add Zod row schemas for `settings`, `prompt_versions`, `token_usage`, `content_embeddings`, `content_fts`, `classifier_snapshot`, and `classifier_article_paths`.
- [ ] **Refactor `AiSection` Autosave and `App.tsx` Sync:** Move side effects out of React `setState` updaters in `AiSection.tsx` and `TokenCostModal.tsx`. Unify `App.tsx` optimistic mutations against background feed polling.

---

## UI & UX Backlog

- [ ] **Replace Browser `confirm()` Dialogs:** Build an in-app `ConfirmModal` component to replace native `confirm()` calls in `DatabaseSection.tsx`, `GathererSection.tsx`, and `TokenCostModal.tsx`.
- [ ] **Migrate `Modal.tsx` to Native `<dialog>`:** Align `src/ui/components/common/Modal.tsx` with `ReaderPage` and `topLayerDialog.ts` for top-layer focus trapping and backdrop handling. Standardize z-indexes into semantic `--z-*` tokens.
- [ ] **Tokenize Raw `rgba()` Colors & Strengthen Contrast:** Replace remaining colored `rgba()` values across `src/ui/styles/*.css` and hardcoded hex values in `src/ui/utils/agents.ts` with semantic CSS variables. Boost `--border-strong` (`>= 3:1`) and dark-mode agent badge text contrast (`>= 4.5:1`).
- [ ] **Overhaul Narrow-Viewport Layout (375px–640px):** Add responsive mobile rules for header rows, toolbars, and cards. Replace fixed `top: var(--header-height-2row)` on `.lhs-drawer` so wrapped headers never clip sidebars.
- [ ] **Unify Loading, Error, and Empty States:** Add initial loading skeletons and retry banners to `App.tsx`. Use `<EmptyState>` across all `DatabaseSection` views and replace custom alert banners in `AboutMeTab` and `AssistantAgentTab` with `ToastContext` or `NotificationBanner`.
- [ ] **Refine `ReaderPage` Click Targets:** Restrict external-link clicks in `ReaderPage.tsx` to hero media, article headline `<a>` links, and a dedicated CTA button so prose stays easily selectable.
- [ ] **Prune Dead CSS Selectors:** Remove unreferenced legacy rules in `algorithm.css`, `command-center.css`, `reader-modal.css`, `ai-section.css`, and `telemetry.css`.

---

## Design System & Storybook Backlog

- [ ] **Adopt or Retire Unused `common/` Primitives:** Adopt `Button`, `Badge`, `Card`, `Input`, `Select`, `Textarea`, `Toggle`, and `Spinner` across views to remove raw HTML duplication. Retire or archive confirmed dead components (`TriStateFilterMenu`, `PillToggle`, `StageHoldRunButton`, `NotificationBanner`, `MetricCard`, `FeedCardMetaRow`, `StoryClusterDrawer`).
- [ ] **Add Controlled Storybook Props & Missing Stories:** Pass optional controlled props into `PromptAuditorWidget` (removing the `window.fetch` override), `SuggestedSourcesList`, `ReaderPage`, and `AppHeader` badges. Add stories for `AiSection`, `DatabaseSection`, and `GathererSection`, split `AgentTabs.stories.tsx` or codify the exception, extract `TokenCostView.tsx`, and add `Anatomy` suites to single-story components.
- [ ] **Align CSS Layer 5 Selectors:** Migrate legacy root class rules (`.global-header`, `.command-center-layout`, `.admin-pane`, `.valet-btn`) to canonical `.kebab-name` selectors.
