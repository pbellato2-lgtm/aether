import { randomUUID } from "node:crypto";
import {
  AetherError,
  estimateTokens,
  extractTechnologies,
  packContext,
  type ContextResult,
  type ContextSnapshot,
  type Memory,
  type ProjectContextSummary,
  type SearchExplain,
} from "@aether/core";
import type { Repositories } from "@aether/db";
import { AccessService } from "./access.js";
import { ActivityService } from "./activity.js";
import { SearchService } from "./search.js";
import type { Principal } from "./types.js";

export interface ProjectContextBundle {
  summary: ProjectContextSummary;
  latestSnapshot: ContextSnapshot | null;
}

export interface ContextTransferBundle {
  projectId: string;
  projectName: string;
  generatedAt: string;
  summary: ProjectContextSummary;
  contextText: string;
  estimatedTokens: number;
  tokenEstimate: "heuristic";
  memoryCount: number;
  safetyNotice: string;
}

export class ContextService {
  constructor(
    private readonly repos: Repositories,
    private readonly access: AccessService,
    private readonly activity: ActivityService,
    private readonly search: SearchService,
  ) {}

  async retrieve(
    principal: Principal,
    workspaceId: string,
    input: {
      query: string;
      projectId?: string | null;
      limit: number;
      maxTokens: number;
      includePrivate: boolean;
      categories?: string[];
    },
  ): Promise<ContextResult> {
    await this.access.requireMembership(principal, workspaceId);
    let projectName: string | null = null;
    if (input.projectId) {
      const access = await this.access.requireProject(principal, input.projectId);
      projectName = access.project.name;
    }
    const search = await this.search.search(principal, workspaceId, {
      query: input.query,
      projectId: input.projectId ?? undefined,
      category: undefined,
      tags: undefined,
      visibility: undefined,
      from: undefined,
      to: undefined,
      mode: "hybrid",
      limit: 50,
      minImportance: undefined,
      includeArchived: false,
      includeNeedsReview: false,
    });
    let results = search.results;
    if (input.categories && input.categories.length > 0) {
      const allowed = new Set(input.categories);
      results = results.filter((result) => allowed.has(result.memory.category));
    }
    results = results.slice(0, Math.max(input.limit, 1));
    const packed = packContext(
      results.map((result) => ({
        memory: result.memory,
        score: result.score,
        explain: result.explain,
      })),
      {
        query: input.query,
        budget: input.maxTokens,
        projectName,
        projectId: input.projectId ?? null,
      },
    );
    return packed;
  }

  async projectContext(principal: Principal, projectId: string): Promise<ProjectContextBundle> {
    const access = await this.access.requireProject(principal, projectId);
    const memories = await this.repos.memories.projectMemoriesForContext(
      projectId,
      principal.user.id,
      400,
    );
    const conflicts = await this.repos.memories.listOpenConflicts(
      access.project.workspaceId,
      principal.user.id,
    );
    const memoryIds = new Set(memories.map((memory) => memory.id));
    const projectConflicts = conflicts.filter((conflict) => memoryIds.has(conflict.memoryId));
    const technologyCounts = new Map<string, number>();
    for (const memory of memories) {
      const technologies = extractTechnologies(memory.content);
      for (const technology of technologies) {
        technologyCounts.set(technology, (technologyCounts.get(technology) ?? 0) + 1);
      }
    }
    const technologies = [...technologyCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 12)
      .map(([technology]) => technology);
    const decisions = memories
      .filter((memory) => memory.category === "decision" && memory.status === "active")
      .slice(0, 12)
      .map(toRef);
    const currentState = memories
      .filter(
        (memory) =>
          memory.status === "active" &&
          (memory.category === "semantic" || memory.category === "observation"),
      )
      .slice(0, 12)
      .map(toRef);
    const openTasks = memories
      .filter((memory) => memory.category === "task" && memory.status === "active")
      .slice(0, 12)
      .map(toRef);
    const preferences = memories
      .filter((memory) => memory.category === "preference" && memory.status === "active")
      .slice(0, 12)
      .map(toRef);
    const recentActivity = memories
      .slice()
      .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
      .slice(0, 12)
      .map(toRef);
    const sources = memories.slice(0, 40).map(toRef);
    const generatedAt = new Date().toISOString();
    const limitations = [
      "Resumo gerado deterministicamente a partir das memórias armazenadas; nenhum modelo de linguagem foi usado para inferir estados.",
      "Somente memórias visíveis para o solicitante foram consideradas.",
      `Foram analisadas ${memories.length} memórias${access.project.memoryCount && access.project.memoryCount > memories.length ? ` de ${access.project.memoryCount} (limite de 400 mais recentes)` : ""}.`,
    ];
    if (projectConflicts.length > 0) {
      limitations.push(
        `${projectConflicts.length} conflito(s) aberto(s) não foram tratados como estado confirmado.`,
      );
    }
    const overview =
      memories.length === 0
        ? `O projeto “${access.project.name}” ainda não possui memórias registradas. Nada foi inferido.`
        : `Contexto consolidado do projeto “${access.project.name}”, gerado em ${generatedAt} a partir de ${memories.length} memória(s) visível(is). Tecnologias registradas: ${technologies.join(", ") || "nenhuma identificada"}. Há ${decisions.length} decisão(ões), ${openTasks.length} tarefa(s) pendente(s) e ${preferences.length} preferência(s) registrada(s).`;
    const summary: ProjectContextSummary = {
      projectId,
      projectName: access.project.name,
      generatedAt,
      memoryCount: memories.length,
      overview,
      technologies,
      decisions,
      currentState,
      openTasks,
      preferences,
      recentActivity,
      conflicts: projectConflicts.map((conflict) => ({
        memoryId: conflict.memoryId,
        title: conflict.memoryTitle ?? "Memória",
        reason: conflict.reason,
      })),
      sources,
      tokenEstimate: estimateTokens(JSON.stringify({ overview, decisions, currentState, openTasks })),
      limitations,
    };
    const snapshots = await this.repos.snapshots.list(projectId);
    return { summary, latestSnapshot: snapshots[0] ?? null };
  }

