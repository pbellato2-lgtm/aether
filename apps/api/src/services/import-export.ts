import { randomUUID } from "node:crypto";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  AetherError,
  MEMORY_CATEGORIES,
  MEMORY_VISIBILITIES,
  type ExportJob,
  type ImportReport,
  type Memory,
  type MemoryCategory,
  type MemoryVersion,
  type MemoryVisibility,
} from "@aether/core";
import type { Repositories } from "@aether/db";
import type { AppConfig } from "../config.js";
import { AccessService } from "./access.js";
import { ActivityService } from "./activity.js";
import type { MemoryService } from "./memories.js";
import type { Principal } from "./types.js";

interface ParsedMemory {
  title: string;
  content: string;
  category: MemoryCategory;
  tags: string[];
  importance: number;
  visibility: MemoryVisibility;
}

interface ExportRecordBundle {
  memories: Memory[];
  versions: Array<MemoryVersion & { memoryTitle: string }>;
}

const MAX_IMPORT_ITEMS = 500;
const PREVIEW_LIMIT = 100;
const ERROR_LIMIT = 50;

function parseCategory(value: string | undefined): MemoryCategory {
  return MEMORY_CATEGORIES.includes(value as MemoryCategory)
    ? (value as MemoryCategory)
    : "semantic";
}

function parseVisibility(value: string | undefined): MemoryVisibility {
  return MEMORY_VISIBILITIES.includes(value as MemoryVisibility)
    ? (value as MemoryVisibility)
    : "private";
}

function parseImportance(value: unknown): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return 3;
  return Math.max(1, Math.min(5, Math.round(parsed)));
}

function splitTags(value: unknown): string[] {
  if (Array.isArray(value)) return value.map(String).map((tag) => tag.trim()).filter(Boolean);
  if (typeof value !== "string") return [];
  return value
    .split(/[,;]/)
    .map((tag) => tag.trim())
    .filter(Boolean);
}

function normalizeTitle(value: unknown, content: string): string {
  if (typeof value === "string" && value.trim()) return value.trim().slice(0, 160);
  const firstLine =
    content
      .split("\n")
      .map((line) => line.replace(/^#{1,6}\s*/, "").trim())
      .find(Boolean) ?? "Memória importada";
  return firstLine.slice(0, 160);
}

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index] ?? "";
    if (quoted) {
      if (char === '"') {
        if (text[index + 1] === '"') {
          field += '"';
          index += 1;
        } else {
          quoted = false;
        }
      } else {
        field += char;
      }
    } else if (char === '"') {
      quoted = true;
    } else if (char === ",") {
      row.push(field);
      field = "";
    } else if (char === "\n") {
      row.push(field.replace(/\r$/, ""));
      rows.push(row);
      row = [];
      field = "";
    } else {
      field += char;
    }
    if (rows.length > MAX_IMPORT_ITEMS * 4) {
      throw AetherError.badRequest("O CSV excede o limite de linhas permitido.");
    }
  }
  if (quoted) throw AetherError.badRequest("CSV inválido: aspas não fechadas.");
  if (field.length > 0 || row.length > 0) {
    row.push(field.replace(/\r$/, ""));
    rows.push(row);
  }
  return rows.filter((item) => item.some((cell) => cell.trim().length > 0));
}

function fromJson(content: string): ParsedMemory[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(content);
  } catch {
    throw AetherError.badRequest("JSON inválido. Envie uma lista ou um objeto com a chave memories.");
  }
  const list = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === "object" && Array.isArray((parsed as { memories?: unknown }).memories)
      ? (parsed as { memories: unknown[] }).memories
      : null;
  if (!list) {
    throw AetherError.badRequest("O JSON deve ser uma lista de memórias ou conter a chave memories.");
  }
  if (list.length > MAX_IMPORT_ITEMS) {
    throw AetherError.badRequest(`Importe no máximo ${MAX_IMPORT_ITEMS} memórias por arquivo.`);
  }
  return list.map((item, index) => {
    if (!item || typeof item !== "object") {
      throw AetherError.badRequest(`Item ${index + 1} do JSON não é um objeto.`);
    }
    const record = item as Record<string, unknown>;
    const content = String(record.content ?? "").trim();
    if (!content) throw AetherError.badRequest(`Item ${index + 1} não possui conteúdo.`);
    return {
      title: normalizeTitle(record.title, content),
      content,
      category: parseCategory(typeof record.category === "string" ? record.category : undefined),
      tags: splitTags(record.tags),
      importance: parseImportance(record.importance),
      visibility: parseVisibility(
        typeof record.visibility === "string" ? record.visibility : undefined,
      ),
    };
  });
}

