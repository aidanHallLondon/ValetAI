import { describe, it, expect } from "vitest";
import {
  extractArticleNarrative,
  stripHeadlineRepetition,
  formatArticleParagraphs,
} from "../src/ui/utils/articleNarrative";

describe("Article Narrative Extraction & Deduplication", () => {
  it("eliminates headline repetition when title and summary duplicate content (Formula 1 case)", () => {
    const item = {
      raw_text:
        "Formula 1 to finish season in Middle East\n\nThe 2026 Formula 1 season will conclude with the Qatar and Abu Dhabi grands prix as planned, with Italy's Imola circuit stood down as back-up for the races.",
      analysis: {
        title:
          "Formula 1 to finish season in Middle East The 2026 Formula 1 season will conclude with the Qatar and Abu Dhabi grands prix as planned, with Italy's Imola circuit stood down as back-up for the races.",
        summary:
          "Formula 1 to finish season in Middle East The 2026 Formula 1 season will conclude with the Qatar and Abu Dhabi grands prix as planned, with Italy's Imola circuit stood down as back-up for the races.",
      },
      source_name: "BBC News",
      id: 342,
    };

    const narrative = extractArticleNarrative(item);

    expect(narrative.headline).toBe("Formula 1 to finish season in Middle East");
    expect(narrative.opening).toBe(
      "The 2026 Formula 1 season will conclude with the Qatar and Abu Dhabi grands prix as planned, with Italy's Imola circuit stood down as back-up for the races."
    );
    // Ensure headline is not repeated anywhere in opening
    expect(narrative.opening.startsWith("Formula 1 to finish season in Middle East")).toBe(false);
  });

  it("handles clean non-repeating title and summary without modification", () => {
    const item = {
      raw_text:
        "Autonomous Compiler Agents Accelerate LLVM Optimization\n\nA breakthrough framework integrates local neural reasoning directly into LLVM compiler pipelines.",
      analysis: {
        title: "Autonomous Compiler Agents Accelerate LLVM Optimization",
        summary:
          "A breakthrough framework integrates local neural reasoning directly into LLVM compiler pipelines.",
      },
      source_name: "ArXiv Systems",
      id: 101,
    };

    const narrative = extractArticleNarrative(item);

    expect(narrative.headline).toBe(
      "Autonomous Compiler Agents Accelerate LLVM Optimization"
    );
    expect(narrative.opening).toBe(
      "A breakthrough framework integrates local neural reasoning directly into LLVM compiler pipelines."
    );
  });

  it("strips headline when summary starts with the headline followed by narrative", () => {
    const summary =
      "Krakow shooting suspect has died in hospital, police say Six people were killed in the shooting, and three bodies were found.";
    const headline = "Krakow shooting suspect has died in hospital, police say";

    const cleaned = stripHeadlineRepetition(summary, headline);
    expect(cleaned).toBe(
      "Six people were killed in the shooting, and three bodies were found."
    );
  });

  it("omits opening when text is a single sentence without further content", () => {
    const item = {
      raw_text: "Market opens higher as tech stocks rally.",
      analysis: {
        title: "Market opens higher as tech stocks rally.",
        summary: "Market opens higher as tech stocks rally.",
      },
      source_name: "Reuters",
      id: 55,
    };

    const narrative = extractArticleNarrative(item);

    expect(narrative.headline).toBe("Market opens higher as tech stocks rally.");
    expect(narrative.opening).toBe("");
  });

  it("preserves paragraphs (double newlines) when stripping headline repetition", () => {
    const headline = "Federal Reserve Holds Interest Rates Steady";
    const body =
      "Federal Reserve Holds Interest Rates Steady: Officials cited balanced economic risks.\n\nThe benchmark rate remains between 5.25% and 5.50% after today's unanimous decision.\n\nPolicymakers emphasized that upcoming decisions will depend strictly on incoming data.";

    const cleaned = stripHeadlineRepetition(body, headline);
    expect(cleaned).toContain("Officials cited balanced economic risks.\n\nThe benchmark rate remains");
    expect(cleaned).toContain("unanimous decision.\n\nPolicymakers emphasized");
  });

  it("formats article paragraphs properly across double newlines and single newlines", () => {
    const doubleNewlineText = "First paragraph content.\n\nSecond paragraph content.\n\nThird paragraph content.";
    const p1 = formatArticleParagraphs(doubleNewlineText);
    expect(p1).toEqual([
      "First paragraph content.",
      "Second paragraph content.",
      "Third paragraph content.",
    ]);

    const singleNewlineText = "Line one.\nLine two.\nLine three.";
    const p2 = formatArticleParagraphs(singleNewlineText);
    expect(p2).toEqual(["Line one.", "Line two.", "Line three."]);
  });

  it("chunks unformatted monolithic text (>350 chars with 0 newlines) into readable paragraphs", () => {
    const monolith =
      "Scientists at CERN announced a major physics discovery today. The findings suggest the existence of a new subatomic particle with unexpected spin properties. Researchers spent three years analyzing data from the Large Hadron Collider to confirm the statistical significance. The discovery could challenge current assumptions in the Standard Model. International teams are now preparing independent verification runs scheduled for next spring. Further papers will be published in leading physical review journals next month.";

    const chunks = formatArticleParagraphs(monolith);
    expect(chunks.length).toBeGreaterThanOrEqual(2);
    for (const chunk of chunks) {
      expect(chunk.length).toBeGreaterThan(50);
      expect(chunk.length).toBeLessThan(400);
    }
    // Verify all original content is preserved across the chunks
    const reconstructed = chunks.join(" ");
    expect(reconstructed).toContain("Scientists at CERN");
    expect(reconstructed).toContain("Further papers will be published");
  });

  it("decodes residual HTML entities in headlines, summaries, and paragraphs", () => {
    const item = {
      raw_text:
        "&ldquo;What&rsquo;s Next?&rdquo;\n\nClaude&rsquo;s &ldquo;harness-less&rdquo; environment test.",
      analysis: {
        title: "&ldquo;What&rsquo;s Next?&rdquo;",
        summary: "Claude&rsquo;s &ldquo;harness-less&rdquo; summary.",
      },
      source_name: "Hacker News",
      id: 777,
    };

    const narrative = extractArticleNarrative(item);
    expect(narrative.headline).toBe("“What’s Next?”");
    expect(narrative.opening).toBe("Claude’s “harness-less” summary.");

    const paragraphs = formatArticleParagraphs(item.raw_text);
    expect(paragraphs).toEqual([
      "“What’s Next?”",
      "Claude’s “harness-less” environment test.",
    ]);
  });
});

