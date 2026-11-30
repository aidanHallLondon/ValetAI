import { describe, it, expect, vi } from "vitest";
import { cosineSimilarity } from "../src/agent/story_clusterer";
import {
  normalizeCanonicalUrl,
  computeContentHash,
  stripHtmlAndEntities,
  decodeHtmlEntities,
  fetchArticleFullText,
} from "../src/gatherer";

describe("Vector & Cosine Similarity", () => {
  it("calculates exact similarity for identical vectors", () => {
    const vecA = [1, 2, 3];
    const vecB = [1, 2, 3];
    expect(cosineSimilarity(vecA, vecB)).toBeCloseTo(1.0, 5);
  });

  it("calculates zero similarity for orthogonal vectors", () => {
    const vecA = [1, 0];
    const vecB = [0, 1];
    expect(cosineSimilarity(vecA, vecB)).toBeCloseTo(0.0, 5);
  });

  it("calculates -1.0 for diametrically opposite vectors", () => {
    const vecA = [1, 0];
    const vecB = [-1, 0];
    expect(cosineSimilarity(vecA, vecB)).toBeCloseTo(-1.0, 5);
  });

  it("handles zero vectors without dividing by zero", () => {
    const vecA = [0, 0, 0];
    const vecB = [1, 2, 3];
    expect(cosineSimilarity(vecA, vecB)).toBe(0);
  });

  it("works with Float32Array instances", () => {
    const vecA = new Float32Array([0.5, 0.5]);
    const vecB = new Float32Array([0.5, 0.5]);
    expect(cosineSimilarity(vecA, vecB)).toBeCloseTo(1.0, 5);
  });
});

describe("URL Canonicalization", () => {
  it("removes tracking query parameters like utm_source and fbclid", () => {
    const raw = "https://example.com/article?utm_source=twitter&utm_medium=feed&fbclid=12345&id=99";
    const canonical = normalizeCanonicalUrl(raw);
    expect(canonical).toContain("id=99");
    expect(canonical).not.toContain("utm_source");
    expect(canonical).not.toContain("utm_medium");
    expect(canonical).not.toContain("fbclid");
  });

  it("normalizes trailing slashes on paths", () => {
    const urlA = "https://example.com/tech/news/";
    const urlB = "https://example.com/tech/news";
    expect(normalizeCanonicalUrl(urlA)).toBe(normalizeCanonicalUrl(urlB));
  });

  it("lowercases hostnames while preserving case in path/query", () => {
    const raw = "https://EXAMPLE.COM/Path/To/Doc?Key=Value";
    const canonical = normalizeCanonicalUrl(raw);
    expect(canonical).toContain("https://example.com");
    expect(canonical).toContain("Path/To/Doc");
  });

  it("strips hash fragments", () => {
    const raw = "https://example.com/news#section-2";
    expect(normalizeCanonicalUrl(raw)).toBe("https://example.com/news");
  });
});

