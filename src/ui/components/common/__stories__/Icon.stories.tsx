import type { Meta, StoryObj } from "@storybook/react";
import React from "react";
import {
  ICON_GROUPS,
  ICON_REGISTRY,
  Icon,
  STANDARD_ICON_CLASS,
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
          "Unified monochrome SVG icon primitive and complete design-system icon catalog grouped by use case, documenting actual/semantic meanings and any non-standard style classes.",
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
          Standard design-system class: <code>.{STANDARD_ICON_CLASS}</code>. Icons rendered inside specialised widgets or legacy controls note their specific style class below.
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

export const Sizes: Story = {
  render: () => (
    <div style={{ display: "flex", gap: "1.5rem", alignItems: "center", padding: "1rem" }}>
      {(["xs", "sm", "md", "lg"] as const).map((sz) => (
        <div key={sz} style={{ display: "flex", alignItems: "center", gap: "8px" }}>
          <Icon name="star" size={sz} />
          <code>{sz}</code>
        </div>
      ))}
    </div>
  ),
};

export const Anatomy: Story = {
  render: () => (
    <ComponentAnatomy
      level="Primitive"
      componentName="Icon"
      description="Token-sized monochrome SVG icon primitive plus the central registry documenting actual/semantic meanings and non-standard icon classes across Valet."
      tokens={["--color-foreground-primary", "--surface-elevated", "--border-subtle"]}
    >
      <div style={{ display: "flex", gap: "14px", alignItems: "center" }}>
        <Icon name="feed" size="md" label="Feed" />
        <Icon name="settings" size="md" label="Settings" />
        <Icon name="thumb-up" size="md" label="Upvote" />
        <Icon name="alert-triangle" size="md" label="Warning" />
      </div>
    </ComponentAnatomy>
  ),
};
