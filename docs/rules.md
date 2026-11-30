# Valet Project Rules

This document defines core rules for documentation, code, and user experience design.

---

## 1. Documentation Rules (ASD-STE100)

Apply Simplified Technical English to all markdown files and code docstrings:

- **Sentence Length:** Keep sentences under 20 words.
- **Voice:** Use active voice. Do not use passive voice.
- **Tense:** Use present tense. (`docs/completed.md` uses past tense for historical task records.)
- **Word Choice:** Use simple, direct words. Do not use complex synonyms or jargon.
- **Docstrings:** State exactly what the function does for the system.
- **Docstring Example:** `// Changes pending sqlite-vec embeddings to plain text for the LLM.`
- **Documentation Currency:** Keep all documentation files, including `docs/todo.md` and `docs/completed.md`, current at all times.

---

## 2. Engineering and Code Rules

- **Process Boundaries:** Keep strict isolation between `gatherer`, `agent`, and `ui`.
- **No Shared Memory:** Never share memory across PM2 processes. Pass all cross-process state through SQLite.
- **Shared Utilities:** Place shared pure helpers in `src/utils/` and shared defaults in `src/config.ts`. Never import across `gatherer`, `agent`, and `ui`.
- **Separate Vector Spaces:** Never pass raw embeddings into the generative LLM. Convert vector matches to plain text first.
- **Database Concurrency:** Always use `PRAGMA journal_mode = WAL;` and `PRAGMA busy_timeout = 5000;`.
- **Type Safety:** Validate all database rows, LLM JSON outputs, and Express request payloads with Zod schemas. Validate external URLs for `http:` or `https:` protocols before storing or rendering.
- **Monorepo Avoidance:** Maintain a single root `package.json`. Avoid workspace sub-packages.
- **Database Migrations:** Record all schema alterations in `src/db/migrations.ts`. Track migrations in `_schema_migrations`.
- **API Error Handling:** Wrap Express route handlers in try/catch blocks. Return `{ error: string }` JSON errors with accurate HTTP status codes (`400`, `404`, `409`, `500`), handle stream errors, and attach a global JSON error middleware.
- **Testing Standards:** Maintain automated tests for utilities, algorithms, queries, and endpoints. Run tests with `npm test`.
- **Feedback Triage:** Store and resolve UI feedback in SQLite via `npm run feedback` or `/api/feedback`. Read [`docs/feedback-workflow.md`](docs/feedback-workflow.md) before processing user feedback. Never recreate `docs/feedback.md`.
- **Verification Gates:** Run `npm run typecheck`, `npm test`, `npm run build:ui`, and `npm run build-storybook` before finishing code changes.

---

## 3. UX and Product Design Rules

Valet defines all design tokens in `src/ui/tokens.css`.

### Design Tokens Architecture
- **Tier 1 (Primitives):** Define raw scales for color, spacing, radii, and typography.
- **Tier 2 (Semantics):** Map surfaces, foregrounds, borders, and brand accents for light and dark themes.
- **Tier 3 (Components):** Define layout widths like feed (`720px`) and dashboard (`1480px`).

### Visual, Accessibility, and Modern Web Principles
- **Design Tokens First:** Never hardcode raw hex or `rgba()` colors in CSS or UI logic. Use CSS variables. Brand marks (`AppHeader`) and custom SVG illustrations (`BotAvatar`) are the only exceptions.
- **Modern Web Primitives:** Use native `<dialog>` with `showModal()`, `:focus-visible`, `@starting-style`, `light-dark()`, and `@media (prefers-reduced-motion: reduce)`.
- **Accessibility Baseline:** Maintain WCAG AA contrast (`4.5:1` for text, `3:1` for UI controls). Keep visible `:focus-visible` outlines, accessible labels on every icon button and input, and `inert` on closed drawers. Use semantic `<button>` or `<a>` elements and never nest interactive controls.
- **Theme Support:** Support both light and dark modes through semantic CSS variables.
- **Information Hierarchy:** Surface high-signal intelligence first. Keep clutter and decoration minimal.
- **Immediate Feedback:** Show loading states, progress bars, and clear confirmation or toast alerts for every action.
- **Typography Scannability:** Use clean sans-serif type with proportional line heights for easy reading.

