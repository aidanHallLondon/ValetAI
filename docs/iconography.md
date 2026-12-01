# Valet Iconography Specification

> **Source of Truth** for both LLMs and the Storybook `Primitives/Icon` documentation. All monochrome UI icons in Valet must use `<Icon />` (`src/ui/components/common/Icon.tsx`) and follow this specification.

---

## 1. Purpose, Design Rules & Icon-Over-Text Policy

Icons are an essential element of any interface, packing an informative punch into a small form factor. They are designed to be **simple, modern, friendly, and sometimes quirky** (expressed especially in `BotAvatar`). Because of their limited size, every icon must strictly adhere to these rules while preserving clear visual character:

- **Icons Over Text on Buttons:** Prefer `<Icon />` over text labels in dense toolbars, table rows, and card actions to reduce clutter and keep scanning fast.
  - **Mandatory Accessibility Rule:** Every icon-only button **must** provide both `title` (visible tooltip) and `aria-label` explaining the exact action. Never render a decorative `<Icon />` as the sole indicator of an action without accessible text.
- **Design Rules:**
  - **Outline Style:** `2.15` stroke weight on a `24×24` grid, `round` caps and joins, never mixed with heavy filled silhouettes (except explicit state indicators like `stop`).
  - **Optical Border & Simplicity:** Keep silhouettes minimal (ideally `≤ 4` primitives). Avoid fine 1px details that vanish at `xs` (`12px`).
  - **Legibility:** Must read cleanly at `100%` scale across `xs`–`lg`.
  - **Non-Verbal & Universal:** Prefer universally understood metaphors (`trash`, `refresh`, `eye`, `search`, `plus`, `close`) over culture-specific idioms or embedded letters.

### Semantic Rules
- **One Icon per Concept:** Never reuse a symbol for an unrelated meaning (`trash` = delete, `refresh` = re-fetch/reprocess, `eye`/`eye-off` = show/hide, `alert-triangle` = warning, `check` = complete/read, `bolt` = speed/status/vectors).
- **No Raw Inline `<svg>` or Emoji Icons:** Enforced automatically by `tests/iconography.test.ts`. Multi-color brand marks use `<BrandMark />`; AI bots use `<BotAvatar />`.

---

## 2. Standard (Baseline) Icon Layout & Vector Design Guide

Create all icons on a **`24×24` baseline grid** (`viewBox="0 0 24 24"`) for viewing at **100% scale**.

| Region | Grid Coordinates | Size | Purpose |
| :--- | :--- | :--- | :--- |
| **Trim / Bounding Area** | `(0, 0)` to `(24, 24)` | `24×24` | Complete SVG `viewBox`. **No part of an icon may extend outside the trim area.** |
| **Live Area (Safe Zone)** | `(2, 2)` to `(22, 22)` | `20×20` | Primary icon content stays inside this `2`-unit optical border so strokes are never clipped. Content may extend into the `2`-unit padding only when extra optical weight is needed. |
| **Main Square Keyline** | `(3, 3)` to `(21, 21)` | `18×18` | Canonical keyline for square/box icons (`rx="2"`). |
| **Main Circle Keyline** | `cx=12, cy=12, r=10` | `20Ø` | Canonical keyline for circular icons (`clock`, `ban`, `info`, `help-circle`). |
| **Vertical Rectangle (Portrait)** | `(4, 2)` to `(20, 22)` | `16×20` | Canonical keyline for tall portrait icons (`page-check`, `page-open`, `paste`, `copy`). |
| **Horizontal Rectangle (Landscape)** | `(2, 4)` to `(22, 20)` | `20×16` | Canonical keyline for wide landscape icons (`monitor`, `server`, `folder`, `newspaper`). |

---

## 3. Typography Mapping & Numeric Sizes

UI icons scale proportionally with the active `--font-scale` (`data-font-size`: `compact` `1.0×`, `standard` `1.15×`, `medium` `1.35×`, `large` `1.50×`) via `calc(<base-rem> * var(--font-scale, 1))` in `src/ui/styles/components.css`:

| Token | Base (`Compact 1.0×`) | Normal (`1.15×`) | Medium (`1.35×`) | Large (`1.50×`) | Paired Typography Token |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **`xs`** | `12px` / `0.75rem` | `13.8px` / `0.8625rem` | `16.2px` / `1.0125rem` | `18px` / `1.125rem` | `--font-size-caption` (`12px` base) |
| **`sm`** | `15px` / `0.9375rem` | `17.25px` / `1.078rem` | `20.25px` / `1.266rem` | `22.5px` / `1.406rem` | `--font-size-body-sm` / `--font-size-body` (`13–15px` base) |
| **`md`** | `18px` / `1.125rem` | `20.7px` / `1.294rem` | `24.3px` / `1.519rem` | `27px` / `1.688rem` | `--font-size-reading` / `--font-size-title-sm` (`17–19px` base) |
| **`lg`** | `22px` / `1.375rem` | `25.3px` / `1.581rem` | `29.7px` / `1.856rem` | `33px` / `2.063rem` | `--font-size-title-md` (`22px` base) |

> **Units Policy:** Show both `px` (rendered pixel size) and `rem` (relative CSS token unit) alongside the `24×24` (`viewBox` / dp-equivalent) authoring grid.

---

## 4. Vector Geometry, Corners & Stroke Specifications

| Property | Valet Standard | Notes |
| :--- | :--- | :--- |
| **Weights & Stroke** | **`2.15`** default (`2.0`–`2.6` allowed) | Slightly heavier than a `2.0` regular (`400`) baseline so `xs`/`sm` icons remain crisp on both standard and Retina displays. Applies to exterior strokes, interior strokes, curves, and angles. |
| **Stroke Terminal** | `strokeLinecap="round"` | Softens line endings for a friendly, cohesive feel. |
| **Stroke Join** | `strokeLinejoin="round"` | Rounds corners on polylines and paths to avoid harsh spikes. |
| **Corner Radii** | `2` units (`rx="2"`) outer / `1–1.5` inner | `rx="2"` on `18×18`–`20×20` outer containers; `rx="1"`–`1.5"` on dense inner cells (`layout-grid`, `layout-compact`); `0`–`1` on sharp inner cuts. |
| **Counter Stroke & Area** | `≥ 2` units clear gap | Maintain at least `2` grid units between parallel strokes or enclosed counters so `xs` (`12px`) renders never plug up. |
| **Bounding Area** | `24×24` (`viewBox="0 0 24 24"`) | All coordinates must stay within `[0, 24]`, with primary mass inside `[2, 22]`. |

---

## 5. Dark Mode Optical Grade

On dark surfaces (`#0b0f17` with `#f1f5f9` foreground), light-on-dark strokes exhibit **irradiation** (appearing ~8–12% optically thicker than dark-on-light strokes).
- Valet handles this **automatically in CSS** (`src/ui/styles/components.css`) without duplicating SVG paths: `.valet-icon` keeps the single `24×24` geometry and `2.15` default `strokeWidth`, and `.valet-icon-xs` automatically steps down to `stroke-width: 1.95` in dark mode (with `--color-foreground-secondary` `#9cb1d4` recommended for secondary metadata icons).
