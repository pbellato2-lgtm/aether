import type {
  ConflictCandidate,
  DuplicateCandidate,
  ExtractedFacts,
  MemoryAnalysis,
  MemoryCategory,
} from "./types.js";
import {
  normalizeTags,
  normalizeText,
  scanForSafetyIssues,
  textSimilarity,
  titleFromContent,
  truncate,
  words,
} from "./text.js";

interface TechnologyEntry {
  canonical: string;
  aliases: string[];
}

const TECHNOLOGIES: TechnologyEntry[] = [
  { canonical: "TypeScript", aliases: ["typescript", "type script"] },
  { canonical: "JavaScript", aliases: ["javascript", "java script"] },
  { canonical: "React", aliases: ["react", "react.js", "reactjs"] },
  { canonical: "Next.js", aliases: ["next.js", "nextjs", "next js"] },
  { canonical: "Vue", aliases: ["vue", "vue.js", "vuejs"] },
  { canonical: "Angular", aliases: ["angular"] },
  { canonical: "Svelte", aliases: ["svelte", "sveltekit"] },
  { canonical: "Node.js", aliases: ["node.js", "nodejs", "node js"] },
  { canonical: "Fastify", aliases: ["fastify"] },
  { canonical: "Express", aliases: ["express", "express.js", "expressjs"] },
  { canonical: "PostgreSQL", aliases: ["postgresql", "postgres", "pgsql"] },
  { canonical: "pgvector", aliases: ["pgvector", "pg vector"] },
  { canonical: "SQLite", aliases: ["sqlite", "sqlite3"] },
  { canonical: "MySQL", aliases: ["mysql", "mariadb"] },
  { canonical: "MongoDB", aliases: ["mongodb", "mongo"] },
  { canonical: "Redis", aliases: ["redis"] },
  { canonical: "Docker", aliases: ["docker", "docker compose", "docker-compose"] },
  { canonical: "Kubernetes", aliases: ["kubernetes", "k8s"] },
  { canonical: "AWS", aliases: ["aws", "amazon web services"] },
  { canonical: "Google Cloud", aliases: ["google cloud", "gcp"] },
  { canonical: "Azure", aliases: ["azure", "microsoft azure"] },
  { canonical: "Cloudflare", aliases: ["cloudflare", "cloudflare workers"] },
  { canonical: "Vercel", aliases: ["vercel"] },
  { canonical: "Supabase", aliases: ["supabase"] },
  { canonical: "Railway", aliases: ["railway"] },
  { canonical: "Python", aliases: ["python", "python3"] },
  { canonical: "FastAPI", aliases: ["fastapi"] },
  { canonical: "Django", aliases: ["django"] },
  { canonical: "Flask", aliases: ["flask"] },
  { canonical: "Go", aliases: ["golang"] },
  { canonical: "Rust", aliases: ["rust"] },
  { canonical: "Java", aliases: ["java"] },
  { canonical: "Kotlin", aliases: ["kotlin"] },
  { canonical: "Swift", aliases: ["swift"] },
  { canonical: "PHP", aliases: ["php"] },
  { canonical: "Laravel", aliases: ["laravel"] },
  { canonical: "Ruby", aliases: ["ruby"] },
  { canonical: "Rails", aliases: ["rails", "ruby on rails"] },
  { canonical: "GraphQL", aliases: ["graphql"] },
  { canonical: "gRPC", aliases: ["grpc"] },
  { canonical: "REST", aliases: ["rest api", "api rest"] },
  { canonical: "Prisma", aliases: ["prisma"] },
  { canonical: "Drizzle ORM", aliases: ["drizzle", "drizzle orm"] },
  { canonical: "MCP", aliases: ["model context protocol", "mcp"] },
  { canonical: "Ollama", aliases: ["ollama"] },
  { canonical: "OpenAI", aliases: ["openai", "chatgpt"] },
  { canonical: "Anthropic", aliases: ["anthropic"] },
  { canonical: "Claude", aliases: ["claude", "claude code"] },
  { canonical: "Gemini", aliases: ["gemini", "google gemini"] },
  { canonical: "DeepSeek", aliases: ["deepseek"] },
  { canonical: "LangChain", aliases: ["langchain"] },
  { canonical: "Playwright", aliases: ["playwright"] },
  { canonical: "Vitest", aliases: ["vitest"] },
  { canonical: "Jest", aliases: ["jest"] },
  { canonical: "Tailwind CSS", aliases: ["tailwind", "tailwindcss", "tailwind css"] },
  { canonical: "CSS", aliases: ["css"] },
  { canonical: "HTML", aliases: ["html"] },
  { canonical: "Git", aliases: ["git"] },
  { canonical: "GitHub", aliases: ["github"] },
  { canonical: "GitHub Actions", aliases: ["github actions"] },
  { canonical: "GitLab", aliases: ["gitlab"] },
  { canonical: "Terraform", aliases: ["terraform"] },
  { canonical: "Nginx", aliases: ["nginx"] },
  { canonical: "Caddy", aliases: ["caddy"] },
  { canonical: "Linux", aliases: ["linux"] },
  { canonical: "macOS", aliases: ["macos", "mac os"] },
  { canonical: "Windows", aliases: ["windows"] },
  { canonical: "WSL", aliases: ["wsl", "windows subsystem for linux"] },
  { canonical: "VS Code", aliases: ["vs code", "vscode", "visual studio code"] },
  { canonical: "Cursor", aliases: ["cursor"] },
  { canonical: "OpenCode", aliases: ["opencode"] },
  { canonical: "Aether", aliases: ["aether"] },
  { canonical: "Zod", aliases: ["zod"] },
  { canonical: "OpenTelemetry", aliases: ["opentelemetry", "otel"] },
  { canonical: "n8n", aliases: ["n8n"] },
  { canonical: "Zapier", aliases: ["zapier"] },
  { canonical: "Notion", aliases: ["notion"] },
  { canonical: "Linear", aliases: ["linear"] },
];

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const TECHNOLOGY_MATCHERS = TECHNOLOGIES.map((entry) => ({
  canonical: entry.canonical,
  regex: new RegExp(
    `(?<![\\p{L}\\p{N}_])(${entry.aliases.map(escapeRegExp).join("|")})(?![\\p{L}\\p{N}_])`,
    "iu",
  ),
}));

