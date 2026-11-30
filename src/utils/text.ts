const NAMED_HTML_ENTITIES: Record<string, string> = {
  // Core XML / HTML
  quot: '"',
  apos: "'",
  amp: "&",
  lt: "<",
  gt: ">",
  // Typographic quotes & punctuation
  lsquo: "‘",
  rsquo: "’",
  ldquo: "“",
  rdquo: "”",
  sbquo: "‚",
  bdquo: "„",
  laquo: "«",
  raquo: "»",
  lsaquo: "‹",
  rsaquo: "›",
  prime: "′",
  Prime: "″",
  hellip: "...",
  ndash: "–",
  mdash: "—",
  bull: "•",
  middot: "·",
  iexcl: "¡",
  iquest: "¿",
  // Spaces & zero-width
  nbsp: " ",
  thinsp: " ",
  ensp: " ",
  emsp: " ",
  shy: "",
  zwj: "",
  zwnj: "",
  // Symbols & currency
  copy: "©",
  reg: "®",
  trade: "™",
  pound: "£",
  euro: "€",
  yen: "¥",
  cent: "¢",
  deg: "°",
  plusmn: "±",
  times: "×",
  divide: "÷",
  frac12: "½",
  frac14: "¼",
  frac34: "¾",
  sect: "§",
  para: "¶",
  rarr: "→",
  larr: "←",
  uarr: "↑",
  darr: "↓",
  // Common Latin accented entities
  aacute: "á",
  Aacute: "Á",
  agrave: "à",
  Agrave: "À",
  acirc: "â",
  Acirc: "Â",
  auml: "ä",
  Auml: "Ä",
  atilde: "ã",
  Atilde: "Ã",
  aring: "å",
  Aring: "Å",
  aelig: "æ",
  AElig: "Æ",
  ccedil: "ç",
  Ccedil: "Ç",
  eacute: "é",
  Eacute: "É",
  egrave: "è",
  Egrave: "È",
  ecirc: "ê",
  Ecirc: "Ê",
  euml: "ë",
  Euml: "Ë",
  iacute: "í",
  Iacute: "Í",
  igrave: "ì",
  Igrave: "Ì",
  icirc: "î",
  Icirc: "Î",
  iuml: "ï",
  Iuml: "Ï",
  ntilde: "ñ",
  Ntilde: "Ñ",
  oacute: "ó",
  Oacute: "Ó",
  ograve: "ò",
  Ograve: "Ò",
  ocirc: "ô",
  Ocirc: "Ô",
  ouml: "ö",
  Ouml: "Ö",
  otilde: "õ",
  Otilde: "Õ",
  oslash: "ø",
  Oslash: "Ø",
  oelig: "œ",
  OElig: "Œ",
  uacute: "ú",
  Uacute: "Ú",
  ugrave: "ù",
  Ugrave: "Ù",
  ucirc: "û",
  Ucirc: "Û",
  uuml: "ü",
  Uuml: "Ü",
  yacute: "ý",
  Yacute: "Ý",
  yuml: "ÿ",
  Yuml: "Ÿ",
  szlig: "ß",
};

const ENTITY_PATTERN = /&(#x[0-9a-f]+|#\d+|[a-zA-Z][a-zA-Z0-9]+);/gi;

/**
 * Converts HTML entities into standard text characters.
 */
export function decodeHtmlEntities(str: string): string {
  if (!str || !str.includes("&")) return str;

  let current = str;
  for (let pass = 0; pass < 3; pass++) {
    const next = current.replace(ENTITY_PATTERN, (fullMatch, token: string) => {
      if (token.startsWith("#x") || token.startsWith("#X")) {
        const cp = parseInt(token.slice(2), 16);
        if (Number.isInteger(cp) && cp > 0 && cp <= 0x10ffff && !(cp >= 0xd800 && cp <= 0xdfff)) {
          return String.fromCodePoint(cp);
        }
        return fullMatch;
      }
      if (token.startsWith("#")) {
        const cp = parseInt(token.slice(1), 10);
        if (Number.isInteger(cp) && cp > 0 && cp <= 0x10ffff && !(cp >= 0xd800 && cp <= 0xdfff)) {
          return String.fromCodePoint(cp);
        }
        return fullMatch;
      }
      const exact = NAMED_HTML_ENTITIES[token];
      if (exact !== undefined) return exact;
      const lower = NAMED_HTML_ENTITIES[token.toLowerCase()];
      if (lower !== undefined) return lower;
      return fullMatch;
    });

    if (next === current) break;
    current = next;
  }

  return current;
}

/**
 * Removes HTML tags and extracts clean text for processing.
 */
export function stripHtmlAndEntities(raw: string, preserveParagraphs: boolean = true): string {
  if (!raw) return "";
  const stripHtmlTags = (input: string): string =>
    input
      .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, " ")
      .replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, " ")
      .replace(/<!--[\s\S]*?-->/g, " ")
      .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
      .replace(/<br\s*[\/]?>/gi, "\n")
      .replace(/<\/(p|div|h[1-6]|li|article|section|blockquote|header|footer)>/gi, "\n\n")
      .replace(/<(p|h[1-6]|li|blockquote)[^>]*>/gi, "\n\n")
      .replace(/<\/?[a-z][a-z0-9:-]*(?:\s[^<>]*)?>/gi, " ");

  let text = raw;
  // Strip real HTML tags first if raw does not already look purely entity-escaped
  text = stripHtmlTags(text);
  // Decode nested/double-encoded HTML entities
  for (let i = 0; i < 3; i++) {
    const next = decodeHtmlEntities(text);
    if (next === text) break;
    text = next;
  }
  // Re-strip only well-formed HTML tags revealed by entity unescaping (leaves plain "a < 5 and > 2" intact)
  text = stripHtmlTags(text);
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