describe("Content Hashing & HTML Normalization", () => {
  it("produces deterministic SHA-256 hashes", () => {
    const hash1 = computeContentHash("Hello world text", "Article Title");
    const hash2 = computeContentHash("Hello world text", "Article Title");
    expect(hash1).toBe(hash2);
    expect(hash1).toHaveLength(64);
  });

  it("normalizes outer whitespace and case before hashing", () => {
    const hash1 = computeContentHash("  hello world  ", "Title");
    const hash2 = computeContentHash("hello world", "TITLE");
    expect(hash1).toBe(hash2);
  });

  it("decodes HTML entities properly", () => {
    const encoded = "Valet &amp; AI &apos;Assistant&apos; &quot;Ready&quot; &hellip;";
    const decoded = decodeHtmlEntities(encoded);
    expect(decoded).toBe("Valet & AI 'Assistant' \"Ready\" ...");
  });

  it("decodes typographic named entities, accents, double-encoded text, and Unicode code points", () => {
    expect(
      decodeHtmlEntities(
        "Claude&rsquo;s &ldquo;harness-less&rdquo; &lsquo;test&rsquo; &mdash; 10&ndash;20 &pound;5 &euro;9 &eacute;clair"
      )
    ).toBe("Claude’s “harness-less” ‘test’ — 10–20 £5 €9 éclair");

    expect(decodeHtmlEntities("A&amp;rsquo;s &amp;ldquo;quote&amp;rdquo;")).toBe(
      "A’s “quote”"
    );
    expect(decodeHtmlEntities("Rocket &#x1F680; &amp; &#128640;")).toBe(
      "Rocket 🚀 & 🚀"
    );
  });

  it("strips HTML tags and script elements", () => {
    const html = "<div><p>Article paragraph text.</p><script>alert(1)</script><span>More text.</span></div>";
    const stripped = stripHtmlAndEntities(html);
    expect(stripped).toContain("Article paragraph text.");
    expect(stripped).toContain("More text.");
    expect(stripped).not.toContain("<p>");
    expect(stripped).not.toContain("alert(1)");
  });

  it("preserves paragraphs across HTML block tags by default", () => {
    const html = `
      <article>
        <h1>Article Headline</h1>
        <p>First paragraph introducing the event in detail.</p>
        <p>Second paragraph explaining background context and implications.</p>
        <blockquote>Quote from an expert in the field.</blockquote>
        <ul>
          <li>Point one regarding market movement</li>
          <li>Point two regarding policy changes</li>
        </ul>
      </article>
    `;
    const stripped = stripHtmlAndEntities(html);
    expect(stripped).toContain("Article Headline\n\nFirst paragraph introducing the event in detail.");
    expect(stripped).toContain("detail.\n\nSecond paragraph");
    expect(stripped).toContain("implications.\n\nQuote from an expert");
    expect(stripped).toContain("field.\n\nPoint one");
    expect(stripped).toContain("movement\n\nPoint two");
  });

  it("collapses all whitespace when preserveParagraphs is false", () => {
    const html = "<p>First paragraph.</p><p>Second paragraph.</p>";
    const stripped = stripHtmlAndEntities(html, false);
    expect(stripped).toBe("First paragraph. Second paragraph.");
  });

  it("preserves plain inequality expressions and rejects NUL entity code points", () => {
    expect(stripHtmlAndEntities("Growth &lt; 5% and &gt; 2%", false)).toBe(
      "Growth < 5% and > 2%"
    );
    expect(decodeHtmlEntities("Null&#0;Byte&#x0;Here")).toBe(
      "Null&#0;Byte&#x0;Here"
    );
  });
});

describe("Full Article Body Extraction", () => {
  it("returns null for non-http URLs", async () => {
    const result = await fetchArticleFullText("ftp://example.com/file");
    expect(result).toBeNull();
  });

  it("extracts and joins clean paragraphs from an article container", async () => {
    const originalFetch = globalThis.fetch;
    try {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: true,
        headers: new Headers({ "content-type": "text/html; charset=utf-8" }),
        text: async () => `
          <html>
            <body>
              <nav><p>Navigation link text here</p></nav>
              <article>
                <p>First substantial paragraph explaining the breaking news event in detail.</p>
                <p>Second paragraph providing crucial historical context and ongoing developments.</p>
                <p>Third paragraph with statements from company officials and industry experts.</p>
                <p>Fourth paragraph discussing future outlook and market implications.</p>
              </article>
              <footer><p>Copyright 2026</p></footer>
            </body>
          </html>
        `,
      } as any);

      const text = await fetchArticleFullText("https://example.com/news/123");
      expect(text).not.toBeNull();
      expect(text).toContain("First substantial paragraph");
      expect(text).toContain("Second paragraph");
      expect(text).toContain("Third paragraph");
      expect(text).toContain("Fourth paragraph");
      expect(text).not.toContain("Navigation link");
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("returns null when extracted content is under 250 characters", async () => {
    const originalFetch = globalThis.fetch;
    try {
      globalThis.fetch = vi.fn().mockResolvedValue({
        ok: true,
        headers: new Headers({ "content-type": "text/html; charset=utf-8" }),
        text: async () => `<article><p>Short teaser paragraph.</p></article>`,
      } as any);

      const text = await fetchArticleFullText("https://example.com/news/teaser");
      expect(text).toBeNull();
    } finally {
      globalThis.fetch = originalFetch;
    }
  });

  it("gracefully returns null if HTTP fetch throws an error", async () => {
    const originalFetch = globalThis.fetch;
    try {
      globalThis.fetch = vi.fn().mockRejectedValue(new Error("Connection refused"));
      const text = await fetchArticleFullText("https://example.com/error");
      expect(text).toBeNull();
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
