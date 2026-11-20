/**
 * Article Narrative Extraction & Deduplication Utility.
 *
 * Decomposes incoming raw content and agent analysis into a continuous,
 * non-repeating editorial piece composed of a punchy headline opening
 * and continuation summary copy.
 */

export interface ArticleNarrative {
  /** Clean headline opening */
  headline: string;
  /** Continuous opening summary copy without repeating headline words */
  opening: string;
}

/**
 * Normalizes text for comparison by collapsing whitespace and stripping punctuation.
 */
function normalizeForComparison(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Strips the headline or its leading words from the start of the summary text.
 */
export function stripHeadlineRepetition(summary: string, headline: string): string {
  if (!summary || !headline) return (summary || "").trim();

  let trimmedSummary = summary.trim();
  const trimmedHeadline = headline.trim();

  // 1. Exact or case-insensitive prefix match
  if (trimmedSummary.toLowerCase().startsWith(trimmedHeadline.toLowerCase())) {
    trimmedSummary = trimmedSummary.slice(trimmedHeadline.length).trim();
    return cleanLeadingPunctuation(trimmedSummary);
  }

  // 2. Normalized word-by-word prefix match
  const headlineWords = normalizeForComparison(trimmedHeadline).split(" ").filter(Boolean);
  const summaryWords = normalizeForComparison(trimmedSummary).split(" ").filter(Boolean);

  if (headlineWords.length >= 3 && summaryWords.length >= headlineWords.length) {
    let matchCount = 0;
    while (
      matchCount < headlineWords.length &&
      summaryWords[matchCount] === headlineWords[matchCount]
    ) {
      matchCount++;
    }

    // If 80%+ of the headline words match the start of the summary
    if (matchCount >= 3 && matchCount / headlineWords.length >= 0.8) {
      // Find the character index in original summary where the matched words end
      const regex = /\S+/g;
      let matchEndIndex = 0;
      let wordsSeen = 0;
      let match: RegExpExecArray | null;
      while ((match = regex.exec(trimmedSummary)) !== null) {
        wordsSeen++;
        if (wordsSeen === matchCount) {
          matchEndIndex = match.index + match[0].length;
          break;
        }
      }
      trimmedSummary = trimmedSummary.slice(matchEndIndex).trim();
      return cleanLeadingPunctuation(trimmedSummary);
    }
  }

  // 3. Fallback: Check if summary begins with the first sentence of the headline
  const firstSentenceHeadline = trimmedHeadline.split(/[.?!]/)[0]?.trim();
  if (
    firstSentenceHeadline &&
    firstSentenceHeadline.length > 15 &&
    trimmedSummary.toLowerCase().startsWith(firstSentenceHeadline.toLowerCase())
  ) {
    trimmedSummary = trimmedSummary.slice(firstSentenceHeadline.length).trim();
    return cleanLeadingPunctuation(trimmedSummary);
  }

  return trimmedSummary;
}

/**
 * Cleans leading punctuation characters that might remain after prefix stripping.
 */
function cleanLeadingPunctuation(text: string): string {
  const cleaned = text.replace(/^[\s.:\-—,;"'’”]+/, "").trim();
  if (!cleaned) return "";
  // Ensure the continuation starts with an uppercase letter
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

/**
 * Extracts a continuous, non-repeating headline and opening summary from an article item.
 *
 * Guarantees that:
 * 1. The headline is concise and distinct.
 * 2. The opening summary continues the narrative seamlessly without repeating headline words.
 * 3. Identical titles and summaries are safely split or deduplicated.
 */
export function extractArticleNarrative(item: {
  raw_text?: string | null;
  analysis?: {
    title?: string | null;
    summary?: string | null;
  } | null;
  source_name?: string | null;
  id?: number | null;
}): ArticleNarrative {
  const rawLines = (item.raw_text || "")
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  const rawFirstLine = rawLines[0] || "";
  const rawRemaining = rawLines.slice(1).join(" ").trim();

  const rawTitle = (item.analysis?.title || "").trim();
  const rawSummary = (item.analysis?.summary || "").trim();

  let headline = "";

  // Strategy A: If rawFirstLine is clean and short-to-medium (<= 150 chars)
  // and rawTitle either starts with it or is identical to summary, rawFirstLine is the true headline.
  if (
    rawFirstLine &&
    rawFirstLine.length <= 150 &&
    (!rawTitle ||
      rawTitle.toLowerCase().startsWith(rawFirstLine.toLowerCase()) ||
      rawTitle === rawSummary)
  ) {
    headline = rawFirstLine;
  } else if (rawTitle) {
    // If rawTitle is identical to rawSummary or looks like a run-on sentence (> 140 chars with period)
    if (rawTitle === rawSummary && rawFirstLine && rawFirstLine.length <= 160) {
      headline = rawFirstLine;
    } else if (rawTitle.length > 140) {
      // Split on first complete sentence if overly long
      const sentenceMatch = rawTitle.match(/^(.+?[.?!])\s+(.+)$/);
      if (sentenceMatch && sentenceMatch[1].length <= 140) {
        headline = sentenceMatch[1].trim();
      } else if (rawFirstLine && rawFirstLine.length <= 150) {
        headline = rawFirstLine;
      } else {
        headline = rawTitle;
      }
    } else {
      headline = rawTitle;
    }
  } else if (rawFirstLine) {
    headline = rawFirstLine;
  } else {
    headline = item.source_name || `Intelligence Brief #${item.id || ""}`;
  }

  // Strategy B: Determine opening summary
  let openingCandidate = "";

  if (rawSummary && rawSummary !== rawTitle) {
    openingCandidate = rawSummary;
  } else if (rawRemaining) {
    openingCandidate = rawRemaining;
  } else if (rawSummary && rawSummary === rawTitle) {
    // If rawTitle and rawSummary were identical blobs, strip headline to get opening
    openingCandidate = rawSummary;
  }

  // Strip headline repetitions from the opening candidate
  let cleanOpening = stripHeadlineRepetition(openingCandidate, headline);

  // If cleanOpening is empty or repeats the headline, attempt to fall back to rawRemaining
  if (
    (!cleanOpening || normalizeForComparison(cleanOpening) === normalizeForComparison(headline)) &&
    rawRemaining &&
    rawRemaining !== rawFirstLine
  ) {
    cleanOpening = stripHeadlineRepetition(rawRemaining, headline);
  }

  // If still identical to headline, omit the opening to prevent repetition
  if (normalizeForComparison(cleanOpening) === normalizeForComparison(headline)) {
    cleanOpening = "";
  }

  return {
    headline: headline.trim(),
    opening: cleanOpening.trim(),
  };
}

/**
 * Chunks a single long monolithic block of text into readable 2-3 sentence paragraphs.
 */
function chunkMonolithParagraph(paragraph: string): string[] {
  if (paragraph.length <= 350) return [paragraph];
  const rawSentences = paragraph.split(/(?<=[.!?])\s+(?=[A-Z0-9"“'‘])/).filter(Boolean);
  const sentences: string[] = [];
  for (let i = 0; i < rawSentences.length; i++) {
    const s = rawSentences[i].trim();
    if (!s) continue;
    // If the sentence is extremely short (like honorific Dr., Mr., or single word), merge with next
    if (s.length <= 4 && i + 1 < rawSentences.length) {
      rawSentences[i + 1] = s + " " + rawSentences[i + 1];
    } else {
      sentences.push(s);
    }
  }

  if (sentences.length <= 2) return [paragraph];

  const chunks: string[] = [];
  let currentChunk: string[] = [];
  let currentLen = 0;

  for (const sentence of sentences) {
    currentChunk.push(sentence);
    currentLen += sentence.length;
    if (currentChunk.length >= 2 && (currentLen >= 250 || currentChunk.length >= 3)) {
      chunks.push(currentChunk.join(" "));
      currentChunk = [];
      currentLen = 0;
    }
  }

  if (currentChunk.length > 0) {
    if (chunks.length > 0 && currentChunk.length === 1 && currentLen < 140) {
      chunks[chunks.length - 1] += " " + currentChunk[0];
    } else {
      chunks.push(currentChunk.join(" "));
    }
  }

  return chunks;
}

/**
 * Parses article body text into clean, readable paragraphs.
 * Preserves double-newline paragraph structures, splits single-newline blocks,
 * and chunks unformatted monoliths into readable 2-3 sentence paragraphs.
 */
export function formatArticleParagraphs(rawText: string): string[] {
  if (!rawText) return [];
  const normalized = rawText.replace(/\r\n/g, "\n").replace(/\r/g, "\n").trim();
  if (!normalized) return [];

  // 1. Initial split on double (or multiple) newlines
  let initialParagraphs = normalized
    .split(/\n\s*\n+/)
    .map((p) => p.trim())
    .filter((p) => p.length > 0);

  // 2. If only one paragraph resulted but single newlines exist, split on single newlines
  if (initialParagraphs.length <= 1 && normalized.includes("\n")) {
    initialParagraphs = normalized
      .split(/\n+/)
      .map((p) => p.trim())
      .filter((p) => p.length > 0);
  }

  // 3. For any paragraph that is an overly long monolith (> 350 chars), chunk it
  const formattedParagraphs: string[] = [];
  for (const p of initialParagraphs) {
    if (p.length > 350) {
      formattedParagraphs.push(...chunkMonolithParagraph(p));
    } else {
      formattedParagraphs.push(p);
    }
  }

  return formattedParagraphs;
}

