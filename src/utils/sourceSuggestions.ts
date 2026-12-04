import type Database from "better-sqlite3";
import { db, getSetting, setSetting } from "../db";
import { migratePreferencesToV2 } from "./preferences";

export interface ComputedSourceSuggestion {
  id: string;
  name: string;
  url: string;
  site_url?: string;
  type: "rss" | "web" | "system";
  description: string;
  category: string;
  matchReason: string;
  suitabilityScore: number;
  keywords?: string[];
}

export const DISMISSED_SUGGESTIONS_SETTING_KEY = "dismissedSuggestedSourceIds";

/**
 * Curated catalogue of premier RSS feeds aligned with Feeder.co knowledge base
 * and prioritized against the user's About Me directives.
 */
export const CATALOGUE_SUGGESTIONS = [
  {
    id: "sug-sidebar-io",
    name: "Sidebar.io",
    url: "https://sidebar.io/feed.xml",
    site_url: "https://sidebar.io",
    type: "rss" as const,
    description: "The 5 best design links every day. Essential reading for UX and digital product design leaders.",
    category: "Design & UX",
    matchReason: "Direct match for 'UX design leadership'",
    baseScore: 98,
    keywords: ["ux", "design", "leadership", "ui", "product"],
  },
  {
    id: "sug-ars-technica",
    name: "Ars Technica",
    url: "https://feeds.arstechnica.com/arstechnica/index",
    site_url: "https://arstechnica.com",
    type: "rss" as const,
    description: "Original, high-context tech reporting, deep dives into AI breakthroughs, security, and hardware.",
    category: "Technology",
    matchReason: "Direct match for 'high-context technology & CS breakthroughs'",
    baseScore: 97,
    keywords: ["technology", "ai", "computer science", "breakthroughs", "coding"],
  },
  {
    id: "sug-bbc-shropshire",
    name: "BBC News - Shropshire",
    url: "http://feeds.bbci.co.uk/news/england/shropshire/rss.xml",
    site_url: "https://www.bbc.co.uk/news/england/shropshire",
    type: "rss" as const,
    description: "Local news and community developments across Shrewsbury and Shropshire.",
    category: "Local UK",
    matchReason: "Direct match for 'Shrewsbury where I grew up until 18'",
    baseScore: 96,
    keywords: ["shrewsbury", "shropshire", "local uk"],
  },
  {
    id: "sug-quanta",
    name: "Quanta Magazine",
    url: "https://api.quantamagazine.org/feed/",
    site_url: "https://www.quantamagazine.org",
    type: "rss" as const,
    description: "Illuminating theoretical physics, mathematics, and computer science breakthroughs.",
    category: "Science & Maths",
    matchReason: "Direct match for 'accessible science, maths, physics, engineering'",
    baseScore: 95,
    keywords: ["science", "physics", "maths", "engineering", "theoretical"],
  },
  {
    id: "sug-smashing-mag",
    name: "Smashing Magazine",
    url: "https://www.smashingmagazine.com/feed/",
    site_url: "https://www.smashingmagazine.com",
    type: "rss" as const,
    description: "For web designers and developers. Practical insights into UX architecture and front-end engineering.",
    category: "Design & Web",
    matchReason: "Direct match for 'UX design leadership & coding'",
    baseScore: 94,
    keywords: ["ux", "design", "coding", "web", "front-end"],
  },
  {
    id: "sug-notes-from-poland",
    name: "Notes From Poland",
    url: "https://notesfrompoland.com/feed/",
    site_url: "https://notesfrompoland.com",
    type: "rss" as const,
    description: "Independent, fact-checked English-language reporting on Polish society, culture, and affairs.",
    category: "Central Europe",
    matchReason: "Direct match for 'Polish wife & European context'",
    baseScore: 93,
    keywords: ["poland", "polish", "central europe"],
  },
  {
    id: "sug-guardian-uk",
    name: "The Guardian - UK News",
    url: "https://www.theguardian.com/uk-news/rss",
    site_url: "https://www.theguardian.com/uk-news",
    type: "rss" as const,
    description: "Comprehensive UK reporting, policy analysis, and investigative journalism.",
    category: "UK News",
    matchReason: "Matches 'rigorously fact-checked UK reporting'",
    baseScore: 92,
    keywords: ["uk", "london", "investigative", "fact-checked"],
  },
  {
    id: "sug-shropshire-star",
    name: "Shropshire Star",
    url: "https://www.shropshirestar.com/feed/",
    site_url: "https://www.shropshirestar.com",
    type: "rss" as const,
    description: "Daily regional newspaper covering Shrewsbury, Telford, and Shropshire.",
    category: "Local UK",
    matchReason: "Local regional reporting for Shrewsbury",
    baseScore: 91,
    keywords: ["shrewsbury", "shropshire", "local news"],
  },
  {
    id: "sug-mit-tech-review",
    name: "MIT Technology Review",
    url: "https://www.technologyreview.com/feed/",
    site_url: "https://www.technologyreview.com",
    type: "rss" as const,
    description: "Authoritative journalism on AI breakthroughs, computing, and commercial biotechnology.",
    category: "Technology",
    matchReason: "Matches 'AI & computer science breakthroughs'",
    baseScore: 90,
    keywords: ["ai", "computing", "technology", "breakthroughs"],
  },
  {
    id: "sug-hacker-news",
    name: "Hacker News (Frontpage)",
    url: "https://news.ycombinator.com/rss",
    site_url: "https://news.ycombinator.com",
    type: "rss" as const,
    description: "Curated community feed of software engineering, CS research, and computer breakthroughs.",
    category: "Coding & CS",
    matchReason: "Matches 'coding breakthroughs & computer science'",
    baseScore: 89,
    keywords: ["coding", "computer science", "software", "algorithms"],
  },
  {
    id: "sug-bbc-london",
    name: "BBC News - London",
    url: "http://feeds.bbci.co.uk/news/england/london/rss.xml",
    site_url: "https://www.bbc.co.uk/news/england/london",
    type: "rss" as const,
    description: "Regional coverage across Greater London, Surrey borders, and local civic issues.",
    category: "Local UK",
    matchReason: "Matches 'London and Cheam/Ewell local news'",
    baseScore: 88,
    keywords: ["london", "cheam", "ewell", "surrey"],
  },
  {
    id: "sug-verge",
    name: "The Verge",
    url: "https://www.theverge.com/rss/index.xml",
    site_url: "https://www.theverge.com",
    type: "rss" as const,
    description: "Covers the intersection of technology, science, design, and culture.",
    category: "Technology",
    matchReason: "Matches 'technology news'",
    baseScore: 86,
    keywords: ["technology", "design", "science"],
  },
  {
    id: "sug-simon-willison",
    name: "Simon Willison's Weblog",
    url: "https://simonwillison.net/atom/everything/",
    site_url: "https://simonwillison.net",
    type: "rss" as const,
    description: "Practical LLM engineering, SQLite internals, and developer tooling.",
    category: "AI & Engineering",
    matchReason: "Matches 'applied AI, LLMs & Python/SQLite'",
    baseScore: 85,
    keywords: ["llm", "ai", "sqlite", "python", "coding", "tools"],
  },
  {
    id: "sug-pragmatic-engineer",
    name: "The Pragmatic Engineer",
    url: "https://newsletter.pragmaticengineer.com/feed",
    site_url: "https://newsletter.pragmaticengineer.com",
    type: "rss" as const,
    description: "In-depth articles on big tech engineering culture and systems architecture.",
    category: "Engineering",
    matchReason: "Matches 'engineering leadership & software architecture'",
    baseScore: 84,
    keywords: ["engineering", "software", "architecture", "leadership"],
  },
  {
    id: "sug-nngroup",
    name: "Nielsen Norman Group",
    url: "https://www.nngroup.com/feed/rss/",
    site_url: "https://www.nngroup.com",
    type: "rss" as const,
    description: "Evidence-based UX research, usability studies, and design guidelines.",
    category: "Design & UX",
    matchReason: "Matches 'UX design & research'",
    baseScore: 83,
    keywords: ["ux", "design", "usability", "research", "ui"],
  },
  {
    id: "sug-css-tricks",
    name: "CSS-Tricks",
    url: "https://css-tricks.com/feed/",
    site_url: "https://css-tricks.com",
    type: "rss" as const,
    description: "Deep guides and modern patterns for CSS, HTML, and front-end UI.",
    category: "Design & Web",
    matchReason: "Matches 'front-end UI & web design'",
    baseScore: 82,
    keywords: ["css", "web", "front-end", "ui", "design"],
  },
  {
    id: "sug-nature-news",
    name: "Nature News",
    url: "https://www.nature.com/nature.rss",
    site_url: "https://www.nature.com",
    type: "rss" as const,
    description: "Peer-reviewed scientific discoveries across physics, biology, and computing.",
    category: "Science",
    matchReason: "Matches 'rigorous science breakthroughs'",
    baseScore: 81,
    keywords: ["science", "physics", "biology", "research"],
  },
  {
    id: "sug-scientific-american",
    name: "Scientific American",
    url: "https://www.scientificamerican.com/feed/",
    site_url: "https://www.scientificamerican.com",
    type: "rss" as const,
    description: "Accessible essays explaining breakthroughs in physics, maths, and society.",
    category: "Science & Maths",
    matchReason: "Matches 'accessible science & engineering'",
    baseScore: 80,
    keywords: ["science", "physics", "maths", "technology"],
  },
  {
    id: "sug-a-list-apart",
    name: "A List Apart",
    url: "https://alistapart.com/main/feed/",
    site_url: "https://alistapart.com",
    type: "rss" as const,
    description: "Explores the design, development, and meaning of web content.",
    category: "Design & Web",
    matchReason: "Matches 'web standards & UX craft'",
    baseScore: 79,
    keywords: ["design", "ux", "web", "accessibility"],
  },
  {
    id: "sug-krebs",
    name: "Krebs on Security",
    url: "https://krebsonsecurity.com/feed/",
    site_url: "https://krebsonsecurity.com",
    type: "rss" as const,
    description: "Investigative journalism on cybercrime, privacy, and internet security.",
    category: "Security",
    matchReason: "Relevant investigative security journalism",
    baseScore: 78,
    keywords: ["security", "privacy", "cyber", "tech"],
  },
  {
    id: "sug-schneier",
    name: "Schneier on Security",
    url: "https://www.schneier.com/feed/atom/",
    site_url: "https://www.schneier.com",
    type: "rss" as const,
    description: "Analysis of cryptography, security policy, and trustworthy AI systems.",
    category: "Security",
    matchReason: "Relevant security & AI policy commentary",
    baseScore: 77,
    keywords: ["security", "ai", "policy", "privacy"],
  },
  {
    id: "sug-lobsters",
    name: "Lobsters",
    url: "https://lobste.rs/rss",
    site_url: "https://lobste.rs",
    type: "rss" as const,
    description: "Computing-focused link aggregator on systems, compilers, and CS.",
    category: "Coding & CS",
    matchReason: "Matches 'computer science & software systems'",
    baseScore: 76,
    keywords: ["coding", "computer science", "systems", "linux"],
  },
  {
    id: "sug-marginal-revolution",
    name: "Marginal Revolution",
    url: "https://marginalrevolution.com/feed",
    site_url: "https://marginalrevolution.com",
    type: "rss" as const,
    description: "Daily commentary on economics, AI productivity, culture, and policy.",
    category: "Economics",
    matchReason: "Broad economics, science & technology analysis",
    baseScore: 74,
    keywords: ["economics", "policy", "ai", "science"],
  },
  {
    id: "sug-our-world-in-data",
    name: "Our World in Data",
    url: "https://ourworldindata.org/atom.xml",
    site_url: "https://ourworldindata.org",
    type: "rss" as const,
    description: "Empirical research and visualizations on global living conditions and tech.",
    category: "Data & Science",
    matchReason: "Fact-checked global research & energy data",
    baseScore: 73,
    keywords: ["data", "science", "climate", "energy", "research"],
  },
  {
    id: "sug-carbon-brief",
    name: "Carbon Brief",
    url: "https://www.carbonbrief.org/feed/",
    site_url: "https://www.carbonbrief.org",
    type: "rss" as const,
    description: "UK-based clear science coverage on climate policy and clean energy.",
    category: "Climate & Energy",
    matchReason: "Rigorous UK climate & energy reporting",
    baseScore: 72,
    keywords: ["uk", "climate", "energy", "science"],
  },
  {
    id: "sug-new-scientist",
    name: "New Scientist",
    url: "https://www.newscientist.com/feed/home/",
    site_url: "https://www.newscientist.com",
    type: "rss" as const,
    description: "Weekly UK science and technology news from physics to neuroscience.",
    category: "Science",
    matchReason: "UK perspective on science & tech breakthroughs",
    baseScore: 71,
    keywords: ["uk", "science", "technology", "physics"],
  },
  {
    id: "sug-dw-europe",
    name: "DW Europe",
    url: "https://rss.dw.com/rdf/rss-en-eu",
    site_url: "https://www.dw.com",
    type: "rss" as const,
    description: "European political, economic, and societal news across the EU.",
    category: "Europe",
    matchReason: "Matches 'European & Central Europe context'",
    baseScore: 70,
    keywords: ["europe", "eu", "poland", "uk"],
  },
  {
    id: "sug-stratechery",
    name: "Stratechery",
    url: "https://stratechery.com/feed/",
    site_url: "https://stratechery.com",
    type: "rss" as const,
    description: "Strategy analysis across technology platforms, semiconductors, and AI.",
    category: "Tech Strategy",
    matchReason: "Strategic analysis of AI & tech industry shifts",
    baseScore: 68,
    keywords: ["technology", "ai", "strategy", "product"],
  },
  {
    id: "sug-worksinprogress",
    name: "Works in Progress",
    url: "https://worksinprogress.co/feed/",
    site_url: "https://worksinprogress.co",
    type: "rss" as const,
    description: "Long-form essays on technological progress, engineering, and institutions.",
    category: "Essays",
    matchReason: "Deep essays on science & engineering progress",
    baseScore: 66,
    keywords: ["science", "engineering", "history", "progress"],
  },
  {
    id: "sug-aeon",
    name: "Aeon Essays",
    url: "https://aeon.co/feed.rss",
    site_url: "https://aeon.co",
    type: "rss" as const,
    description: "Long-form journalism spanning philosophy, science, and culture.",
    category: "Essays",
    matchReason: "Reflective essays on science & society",
    baseScore: 62,
    keywords: ["philosophy", "science", "culture", "society"],
  },
  {
    id: "sug-lrb",
    name: "London Review of Books",
    url: "https://www.lrb.co.uk/feeds/rss",
    site_url: "https://www.lrb.co.uk",
    type: "rss" as const,
    description: "British literary and cultural criticism, politics, and history essays.",
    category: "UK Essays",
    matchReason: "UK long-form essays and cultural review",
    baseScore: 58,
    keywords: ["uk", "london", "culture", "history"],
  },
  {
    id: "sug-undark",
    name: "Undark Magazine",
    url: "https://undark.org/feed/",
    site_url: "https://undark.org",
    type: "rss" as const,
    description: "Independent science journalism examining truth, nuance, and ethics.",
    category: "Science",
    matchReason: "Investigative reporting at science & society intersections",
    baseScore: 54,
    keywords: ["science", "journalism", "ethics", "technology"],
  },
];