---

## 4. Component Hierarchy and Naming Rules (Atomic 5-Layer Parity)

Every component keeps 1:1 name parity across five architectural layers:
1. Storybook title and navigation.
2. File system path and file name.
3. TypeScript component symbol and interface.
4. HTML root element class and identifier.
5. CSS class rules and selectors.

### 4.1. The Atomic Design Hierarchy
Place every UI component in one exact tier (use `.storybook/preview.ts` `storySort.order` as the canonical registry):
- **Tokens (`Tokens/*`):** Raw scales and semantic design tokens (`Colors`, `Typography`, `Spacing`, `Radii & Shadows`, `Timing & Motion`, `Contrast & Accessibility`).
- **Primitives (`Primitives/*`):** Indivisible basic controls (`Badge`, `BotAvatar`, `Button`, `Card`, `Icon`, `Input`, `Modal`, `Select`, `Spinner`, `StageHoldRunButton`, `Textarea`, `Toggle`, `VoteIcons`).
- **Combined Components (`Combined Components/*`):** Reusable, domain-agnostic composite controls. They receive props from parents, hold only local UI state, and stretch to fit any container (e.g. `ArticlePagination`, `DurationPicker`, `EmptyState`, `FontSizeToggle`, `LayoutSwitcher`, `SegmentedRadioGroup`, `ThemeToggle`, `Toast`, `VoteControl`).
- **Complex Components (`Complex Components/*`):** Feature-specific panels that manage workflows, data fetching, or internal grid/flex zones (e.g. `AddSourceModal`, `FeedCard`, `FeedFilterBar`, `ModelEndpointCard`, `PipelineTableRow`, `PromptAuditorWidget`, `RuleChipRow`, `RuleTagChip`, `ServerModelsTable`, `SourceItemRow`, `TokenCostModal`, `VoteChipPicker`).
- **Layouts (`Layouts/*`):** Full-screen views and major shells (`AppHeader`, `NavigationSidebar`, `AgentPageHeader`, `AgentTabs`, `CategoriesView`, `CommandCenter`, `FeedView`, `HierarchicalClassifierPage`, `MyRulesSection`, `ReaderPage`).

### 4.2. Strict Naming and Parity Rules
1. **Canonical Component Name:**
   - Use PascalCase for `<ComponentName>`.
   - Match file names, story names, main exports, and `<ComponentName>Props` interfaces cleanly.
   - Multi-symbol icon kits (`VoteIcons`) and grouped tab showcases (`AgentTabs`) are documented exceptions.
2. **Storybook Title Rule:**
   - Set the story `title` to `<AtomicTier>/<ComponentName>`.
   - Examples: `Primitives/Button`, `Combined Components/EmptyState`, `Complex Components/FeedCard`, `Layouts/AppHeader`.
   - Never append descriptive suffixes to the story title.
3. **HTML Root Class Rule:**
   - Render a predictable `.<kebab-name>` root class (or `-wrapper` / `-container`) on every component root element.
   - Examples: `<FeedCard>` renders `.feed-card`, `<AppHeader>` renders `.app-header`, and `<Button>` renders `.valet-button` (or `.valet-btn`).
   - Use `#<kebab-name>` or `#<kebab-name>-<id>` when an HTML `id` is required.
4. **File System Location Rule:**
   - Place component stories directly beside their component inside `__stories__/`.
   - Place token stories inside `src/ui/tokens/__stories__/`.
5. **No Mock Components in Stories:**
   - Import and render real production components in every story. Never create local mock components.
   - Support optional controlled props on API-connected components so Storybook renders without live backend requests.