  async createSnapshot(
    principal: Principal,
    projectId: string,
    name: string,
  ): Promise<ContextSnapshot> {
    const { summary } = await this.projectContext(principal, projectId);
    const snapshot = await this.repos.snapshots.create({
      id: randomUUID(),
      workspaceId: (await this.access.requireProject(principal, projectId)).project.workspaceId,
      projectId,
      name,
      summary,
      tokenEstimate: summary.tokenEstimate,
      createdBy: principal.user.id,
    });
    await this.activity.log({
      workspaceId: snapshot.workspaceId,
      userId: principal.user.id,
      actorType: principal.authType === "api_key" ? "agent" : "user",
      action: "context.snapshot_created",
      resourceType: "context_snapshot",
      resourceId: snapshot.id,
      metadata: { projectId, name },
    });
    return snapshot;
  }

  async listSnapshots(principal: Principal, projectId: string): Promise<ContextSnapshot[]> {
    await this.access.requireProject(principal, projectId);
    return this.repos.snapshots.list(projectId);
  }

  async transfer(
    principal: Principal,
    projectId: string,
    maxTokens: number,
  ): Promise<ContextTransferBundle> {
    const bundle = await this.projectContext(principal, projectId);
    const memories = await this.repos.memories.projectMemoriesForContext(
      projectId,
      principal.user.id,
      400,
    );
    const now = Date.now();
    const candidates = memories
      .filter((memory) => memory.status === "active")
      .map((memory) => {
        const ageDays = Math.max(0, (now - Date.parse(memory.updatedAt)) / (24 * 60 * 60 * 1000));
        const recency = Math.exp(-ageDays / 120);
        const importance = (memory.importance - 1) / 4;
        const categoryBoost =
          memory.category === "decision" || memory.category === "preference" ? 0.15 : 0;
        const score = Math.min(1, 0.55 * importance + 0.3 * recency + categoryBoost);
        const explain: SearchExplain = {
          semanticScore: 0,
          textScore: 0,
          importanceScore: importance,
          recencyScore: recency,
          projectScore: 1,
          finalScore: score,
          matchedFields: [],
          reason:
            "Incluída no pacote de transferência por importância, categoria e atualidade no projeto.",
          semanticModel: null,
        };
        return { memory, score, explain };
      })
      .sort((a, b) => b.score - a.score);
    const packed = packContext(candidates, {
      query: "Pacote de transferência de contexto do projeto",
      budget: maxTokens,
      projectName: bundle.summary.projectName,
      projectId,
    });
    return {
      projectId,
      projectName: bundle.summary.projectName,
      generatedAt: new Date().toISOString(),
      summary: bundle.summary,
      contextText: packed.contextText,
      estimatedTokens: packed.estimatedTokens,
      tokenEstimate: "heuristic",
      memoryCount: packed.memories.length,
      safetyNotice: packed.safetyNotice,
    };
  }

  async getSnapshot(
    principal: Principal,
    projectId: string,
    snapshotId: string,
  ): Promise<ContextSnapshot> {
    await this.access.requireProject(principal, projectId);
    const snapshot = await this.repos.snapshots.findById(snapshotId);
    if (!snapshot || snapshot.projectId !== projectId) throw AetherError.notFound("Snapshot");
    return snapshot;
  }

  packMemories(memories: Memory[], query: string, budget: number): ContextResult {
    const candidates: Array<{ memory: Memory; score: number; explain: SearchExplain }> = memories.map(
      (memory) => ({
        memory,
        score: memory.importance / 5,
        explain: {
          semanticScore: 0,
          textScore: 0,
          importanceScore: (memory.importance - 1) / 4,
          recencyScore: Math.exp(
            -Math.max(0, Date.now() - Date.parse(memory.updatedAt)) / (24 * 60 * 60 * 1000) / 120,
          ),
          projectScore: 0,
          finalScore: memory.importance / 5,
          matchedFields: [],
          reason: "Selecionada por importância e atualidade.",
          semanticModel: null,
        },
      }),
    );
    return packContext(candidates, { query, budget });
  }
}

function toRef(memory: Memory): { memoryId: string; title: string; updatedAt: string } {
  return { memoryId: memory.id, title: memory.title, updatedAt: memory.updatedAt };
}