export function extractTechnologies(content: string): string[] {
  const found: string[] = [];
  for (const matcher of TECHNOLOGY_MATCHERS) {
    if (matcher.regex.test(content) && !found.includes(matcher.canonical)) {
      found.push(matcher.canonical);
    }
  }
  return found;
}

const CATEGORY_KEYWORDS: Record<MemoryCategory, string[]> = {
  preference: [
    "prefiro",
    "preferência",
    "preferencia",
    "prefere",
    "sempre use",
    "sempre usar",
    "nunca use",
    "não use",
    "nao use",
    "gosto de",
    "não gosto",
    "estilo de",
    "convenção",
    "convencao",
  ],
  decision: [
    "decidimos",
    "decisão",
    "decisao",
    "decidido",
    "vamos usar",
    "adotamos",
    "escolhemos",
    "migramos",
    "migrado",
    "substituímos",
    "substituimos",
    "definimos que",
    "arquitetura definida",
  ],
  task: ["todo", "pendente", "tarefa", "falta", "próximo passo", "proximo passo", "- [ ]"],
  procedural: [
    "passo a passo",
    "como executar",
    "como rodar",
    "como instalar",
    "como configurar",
    "execute",
    "comando",
    "npm run",
    "docker compose",
    "para reproduzir",
    "etapas",
  ],
  episodic: [
    "aconteceu",
    "ocorreu",
    "corrigimos",
    "resolvemos",
    "ontem",
    "hoje",
    "encontramos",
    "erro",
    "bug",
    "incidente",
    "solução",
    "solucao",
    "aprendemos",
  ],
  observation: ["observei", "observação", "observacao", "percebi", "notei", "registro"],
  semantic: [],
};

