export type FeedbackCategory = "suggestion" | "bug" | "ui" | "ux";

export interface TaggedElementInfo {
  selector: string;
  tag: string;
  label?: string;
  textSnippet?: string;
  landmark?: string;
  rect?: { x: number; y: number; width: number; height: number };
}

export interface FeedbackPageContext {
  view: string;
  route: string;
  breadcrumb?: string;
  viewport?: string;
  theme?: string;
}

export interface SavedFeedbackImage {
  filename: string;
  originalName: string;
  relativePath: string;
}

export interface ParsedFeedbackEntry {
  id: string;
  status: "open" | "resolved";
  timestamp: string;
  category: string;
  view: string;
  context: string;
  comment: string;
  resolution: string;
  taggedElements: string[];
  images: string[];
}

export interface FeedbackMarkdownEntry {
  id: string;
  createdAt: string;
  category: FeedbackCategory;
  comment: string;
  pageContext: FeedbackPageContext;
  taggedElements: TaggedElementInfo[];
  images: SavedFeedbackImage[];
}

export const MAX_FEEDBACK_IMAGE_BYTES = 30 * 1024 * 1024;
export const MAX_FEEDBACK_IMAGES = 6;

/**
 * Legacy header string for Markdown feedback files before SQLite migration.
 */
export const FEEDBACK_DOC_HEADER = `# Valet UI Feedback Log

This file stores user UI feedback, tagged DOM elements, and relative screenshot links for LLM agents to review and implement.

---
`;

const CATEGORY_LABELS: Record<FeedbackCategory, string> = {
  suggestion: "Suggestion",
  bug: "Bug",
  ui: "UI",
  ux: "UX",
};

/**
 * Validates and decodes an inline base64 data-URL screenshot into a raw image buffer.
 */
export function parseDataUrlImage(
  dataUrl: string
):
  | { ok: true; ext: "png" | "jpg" | "webp" | "gif"; buffer: Buffer }
  | { ok: false; error: string } {
  const match = dataUrl.match(
    /^data:image\/(png|jpeg|jpg|webp|gif);base64,([A-Za-z0-9+/=\s]+)$/
  );
  if (!match) {
    return {
      ok: false,
      error: "Only PNG, JPEG, WebP, and GIF base64 screenshots are supported.",
    };
  }

  const rawSubtype = match[1].toLowerCase();
  const ext: "png" | "jpg" | "webp" | "gif" =
    rawSubtype === "jpeg" ? "jpg" : (rawSubtype as "png" | "jpg" | "webp" | "gif");
  const normalizedBase64 = match[2].replace(/\s+/g, "");
  const buffer = Buffer.from(normalizedBase64, "base64");

  if (buffer.length === 0) {
    return { ok: false, error: "Screenshot payload is empty." };
  }
  if (buffer.length > MAX_FEEDBACK_IMAGE_BYTES) {
    return {
      ok: false,
      error: "Screenshot exceeds the 30 MB size limit.",
    };
  }

  return { ok: true, ext, buffer };
}

