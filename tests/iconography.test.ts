import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ICON_REGISTRY } from "../src/ui/components/common/Icon";

const UI_ROOT = path.resolve(process.cwd(), "src/ui");
const EXEMPT_SVG_FILES = new Set(["Icon.tsx", "BotAvatar.tsx", "BrandMark.tsx"]);

const BANNED_UI_SYMBOLS = [
  "🔍",
  "🎛️",
  "📡",
  "🌿",
  "🎨",
  "🗂️",
  "🎯",
  "📎",
  "📋",
  "▾",
  "▸",
  "★",
  "☆",
  "❖",
  "⏱",
  "🔌",
  "↺",
  "⛔",
  "⏳",
  "🗑️",
  "🛡️",
  "👤",
  "💡",
  "📰",
  "📊",
  "📑",
  "🧠",
  "🖥️",
  "📐",
  "☀️",
  "🌙",
  "💻",
];

function collectTsxFiles(dir: string): string[] {
  const out: string[] = [];
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      if (ent.name === "__stories__" || ent.name === "styles") continue;
      out.push(...collectTsxFiles(full));
    } else if (ent.name.endsWith(".tsx")) {
      out.push(full);
    }
  }
  return out;
}

describe("UI Iconography Standards", () => {
  it("forbids inline <svg> elements outside Icon, BotAvatar, and BrandMark", () => {
    const violations: string[] = [];
    for (const file of collectTsxFiles(UI_ROOT)) {
      if (EXEMPT_SVG_FILES.has(path.basename(file))) continue;
      const content = fs.readFileSync(file, "utf8");
      if (content.includes("<svg")) {
        violations.push(path.relative(process.cwd(), file));
      }
    }
    expect(violations).toEqual([]);
  });

  it("forbids raw Unicode/emoji UI iconography outside exempt files", () => {
    const violations: string[] = [];
    for (const file of collectTsxFiles(UI_ROOT)) {
      if (EXEMPT_SVG_FILES.has(path.basename(file))) continue;
      const lines = fs.readFileSync(file, "utf8").split("\n");
      lines.forEach((line, idx) => {
        for (const sym of BANNED_UI_SYMBOLS) {
          if (line.includes(sym)) {
            violations.push(`${path.relative(process.cwd(), file)}:${idx + 1} (${sym})`);
          }
        }
      });
    }
    expect(violations).toEqual([]);
  });

  it("keeps ICON_REGISTRY unique and populated for Storybook", () => {
    const names = ICON_REGISTRY.map((entry) => entry.name);
    expect(names.length).toBeGreaterThanOrEqual(60);
    expect(new Set(names).size).toBe(names.length);
  });
});
