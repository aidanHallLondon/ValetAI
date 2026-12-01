import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import {
  ICON_GROUPS,
  ICON_REGISTRY,
  Icon,
  STANDARD_ICON_CLASS,
  type IconSize,
} from "../Icon";
import { ComponentAnatomy } from "./AnatomyCard";

const meta: Meta<typeof Icon> = {
  title: "Primitives/Icon",
  component: Icon,
  tags: ["autodocs"],
  parameters: {
    docs: {
      description: {
        component:
          "Unified monochrome SVG icon primitive and complete design-system icon catalog. Source of Truth: `docs/iconography.md` (linked from `docs.md`).",
      },
    },
  },
  argTypes: {
    size: {
      control: "select",
      options: ["xs", "sm", "md", "lg"],
    },
  },
};

export default meta;
type Story = StoryObj<typeof Icon>;

const SIZE_SPECS: Array<{
  token: IconSize;
  baseRem: string;
  compactPx: number;
  normalPx: number;
  mediumPx: number;
  largePx: number;
  typographyToken: string;
}> = [
  {
    token: "xs",
    baseRem: "0.75rem",
    compactPx: 12,
    normalPx: 13.8,
    mediumPx: 16.2,
    largePx: 18,
    typographyToken: "--font-size-caption (12px base)",
  },
  {
    token: "sm",
    baseRem: "0.9375rem",
    compactPx: 15,
    normalPx: 17.25,
    mediumPx: 20.25,
    largePx: 22.5,
    typographyToken: "--font-size-body-sm / --font-size-body (13–15px base)",
  },
  {
    token: "md",
    baseRem: "1.125rem",
    compactPx: 18,
    normalPx: 20.7,
    mediumPx: 24.3,
    largePx: 27,
    typographyToken: "--font-size-reading / --font-size-title-sm (17–19px base)",
  },
  {
    token: "lg",
    baseRem: "1.375rem",
    compactPx: 22,
    normalPx: 25.3,
    mediumPx: 29.7,
    largePx: 33,
    typographyToken: "--font-size-title-md (22px base)",
  },
];