function fromCsv(content: string): ParsedMemory[] {
  const rows = parseCsv(content);
  const header = (rows[0] ?? []).map((cell) => cell.trim().toLowerCase());
  if (header.length === 0) throw AetherError.badRequest("CSV vazio.");
  const columns = new Map(header.map((name, index) => [name, index]));
  if (!columns.has("content")) {
    throw AetherError.badRequest("O CSV precisa de uma coluna content.");
  }
  const dataRows = rows.slice(1);
  if (dataRows.length > MAX_IMPORT_ITEMS) {
    throw AetherError.badRequest(`Importe no máximo ${MAX_IMPORT_ITEMS} memórias por arquivo.`);
  }
  return dataRows.map((row, index) => {
    const get = (name: string): string => row[columns.get(name) ?? -1] ?? "";
    const body = get("content").trim();
    if (!body) throw AetherError.badRequest(`Linha ${index + 2} do CSV não possui content.`);
    return {
      title: normalizeTitle(get("title"), body),
      content: body,
      category: parseCategory(get("category")),
      tags: splitTags(get("tags")),
      importance: parseImportance(get("importance")),
      visibility: parseVisibility(get("visibility")),
    };
  });
}

function fromMarkdown(content: string): ParsedMemory[] {
  const normalized = content.replace(/\r\n?/g, "\n").trim();
  const sections = normalized.split(/\n(?=#{1,2}\s+)/);
  if (sections.length <= 1 && !/^#{1,2}\s+/m.test(normalized)) {
    return [
      {
        title: normalizeTitle(undefined, normalized),
        content: normalized,
        category: "semantic",
        tags: [],
        importance: 3,
        visibility: "private",
      },
    ];
  }
  const result: ParsedMemory[] = [];
  for (const section of sections) {
    const lines = section.split("\n");
    const heading = (lines[0] ?? "").replace(/^#{1,2}\s+/, "").trim();
    if (!heading) continue;
    let category: MemoryCategory = "semantic";
    let tags: string[] = [];
    let importance = 3;
    let visibility: MemoryVisibility = "private";
    let bodyStart = 1;
    for (let index = 1; index < lines.length; index += 1) {
      const line = (lines[index] ?? "").trim();
      if (!line) {
        bodyStart = index + 1;
        break;
      }
      const meta = /^>\s*([^:]+):\s*(.*)$/.exec(line);
      if (!meta) {
        bodyStart = index;
        break;
      }
      const key = (meta[1] ?? "").trim().toLowerCase();
      const value = (meta[2] ?? "").trim();
      if (key === "category" || key === "categoria") category = parseCategory(value);
      if (key === "tags") tags = splitTags(value);
      if (key === "importance" || key === "importância" || key === "importancia") {
        importance = parseImportance(value);
      }
      if (key === "visibility" || key === "visibilidade") visibility = parseVisibility(value);
      bodyStart = index + 1;
    }
    const body = lines.slice(bodyStart).join("\n").trim();
    if (!body) continue;
    result.push({ title: heading.slice(0, 160), content: body, category, tags, importance, visibility });
  }
  if (result.length === 0) throw AetherError.badRequest("Nenhuma memória válida encontrada no Markdown.");
  if (result.length > MAX_IMPORT_ITEMS) {
    throw AetherError.badRequest(`Importe no máximo ${MAX_IMPORT_ITEMS} memórias por arquivo.`);
  }
  return result;
}

function fromText(content: string): ParsedMemory[] {
  const chunks = content
    .replace(/\r\n?/g, "\n")
    .split(/\n\s*---\s*\n/)
    .map((chunk) => chunk.trim())
    .filter(Boolean);
  if (chunks.length > MAX_IMPORT_ITEMS) {
    throw AetherError.badRequest(`Importe no máximo ${MAX_IMPORT_ITEMS} memórias por arquivo.`);
  }
  return chunks.map((chunk) => ({
    title: normalizeTitle(undefined, chunk),
    content: chunk,
    category: "semantic" as const,
    tags: [],
    importance: 3,
    visibility: "private" as const,
  }));
}

function csvCell(value: string): string {
  const safe = /^[=+\-@]/.test(value) ? `'${value}` : value;
  return `"${safe.replaceAll('"', '""')}"`;
}

function markdownFor(memory: Memory): string {
  const tags = memory.tags.join(", ");
  return [
    `# ${memory.title.replace(/\n+/g, " ")}`,
    "",
    `> Category: ${memory.category}`,
    `> Tags: ${tags}`,
    `> Importance: ${memory.importance}`,
    `> Visibility: ${memory.visibility}`,
    `> Memory ID: ${memory.id}`,
    `> Updated: ${memory.updatedAt}`,
    "",
    memory.content,
    "",
  ].join("\n");
}

export class ImportExportService {
  constructor(
    private readonly repos: Repositories,
    private readonly config: AppConfig,
    private readonly access: AccessService,
    private readonly activity: ActivityService,
    private readonly memories: MemoryService,
  ) {}

  private parse(
    format: "json" | "markdown" | "txt" | "csv",
    content: string,
  ): ParsedMemory[] {
    switch (format) {
      case "json":
        return fromJson(content);
      case "markdown":
        return fromMarkdown(content);
      case "txt":
        return fromText(content);
      case "csv":
        return fromCsv(content);
    }
  }

  async importMemories(
    principal: Principal,
    workspaceId: string,
    input: {
      format: "json" | "markdown" | "txt" | "csv";
      fileName?: string;
      content: string;
      projectId?: string | null;
      dryRun: boolean;
      skipDuplicates: boolean;
    },
  ): Promise<ImportReport> {
    await this.access.requireMembership(principal, workspaceId);
    if (principal.authType === "api_key") {
      if (!principal.scopes.includes("memory:write")) {
        throw AetherError.forbidden("A chave de API não possui o escopo memory:write.");
      }
    }
    if (input.projectId) {
      const access = await this.access.requireProject(principal, input.projectId, { write: true });
      if (access.project.workspaceId !== workspaceId) {
        throw AetherError.badRequest("O projeto pertence a outro workspace.");
      }
    }
    const items = this.parse(input.format, input.content);
    if (items.length === 0) throw AetherError.badRequest("Nenhuma memória encontrada no arquivo.");
    const parameterBytes = Buffer.byteLength(input.content, "utf8");
    if (parameterBytes > this.config.maxUploadBytes) {
      throw new AetherError("PAYLOAD_TOO_LARGE", "Arquivo maior que o limite configurado.", 413);
    }
    const fileName = input.fileName?.trim() || `import.${input.format}`;
    const importId = randomUUID();
    await this.repos.imports.create({
      id: importId,
      workspaceId,
      userId: principal.user.id,
      status: input.dryRun ? "preview" : "running",
      format: input.format,
      fileName,
    });
    const preview: ImportReport["preview"] = [];
    const errors: string[] = [];
    let created = 0;
    let skipped = 0;
    let failed = 0;
    for (let index = 0; index < items.length; index += 1) {
      const item = items[index];
      if (!item) continue;
      try {
        if (input.dryRun) {
          const analysis = await this.memories.analyze(principal, workspaceId, {
            content: item.content,
            title: item.title,
            category: item.category,
            tags: item.tags,
            projectId: input.projectId ?? null,
          });
          const duplicate = analysis.duplicateCandidates.find((candidate) => candidate.score >= 0.92);
          if (duplicate) skipped += 1;
          preview.push({
            index: index + 1,
            title: analysis.title,
            category: analysis.category,
            contentPreview: item.content.slice(0, 160),
            duplicateOf: duplicate?.memoryId,
          });
          continue;
        }
        await this.memories.create(principal, workspaceId, {
          projectId: input.projectId ?? null,
          category: item.category,
          title: item.title,
          content: item.content,
          tags: item.tags,
          importance: item.importance,
          visibility: item.visibility,
          status: "active",
          verification: "imported",
          sourceType: "import",
          sourceRef: fileName,
          metadata: { importId },
          pinned: false,
          confirmCreate: !input.skipDuplicates,
          allowConflict: false,
        });
        created += 1;
        if (preview.length < PREVIEW_LIMIT) {
          preview.push({
            index: index + 1,
            title: item.title,
            category: item.category,
            contentPreview: item.content.slice(0, 160),
          });
        }
      } catch (error) {
        if (error instanceof AetherError && error.code === "DUPLICATE_MEMORY") {
          skipped += 1;
          if (preview.length < PREVIEW_LIMIT) {
            const candidate = (
              error.details as { candidates?: Array<{ memoryId: string }> } | undefined
            )?.candidates?.[0];
            preview.push({
              index: index + 1,
              title: item.title,
              category: item.category,
              contentPreview: item.content.slice(0, 160),
              duplicateOf: candidate?.memoryId,
            });
          }
          continue;
        }
        failed += 1;
        if (errors.length < ERROR_LIMIT) {
          errors.push(
            `Item ${index + 1}: ${error instanceof Error ? error.message : "falha desconhecida"}`,
          );
        }
      }
    }
    const status: ImportReport["status"] =
      input.dryRun ? "preview" : failed === items.length ? "failed" : "completed";
    const report = await this.repos.imports.finish(importId, {
      status,
      total: items.length,
      created,
      skippedDuplicates: skipped,
      failed,
      preview,
      errors,
    });
    await this.activity.log({
      workspaceId,
      userId: principal.user.id,
      actorType: principal.authType === "api_key" ? "agent" : "user",
      action: input.dryRun ? "import.previewed" : "import.completed",
      resourceType: "import",
      resourceId: importId,
      result: status === "failed" ? "failure" : "success",
      metadata: {
        format: input.format,
        total: items.length,
        created,
        skipped,
        failed,
      },
    });
    return report;
  }

  async listImports(principal: Principal, workspaceId: string): Promise<ImportReport[]> {
    await this.access.requireMembership(principal, workspaceId);
    return this.repos.imports.list(workspaceId);
  }

  private async collectForExport(
    principal: Principal,
    workspaceId: string,
    scope: "workspace" | "project" | "history",
    projectId: string | null,
  ): Promise<ExportRecordBundle> {
    if (scope === "project" && !projectId) {
      throw AetherError.badRequest("Exportações de projeto exigem projectId.");
    }
    if (projectId) {
      const access = await this.access.requireProject(principal, projectId);
      if (access.project.workspaceId !== workspaceId) {
        throw AetherError.badRequest("O projeto pertence a outro workspace.");
      }
    }
    const memories: Memory[] = [];
    for (let page = 1; page <= 50; page += 1) {
      const result = await this.repos.memories.listAccessible(workspaceId, principal.user.id, {
        projectId: projectId ?? undefined,
        trashed: false,
        page,
        pageSize: 100,
        sort: "updated",
        order: "desc",
      });
      memories.push(...result.memories);
      if (memories.length >= result.total || result.memories.length < 100) break;
    }
    if (scope !== "history") return { memories, versions: [] };
    const versions: Array<MemoryVersion & { memoryTitle: string }> = [];
    for (const memory of memories.slice(0, 1000)) {
      const rows = await this.repos.memories.listVersions(memory.id);
      versions.push(...rows.map((version) => ({ ...version, memoryTitle: memory.title })));
    }
    return { memories, versions };
  }

  async createExport(
    principal: Principal,
    workspaceId: string,
    input: { scope: "workspace" | "project" | "history"; format: "json" | "markdown" | "csv"; projectId?: string },
  ): Promise<ExportJob> {
    await this.access.requireMembership(principal, workspaceId);
    if (principal.authType === "api_key" && !principal.scopes.includes("memory:read")) {
      throw AetherError.forbidden("A chave de API não possui o escopo memory:read.");
    }
    const exportId = randomUUID();
    const job = await this.repos.exports.create({
      id: exportId,
      workspaceId,
      userId: principal.user.id,
      format: input.format,
      scope: input.scope,
      projectId: input.projectId ?? null,
    });
    try {
      const bundle = await this.collectForExport(
        principal,
        workspaceId,
        input.scope,
        input.projectId ?? null,
      );
      const exportedAt = new Date().toISOString();
      let body: string;
      if (input.format === "json") {
        body = JSON.stringify(
          {
            aetherExport: 1,
            exportedAt,
            scope: input.scope,
            projectId: input.projectId ?? null,
            memoryCount: bundle.memories.length,
            memories: bundle.memories,
            ...(input.scope === "history" ? { versions: bundle.versions } : {}),
          },
          null,
          2,
        );
      } else if (input.format === "markdown") {
        const header = [
          `# Aether export`,
          "",
          `Exported at: ${exportedAt}`,
          `Scope: ${input.scope}`,
          `Memories: ${bundle.memories.length}`,
          "",
          "---",
          "",
        ].join("\n");
        const memoryText = bundle.memories.map(markdownFor).join("\n---\n\n");
        const historyText =
          input.scope === "history"
            ? `\n\n## Version history\n\n${bundle.versions
                .map(
                  (version) =>
                    `### ${version.memoryTitle} — v${version.version}\n\n> ${version.changeType} by ${version.changedByName ?? version.changedBy} at ${version.createdAt}\n\n${version.content}\n`,
                )
                .join("\n")}`
            : "";
        body = `${header}${memoryText}${historyText}`;
      } else {
        const header = [
          "id,title,category,tags,importance,visibility,status,project,created_at,updated_at,content",
        ];
        const rows = bundle.memories.map((memory) =>
          [
            memory.id,
            memory.title,
            memory.category,
            memory.tags.join("; "),
            String(memory.importance),
            memory.visibility,
            memory.status,
            memory.projectName ?? "",
            memory.createdAt,
            memory.updatedAt,
            memory.content,
          ]
            .map((value) => csvCell(value))
            .join(","),
        );
        body = `${header.join("\n")}\n${rows.join("\n")}\n`;
      }
      const fileName = `aether-${input.scope}-${exportedAt.slice(0, 10)}-${exportId.slice(0, 8)}.${input.format === "markdown" ? "md" : input.format}`;
      const exportDir = path.join(this.config.dataDir, "exports");
      await mkdir(exportDir, { recursive: true });
      const filePath = path.join(exportDir, fileName);
      await writeFile(filePath, body, "utf8");
      const completed = await this.repos.exports.complete(exportId, {
        fileName,
        filePath,
        sizeBytes: Buffer.byteLength(body, "utf8"),
        memoryCount: bundle.memories.length,
      });
      await this.activity.log({
        workspaceId,
        userId: principal.user.id,
        actorType: principal.authType === "api_key" ? "agent" : "user",
        action: "export.completed",
        resourceType: "export",
        resourceId: exportId,
        metadata: {
          format: input.format,
          scope: input.scope,
          memoryCount: bundle.memories.length,
        },
      });
      return completed;
    } catch (error) {
      const message = error instanceof Error ? error.message : "Falha ao exportar.";
      await this.repos.exports.fail(exportId, message);
      throw error instanceof AetherError
        ? error
        : new AetherError("INTERNAL_ERROR", message, 500);
    }
  }

  async listExports(principal: Principal, workspaceId: string): Promise<ExportJob[]> {
    await this.access.requireMembership(principal, workspaceId);
    return this.repos.exports.list(workspaceId, principal.user.id);
  }

  async download(
    principal: Principal,
    workspaceId: string,
    exportId: string,
  ): Promise<{ fileName: string; content: Buffer }> {
    await this.access.requireMembership(principal, workspaceId);
    const record = await this.repos.exports.findById(exportId, workspaceId);
    if (!record || record.status !== "completed" || !record.filePath) {
      throw AetherError.notFound("Exportação");
    }
    if (record.userId !== principal.user.id) {
      throw AetherError.forbidden("Esta exportação pertence a outro usuário.");
    }
    const exportDir = path.resolve(this.config.dataDir, "exports");
    const resolved = path.resolve(record.filePath);
    if (!resolved.startsWith(`${exportDir}${path.sep}`)) {
      throw AetherError.forbidden("Caminho de exportação inválido.");
    }
    await stat(resolved);
    const content = await readFile(resolved);
    return { fileName: record.fileName ?? path.basename(resolved), content };
  }
}
