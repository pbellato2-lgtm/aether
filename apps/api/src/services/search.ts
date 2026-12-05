import {
  AetherError,
  textSimilarity,
  type ActivityEvent,
  type ContextSnapshot,
  type GraphData,
  type GraphEdge,
  type GraphNode,
  type Memory,
  type MemoryHealth,
  type MemoryHealthItem,
  type MemorySearchInput,
  type MemorySearchResult,
  type MemorySuggestion,
  type MemoryVersion,
  type OverviewStats,
  type Paginated,
  type Project,
  type ProjectContextSummary,
  type SearchResponse,
  type SearchExplain,
} from "@aether/core";
import type { MemoryListFilters, Repositories } from "@aether/db";
import { AccessService } from "./access.js";
import { ActivityService } from "./activity.js";
import { ProviderService } from "./providers.js";
import type { Principal } from "./types.js";

export interface ExtendedSearchResponse extends SearchResponse {
  semanticWarning?: string;
}

export interface GlobalSearchResult {
  query: string;
  memories: MemorySearchResult[];
  projects: Project[];
  activity: ActivityEvent[];
}

export interface MemoryPermissionsInfo {
  memoryId: string;
  visibility: Memory["visibility"];
  owner: { id: string; name: string; email: string };
  workspaceRole: string;
  project: { id: string; name: string; visibility: string } | null;
  projectMembers: Array<{ userId: string; name: string; email: string; role: string }>;
  workspaceMemberCount: number;
  canEdit: boolean;
  canDelete: boolean;
  ownApiKeys: Array<{ id: string; name: string; scopes: string[]; lastUsedAt: string | null }>;
  explanation: string;
}

export interface ProjectContextResponse {
  summary: ProjectContextSummary;
  snapshot: ContextSnapshot | null;
}

export class SearchService {
  constructor(
    private readonly repos: Repositories,
    private readonly access: AccessService,
    private readonly providers: ProviderService,
    private readonly activity: ActivityService,
  ) {}