function VectorDesignGuide() {
  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: "auto 1fr",
        gap: "1.5rem",
        alignItems: "center",
        padding: "1rem 1.25rem",
        borderRadius: "var(--primitive-radius-md)",
        background: "var(--surface-card)",
        border: "1px solid var(--border-subtle)",
      }}
    >
      {/* 24x24 Vector Grid Diagram scaled cleanly for inspection */}
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 8 }}>
        <svg
          width="168"
          height="168"
          viewBox="0 0 24 24"
          fill="none"
          aria-label="24 by 24 vector icon keyline design guide"
          style={{
            background: "var(--surface-elevated)",
            borderRadius: "var(--primitive-radius-sm)",
            border: "1px solid var(--border-strong)",
          }}
        >
          {/* Trim / Bounding Area (0..24) */}
          <rect
            x="0"
            y="0"
            width="24"
            height="24"
            stroke="var(--border-subtle)"
            strokeWidth="0.25"
          />
          {/* Live Area / Optical Border (2..22 = 20x20) */}
          <rect
            x="2"
            y="2"
            width="20"
            height="20"
            stroke="var(--color-accent-default)"
            strokeWidth="0.2"
            strokeDasharray="0.6 0.4"
          />
          {/* Main Square Keyline (3..21 = 18x18, rx=2) */}
          <rect
            x="3"
            y="3"
            width="18"
            height="18"
            rx="2"
            stroke="var(--color-status-success)"
            strokeWidth="0.22"
          />
          {/* Main Circle Keyline (r=10 => 20 diameter) */}
          <circle
            cx="12"
            cy="12"
            r="10"
            stroke="var(--color-status-warning)"
            strokeWidth="0.22"
          />
          {/* Vertical Rectangle Keyline (Portrait: 16x20) */}
          <rect
            x="4"
            y="2"
            width="16"
            height="20"
            rx="2"
            stroke="var(--color-guide-portrait)"
            strokeWidth="0.2"
          />
          {/* Horizontal Rectangle Keyline (Landscape: 20x16) */}
          <rect
            x="2"
            y="4"
            width="20"
            height="16"
            rx="2"
            stroke="var(--color-status-danger)"
            strokeWidth="0.2"
          />
          {/* Diagonal Axes */}
          <line x1="0" y1="0" x2="24" y2="24" stroke="var(--border-subtle)" strokeWidth="0.15" />
          <line x1="24" y1="0" x2="0" y2="24" stroke="var(--border-subtle)" strokeWidth="0.15" />
          {/* Sample 2.15 stroke icon inside live area */}
          <path
            d="M12 4.5 19.5 19.5H4.5L12 4.5Z"
            stroke="var(--color-foreground-primary)"
            strokeWidth="2.15"
            strokeLinecap="round"
            strokeLinejoin="round"
            opacity="0.9"
          />
        </svg>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", justifyContent: "center", maxWidth: 260, fontSize: "0.74rem", fontWeight: 600 }}>
          <span style={{ color: "var(--color-accent-default)" }}>--- Live (20×20)</span>
          <span style={{ color: "var(--color-status-success)" }}>□ Square (18×18)</span>
          <span style={{ color: "var(--color-status-warning)" }}>○ Circle (20Ø)</span>
          <span style={{ color: "var(--color-guide-portrait)" }}>▯ Portrait (16×20)</span>
          <span style={{ color: "var(--color-status-danger)" }}>▭ Landscape (20×16)</span>
        </div>
      </div>

      {/* Geometry & Stroke Specifications */}
      <div style={{ overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.8rem" }}>
          <tbody>
            <tr style={{ borderBottom: "1px solid var(--border-subtle)" }}>
              <th style={{ padding: "6px 8px", textAlign: "left", width: 170 }}>Bounding / Trim Area</th>
              <td style={{ padding: "6px 8px" }}>
                <code>24×24</code> (<code>viewBox=&quot;0 0 24 24&quot;</code>, 100% scale). Nothing may extend outside <code>[0, 24]</code>.
              </td>
            </tr>
            <tr style={{ borderBottom: "1px solid var(--border-subtle)" }}>
              <th style={{ padding: "6px 8px", textAlign: "left" }}>Live Area (Optical Border)</th>
              <td style={{ padding: "6px 8px" }}>
                <code>20×20</code> (<code>[2, 22]</code>, <code>2</code>-unit trim padding). Extend into padding only when extra optical weight is needed.
              </td>
            </tr>
            <tr style={{ borderBottom: "1px solid var(--border-subtle)" }}>
              <th style={{ padding: "6px 8px", textAlign: "left" }}>Keyline Shapes</th>
              <td style={{ padding: "6px 8px" }}>
                Square <code>18×18</code>, Circle <code>20Ø</code>, Portrait <code>16×20</code>, Landscape <code>20×16</code> (<code>docs/iconography.md §2</code>).
              </td>
            </tr>
            <tr style={{ borderBottom: "1px solid var(--border-subtle)" }}>
              <th style={{ padding: "6px 8px", textAlign: "left" }}>Weights &amp; Stroke</th>
              <td style={{ padding: "6px 8px" }}>
                <code>2.15</code> default (<code>2.0</code>–<code>2.6</code> range) across exterior strokes, interior strokes, curves, and angles.
              </td>
            </tr>
            <tr style={{ borderBottom: "1px solid var(--border-subtle)" }}>
              <th style={{ padding: "6px 8px", textAlign: "left" }}>Stroke Terminal &amp; Join</th>
              <td style={{ padding: "6px 8px" }}>
                <code>strokeLinecap=&quot;round&quot;</code> and <code>strokeLinejoin=&quot;round&quot;</code>.
              </td>
            </tr>
            <tr style={{ borderBottom: "1px solid var(--border-subtle)" }}>
              <th style={{ padding: "6px 8px", textAlign: "left" }}>Corner Radii</th>
              <td style={{ padding: "6px 8px" }}>
                <code>2</code> units (<code>rx=&quot;2&quot;</code>) on outer containers; <code>1</code>–<code>1.5</code> on dense inner grids; <code>0</code>–<code>1</code> on sharp inner cuts.
              </td>
            </tr>
            <tr style={{ borderBottom: "1px solid var(--border-subtle)" }}>
              <th style={{ padding: "6px 8px", textAlign: "left" }}>Counter Stroke &amp; Area</th>
              <td style={{ padding: "6px 8px" }}>
                Maintain <code>≥ 2</code> grid units clear counter gap so <code>xs</code> renders never plug up.
              </td>
            </tr>
            <tr>
              <th style={{ padding: "6px 8px", textAlign: "left" }}>Dark Mode Optical Grade</th>
              <td style={{ padding: "6px 8px" }}>
                Single SVG geometry; <code>.valet-icon-xs</code> automatically uses <code>stroke-width: 1.95</code> in dark mode to counter irradiation (<code>docs/iconography.md §5</code>).
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}

function IconVisualGridContent() {
  const sortedIcons = [...ICON_REGISTRY].sort((a, b) => a.name.localeCompare(b.name));
  return (
    <div style={{ maxWidth: 1080, display: "flex", flexDirection: "column", gap: "1rem" }}>
      <div
        style={{
          padding: "1rem 1.25rem",
          borderRadius: "var(--primitive-radius-md)",
          background: "var(--surface-card)",
          border: "1px solid var(--border-subtle)",
        }}
      >
        <h2 style={{ margin: "0 0 6px 0", fontSize: "1.15rem", color: "var(--color-foreground-primary)" }}>
          Visual Icon Grid ({ICON_REGISTRY.length} icons)
        </h2>
        <p style={{ margin: 0, fontSize: "0.85rem", color: "var(--color-foreground-secondary)" }}>
          Quick visual inspection of every <code>&lt;Icon /&gt;</code> in <code>ICON_REGISTRY</code>. Hover any tile for its group and semantic meaning.
        </p>
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fill, minmax(112px, 1fr))",
          gap: "0.75rem",
        }}
      >
        {sortedIcons.map((item) => (
          <div
            key={item.name}
            title={`${item.name} (${item.group}) — ${item.semanticMeaning}`}
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              gap: "8px",
              padding: "12px 8px",
              borderRadius: "var(--primitive-radius-md)",
              background: "var(--surface-card)",
              border: "1px solid var(--border-subtle)",
              color: "var(--color-foreground-primary)",
              textAlign: "center",
            }}
          >
            <span
              style={{
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                width: 36,
                height: 36,
                borderRadius: "var(--primitive-radius-sm)",
                background: "var(--surface-elevated)",
                border: "1px solid var(--border-subtle)",
              }}
            >
              <Icon name={item.name} size="md" />
            </span>
            <code style={{ fontSize: "0.72rem", wordBreak: "break-word" }}>{item.name}</code>
          </div>
        ))}
      </div>
    </div>
  );
}