export function classifyContent(content: string, explicit?: MemoryCategory): MemoryCategory {
  if (explicit) return explicit;
  const normalized = content.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const checksTask = /(^|\n)\s*[-*]\s*\[( |x)\]/i.test(content) || /\btodo\b/i.test(content);
  const scores = new Map<MemoryCategory, number>();
  for (const [category, keywords] of Object.entries(CATEGORY_KEYWORDS) as Array<
    [MemoryCategory, string[]]
  >) {
    let score = 0;
    for (const keyword of keywords) {
      if (normalized.includes(keyword.normalize("NFD").replace(/[\u0300-\u036f]/g, ""))) {
        score += keyword.includes(" ") ? 2 : 1;
      }
    }
    scores.set(category, score);
  }
  if (checksTask) scores.set("task", (scores.get("task") ?? 0) + 3);
  const ranked = [...scores.entries()].sort((a, b) => b[1] - a[1]);
  const best = ranked[0];
  if (!best || best[1] < 2) return "semantic";
  return best[0];
}

export interface ExtractedInput {
  content: string;
  title?: string;
  category?: MemoryCategory;
  tags?: string[];
}

export function extractFacts(content: string): ExtractedFacts {
  const technologies = extractTechnologies(content);
  const urls = [...content.matchAll(/https?:\/\/[^\s<>"')\]]+/gi)]
    .map((match) => match[0].replace(/[.,;:]+$/, ""))
    .slice(0, 20);
  const isoDates = [...content.matchAll(/\b20\d{2}-\d{2}-\d{2}\b/g)].map((match) => match[0]);
  const brDates = [...content.matchAll(/\b\d{2}\/\d{2}\/20\d{2}\b/g)].map((match) => match[0]);
  const versions = [
    ...new Set(
      [...content.matchAll(/\bv?\d+\.\d+(?:\.\d+)?(?:-[a-z0-9.]+)?\b/gi)].map((match) =>
        match[0].replace(/^v/, ""),
      ),
    ),
  ].slice(0, 20);
  const people = [
    ...new Set(
      [
        ...content.matchAll(
          /\b(?:responsável(?: por)?|responsavel(?: por)?|usuário|usuario|desenvolvedor|dev)\s*:\s*([\p{L}][\p{L} .'-]{1,60})/giu,
        ),
        ...content.matchAll(/\bcom\s+(?:o|a)\s+(?:usuário|usuario|dev|desenvolvedor|a)\s+([\p{L}][\p{L} .'-]{1,60})/giu),
      ].map((match) => (match[1] ?? "").trim()),
    ),
  ]
    .filter(Boolean)
    .slice(0, 10);
  const tasks = content
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => /^(?:[-*]\s*\[ \]|TODO:?|PENDENTE:?)/i.test(line))
    .map((line) => truncate(line.replace(/^[-*]\s*\[ \]\s*/, "").replace(/^TODO:?\s*/i, ""), 160))
    .slice(0, 20);
  const sentences = content
    .split(/(?<=[.!?])\s+|\n+/)
    .map((sentence) => sentence.trim())
    .filter((sentence) => sentence.length > 0);
  const decisions = sentences
    .filter((sentence) =>
      /\b(decidimos|decisão|decisao|adotamos|escolhemos|vamos usar|migramos|definimos que|arquitetura definida)\b/i.test(
        sentence,
      ),
    )
    .slice(0, 10);
  const preferences = sentences
    .filter((sentence) =>
      /\b(prefiro|preferência|preferencia|sempre use|nunca use|gosto de|não gosto|nao gosto|convenção|convencao)\b/i.test(
        sentence,
      ),
    )
    .slice(0, 10);
  return {
    technologies,
    urls,
    dates: [...new Set([...isoDates, ...brDates])].slice(0, 20),
    versions,
    people,
    tasks,
    decisions,
    preferences,
  };
}

export interface ExistingMemoryCandidate {
  id: string;
  title: string;
  content: string;
  tags: string[];
  category: MemoryCategory;
  updatedAt: string;
  technologies?: string[];
}

function technologySet(content: string, explicit?: string[]): Set<string> {
  return new Set(explicit && explicit.length > 0 ? explicit : extractTechnologies(content));
}

function sentenceWindowsAround(content: string, term: string): string[] {
  const sentences = content.split(/(?<=[.!?])\s+|\n+/);
  return sentences.filter((sentence) => sentence.toLowerCase().includes(term.toLowerCase()));
}

function hasNegationNear(text: string, term: string): boolean {
  return sentenceWindowsAround(text, term).some((sentence) =>
    /\b(não|nao|sem|deixamos de|nunca|never|not|no longer)\b/i.test(sentence),
  );
}

const STATUS_POSITIVE = /\b(implementad[oa]|conclu[ií]d[oa]|finalizad[oa]|ativo|ativa|habilitad[oa]|funcionando)\b/i;
const STATUS_NEGATIVE = /\b(pendente|não implementad[oa]|nao implementad[oa]|inativo|inativa|desabilitad[oa]|em andamento|planejad[oa])\b/i;

const REPLACEMENT_PATTERN =
  /\b(?:migramos|migrou|migrado|migramos de|mudamos|trocamos|substitu[ií]mos|atualizamos)\b[^.!?\n]{0,80}?\b(?:de|do|da|from)?\s*([\p{L}\p{N} .+#-]{2,40}?)\s+(?:para|por|to)\s+([\p{L}\p{N} .+#-]{2,40})/giu;

function detectConflictWith(
  newContent: string,
  newTechnologies: Set<string>,
  candidate: ExistingMemoryCandidate,
): ConflictCandidate | null {
  const existingTechnologies = technologySet(candidate.content, candidate.technologies);
  const similarity = textSimilarity(newContent, candidate.content);
  const sharedTech = [...newTechnologies].filter((tech) => existingTechnologies.has(tech));
  const sharedTags = candidate.tags.length
    ? candidate.tags.filter((tag) => newContent.toLowerCase().includes(tag.toLowerCase()))
    : [];
  if (similarity < 0.35 && sharedTech.length === 0 && sharedTags.length === 0) return null;

  for (const match of newContent.matchAll(REPLACEMENT_PATTERN)) {
    const oldTerm = (match[1] ?? "").trim().toLowerCase();
    const newTerm = (match[2] ?? "").trim().toLowerCase();
    const existingLower = candidate.content.toLowerCase();
    if (!oldTerm || !newTerm || oldTerm === newTerm) continue;
    if (existingLower.includes(oldTerm) && !existingLower.includes(`${oldTerm} ${newTerm}`)) {
      return {
        memoryId: candidate.id,
        title: candidate.title,
        severity: "high",
        reason: "Possível substituição de tecnologia ou abordagem",
        details: `A nova memória indica uma mudança de “${oldTerm}” para “${newTerm}”, enquanto a memória existente menciona “${oldTerm}”.`,
        updatedAt: candidate.updatedAt,
      };
    }
  }

  for (const tech of sharedTech) {
    const newNegative = hasNegationNear(newContent, tech);
    const oldNegative = hasNegationNear(candidate.content, tech);
    if (newNegative !== oldNegative) {
      return {
        memoryId: candidate.id,
        title: candidate.title,
        severity: "high",
        reason: "Afirmação contraditória sobre uma tecnologia",
        details: `As memórias divergem sobre o uso de ${tech}.`,
        updatedAt: candidate.updatedAt,
      };
    }
  }

  if (similarity >= 0.45) {
    const newPositive = STATUS_POSITIVE.test(newContent);
    const newNegative = STATUS_NEGATIVE.test(newContent);
    const oldPositive = STATUS_POSITIVE.test(candidate.content);
    const oldNegative = STATUS_NEGATIVE.test(candidate.content);
    if ((newPositive && oldNegative) || (newNegative && oldPositive)) {
      const sharedWords = words(newContent).filter((word) =>
        words(candidate.content).includes(word),
      );
      if (sharedWords.length >= 2) {
        return {
          memoryId: candidate.id,
          title: candidate.title,
          severity: "medium",
          reason: "Possível mudança de estado",
          details:
            "Uma memória indica algo concluído ou ativo enquanto a outra indica estado pendente ou inativo.",
          updatedAt: candidate.updatedAt,
        };
      }
    }
  }

  const versionPattern = /\b([\p{L}][\p{L}0-9 .+#-]{1,30})\s+v?(\d+\.\d+(?:\.\d+)?)\b/gu;
  const newVersions = new Map<string, string>();
  for (const match of newContent.matchAll(versionPattern)) {
    const key = (match[1] ?? "").trim().toLowerCase();
    const value = match[2] ?? "";
    if (key && value) newVersions.set(key, value);
  }
  for (const match of candidate.content.matchAll(versionPattern)) {
    const key = (match[1] ?? "").trim().toLowerCase();
    const value = match[2] ?? "";
    if (!key || !value) continue;
    const newValue = newVersions.get(key);
    if (newValue && newValue !== value && sharedTech.some((tech) => key.includes(tech.toLowerCase()))) {
      return {
        memoryId: candidate.id,
        title: candidate.title,
        severity: "low",
        reason: "Possível diferença de versão",
        details: `A memória existente cita ${key} ${value}; a nova cita ${key} ${newValue}.`,
        updatedAt: candidate.updatedAt,
      };
    }
  }

  return null;
}

export function findDuplicates(
  content: string,
  existing: ExistingMemoryCandidate[],
  threshold = 0.8,
): DuplicateCandidate[] {
  const normalized = normalizeText(content);
  const results: DuplicateCandidate[] = [];
  for (const candidate of existing) {
    const score = textSimilarity(normalized, normalizeText(candidate.content));
    const exact = normalizeText(candidate.content).toLowerCase() === normalized.toLowerCase();
    if (exact || score >= threshold) {
      results.push({
        memoryId: candidate.id,
        title: candidate.title,
        score: Number((exact ? 1 : score).toFixed(3)),
        reason: exact ? "Conteúdo idêntico" : "Alta semelhança textual",
        updatedAt: candidate.updatedAt,
      });
    }
  }
  return results.sort((a, b) => b.score - a.score).slice(0, 5);
}

export function findConflicts(
  content: string,
  existing: ExistingMemoryCandidate[],
): ConflictCandidate[] {
  const technologies = new Set(extractTechnologies(content));
  const results: ConflictCandidate[] = [];
  for (const candidate of existing) {
    const conflict = detectConflictWith(content, technologies, candidate);
    if (conflict) results.push(conflict);
    if (results.length >= 5) break;
  }
  const order = { high: 3, medium: 2, low: 1 } as const;
  return results.sort((a, b) => order[b.severity] - order[a.severity]);
}

export function analyzeMemory(
  input: ExtractedInput,
  existing: ExistingMemoryCandidate[],
): MemoryAnalysis {
  const normalizedContent = normalizeText(input.content);
  if (!normalizedContent) {
    throw new Error("O conteúdo da memória ficou vazio após a normalização.");
  }
  const category = classifyContent(normalizedContent, input.category);
  const facts = extractFacts(normalizedContent);
  const title = input.title?.trim() || titleFromContent(normalizedContent);
  const tags = normalizeTags([
    ...(input.tags ?? []),
    ...facts.technologies,
    ...(category === "preference" ? ["preferencia"] : []),
  ]).slice(0, 20);
  const safety = scanForSafetyIssues(normalizedContent);
  const duplicateCandidates = findDuplicates(normalizedContent, existing);
  const conflicts = findConflicts(normalizedContent, existing);
  const suggestedActions: MemoryAnalysis["suggestedActions"] = [];
  if (conflicts.length > 0) suggestedActions.push("review_conflict");
  if (duplicateCandidates.some((candidate) => candidate.score >= 0.92)) {
    suggestedActions.push("update_existing");
  }
  if (suggestedActions.length === 0) suggestedActions.push("save");
  return {
    normalizedContent,
    title,
    category,
    tags,
    facts,
    safetyFlags: safety.flags,
    duplicateCandidates,
    conflicts,
    suggestedActions,
  };
}

export function suggestRelations(
  content: string,
  tags: string[],
  existing: ExistingMemoryCandidate[],
  limit = 8,
): Array<{ memoryId: string; score: number; reason: string }> {
  const normalized = normalizeText(content);
  return existing
    .map((candidate) => {
      const similarity = textSimilarity(normalized, normalizeText(candidate.content));
      const sharedTags = tags.filter((tag) => candidate.tags.includes(tag));
      const score = Math.min(
        1,
        similarity * 0.8 + Math.min(sharedTags.length, 3) * 0.1,
      );
      const reason =
        sharedTags.length > 0
          ? `Compartilha ${sharedTags.slice(0, 2).join(", ")}`
          : "Conteúdo relacionado";
      return { memoryId: candidate.id, score, reason };
    })
    .filter((relation) => relation.score >= 0.48)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}
