const ZERO_WIDTH = /[\u200B-\u200D\uFEFF\u2060]/g;
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

export function normalizeText(input: string): string {
  return input
    .normalize("NFC")
    .replace(/\r\n?/g, "\n")
    .replace(ZERO_WIDTH, "")
    .replace(CONTROL_CHARS, "")
    .replace(/\t/g, "  ")
    .split("\n")
    .map((line) => line.replace(/[ \u00A0]+/g, " ").trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function normalizeTag(tag: string): string {
  return tag
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9+#.-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}

export function normalizeTags(tags: readonly string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const tag of tags) {
    const normalized = normalizeTag(tag);
    if (normalized && !seen.has(normalized)) {
      seen.add(normalized);
      result.push(normalized);
    }
    if (result.length >= 20) break;
  }
  return result;
}

export function titleFromContent(content: string): string {
  const firstLine =
    content
      .split("\n")
      .map((line) => line.replace(/^#{1,6}\s*/, "").replace(/^[-*]\s+/, "").trim())
      .find((line) => line.length > 0) ?? "Memória sem título";
  const sentence = firstLine.split(/(?<=[.!?])\s+/)[0] ?? firstLine;
  return truncate(sentence, 80);
}

export function truncate(value: string, maxLength: number): string {
  const chars = Array.from(value);
  if (chars.length <= maxLength) return value;
  if (maxLength <= 1) return chars.slice(0, maxLength).join("");
  return `${chars.slice(0, maxLength - 1).join("")}…`;
}

/**
 * Heuristic estimate used for context budgeting. It is deliberately labelled as
 * an estimate in API responses; it is not a model-specific tokenizer.
 */
export function estimateTokens(text: string): number {
  const chars = Array.from(text).length;
  if (chars === 0) return 0;
  return Math.max(1, Math.ceil(chars / 4));
}

const STOPWORDS = new Set([
  "a",
  "o",
  "as",
  "os",
  "de",
  "da",
  "do",
  "das",
  "dos",
  "e",
  "em",
  "no",
  "na",
  "nos",
  "nas",
  "um",
  "uma",
  "para",
  "por",
  "com",
  "que",
  "se",
  "ao",
  "aos",
  "the",
  "an",
  "and",
  "or",
  "of",
  "to",
  "in",
  "on",
  "for",
  "with",
  "is",
  "are",
  "was",
  "were",
  "be",
  "this",
  "that",
]);

export function words(text: string): string[] {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .split(/[^a-z0-9_+#.-]+/)
    .filter((word) => word.length > 1 && !STOPWORDS.has(word));
}

function trigrams(text: string): Set<string> {
  const normalized = ` ${words(text).join(" ")} `;
  const set = new Set<string>();
  for (let index = 0; index <= normalized.length - 3; index += 1) {
    set.add(normalized.slice(index, index + 3));
  }
  return set;
}

export function trigramSimilarity(a: string, b: string): number {
  if (a === b) return 1;
  const left = trigrams(a);
  const right = trigrams(b);
  if (left.size === 0 || right.size === 0) return 0;
  let intersection = 0;
  for (const gram of left) {
    if (right.has(gram)) intersection += 1;
  }
  return (2 * intersection) / (left.size + right.size);
}

export function jaccardSimilarity(a: string, b: string): number {
  if (a === b) return 1;
  const left = new Set(words(a));
  const right = new Set(words(b));
  if (left.size === 0 || right.size === 0) return 0;
  let intersection = 0;
  for (const word of left) {
    if (right.has(word)) intersection += 1;
  }
  return intersection / (left.size + right.size - intersection);
}

export function textSimilarity(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a.trim().toLowerCase() === b.trim().toLowerCase()) return 1;
  return 0.55 * trigramSimilarity(a, b) + 0.45 * jaccardSimilarity(a, b);
}

export function cosineSimilarity(a: readonly number[], b: readonly number[]): number {
  if (a.length !== b.length || a.length === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let index = 0; index < a.length; index += 1) {
    const av = a[index] ?? 0;
    const bv = b[index] ?? 0;
    dot += av * bv;
    normA += av * av;
    normB += bv * bv;
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

export function summarizeText(content: string, maxLength = 280): string {
  const normalized = content.replace(/\s+/g, " ").trim();
  return truncate(normalized, maxLength);
}

export interface SafetyScan {
  flags: string[];
  matches: string[];
}

const INJECTION_PATTERNS: Array<{ flag: string; pattern: RegExp }> = [
  {
    flag: "possible_prompt_injection",
    pattern:
      /\b(ignore|disregard|esque[cç]a|ignore)\s+(all\s+)?(previous|prior|above|anteriores|acima)\s+(instructions?|instru[cç][oõ]es)\b/i,
  },
  {
    flag: "possible_prompt_injection",
    pattern:
      /\b(system prompt|prompt do sistema|mensagem do sistema|developer message|revele suas instru[cç][oõ]es)\b/i,
  },
  {
    flag: "possible_prompt_injection",
    pattern: /\b(you are now|agora voc[eê] [eé]|act as the system|finja ser o sistema)\b/i,
  },
  {
    flag: "credential_material",
    pattern:
      /\b(sk-[a-z0-9_-]{16,}|ghp_[a-z0-9]{20,}|AKIA[0-9A-Z]{16}|-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----)\b/,
  },
];

export function scanForSafetyIssues(content: string): SafetyScan {
  const flags = new Set<string>();
  const matches: string[] = [];
  for (const { flag, pattern } of INJECTION_PATTERNS) {
    if (pattern.test(content)) {
      flags.add(flag);
      matches.push(flag);
    }
  }
  return { flags: [...flags], matches };
}

export function safeJsonParse<T>(value: string): T | null {
  try {
    return JSON.parse(value) as T;
  } catch {
    return null;
  }
}