export const Anatomy: Story = {
  render: () => (
    <div style={{ maxWidth: 1080, display: "flex", flexDirection: "column", gap: "1.25rem" }}>
      <ComponentAnatomy
        level="Primitive"
        componentName="Icon"
        description="Icons pack an informative punch into a small form factor. They are simple, modern, friendly, and outline-first (2.15 stroke on a 24×24 grid). Prefer icons over text labels on dense toolbar, row, and card buttons—always paired with a tooltip (title) and aria-label. Citation: docs/iconography.md §1–§2, §4–§5."
        tokens={[
          "--color-foreground-primary",
          "--color-foreground-secondary",
          "--font-scale",
          "--surface-elevated",
          "--border-subtle",
        ]}
      >
        <div style={{ display: "flex", gap: "14px", alignItems: "center", flexWrap: "wrap" }}>
          <Icon name="feed" size="md" label="Feed" />
          <Icon name="settings" size="md" label="Settings" />
          <Icon name="thumb-up" size="md" label="Upvote" />
          <Icon name="alert-triangle" size="md" label="Warning" />
          <Icon name="copy" size="md" label="Copy" />
          <Icon name="paste" size="md" label="Paste" />
        </div>
      </ComponentAnatomy>

      {/* Design & Semantic Rules Summary */}
      <div
        style={{
          padding: "1rem 1.25rem",
          borderRadius: "var(--primitive-radius-md)",
          background: "var(--surface-card)",
          border: "1px solid var(--border-subtle)",
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
          gap: "1rem",
          fontSize: "0.84rem",
        }}
      >
        <div>
          <strong style={{ color: "var(--color-foreground-primary)" }}>
            Design Rules (<code>docs/iconography.md §1</code>)
          </strong>
          <ul style={{ margin: "6px 0 0", paddingLeft: "1.1rem", color: "var(--color-foreground-secondary)" }}>
            <li><strong>Outline &amp; Weight:</strong> Consistent <code>2.15</code> stroke, round caps/joins, no heavy mixed fills.</li>
            <li><strong>Optical Border &amp; Simplicity:</strong> Stay inside the <code>20×20</code> live area with minimal primitives.</li>
            <li><strong>Legibility &amp; Non-Verbal:</strong> Clear at <code>100%</code> scale without embedded words.</li>
            <li><strong>Universal Metaphors:</strong> Standard symbols (<code>trash</code>, <code>refresh</code>, <code>eye</code>, <code>search</code>).</li>
          </ul>
        </div>
        <div>
          <strong style={{ color: "var(--color-foreground-primary)" }}>
            Buttons &amp; Semantic Rules (<code>docs/iconography.md §1</code>)
          </strong>
          <ul style={{ margin: "6px 0 0", paddingLeft: "1.1rem", color: "var(--color-foreground-secondary)" }}>
            <li><strong>Icons Over Text:</strong> Use icon-only buttons in dense toolbars/rows, always with <code>title</code> + <code>aria-label</code>.</li>
            <li><strong>One Concept, One Icon:</strong> Never repurpose an icon for an unrelated meaning.</li>
            <li><strong>No Raw SVGs or Emojis:</strong> Enforced by <code>tests/iconography.test.ts</code>.</li>
          </ul>
        </div>
      </div>

      {/* Vector Design Guide */}
      <VectorDesignGuide />
    </div>
  ),
};