  async search(
    principal: Principal,
    workspaceId: string,
    input: MemorySearchInput,
  ): Promise<ExtendedSearchResponse> {
    await this.access.requireMembership(principal, workspaceId);
    const started = Date.now();
    const filters = {
      projectId: input.projectId,
      category: input.category,
      tags: input.tags,
      visibility: input.visibility,
      from: input.from,
      to: input.to,
      minImportance: input.minImportance,
      includeArchived: input.includeArchived,
      includeNeedsReview: input.includeNeedsReview,
    };

    let semanticAvailable = false;
    let semanticWarning: string | undefined;
    let vectorScores = new Map<string, number>();
    let semanticModel: string | null = null;

    if (input.mode !== "text") {
      try {
        const provider = await this.providers.resolveEmbeddingProvider(workspaceId);
        semanticModel = provider.model;
        const embedding = await provider.adapter.embed([input.query]);
        const vector = embedding.vectors[0];
        if (!vector) throw new Error("Embedding vazio.");
        const candidates = await this.repos.memories.vectorCandidates(
          workspaceId,
          principal.user.id,
          provider.model,
          vector,
          160,
          filters,
        );
        vectorScores = new Map(
          candidates.map((candidate) => [
            candidate.memoryId,
            Math.max(0, Math.min(1, 1 - candidate.distance)),
          ]),
        );
        semanticAvailable = true;
      } catch (error) {
        const message =
          error instanceof AetherError || error instanceof Error
            ? error.message
            : "Busca semântica indisponível.";
        if (input.mode === "semantic") {
          throw new AetherError("EMBEDDING_UNAVAILABLE", message, 503);
        }
        semanticWarning = `Busca semântica indisponível; usando busca textual. ${message}`;
      }
    }

    const textCandidates =
      input.mode === "semantic" && semanticAvailable
        ? []
        : await this.repos.search.textCandidates(
            workspaceId,
            principal.user.id,
            input.query,
            180,
            filters,
          );

    const ids = new Set<string>(textCandidates.map((candidate) => candidate.memoryId));
    if (input.mode !== "text") {
      for (const id of vectorScores.keys()) ids.add(id);
    }
    if (ids.size === 0) {
      return {
        results: [],
        total: 0,
        mode: input.mode,
        semanticAvailable,
        elapsedMs: Date.now() - started,
        query: input.query,
        semanticWarning,
      };
    }

    const memories = await this.repos.memories.findAccessibleByIds(
      [...ids],
      workspaceId,
      principal.user.id,
      filters,
    );
    const textMap = new Map(textCandidates.map((candidate) => [candidate.memoryId, candidate]));
    const results: MemorySearchResult[] = [];
    const useSemantic = input.mode !== "text" && semanticAvailable;
    const queryLower = input.query.toLowerCase();

    for (const memory of memories) {
      const textCandidate = textMap.get(memory.id);
      const semanticScore = vectorScores.get(memory.id) ?? 0;
      let textScore = 0;
      const matchedFields: string[] = [];
      if (textCandidate) {
        const rankScore = Math.min(1, Math.log1p(textCandidate.rank * 20) / 3);
        textScore =
          0.35 * rankScore +
          0.25 * Math.min(1, textCandidate.wordSimilarity) +
          0.2 * Math.min(1, textCandidate.similarity * 1.5);
        if (textCandidate.titleMatch) {
          textScore += 0.15;
          matchedFields.push("título");
        }
        if (textCandidate.contentMatch) {
          textScore += 0.1;
          matchedFields.push("conteúdo");
        }
        if (textCandidate.tagMatch) {
          textScore += 0.15;
          matchedFields.push("tag");
        }
        if (memory.tags.some((tag) => queryLower.includes(tag))) {
          textScore += 0.05;
          matchedFields.push("tags");
        }
        textScore = Math.min(1, textScore);
      }
      const ageDays = Math.max(
        0,
        (Date.now() - new Date(memory.updatedAt).getTime()) / (24 * 60 * 60 * 1000),
      );
      const recencyScore = Math.exp(-ageDays / 120);
      const importanceScore = (memory.importance - 1) / 4;
      const projectScore = input.projectId
        ? memory.projectId === input.projectId
          ? 1
          : 0
        : memory.projectId
          ? 0.4
          : 0;
      const weights =
        input.mode === "semantic" && useSemantic
          ? { semantic: 0.78, text: 0, recency: 0.1, importance: 0.08, project: 0.04 }
          : useSemantic
            ? { semantic: 0.55, text: 0.27, recency: 0.08, importance: 0.06, project: 0.04 }
            : { semantic: 0, text: 0.72, recency: 0.14, importance: 0.1, project: 0.04 };
      let finalScore =
        weights.semantic * semanticScore +
        weights.text * textScore +
        weights.recency * recencyScore +
        weights.importance * importanceScore +
        weights.project * projectScore;
      if (memory.pinned) finalScore += 0.03;
      finalScore = Math.max(0, Math.min(1, finalScore));
      if (input.mode === "semantic" && semanticScore === 0) continue;
      if (input.mode === "text" && !textCandidate) continue;

      const reasons: string[] = [];
      if (semanticScore > 0.45) reasons.push("semelhança semântica com a consulta");
      if (textScore > 0.2) reasons.push("correspondência textual");
      if (matchedFields.length > 0) reasons.push(`termo no ${matchedFields.join("/")}`);
      if (importanceScore >= 0.5) reasons.push("marcada como importante");
      if (recencyScore > 0.7) reasons.push("atualizada recentemente");
      if (input.projectId && memory.projectId === input.projectId) {
        reasons.push("pertence ao projeto consultado");
      }
      if (reasons.length === 0) reasons.push("relação indireta com a consulta");

      const explain: SearchExplain = {
        semanticScore: Number(semanticScore.toFixed(4)),
        textScore: Number(textScore.toFixed(4)),
        importanceScore: Number(importanceScore.toFixed(4)),
        recencyScore: Number(recencyScore.toFixed(4)),
        projectScore: Number(projectScore.toFixed(4)),
        finalScore: Number(finalScore.toFixed(4)),
        matchedFields,
        reason: reasons.join("; "),
        semanticModel: useSemantic ? semanticModel : null,
      };
      results.push({ memory, score: finalScore, explain });
    }

    results.sort((a, b) => b.score - a.score);
    await this.activity.log({
      workspaceId,
      userId: principal.user.id,
      actorType: principal.authType === "api_key" ? "agent" : "user",
      action: "search.performed",
      resourceType: "search",
      resourceId: null,
      metadata: {
        query: input.query.slice(0, 400),
        mode: input.mode,
        results: results.length,
        semanticAvailable,
      },
    });
    return {
      results: results.slice(0, input.limit),
      total: results.length,
      mode: input.mode,
      semanticAvailable,
      elapsedMs: Date.now() - started,
      query: input.query,
      semanticWarning,
    };
  }

