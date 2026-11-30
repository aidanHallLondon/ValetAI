import { createOpenAI } from "@ai-sdk/openai";
import { generateText } from "ai";
import { z } from "zod";
import { db } from "../db";
import { SourceTagEntrySchema, type SourceTagEntry } from "../db/schema";
import { getActiveModelSettings } from "./index";
import { resolveRuntimeModelForRole } from "./model_resolver";

const SourceProfileLlmSchema = z.object({
  tags: z.array(z.string().trim().min(2).max(40)).max(4),
  locale: z.string().trim().max(40).nullable().default(null),
  isLocalToUser: z.boolean().default(false),
});

/**
 * Parses a source's persisted tags_json column into validated entries.
 */
export function parseSourceTags(tagsJson: string | null | undefined): SourceTagEntry[] {
  if (!tagsJson) return [];
  try {
    const raw = JSON.parse(tagsJson);
    if (!Array.isArray(raw)) return [];
    const entries: SourceTagEntry[] = [];
    for (const item of raw) {
      const parsed = SourceTagEntrySchema.safeParse(item);
      if (parsed.success) {
        entries.push(parsed.data);
      }
    }
    return entries;
  } catch {
    return [];
  }
}

/**
 * Fetches title and meta description from a source's site_url for extra context.
 */