function readSettingFromDb<T>(database: Database.Database, key: string, fallback: T): T {
  if (database === db) {
    return getSetting<T>(key, fallback);
  }
  const row = database
    .prepare(`SELECT value_json FROM settings WHERE key = ?`)
    .get(key) as { value_json: string } | undefined;
  if (!row) return fallback;
  try {
    return JSON.parse(row.value_json) as T;
  } catch {
    return fallback;
  }
}

function writeSettingToDb(database: Database.Database, key: string, value: unknown): void {
  if (database === db) {
    setSetting(key, value);
    return;
  }
  database
    .prepare(
      `INSERT INTO settings (key, value_json, updated_at)
       VALUES (?, ?, datetime('now'))
       ON CONFLICT(key) DO UPDATE SET
         value_json = excluded.value_json,
         updated_at = datetime('now')`
    )
    .run(key, JSON.stringify(value));
}

/**
 * Scores and ranks all unsubscribed, non-dismissed catalogue feed suggestions
 * against My Algorithm priority tags, About Me directives, and existing subscriptions.
 */
export function computeCatalogueSuggestions(
  database: Database.Database = db
): ComputedSourceSuggestion[] {
  const existingRows = database
    .prepare(`SELECT url, name, description FROM sources`)
    .all() as { url: string; name: string; description: string | null }[];
  const existingUrls = new Set(existingRows.map((r) => r.url.trim().toLowerCase()));
  const existingNames = new Set(existingRows.map((r) => r.name.trim().toLowerCase()));
  const existingCorpus = existingRows
    .map((r) => `${r.name} ${r.description || ""}`)
    .join(" ")
    .toLowerCase();

  const dismissedRaw = readSettingFromDb<string[]>(
    database,
    DISMISSED_SUGGESTIONS_SETTING_KEY,
    []
  );
  const dismissedSet = new Set(
    Array.isArray(dismissedRaw) ? dismissedRaw.map((v) => String(v).trim().toLowerCase()) : []
  );

  const userNotes = (
    readSettingFromDb<string>(database, "userPreferencesNotes", "") || ""
  ).toLowerCase();

  const rawPrefs = readSettingFromDb<unknown>(database, "feedPreferences", null);
  const { preferences } = migratePreferencesToV2(rawPrefs);
  const nowMs = Date.now();
  const activeRules = Object.values(preferences.rules).filter(
    (r) =>
      r.kind !== "source" &&
      (!r.expiresAt || Date.parse(r.expiresAt) > nowMs)
  );
  const promotedRules = activeRules.filter((r) => r.action === "more");
  const diminishedRules = activeRules.filter((r) => r.action === "less");
  const blockedRules = activeRules.filter((r) => r.action === "block");

  return CATALOGUE_SUGGESTIONS.filter((sug) => {
    const urlNorm = sug.url.trim().toLowerCase();
    const nameNorm = sug.name.trim().toLowerCase();
    const idNorm = sug.id.trim().toLowerCase();
    return (
      !existingUrls.has(urlNorm) &&
      !existingNames.has(nameNorm) &&
      !dismissedSet.has(idNorm) &&
      !dismissedSet.has(urlNorm)
    );
  })
    .map((sug) => {
      const searchable = `${sug.name} ${sug.category} ${sug.description} ${sug.keywords.join(" ")}`.toLowerCase();
      let score = sug.baseScore;

      const matchedNotesKw = sug.keywords.filter((kw) => userNotes.includes(kw));
      if (matchedNotesKw.length > 0) {
        score = Math.min(99, score + matchedNotesKw.length * 2);
      }

      const matchedCorpusKw = sug.keywords.filter((kw) => existingCorpus.includes(kw));
      if (matchedCorpusKw.length > 0) {
        score = Math.min(99, score + Math.min(4, matchedCorpusKw.length));
      }

      const ruleMatches = (ruleLabel: string): boolean => {
        const labelLower = ruleLabel.trim().toLowerCase();
        if (!labelLower) return false;
        if (searchable.includes(labelLower)) return true;
        const tokens = labelLower.split(/[^a-z0-9]+/).filter((t) => t.length >= 2);
        return tokens.length > 0 && tokens.every((t) => searchable.includes(t));
      };

      const matchedPromotedLabels: string[] = [];
      for (const rule of promotedRules) {
        if (ruleMatches(rule.label)) {
          matchedPromotedLabels.push(rule.label);
        }
      }
      if (matchedPromotedLabels.length > 0) {
        score = Math.min(99, score + Math.min(30, matchedPromotedLabels.length * 10));
      }

      for (const rule of diminishedRules) {
        if (ruleMatches(rule.label)) {
          score = Math.max(5, score - 12);
        }
      }

      for (const rule of blockedRules) {
        if (ruleMatches(rule.label)) {
          score = Math.max(1, score - 40);
        }
      }

      const matchReason =
        matchedPromotedLabels.length > 0
          ? `Matches your priority tags: ${matchedPromotedLabels.slice(0, 3).join(", ")}`
          : sug.matchReason;

      return {
        id: sug.id,
        name: sug.name,
        url: sug.url,
        site_url: sug.site_url,
        type: sug.type,
        description: sug.description,
        category: sug.category,
        matchReason,
        suitabilityScore: score,
        keywords: sug.keywords,
      };
    })
    .sort((a, b) => b.suitabilityScore - a.suitabilityScore);
}

/**
 * Records a suggested source ID or URL as dismissed so it is excluded from future suggestions.
 */
export function dismissSuggestedSource(
  idOrUrl: string,
  database: Database.Database = db
): string[] {
  const normalized = idOrUrl.trim().toLowerCase();
  if (!normalized) return [];
  const existing = readSettingFromDb<string[]>(
    database,
    DISMISSED_SUGGESTIONS_SETTING_KEY,
    []
  );
  const next = Array.from(
    new Set([
      ...(Array.isArray(existing) ? existing.map((v) => String(v).trim().toLowerCase()) : []),
      normalized,
    ])
  );
  writeSettingToDb(database, DISMISSED_SUGGESTIONS_SETTING_KEY, next);
  return next;
}