function sanitizeInlineMarkdown(value: string): string {
  return value.replace(/[\r\n]+/g, " ").replace(/`/g, "'").trim();
}

function formatUtcHeadingTimestamp(isoString: string): string {
  const parsed = new Date(isoString);
  if (Number.isNaN(parsed.getTime())) {
    return isoString;
  }
  const yyyy = parsed.getUTCFullYear();
  const mm = String(parsed.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(parsed.getUTCDate()).padStart(2, "0");
  const hh = String(parsed.getUTCHours()).padStart(2, "0");
  const min = String(parsed.getUTCMinutes()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd} ${hh}:${min} UTC`;
}

/**
 * Formats one structured feedback submission as an agent-readable Markdown section.
 */
export function formatFeedbackMarkdownEntry(
  entry: FeedbackMarkdownEntry
): string {
  const catLabel = CATEGORY_LABELS[entry.category] || "Suggestion";
  const timestampHeading = formatUtcHeadingTimestamp(entry.createdAt);
  const viewLabel = sanitizeInlineMarkdown(entry.pageContext.view || "unknown");
  const routeLabel = sanitizeInlineMarkdown(entry.pageContext.route || "/");

  const contextParts = [
    `\`${viewLabel}\``,
    `URL: \`${routeLabel}\``,
  ];
  if (entry.pageContext.breadcrumb) {
    contextParts.push(`Section: \`${sanitizeInlineMarkdown(entry.pageContext.breadcrumb)}\``);
  }
  if (entry.pageContext.viewport) {
    contextParts.push(`Viewport: \`${sanitizeInlineMarkdown(entry.pageContext.viewport)}\``);
  }
  if (entry.pageContext.theme) {
    contextParts.push(`Theme: \`${sanitizeInlineMarkdown(entry.pageContext.theme)}\``);
  }

  const lines: string[] = [
    "",
    `## [OPEN] ${timestampHeading} — ${catLabel} (${viewLabel})`,
    "",
    `- **ID:** \`${sanitizeInlineMarkdown(entry.id)}\``,
    `- **Category:** \`${entry.category}\``,
    `- **Context:** ${contextParts.join(" · ")}`,
  ];

  if (entry.taggedElements.length > 0) {
    lines.push("- **Tagged Elements:**");
    for (const el of entry.taggedElements) {
      const details: string[] = [`\`${sanitizeInlineMarkdown(el.selector)}\``];
      if (el.label) details.push(`label: "${sanitizeInlineMarkdown(el.label)}"`);
      if (el.textSnippet) details.push(`text: "${sanitizeInlineMarkdown(el.textSnippet)}"`);
      if (el.landmark) details.push(`in \`${sanitizeInlineMarkdown(el.landmark)}\``);
      if (el.rect) {
        details.push(
          `${Math.round(el.rect.width)}×${Math.round(el.rect.height)} at (${Math.round(el.rect.x)}, ${Math.round(el.rect.y)})`
        );
      }
      lines.push(`  - ${details.join(" · ")}`);
    }
  }

  if (entry.comment.trim()) {
    lines.push("- **Comment:**");
    for (const commentLine of entry.comment.trim().split(/\r?\n/)) {
      lines.push(`  > ${commentLine}`);
    }
  }

  if (entry.images.length > 0) {
    lines.push("- **Screenshots:**");
    for (const img of entry.images) {
      const safeAlt = img.originalName
        .replace(/[\[\]]+/g, "")
        .replace(/[\r\n]+/g, " ")
        .trim() || img.filename;
      lines.push(`  - ![${safeAlt}](${img.relativePath})`);
    }
  }

  lines.push("", "---", "");
  return lines.join("\n");
}

/**
 * Counts open feedback items in a legacy Markdown log string.
 */
export function countOpenFeedbackEntries(markdown: string): number {
  const matches = markdown.match(/^## \[OPEN\]/gm);
  return matches ? matches.length : 0;
}

/**
 * Parses legacy `docs/feedback.md` sections into structured entries for SQLite import.
 */
export function parseFeedbackMarkdown(markdown: string): ParsedFeedbackEntry[] {
  const sections = markdown.split(/(?=^## \[(?:OPEN|RESOLVED)\]\s)/m);
  const entries: ParsedFeedbackEntry[] = [];

  for (const section of sections) {
    const headingMatch = section.match(
      /^## \[(OPEN|RESOLVED)\]\s+(.+?)\s+(?:\u2014|--+)\s+(.+?)\s*\(([^)]+)\)\s*$/m
    );
    if (!headingMatch) continue;

    const status = headingMatch[1] === "OPEN" ? "open" : "resolved";
    const rawTs = headingMatch[2].trim();
    const parsedUtcMatch = rawTs.match(/^(\d{4}-\d{2}-\d{2})\s+(\d{2}:\d{2})\s+UTC$/i);
    const timestamp = parsedUtcMatch
      ? `${parsedUtcMatch[1]}T${parsedUtcMatch[2]}:00.000Z`
      : rawTs;

    const idMatch = section.match(/^- \*\*ID:\*\*\s+`([^`]+)`/m);
    if (!idMatch) continue;
    const id = idMatch[1].trim();

    const categoryMatch = section.match(/^- \*\*Category:\*\*\s+`([^`]+)`/m);
    const category = categoryMatch ? categoryMatch[1].trim() : headingMatch[3].trim().toLowerCase();
    const view = headingMatch[4].trim();

    const contextMatch = section.match(/^- \*\*Context:\*\*\s+(.+)$/m);
    const context = contextMatch ? contextMatch[1].trim() : "";

    const resolutionMatch = section.match(/^- \*\*Resolution:\*\*\s+(.+)$/m);
    const resolution = resolutionMatch ? resolutionMatch[1].trim() : "";

    const commentMatch = section.match(/^- \*\*Comment:\*\*\s*\r?\n((?:[ \t]*>.*\r?\n?)*)/m);
    const comment = commentMatch
      ? commentMatch[1]
          .split(/\r?\n/)
          .map((line) => line.replace(/^[ \t]*>\s?/, ""))
          .join("\n")
          .trim()
      : "";

    const taggedMatch = section.match(/^- \*\*Tagged Elements:\*\*\s*\r?\n((?:[ \t]+- .*\r?\n?)*)/m);
    const taggedElements = taggedMatch
      ? taggedMatch[1]
          .split(/\r?\n/)
          .map((line) => line.replace(/^[ \t]+-\s+/, "").trim())
          .filter(Boolean)
      : [];

    const images: string[] = [];
    const imgRegex = /!\[[^\]]*\]\(([^)]+)\)/g;
    let imgMatch: RegExpExecArray | null;
    while ((imgMatch = imgRegex.exec(section)) !== null) {
      images.push(imgMatch[1].trim());
    }

    entries.push({
      id,
      status,
      timestamp,
      category,
      view,
      context,
      comment,
      resolution,
      taggedElements,
      images,
    });
  }

  return entries;
}