async function fetchSourceWebContext(siteUrl: string | null): Promise<string> {
  if (!siteUrl || !siteUrl.startsWith("http")) return "";
  try {
    const res = await fetch(siteUrl, {
      signal: AbortSignal.timeout(3000),
      headers: { "User-Agent": "ValetAI-SourceTagger/1.0" },
    });
    if (!res.ok) return "";
    const html = (await res.text()).slice(0, 24000);
    const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const descMatch =
      html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([\s\S]*?)["']/i) ||
      html.match(/<meta[^>]+content=["']([\s\S]*?)["'][^>]+name=["']description["']/i);
    const parts: string[] = [];
    if (titleMatch?.[1]) parts.push(`Title: ${titleMatch[1].replace(/\s+/g, " ").trim()}`);
    if (descMatch?.[1]) parts.push(`Meta: ${descMatch[1].replace(/\s+/g, " ").trim()}`);
    return parts.join(" | ").slice(0, 300);
  } catch {
    return "";
  }
}

/**
 * Merges fresh auto-generated tags with sticky manual tags.
 */
export function mergeStickyManualTags(
  existingTags: SourceTagEntry[],
  autoTags: string[],
  locale: string | null
): SourceTagEntry[] {
  const manualTags = existingTags.filter((t) => t.origin === "manual");
  const manualLower = new Set(manualTags.map((t) => t.tag.toLowerCase()));
  const seenAuto = new Set<string>();
  const nextAuto: SourceTagEntry[] = [];

  for (const rawTag of autoTags) {
    const clean = rawTag.trim();
    if (!clean) continue;
    const lower = clean.toLowerCase();
    if (manualLower.has(lower) || seenAuto.has(lower)) continue;
    seenAuto.add(lower);
    const isLocale = Boolean(locale && lower.includes(locale.toLowerCase()));
    nextAuto.push({ tag: clean, origin: "auto", isLocale });
  }

  return [...manualTags, ...nextAuto];
}

/**
 * Runs the Source Tagger bot for a single source, preserving sticky manual tags.
 */
export async function tagSingleSource(sourceId: number): Promise<SourceTagEntry[]> {
  const src = db
    .prepare("SELECT id, name, url, description, site_url, tags_json FROM sources WHERE id = ?")
    .get(sourceId) as
    | {
        id: number;
        name: string;
        url: string;
        description: string | null;
        site_url: string | null;
        tags_json: string | null;
      }
    | undefined;

  if (!src) {
    throw new Error(`Source #${sourceId} not found`);
  }

  const sampleRows = db
    .prepare(
      `SELECT analysis_json, raw_text FROM content WHERE source_id = ? ORDER BY id DESC LIMIT 3`
    )
    .all(sourceId) as Array<{ analysis_json: string | null; raw_text: string }>;

  const sampleTitles = sampleRows.map((r) => {
    if (r.analysis_json) {
      try {
        const parsed = JSON.parse(r.analysis_json);
        if (typeof parsed.title === "string" && parsed.title.trim()) {
          return parsed.title.trim();
        }
      } catch {
        // Ignore malformed JSON
      }
    }
    return (r.raw_text || "").split("\n")[0].slice(0, 100).trim();
  }).filter(Boolean);

  const settings = getActiveModelSettings();
  const resolvedThinking = await resolveRuntimeModelForRole("thinking", settings, { botId: "curator" });
  const userProfile = settings.userPreferencesNotes || "";
  const client = createOpenAI({
    baseURL: resolvedThinking.baseUrl,
    apiKey: resolvedThinking.apiKey,
    compatibility: "compatible",
  });

  const needsWeb =
    !src.description ||
    src.description.trim().length < 25 ||
    src.description.trim().toLowerCase() === src.name.trim().toLowerCase();
  const webContext = needsWeb ? await fetchSourceWebContext(src.site_url || src.url) : "";

  const prompt =
    `Analyze this news/RSS source and assign 0 to 3 concise classification tags for its content.\n` +
    `RULES:\n` +
    `- Regional/local feed (e.g. "BBC News - Shropshire", "BBC News - London"): tag as "<Place> News" (e.g. "Shropshire News", "London News") and set "locale" to the place name. Check User Profile for "isLocalToUser".\n` +
    `- Dedicated domain source (e.g. "BBC Technews", "TechCrunch", "Sidebar.io"): tag with the broad domain (e.g. "Technology", "Design").\n` +
    `- Broad general news front page (e.g. "BBC News", "Reuters"): return an EMPTY tags array [].\n\n` +
    `Source Name: ${src.name}\n` +
    `Tagline/Description: ${src.description || "none"}\n` +
    `Site URL: ${src.site_url || src.url}\n` +
    (webContext ? `Web Page Info: ${webContext}\n` : "") +
    (sampleTitles.length > 0 ? `Sample Headlines:\n${sampleTitles.map((t) => `- ${t}`).join("\n")}\n\n` : "\n") +
    `User Profile:\n${userProfile.slice(0, 500)}\n\n` +
    `Respond ONLY with valid raw JSON: {"tags": string[], "locale": string | null, "isLocalToUser": boolean}`;

  const res = await generateText({
    model: client(resolvedThinking.modelId),
    messages: [
      {
        role: "system",
        content:
          '/no_think\nOutput ONLY valid raw JSON matching {"tags": string[], "locale": string | null, "isLocalToUser": boolean}.',
      },
      { role: "user", content: `${prompt}\n/no_think` },
    ],
    temperature: 0.1,
    maxTokens: 160,
    abortSignal: AbortSignal.timeout(90_000),
  });

  const cleaned = res.text
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .replace(/```json\s*/gi, "")
    .replace(/```/g, "")
    .trim();

  const match = cleaned.match(/\{[\s\S]*\}/);
  if (!match) {
    throw new Error("Source Tagger LLM returned no JSON");
  }
  const parsed = SourceProfileLlmSchema.safeParse(JSON.parse(match[0]));
  if (!parsed.success) {
    throw new Error("Source Tagger LLM returned invalid JSON schema");
  }

  const existing = parseSourceTags(src.tags_json);
  const merged = mergeStickyManualTags(existing, parsed.data.tags, parsed.data.locale);

  db.prepare("UPDATE sources SET tags_json = ?, locale = ? WHERE id = ?").run(
    JSON.stringify(merged),
    parsed.data.locale,
    sourceId
  );

  return merged;
}

/**
 * Retags all sources sequentially, preserving sticky manual tags on every source.
 */
export async function tagAllSources(): Promise<{ taggedCount: number; total: number }> {
  const rows = db.prepare("SELECT id FROM sources ORDER BY id ASC").all() as Array<{ id: number }>;
  let taggedCount = 0;
  for (const row of rows) {
    try {
      await tagSingleSource(row.id);
      taggedCount += 1;
    } catch (err) {
      console.error(`[Source Tagger] Failed for source #${row.id}:`, err);
    }
  }
  return { taggedCount, total: rows.length };
}

/**
 * Adds a sticky manual tag to a source.
 */
export function addManualSourceTag(sourceId: number, tag: string): SourceTagEntry[] {
  const clean = tag.trim();
  if (!clean) throw new Error("Tag cannot be empty");

  const row = db
    .prepare("SELECT tags_json FROM sources WHERE id = ?")
    .get(sourceId) as { tags_json: string | null } | undefined;
  if (!row) throw new Error(`Source #${sourceId} not found`);

  const existing = parseSourceTags(row.tags_json);
  const idx = existing.findIndex((t) => t.tag.toLowerCase() === clean.toLowerCase());
  if (idx >= 0) {
    existing[idx] = { ...existing[idx], tag: clean, origin: "manual" };
  } else {
    existing.push({ tag: clean, origin: "manual" });
  }

  db.prepare("UPDATE sources SET tags_json = ? WHERE id = ?").run(
    JSON.stringify(existing),
    sourceId
  );
  return existing;
}

/**
 * Removes a tag (auto or manual) from a source.
 */
export function removeSourceTag(sourceId: number, tag: string): SourceTagEntry[] {
  const row = db
    .prepare("SELECT tags_json FROM sources WHERE id = ?")
    .get(sourceId) as { tags_json: string | null } | undefined;
  if (!row) throw new Error(`Source #${sourceId} not found`);

  const existing = parseSourceTags(row.tags_json);
  const next = existing.filter((t) => t.tag.toLowerCase() !== tag.trim().toLowerCase());

  db.prepare("UPDATE sources SET tags_json = ? WHERE id = ?").run(
    JSON.stringify(next),
    sourceId
  );
  return next;
}