export const Sizes: Story = {
  render: () => (
    <div style={{ maxWidth: 1080, display: "flex", flexDirection: "column", gap: "1rem" }}>
      <div
        style={{
          padding: "1rem 1.25rem",
          borderRadius: "var(--primitive-radius-md)",
          background: "var(--surface-card)",
          border: "1px solid var(--border-subtle)",
        }}
      >
        <h3 style={{ margin: "0 0 6px 0", fontSize: "1rem", color: "var(--color-foreground-primary)" }}>
          Icon Sizes &amp; Typography Mapping (<code>docs/iconography.md §3</code>)
        </h3>
        <p style={{ margin: 0, fontSize: "0.84rem", color: "var(--color-foreground-secondary)" }}>
          Authored on a <code>24×24</code> (<code>viewBox</code> / dp) grid and rendered proportionally with <code>--font-scale</code> (<code>Compact 1.0×</code>, <code>Normal 1.15×</code>, <code>Medium 1.35×</code>, <code>Large 1.50×</code>) in both <code>px</code> and <code>rem</code>.
        </p>
      </div>

      <div style={{ overflowX: "auto" }}>
        <table
          style={{
            width: "100%",
            borderCollapse: "collapse",
            fontSize: "0.82rem",
            background: "var(--surface-card)",
            border: "1px solid var(--border-subtle)",
          }}
        >
          <thead>
            <tr style={{ borderBottom: "1px solid var(--border-subtle)", textAlign: "left" }}>
              <th style={{ padding: "8px 12px" }}>Preview</th>
              <th style={{ padding: "8px 12px" }}>Token</th>
              <th style={{ padding: "8px 12px" }}>Base (<code>rem</code>)</th>
              <th style={{ padding: "8px 12px" }}>Compact (1.0×)</th>
              <th style={{ padding: "8px 12px" }}>Normal (1.15×)</th>
              <th style={{ padding: "8px 12px" }}>Medium (1.35×)</th>
              <th style={{ padding: "8px 12px" }}>Large (1.50×)</th>
              <th style={{ padding: "8px 12px" }}>Paired Typography</th>
            </tr>
          </thead>
          <tbody>
            {SIZE_SPECS.map((s) => (
              <tr key={s.token} style={{ borderBottom: "1px solid var(--border-subtle)" }}>
                <td style={{ padding: "10px 12px" }}>
                  <Icon name="star" size={s.token} />
                </td>
                <td style={{ padding: "10px 12px" }}><code>{s.token}</code></td>
                <td style={{ padding: "10px 12px" }}><code>{s.baseRem}</code></td>
                <td style={{ padding: "10px 12px" }}>{s.compactPx}px</td>
                <td style={{ padding: "10px 12px" }}><strong>{s.normalPx}px</strong></td>
                <td style={{ padding: "10px 12px" }}>{s.mediumPx}px</td>
                <td style={{ padding: "10px 12px" }}>{s.largePx}px</td>
                <td style={{ padding: "10px 12px" }}><code>{s.typographyToken}</code></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  ),
};

export const VisualGrid: Story = {
  render: () => <IconVisualGridContent />,
};

export const CatalogByUseCase: Story = {
  render: () => (
    <div style={{ maxWidth: 1080, display: "flex", flexDirection: "column", gap: "1.5rem" }}>
      <div
        style={{
          padding: "1rem 1.25rem",
          borderRadius: "var(--primitive-radius-md)",
          background: "var(--surface-card)",
          border: "1px solid var(--border-subtle)",
        }}
      >
        <h2 style={{ margin: "0 0 6px 0", fontSize: "1.15rem", color: "var(--color-foreground-primary)" }}>
          Valet Iconography Catalog ({ICON_REGISTRY.length} icons across {ICON_GROUPS.length} use-case groups)
        </h2>
        <p style={{ margin: 0, fontSize: "0.85rem", color: "var(--color-foreground-secondary)" }}>
          Standard design-system class: <code>.{STANDARD_ICON_CLASS}</code>. Citation: <code>docs/iconography.md</code>.
        </p>
      </div>

      {ICON_GROUPS.map((group) => {
        const items = ICON_REGISTRY.filter((entry) => entry.group === group);
        return (
          <section
            key={group}
            style={{
              background: "var(--surface-card)",
              border: "1px solid var(--border-subtle)",
              borderRadius: "var(--primitive-radius-md)",
              overflow: "hidden",
            }}
          >
            <header
              style={{
                padding: "10px 16px",
                background: "var(--surface-subtle)",
                borderBottom: "1px solid var(--border-subtle)",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
              }}
            >
              <strong style={{ fontSize: "0.9rem", color: "var(--color-foreground-primary)" }}>
                {group}
              </strong>
              <span style={{ fontSize: "0.75rem", color: "var(--color-foreground-muted)" }}>
                {items.length} icons
              </span>
            </header>

            <div style={{ overflowX: "auto" }}>
              <table
                style={{
                  width: "100%",
                  borderCollapse: "collapse",
                  fontSize: "0.82rem",
                  textAlign: "left",
                }}
              >
                <thead>
                  <tr style={{ borderBottom: "1px solid var(--border-subtle)", color: "var(--color-foreground-muted)" }}>
                    <th style={{ padding: "8px 14px", width: 56 }}>Icon</th>
                    <th style={{ padding: "8px 14px", width: 150 }}>Name</th>
                    <th style={{ padding: "8px 14px" }}>Actual &amp; Semantic Meaning</th>
                    <th style={{ padding: "8px 14px", width: 220 }}>Used In</th>
                    <th style={{ padding: "8px 14px", width: 240 }}>Style Class (when non-standard)</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((item) => (
                    <tr
                      key={item.name}
                      style={{ borderBottom: "1px solid var(--border-subtle)" }}
                    >
                      <td style={{ padding: "10px 14px", color: "var(--color-foreground-primary)" }}>
                        <span
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            justifyContent: "center",
                            width: 30,
                            height: 30,
                            borderRadius: "var(--primitive-radius-sm)",
                            background: "var(--surface-elevated)",
                            border: "1px solid var(--border-subtle)",
                          }}
                        >
                          <Icon name={item.name} size="md" />
                        </span>
                      </td>
                      <td style={{ padding: "10px 14px" }}>
                        <code>{item.name}</code>
                      </td>
                      <td style={{ padding: "10px 14px" }}>
                        <div style={{ fontWeight: 600, color: "var(--color-foreground-primary)" }}>
                          {item.semanticMeaning}
                        </div>
                        <div style={{ fontSize: "0.76rem", color: "var(--color-foreground-muted)" }}>
                          Form: {item.actualMeaning}
                        </div>
                      </td>
                      <td style={{ padding: "10px 14px", color: "var(--color-foreground-secondary)" }}>
                        {item.usedIn.join(", ")}
                      </td>
                      <td style={{ padding: "10px 14px" }}>
                        {item.isStandardStyle ? (
                          <span style={{ color: "var(--color-foreground-muted)" }}>
                            Standard (<code>.{STANDARD_ICON_CLASS}</code>)
                          </span>
                        ) : (
                          <code>.{item.styleClass}</code>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        );
      })}
    </div>
  ),
};
