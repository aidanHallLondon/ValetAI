import type { LoadedModelMetadata } from "../../db/schema";

const KNOWN_FAMILIES: Array<{ pattern: RegExp; label: string }> = [
  { pattern: /\bqwen\b|qwen\d/i, label: "Qwen" },
  { pattern: /\bgemma\b|gemma\d/i, label: "Gemma" },
  { pattern: /\bdeepseek\b/i, label: "DeepSeek" },
  { pattern: /\bllama\b|llama\d/i, label: "Llama" },
  { pattern: /\bmixtral\b/i, label: "Mixtral" },
  { pattern: /\bmistral\b/i, label: "Mistral" },
  { pattern: /\bphi\b|phi-?\d/i, label: "Phi" },
  { pattern: /\bcydonia\b/i, label: "Cydonia" },
  { pattern: /\bbge\b/i, label: "BGE" },
  { pattern: /\bnomic\b/i, label: "Nomic" },
  { pattern: /\bgranite\b/i, label: "Granite" },
  { pattern: /\bcommand\b/i, label: "Command" },
  { pattern: /\bclaude\b/i, label: "Claude" },
  { pattern: /\bgpt\b/i, label: "GPT" },
  { pattern: /\bgemini\b/i, label: "Gemini" },
];

const UNCENSORED_PATTERN =
  /(?:^|[-_/\s])(abliterat(?:ed|ion)|obliterat(?:ed|ion)|uncensored|unfiltered)(?:$|[-_/\s])/i;

const VARIANT_KEYWORDS: Array<{ pattern: RegExp; label: string }> = [
  { pattern: /(?:^|[-_/\s])abliterat(?:ed|ion)(?:$|[-_/\s])/i, label: "Abliterated" },
  { pattern: /(?:^|[-_/\s])obliterat(?:ed|ion)(?:$|[-_/\s])/i, label: "Obliterated" },
  { pattern: /(?:^|[-_/\s])uncensored(?:$|[-_/\s])/i, label: "Uncensored" },
  { pattern: /(?:^|[-_/\s])unfiltered(?:$|[-_/\s])/i, label: "Unfiltered" },
  { pattern: /\bdecision\b/i, label: "Decision" },
  { pattern: /\bdistill\b/i, label: "Distill" },
  { pattern: /\bcoder\b/i, label: "Coder" },
  { pattern: /\breasoning\b|\bthinking\b/i, label: "Reasoning" },
  { pattern: /(?:^|[-_/])(mtp|draft|drafter)(?:$|[-_/])/i, label: "Drafter" },
  { pattern: /\bvision\b|\bvl\b/i, label: "Vision" },
  { pattern: /\br1\b/i, label: "R1" },
  { pattern: /\bv1\.5\b/i, label: "v1.5" },
  { pattern: /\bm3\b/i, label: "M3" },
];

function extractFamily(m: LoadedModelMetadata): string {
  const text = `${m.displayName || ""} ${m.id}`;
  for (const fam of KNOWN_FAMILIES) {
    if (fam.pattern.test(text)) return fam.label;
  }
  const raw = (m.displayName || m.id).split("/").pop() || m.id;
  const firstWord = raw.split(/[\s_-]+/).find((w) => w.length > 1) || raw;
  return firstWord.charAt(0).toUpperCase() + firstWord.slice(1);
}

function extractVersion(m: LoadedModelMetadata, family: string): string {
  const text = `${m.displayName || ""} ${m.id}`;
  const famRegex = new RegExp(`${family}[-_\\s]?(\\d+(?:\\.\\d+)?)`, "i");
  const match = text.match(famRegex);
  if (match) return `${family}${match[1]}`;
  return "";
}

function extractSize(m: LoadedModelMetadata): string {
  const text = `${m.paramsString || ""} ${m.displayName || ""} ${m.id}`;
  const match = text.match(/(\d+(?:\.\d+)?)\s*([bm])\b/i);
  if (match) return `${match[1]}${match[2].toUpperCase()}`;
  return "";
}

function isUncensoredModel(m: LoadedModelMetadata): boolean {
  const text = `${m.displayName || ""} ${m.id}`;
  return UNCENSORED_PATTERN.test(text);
}

function withUncensoredBadge(name: string, m: LoadedModelMetadata): string {
  return isUncensoredModel(m) ? `☠️ ${name}` : name;
}

function extractVariants(m: LoadedModelMetadata): string[] {
  const text = `${m.displayName || ""} ${m.id}`;
  const found: string[] = [];
  for (const v of VARIANT_KEYWORDS) {
    if (v.pattern.test(text)) found.push(v.label);
  }
  return found;
}

/**
 * Generates concise, differentiated display names for models that do not have
 * an explicit user-defined label.
 */
export function computeSmartModelNames(
  models: LoadedModelMetadata[],
  userLabels?: Record<string, string>
): Map<string, { name: string; isAutoNamed: boolean }> {
  const out = new Map<string, { name: string; isAutoNamed: boolean }>();
  const keyFor = (m: LoadedModelMetadata) => (m.serverUrl ? `${m.serverUrl}::${m.id}` : m.id);

  // Group models without user labels by family
  const byFamily = new Map<string, LoadedModelMetadata[]>();
  for (const m of models) {
    const custom = userLabels?.[m.id];
    if (custom && custom.trim()) {
      out.set(keyFor(m), { name: custom.trim(), isAutoNamed: false });
      continue;
    }
    const fam = extractFamily(m);
    const list = byFamily.get(fam) ?? [];
    list.push(m);
    byFamily.set(fam, list);
  }

  for (const [family, group] of byFamily.entries()) {
    if (group.length === 1) {
      const only = group[0];
      const variants = extractVariants(only);
      const isDrafter = variants.includes("Drafter");
      const baseName = isDrafter ? `${family} Drafter` : family;
      out.set(keyFor(only), {
        name: withUncensoredBadge(baseName, only),
        isAutoNamed: true,
      });
      continue;
    }

    // Multiple models in same family: include only features that differentiate them
    const versions = group.map((m) => extractVersion(m, family));
    const sizes = group.map((m) => extractSize(m));
    const variantsList = group.map((m) => extractVariants(m));

    const distinctVersions = new Set(versions.filter(Boolean)).size > 1;
    const distinctSizes = new Set(sizes.filter(Boolean)).size > 1;

    const draftNames = group.map((m, idx) => {
      const parts: string[] = [];
      parts.push(distinctVersions && versions[idx] ? versions[idx] : family);
      if (distinctSizes && sizes[idx]) parts.push(sizes[idx]);
      for (const v of variantsList[idx]) {
        if (!parts.some((p) => p.toLowerCase() === v.toLowerCase())) {
          parts.push(v);
        }
      }
      if (parts.length === 1 && sizes[idx]) parts.push(sizes[idx]);
      return parts.join(" ");
    });

    // Disambiguate any remaining collisions using quantization or server name
    const counts = new Map<string, number>();
    for (const name of draftNames) counts.set(name, (counts.get(name) || 0) + 1);

    group.forEach((m, idx) => {
      let finalName = draftNames[idx];
      if ((counts.get(finalName) || 0) > 1) {
        if (m.quantization) finalName = `${finalName} (${m.quantization})`;
        else if (m.serverName) finalName = `${finalName} · ${m.serverName}`;
      }
      out.set(keyFor(m), { name: withUncensoredBadge(finalName, m), isAutoNamed: true });
    });
  }

  return out;
}
