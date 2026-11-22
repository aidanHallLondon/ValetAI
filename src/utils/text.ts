/**
 * Converts HTML entities into standard text characters.
 */
export function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'")
    .replace(/&#8217;/g, "'")
    .replace(/&#8216;/g, "'")
    .replace(/&#8220;/g, '"')
    .replace(/&#8221;/g, '"')
    .replace(/&hellip;/g, "...")
    .replace(/&ndash;/g, "-")
    .replace(/&mdash;/g, "--")
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(parseInt(dec, 10)))
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
}

/**
 * Removes HTML tags and extracts clean text for processing.
 */
export function stripHtmlAndEntities(raw: string, preserveParagraphs: boolean = true): string {
  if (!raw) return "";
  let text = raw;
  // Unwrap nested/double-encoded XML/HTML entities
  for (let i = 0; i < 3; i++) {
    text = decodeHtmlEntities(text);
  }
  // Strip scripts, styles, CDATA markers, and HTML comments
  text = text
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, " ")
    .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/<br\s*[\/]?>/gi, "\n")
    .replace(/<\/(p|div|h[1-6]|li|article|section|blockquote|header|footer)>/gi, "\n\n")
    .replace(/<(p|h[1-6]|li|blockquote)[^>]*>/gi, "\n\n")
    .replace(/<[^>]+>/g, " ");
  // Decode entities one final time in case CDATA had them
  text = decodeHtmlEntities(text);

  if (preserveParagraphs) {
    return text
      .replace(/\r\n/g, "\n")
      .replace(/\r/g, "\n")
      .replace(/[ \t]+/g, " ")
      .replace(/[ \t]*\n[ \t]*/g, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  }

  // Collapse whitespace
  return text.replace(/\s+/g, " ").trim();
}