  async listMemories(
    principal: Principal,
    workspaceId: string,
    filters: MemoryListFilters,
  ): Promise<Paginated<Memory>> {
    await this.access.requireMembership(principal, workspaceId);
    const { memories, total } = await this.repos.memories.listAccessible(
      workspaceId,
      principal.user.id,
      filters,
    );
    return {
      items: memories,
      page: filters.page,
      pageSize: filters.pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / filters.pageSize)),
    };
  }

  async getMemory(principal: Principal, memoryId: string): Promise<Memory> {
    const memory = await this.repos.memories.findAccessibleById(memoryId, principal.user.id);
    if (!memory) throw AetherError.notFound("Memória");
    if (principal.authType === "api_key" && principal.keyWorkspaceId !== memory.workspaceId) {
      throw AetherError.notFound("Memória");
    }
    return memory;
  }

  async getHistory(principal: Principal, memoryId: string): Promise<MemoryVersion[]> {
    await this.getMemory(principal, memoryId);
    return this.repos.memories.listVersions(memoryId);
  }

  async getRelated(
    principal: Principal,
    memoryId: string,
  ): Promise<Array<{ relationId: string; relationType: string; memory: Memory }>> {
    const memory = await this.getMemory(principal, memoryId);
    const relations = await this.repos.memories.listRelations(
      memoryId,
      memory.workspaceId,
      principal.user.id,
    );
    return relations.map((relation) => ({
      relationId: relation.id,
      relationType: relation.relationType,
      memory: relation.related,
    }));
  }

  async getPermissions(
    principal: Principal,
    memoryId: string,
  ): Promise<MemoryPermissionsInfo> {
    const memory = await this.getMemory(principal, memoryId);
    const owner = await this.repos.users.findById(memory.ownerId);
    if (!owner) throw AetherError.notFound("Proprietário");
    const workspaceRole =
      (await this.repos.workspaces.getMemberRole(memory.workspaceId, principal.user.id)) ??
      "member";
    const members = await this.repos.workspaces.listMembers(memory.workspaceId);
    const project = memory.projectId ? await this.repos.projects.findById(memory.projectId) : null;
    const projectMembers = memory.projectId
      ? await this.repos.projects.listMembers(memory.projectId)
      : [];
    const ownKeys = await this.repos.apiKeys.list(memory.workspaceId, principal.user.id);
    const canEdit =
      memory.ownerId === principal.user.id ||
      (["owner", "admin"].includes(workspaceRole) && memory.visibility !== "private");
    const explanation =
      memory.visibility === "private"
        ? "Somente o proprietário da memória e agentes autorizados por ele."
        : memory.visibility === "project"
          ? "Membros do projeto, administradores do workspace e o proprietário."
          : "Todos os membros do workspace.";
    return {
      memoryId,
      visibility: memory.visibility,
      owner: { id: owner.id, name: owner.name, email: owner.email },
      workspaceRole,
      project: project
        ? { id: project.id, name: project.name, visibility: project.visibility }
        : null,
      projectMembers: projectMembers.map((member) => ({
        userId: member.userId,
        name: member.name,
        email: member.email,
        role: member.role,
      })),
      workspaceMemberCount: members.length,
      canEdit,
      canDelete: canEdit,
      ownApiKeys: ownKeys
        .filter((key) => !key.revokedAt)
        .map((key) => ({
          id: key.id,
          name: key.name,
          scopes: key.scopes,
          lastUsedAt: key.lastUsedAt,
        })),
      explanation,
    };
  }

  async globalSearch(
    principal: Principal,
    workspaceId: string,
    query: string,
    limit: number,
  ): Promise<GlobalSearchResult> {
    await this.access.requireMembership(principal, workspaceId);
    const memories = await this.search(principal, workspaceId, {
      query,
      projectId: undefined,
      category: undefined,
      tags: undefined,
      visibility: undefined,
      from: undefined,
      to: undefined,
      mode: "text",
      limit,
      minImportance: undefined,
      includeArchived: false,
      includeNeedsReview: true,
    });
    const projects = await this.repos.projects.listForUser(workspaceId, principal.user.id);
    const lower = query.toLowerCase();
    const matchedProjects = projects
      .filter(
        (project) =>
          project.name.toLowerCase().includes(lower) ||
          project.description.toLowerCase().includes(lower) ||
          project.tags.some((tag) => tag.toLowerCase().includes(lower)),
      )
      .slice(0, limit);
    const activity = await this.repos.activity.list(workspaceId, {}, 1, 50);
    const matchedActivity = activity.items
      .filter(
        (event) =>
          event.action.toLowerCase().includes(lower) ||
          event.resourceType.toLowerCase().includes(lower) ||
          JSON.stringify(event.metadata).toLowerCase().includes(lower),
      )
      .slice(0, limit);
    return {
      query,
      memories: memories.results,
      projects: matchedProjects,
      activity: matchedActivity,
    };
  }

  async overview(principal: Principal, workspaceId: string): Promise<OverviewStats> {
    await this.access.requireMembership(principal, workspaceId);
    const [counts, projects, providers, apiKeyCount, searchCount, recentMemories, recentActivity, categories, byDay, health] =
      await Promise.all([
        this.repos.memories.counts(workspaceId, principal.user.id),
        this.repos.projects.listForUser(workspaceId, principal.user.id),
        this.repos.providers.list(workspaceId),
        this.repos.apiKeys.countActive(workspaceId),
        this.repos.activity.countByActionPrefix(workspaceId, "search."),
        this.repos.memories.listRecent(workspaceId, principal.user.id, 8),
        this.repos.activity.recent(workspaceId, 8),
        this.repos.memories.categoryBreakdown(workspaceId, principal.user.id),
        this.repos.activity.byDay(workspaceId),
        this.memoryHealth(principal, workspaceId),
      ]);
    return {
      workspaceId,
      memoryCount: counts.active,
      activeMemoryCount: counts.active,
      projectCount: projects.filter((project) => !project.archivedAt).length,
      integrationCount: apiKeyCount,
      providerCount: providers.length,
      searchCount,
      pendingEmbeddings: counts.pendingEmbeddings,
      openConflicts: health.openConflicts,
      storageBytes: counts.storageBytes,
      memoriesThisWeek: counts.thisWeek,
      recentMemories,
      recentActivity,
      categoryBreakdown: categories,
      activityByDay: byDay,
      health,
    };
  }

  async memoryHealth(principal: Principal, workspaceId: string): Promise<MemoryHealth> {
    await this.access.requireMembership(principal, workspaceId);
    const [counts, conflicts, suggestions, candidates] = await Promise.all([
      this.repos.memories.counts(workspaceId, principal.user.id),
      this.repos.memories.listOpenConflicts(workspaceId, principal.user.id),
      this.repos.memories.listSuggestions(workspaceId, principal.user.id),
      this.repos.memories.candidatesForAnalysis(workspaceId, principal.user.id, undefined, 200),
    ]);
    const duplicateGroups: Array<{ ids: string[]; score: number; title: string }> = [];
    const seen = new Set<string>();
    for (let i = 0; i < candidates.length; i += 1) {
      const left = candidates[i];
      if (!left) continue;
      for (let j = i + 1; j < candidates.length; j += 1) {
        const right = candidates[j];
        if (!right) continue;
        if ((left.projectId ?? null) !== (right.projectId ?? null)) continue;
        if (seen.has(left.id) && seen.has(right.id)) continue;
        const score = textSimilarity(left.content, right.content);
        if (score >= 0.9) {
          duplicateGroups.push({
            ids: [left.id, right.id],
            score: Number(score.toFixed(3)),
            title: left.title,
          });
          seen.add(left.id);
          seen.add(right.id);
        }
      }
      if (duplicateGroups.length >= 8) break;
    }
    const items: MemoryHealthItem[] = [];
    if (conflicts.length > 0) {
      items.push({
        kind: "conflict",
        severity: "danger",
        title: `${conflicts.length} conflito(s) aguardando revisão`,
        description:
          "Memórias com possíveis contradições não são retornadas na busca padrão até serem revisadas.",
        memoryIds: conflicts.flatMap((conflict) => [conflict.memoryId, conflict.conflictingMemoryId]),
        action: "Revisar conflitos",
      });
    }
    if (duplicateGroups.length > 0) {
      items.push({
        kind: "duplicate",
        severity: "warning",
        title: `${duplicateGroups.length} possível(is) grupo(s) de duplicatas`,
        description: "Memórias com conteúdo muito semelhante podem ser consolidadas.",
        memoryIds: duplicateGroups.flatMap((group) => group.ids),
        action: "Revisar duplicatas",
      });
    }
    if (counts.pendingEmbeddings > 0) {
      items.push({
        kind: "pending_embedding",
        severity: "info",
        title: `${counts.pendingEmbeddings} memória(s) sem embedding`,
        description:
          "A busca textual continua funcionando. Configure um provedor de embeddings para habilitar a busca semântica.",
        memoryIds: [],
        action: "Configurar provedor",
      });
    }
    if (counts.failedEmbeddings > 0) {
      items.push({
        kind: "pending_embedding",
        severity: "warning",
        title: `${counts.failedEmbeddings} embedding(s) com falha`,
        description: "Verifique o provedor de embeddings e solicite uma reindexação.",
        memoryIds: [],
        action: "Reindexar",
      });
    }
    if (counts.stale > 0) {
      items.push({
        kind: "stale",
        severity: "info",
        title: `${counts.stale} memória(s) sem atualização há mais de 120 dias`,
        description: "Revise informações antigas que ainda são relevantes.",
        memoryIds: [],
        action: "Revisar memórias antigas",
      });
    }
    if (counts.unverified > 0) {
      items.push({
        kind: "unverified",
        severity: "info",
        title: `${counts.unverified} memória(s) não verificada(s)`,
        description: "Memórias criadas por agentes ou importações mantêm sua origem registrada.",
        memoryIds: [],
        action: "Revisar origem",
      });
    }
    if (suggestions.length > 0) {
      items.push({
        kind: "unverified",
        severity: "warning",
        title: `${suggestions.length} sugestão(ões) de atualização pendente(s)`,
        description: "Agentes sugeriram atualizações; nenhuma foi aplicada automaticamente.",
        memoryIds: suggestions.map((suggestion) => suggestion.memoryId),
        action: "Revisar sugestões",
      });
    }
    return {
      totalActive: counts.active,
      staleCount: counts.stale,
      duplicateGroups: duplicateGroups.length,
      openConflicts: conflicts.length,
      unverifiedCount: counts.unverified,
      pendingEmbeddings: counts.pendingEmbeddings,
      failedEmbeddings: counts.failedEmbeddings,
      orphanCount: 0,
      items: items.slice(0, 20),
    };
  }

  async listConflicts(principal: Principal, workspaceId: string) {
    await this.access.requireMembership(principal, workspaceId);
    return this.repos.memories.listOpenConflicts(workspaceId, principal.user.id);
  }

  async listSuggestions(principal: Principal, workspaceId: string): Promise<MemorySuggestion[]> {
    await this.access.requireMembership(principal, workspaceId);
    return this.repos.memories.listSuggestions(workspaceId, principal.user.id);
  }

  async timeline(
    principal: Principal,
    workspaceId: string,
    projectId: string | undefined,
  ): Promise<Array<MemoryVersion & { memoryTitle: string; statusNow: string }>> {
    await this.access.requireMembership(principal, workspaceId);
    if (projectId) await this.access.requireProject(principal, projectId);
    return this.repos.memories.timeline(workspaceId, principal.user.id, projectId, 80);
  }

  async graph(
    principal: Principal,
    workspaceId: string,
    projectId: string | undefined,
    limit: number,
  ): Promise<GraphData> {
    await this.access.requireMembership(principal, workspaceId);
    if (projectId) await this.access.requireProject(principal, projectId);
    const memories = await this.repos.memories.graphMemories(
      workspaceId,
      principal.user.id,
      projectId,
      limit,
    );
    const [projects, relations] = await Promise.all([
      this.repos.projects.listForUser(workspaceId, principal.user.id),
      this.repos.memories.relationsForMemories(
        memories.map((memory) => memory.id),
        principal.user.id,
      ),
    ]);
    const memoryIds = new Set(memories.map((memory) => memory.id));
    const nodes: GraphNode[] = [];
    const edges: GraphEdge[] = [];
    const tagCounts = new Map<string, number>();
    for (const memory of memories) {
      nodes.push({
        id: `memory:${memory.id}`,
        label: memory.title,
        type: "memory",
        category: memory.category,
        importance: memory.importance,
      });
      for (const tag of memory.tags) {
        tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1);
      }
    }
    const projectNodes = new Set<string>();
    for (const memory of memories) {
      if (!memory.project_id || !memory.project_name) continue;
      const nodeId = `project:${memory.project_id}`;
      if (!projectNodes.has(nodeId)) {
        projectNodes.add(nodeId);
        nodes.push({
          id: nodeId,
          label: memory.project_name,
          type: "project",
        });
      }
      edges.push({
        id: `contains:${memory.id}`,
        source: nodeId,
        target: `memory:${memory.id}`,
        type: "contains",
        weight: 1,
      });
    }
    if (!projectId) {
      for (const project of projects) {
        const nodeId = `project:${project.id}`;
        if (projectNodes.has(nodeId)) continue;
        projectNodes.add(nodeId);
        nodes.push({ id: nodeId, label: project.name, type: "project" });
      }
    }
    const topTags = [...tagCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 60);
    for (const [tag, count] of topTags) {
      nodes.push({ id: `tag:${tag}`, label: tag, type: "tag" });
      for (const memory of memories) {
        if (memory.tags.includes(tag)) {
          edges.push({
            id: `tagged:${memory.id}:${tag}`,
            source: `memory:${memory.id}`,
            target: `tag:${tag}`,
            type: "tagged",
            weight: count,
          });
        }
      }
    }
    for (const relation of relations) {
      if (!memoryIds.has(relation.fromMemoryId) || !memoryIds.has(relation.toMemoryId)) continue;
      edges.push({
        id: `relation:${relation.id}`,
        source: `memory:${relation.fromMemoryId}`,
        target: `memory:${relation.toMemoryId}`,
        type: "related",
        weight: 2,
      });
    }
    return {
      nodes: nodes.slice(0, 600),
      edges,
      generatedAt: new Date().toISOString(),
    };
  }
}
