import { randomUUID } from "node:crypto";
import {
  AetherError,
  analyzeMemory,
  hasScope,
  scanForSafetyIssues,
  suggestRelations,
  summarizeText,
  type ApiScope,
  type ConflictCandidate,
  type CreateMemoryInput,
  type DuplicateCandidate,
  type ExistingMemoryCandidate,
  type Memory,
  type MemoryAnalysis,
  type MemoryConflict,
  type MemorySuggestion,
  type MemoryVersion,
  type MemoryVisibility,
  type SourceType,
  type UpdateMemoryInput,
  type VerificationState,
} from "@aether/core";
import {
  createRepositories,
  type MemoryUpdateData,
  type Repositories,
  type SqlDatabase,
} from "@aether/db";
import { AccessService } from "./access.js";
import { ActivityService } from "./activity.js";
import type { Principal } from "./types.js";

export interface MemoryCreateResult {
  memory: Memory;
  analysis: MemoryAnalysis;
  conflicts: MemoryConflict[];
}

export interface MemoryUpdateResult {
  memory: Memory;
  analysis: MemoryAnalysis;
  conflicts: MemoryConflict[];
}

export interface MemoryDetail {
  memory: Memory;
  versions: MemoryVersion[];
  conflicts: MemoryConflict[];
  related: Array<{ relationId: string; relationType: string; memory: Memory }>;
  canEdit: boolean;
  canDelete: boolean;
}

export class MemoryService {
  constructor(
    private readonly db: SqlDatabase,
    private readonly repos: Repositories,
    private readonly access: AccessService,
    private readonly activity: ActivityService,
  ) {}

  private requireScope(principal: Principal, scope: ApiScope): void {
    if (principal.authType === "api_key" && !hasScope(principal.scopes, scope)) {
      throw AetherError.forbidden(`A chave de API não possui o escopo ${scope}.`);
    }
  }

  private sourceTypeFor(principal: Principal): SourceType {
    return principal.authType === "api_key" ? "agent" : "user";
  }

  private verificationFor(principal: Principal): VerificationState {
    return principal.authType === "api_key" ? "ai_extracted" : "user_confirmed";
  }

  private candidate(memory: Memory): ExistingMemoryCandidate {
    return {
      id: memory.id,
      title: memory.title,
      content: memory.content,
      tags: memory.tags,
      category: memory.category,
      updatedAt: memory.updatedAt,
    };
  }

  private async candidates(
    principal: Principal,
    workspaceId: string,
    excludeId?: string,
  ): Promise<ExistingMemoryCandidate[]> {
    const memories = await this.repos.memories.candidatesForAnalysis(
      workspaceId,
      principal.user.id,
      excludeId,
    );
    return memories.map((memory) => this.candidate(memory));
  }

  private async workspaceFor(principal: Principal, workspaceId: string) {
    const workspace = await this.access.resolveWorkspace(principal, workspaceId);
    if (workspace.id !== workspaceId) {
      throw AetherError.forbidden("Workspace inválido para esta operação.");
    }
    return workspace;
  }

  private async validateProject(
    principal: Principal,
    workspaceId: string,
    projectId: string | null | undefined,
    visibility: MemoryVisibility,
    options: { write?: boolean } = { write: true },
  ): Promise<string | null> {
    if (visibility === "project" && !projectId) {
      throw AetherError.badRequest("Memórias com visibilidade de projeto exigem projectId.");
    }
    if (!projectId) return null;
    const access = await this.access.requireProject(
      principal,
      projectId,
      options.write === false ? {} : { write: true },
    );
    if (access.project.workspaceId !== workspaceId) {
      throw AetherError.badRequest("O projeto pertence a outro workspace.");
    }
    return access.project.id;
  }

  /**
   * Editing is intentionally narrower than reading: a workspace admin may edit
   * non-private memories, while a private memory remains owner-only.
   */
  async canModify(principal: Principal, memory: Memory): Promise<boolean> {
    if (memory.ownerId === principal.user.id) return true;
    const workspaceRole = await this.repos.workspaces.getMemberRole(
      memory.workspaceId,
      principal.user.id,
    );
    if (!workspaceRole) return false;
    if (memory.visibility !== "private" && ["owner", "admin"].includes(workspaceRole)) {
      return true;
    }
    if (memory.visibility === "project" && memory.projectId) {
      const projectRole = await this.repos.projects.getMemberRole(
        memory.projectId,
        principal.user.id,
      );
      return projectRole === "owner" || projectRole === "admin";
    }
    return false;
  }

  private assertKeyWorkspace(principal: Principal, workspaceId: string): void {
    if (principal.authType === "api_key" && principal.keyWorkspaceId !== workspaceId) {
      throw AetherError.notFound("Memória");
    }
  }

  private async assertCanModify(principal: Principal, memory: Memory): Promise<void> {
    this.assertKeyWorkspace(principal, memory.workspaceId);
    if (!(await this.canModify(principal, memory))) {
      throw AetherError.forbidden("Você não pode alterar esta memória.");
    }
  }

  private async recordConflicts(
    tx: SqlDatabase,
    workspaceId: string,
    memoryId: string,
    conflicts: ConflictCandidate[],
  ): Promise<void> {
    const txRepos = createRepositories(tx);
    for (const conflict of conflicts) {
      await txRepos.memories.createConflict({
        id: randomUUID(),
        workspaceId,
        memoryId,
        conflictingMemoryId: conflict.memoryId,
        severity: conflict.severity,
        reason: conflict.reason,
        details: conflict.details,
      });
    }
  }

  private async linkSuggestedRelations(
    tx: SqlDatabase,
    workspaceId: string,
    memory: Memory,
    analysis: MemoryAnalysis,
    existing: ExistingMemoryCandidate[],
  ): Promise<void> {
    const suggestions = suggestRelations(memory.content, memory.tags, existing, 5);
    const txRepos = createRepositories(tx);
    for (const suggestion of suggestions) {
      if (suggestion.memoryId === memory.id || suggestion.score < 0.62) continue;
      await txRepos.memories.linkRelation({
        id: randomUUID(),
        workspaceId,
        fromMemoryId: memory.id,
        toMemoryId: suggestion.memoryId,
        relationType: "related",
        createdBy: memory.ownerId,
      });
    }
    void analysis;
  }

  private async insertVersion(
    tx: SqlDatabase,
    memory: Memory,
    changedBy: string,
    changeType: "created" | "updated" | "restored" | "imported",
    changeNote: string | null,
  ): Promise<void> {
    const txRepos = createRepositories(tx);
    await txRepos.memories.insertVersion({
      id: randomUUID(),
      memoryId: memory.id,
      workspaceId: memory.workspaceId,
      version: memory.version,
      title: memory.title,
      content: memory.content,
      category: memory.category,
      tags: memory.tags,
      importance: memory.importance,
      status: memory.status,
      visibility: memory.visibility,
      changedBy,
      changeType,
      changeNote,
    });
  }

  private duplicateError(candidates: DuplicateCandidate[]): AetherError {
    return new AetherError(
      "DUPLICATE_MEMORY",
      "Já existe uma memória muito semelhante. Revise os candidatos antes de criar outra.",
      409,
      { details: { candidates } },
    );
  }

  async analyze(
    principal: Principal,
    workspaceId: string,
    input: {
      content: string;
      title?: string;
      category?: CreateMemoryInput["category"];
      tags?: string[];
      projectId?: string | null;
    },
  ): Promise<MemoryAnalysis> {
    await this.workspaceFor(principal, workspaceId);
    await this.validateProject(
      principal,
      workspaceId,
      input.projectId,
      input.projectId ? "project" : "private",
      { write: false },
    );
    const existing = await this.candidates(principal, workspaceId);
    return analyzeMemory(
      {
        content: input.content,
        title: input.title,
        category: input.category,
        tags: input.tags,
      },
      existing,
    );
  }

  async create(
    principal: Principal,
    workspaceId: string,
    input: CreateMemoryInput,
  ): Promise<MemoryCreateResult> {
    this.requireScope(principal, "memory:write");
    await this.workspaceFor(principal, workspaceId);
    const projectId = await this.validateProject(
      principal,
      workspaceId,
      input.projectId,
      input.visibility,
    );
    const existing = await this.candidates(principal, workspaceId);
    const analysis = analyzeMemory(
      {
        content: input.content,
        title: input.title,
        category: input.category,
        tags: input.tags,
      },
      existing,
    );
    const strongDuplicate = analysis.duplicateCandidates.find(
      (candidate) => candidate.score >= 0.92,
    );
    if (strongDuplicate && !input.confirmCreate) {
      throw this.duplicateError(analysis.duplicateCandidates);
    }
    const safety = scanForSafetyIssues(input.content);
    const hasConflicts = analysis.conflicts.length > 0;
    const status =
      hasConflicts && !input.allowConflict ? "needs_review" : input.status;
    const sourceType = input.sourceType ?? this.sourceTypeFor(principal);
    const verification = input.verification ?? this.verificationFor(principal);
    const memoryId = randomUUID();

    const memory = await this.db.transaction(async (tx) => {
      const txRepos = createRepositories(tx);
      const inserted = await txRepos.memories.insert({
        id: memoryId,
        workspaceId,
        projectId,
        ownerId: principal.user.id,
        createdBy: principal.user.id,
        category: analysis.category,
        title: analysis.title,
        content: analysis.normalizedContent,
        summary: summarizeText(analysis.normalizedContent, 280),
        tags: analysis.tags,
        importance: input.importance,
        status,
        visibility: input.visibility,
        verification,
        sourceType,
        sourceRef: input.sourceRef ?? null,
        confidence: sourceType === "user" ? 0.95 : sourceType === "agent" ? 0.8 : 0.7,
        pinned: input.pinned,
        metadata: input.metadata,
        safetyFlags: [...new Set([...analysis.safetyFlags, ...safety.flags])],
      });
      await this.insertVersion(tx, inserted, principal.user.id, "created", null);
      await this.recordConflicts(tx, workspaceId, inserted.id, analysis.conflicts);
      await this.linkSuggestedRelations(tx, workspaceId, inserted, analysis, existing);
      return inserted;
    });

    await this.repos.memories.enqueueEmbedding(memory.id, workspaceId);
    await this.activity.log({
      workspaceId,
      userId: principal.user.id,
      actorType: sourceType === "agent" ? "agent" : "user",
      action: "memory.created",
      resourceType: "memory",
      resourceId: memory.id,
      metadata: {
        category: memory.category,
        visibility: memory.visibility,
        status: memory.status,
        conflictCount: analysis.conflicts.length,
      },
    });
    const conflicts = await this.repos.memories.listConflictsForMemory(memory.id);
    return { memory, analysis, conflicts };
  }

  async update(
    principal: Principal,
    memoryId: string,
    input: UpdateMemoryInput,
  ): Promise<MemoryUpdateResult> {
    this.requireScope(principal, "memory:write");
    const existing = await this.repos.memories.findAccessibleById(memoryId, principal.user.id);
    if (!existing) throw AetherError.notFound("Memória");
    await this.assertCanModify(principal, existing);
    if (input.expectedVersion !== undefined && input.expectedVersion !== existing.version) {
      throw new AetherError(
        "VERSION_CONFLICT",
        "A memória foi alterada por outra pessoa. Recarregue antes de salvar.",
        409,
        {
          details: {
            expectedVersion: input.expectedVersion,
            currentVersion: existing.version,
            currentUpdatedAt: existing.updatedAt,
          },
        },
      );
    }
    const nextVisibility = input.visibility ?? existing.visibility;
    const projectId = await this.validateProject(
      principal,
      existing.workspaceId,
      input.projectId === undefined ? existing.projectId : input.projectId,
      nextVisibility,
    );
    const content = input.content ?? existing.content;
    const title = input.title ?? existing.title;
    const category = input.category ?? existing.category;
    const tags = input.tags ?? existing.tags;
    const existingCandidates = await this.candidates(principal, existing.workspaceId, memoryId);
    const analysis = analyzeMemory({ content, title, category, tags }, existingCandidates);
    const strongDuplicate = analysis.duplicateCandidates.find(
      (candidate) => candidate.score >= 0.92,
    );
    if (strongDuplicate && !input.allowConflict) {
      throw this.duplicateError(analysis.duplicateCandidates);
    }
    const contentChanged =
      title !== existing.title ||
      content !== existing.content ||
      category !== existing.category ||
      tags.join("\u0000") !== existing.tags.join("\u0000");
    const status =
      analysis.conflicts.length > 0 && !input.allowConflict
        ? "needs_review"
        : (input.status ?? existing.status);
    const safety = scanForSafetyIssues(content);
    const data: MemoryUpdateData = {
      projectId,
      category: analysis.category,
      title: analysis.title,
      content: analysis.normalizedContent,
      summary: summarizeText(analysis.normalizedContent, 280),
      tags: analysis.tags,
      importance: input.importance ?? existing.importance,
      status,
      visibility: nextVisibility,
      verification: input.verification ?? existing.verification,
      pinned: input.pinned ?? existing.pinned,
      metadata: input.metadata ?? existing.metadata,
      safetyFlags: [...new Set([...analysis.safetyFlags, ...safety.flags])],
    };
    const updated = await this.db.transaction(async (tx) => {
      const txRepos = createRepositories(tx);
      const result = await txRepos.memories.update(
        memoryId,
        existing.version,
        data,
        contentChanged,
      );
      if (!result) {
        throw new AetherError(
          "VERSION_CONFLICT",
          "A memória foi alterada por outra pessoa. Recarregue antes de salvar.",
          409,
        );
      }
      await this.insertVersion(
        tx,
        result,
        principal.user.id,
        "updated",
        input.changeNote ?? null,
      );
      await this.recordConflicts(tx, existing.workspaceId, memoryId, analysis.conflicts);
      return result;
    });
    if (contentChanged) {
      await this.repos.memories.enqueueEmbedding(updated.id, updated.workspaceId);
    }
    await this.activity.log({
      workspaceId: updated.workspaceId,
      userId: principal.user.id,
      actorType: principal.authType === "api_key" ? "agent" : "user",
      action: "memory.updated",
      resourceType: "memory",
      resourceId: updated.id,
      metadata: {
        version: updated.version,
        contentChanged,
        conflictCount: analysis.conflicts.length,
      },
    });
    const conflicts = await this.repos.memories.listConflictsForMemory(updated.id);
    return { memory: updated, analysis, conflicts };
  }

  async softDelete(principal: Principal, memoryId: string): Promise<void> {
    this.requireScope(principal, "memory:delete");
    const memory = await this.repos.memories.findAccessibleById(memoryId, principal.user.id);
    if (!memory) throw AetherError.notFound("Memória");
    await this.assertCanModify(principal, memory);
    const deleted = await this.repos.memories.softDelete(memoryId);
    if (!deleted) throw AetherError.notFound("Memória");
    await this.activity.log({
      workspaceId: memory.workspaceId,
      userId: principal.user.id,
      actorType: principal.authType === "api_key" ? "agent" : "user",
      action: "memory.trashed",
      resourceType: "memory",
      resourceId: memoryId,
      metadata: {},
    });
  }

  async restore(principal: Principal, memoryId: string): Promise<Memory> {
    this.requireScope(principal, "memory:delete");
    const memory = await this.repos.memories.findAccessibleById(memoryId, principal.user.id, {
      includeDeleted: true,
    });
    if (!memory || !memory.deletedAt) throw AetherError.notFound("Memória na lixeira");
    await this.assertCanModify(principal, memory);
    const restored = await this.repos.memories.restore(memoryId);
    if (!restored) throw AetherError.conflict("A memória não está na lixeira.");
    const refreshed = await this.repos.memories.findAccessibleById(memoryId, principal.user.id);
    if (!refreshed) throw AetherError.notFound("Memória");
    await this.activity.log({
      workspaceId: memory.workspaceId,
      userId: principal.user.id,
      actorType: principal.authType === "api_key" ? "agent" : "user",
      action: "memory.restored",
      resourceType: "memory",
      resourceId: memoryId,
    });
    return refreshed;
  }

  async purge(principal: Principal, memoryId: string, confirmation: string): Promise<void> {
    this.requireScope(principal, "memory:delete");
    if (confirmation !== "EXCLUIR") {
      throw AetherError.badRequest("Confirmação inválida. Digite EXCLUIR.");
    }
    const memory = await this.repos.memories.findAccessibleById(memoryId, principal.user.id, {
      includeDeleted: true,
    });
    if (!memory) throw AetherError.notFound("Memória");
    await this.assertCanModify(principal, memory);
    if (!memory.deletedAt) {
      throw AetherError.badRequest("Mova a memória para a lixeira antes de excluí-la definitivamente.");
    }
    await this.repos.memories.purge(memoryId);
    await this.activity.log({
      workspaceId: memory.workspaceId,
      userId: principal.user.id,
      actorType: principal.authType === "api_key" ? "agent" : "user",
      action: "memory.purged",
      resourceType: "memory",
      resourceId: memoryId,
    });
  }

  async restoreVersion(
    principal: Principal,
    memoryId: string,
    versionNumber: number,
  ): Promise<Memory> {
    this.requireScope(principal, "memory:write");
    const memory = await this.repos.memories.findAccessibleById(memoryId, principal.user.id);
    if (!memory) throw AetherError.notFound("Memória");
    await this.assertCanModify(principal, memory);
    const versions = await this.repos.memories.listVersions(memoryId);
    const version = versions.find((item) => item.version === versionNumber);
    if (!version) throw AetherError.notFound("Versão");
    const analysis = analyzeMemory(
      {
        content: version.content,
        title: version.title,
        category: version.category,
        tags: version.tags,
      },
      await this.candidates(principal, memory.workspaceId, memoryId),
    );
    const updated = await this.db.transaction(async (tx) => {
      const txRepos = createRepositories(tx);
      const result = await txRepos.memories.update(
        memoryId,
        memory.version,
        {
          projectId: memory.projectId,
          category: version.category,
          title: version.title,
          content: version.content,
          summary: summarizeText(version.content, 280),
          tags: version.tags,
          importance: version.importance,
          status: analysis.conflicts.length > 0 ? "needs_review" : "active",
          visibility: version.visibility,
          verification: memory.verification,
          pinned: memory.pinned,
          metadata: memory.metadata,
          safetyFlags: analysis.safetyFlags,
        },
        true,
      );
      if (!result) {
        throw new AetherError("VERSION_CONFLICT", "A memória foi alterada por outra pessoa.", 409);
      }
      await this.insertVersion(
        tx,
        result,
        principal.user.id,
        "restored",
        `Conteúdo restaurado da versão ${versionNumber}.`,
      );
      return result;
    });
    await this.repos.memories.enqueueEmbedding(updated.id, updated.workspaceId);
    await this.activity.log({
      workspaceId: memory.workspaceId,
      userId: principal.user.id,
      actorType: principal.authType === "api_key" ? "agent" : "user",
      action: "memory.version_restored",
      resourceType: "memory",
      resourceId: memoryId,
      metadata: { restoredFrom: versionNumber, newVersion: updated.version },
    });
    return updated;
  }

  async detail(principal: Principal, memoryId: string): Promise<MemoryDetail> {
    const memory = await this.repos.memories.findAccessibleById(memoryId, principal.user.id);
    if (!memory) throw AetherError.notFound("Memória");
    this.assertKeyWorkspace(principal, memory.workspaceId);
    const [versions, conflicts, relations, canEdit] = await Promise.all([
      this.repos.memories.listVersions(memoryId),
      this.repos.memories.listConflictsForMemory(memoryId),
      this.repos.memories.listRelations(memoryId, memory.workspaceId, principal.user.id),
      this.canModify(principal, memory),
    ]);
    return {
      memory,
      versions,
      conflicts,
      related: relations.map((relation) => ({
        relationId: relation.id,
        relationType: relation.relationType,
        memory: relation.related,
      })),
      canEdit,
      canDelete: canEdit,
    };
  }

  async addRelation(
    principal: Principal,
    memoryId: string,
    toMemoryId: string,
    relationType: "related" | "supersedes" | "derived_from",
  ): Promise<void> {
    this.requireScope(principal, "memory:write");
    if (memoryId === toMemoryId) throw AetherError.badRequest("Uma memória não pode se relacionar consigo mesma.");
    const from = await this.repos.memories.findAccessibleById(memoryId, principal.user.id);
    if (!from) throw AetherError.notFound("Memória");
    this.assertKeyWorkspace(principal, from.workspaceId);
    const to = await this.repos.memories.findAccessibleById(toMemoryId, principal.user.id);
    if (!to) throw AetherError.notFound("Memória de destino");
    if (from.workspaceId !== to.workspaceId) {
      throw AetherError.badRequest("As memórias pertencem a workspaces diferentes.");
    }
    await this.assertCanModify(principal, from);
    await this.repos.memories.linkRelation({
      id: randomUUID(),
      workspaceId: from.workspaceId,
      fromMemoryId: memoryId,
      toMemoryId,
      relationType,
      createdBy: principal.user.id,
    });
    await this.activity.log({
      workspaceId: from.workspaceId,
      userId: principal.user.id,
      actorType: principal.authType === "api_key" ? "agent" : "user",
      action: "memory.relation_created",
      resourceType: "memory_relation",
      resourceId: memoryId,
      metadata: { toMemoryId, relationType },
    });
  }

  async removeRelation(principal: Principal, memoryId: string, relationId: string): Promise<void> {
    this.requireScope(principal, "memory:write");
    const memory = await this.repos.memories.findAccessibleById(memoryId, principal.user.id);
    if (!memory) throw AetherError.notFound("Memória");
    await this.assertCanModify(principal, memory);
    const deleted = await this.repos.memories.deleteRelation(
      relationId,
      memory.workspaceId,
      principal.user.id,
    );
    if (!deleted) throw AetherError.notFound("Relação");
    await this.activity.log({
      workspaceId: memory.workspaceId,
      userId: principal.user.id,
      actorType: principal.authType === "api_key" ? "agent" : "user",
      action: "memory.relation_removed",
      resourceType: "memory_relation",
      resourceId: relationId,
      metadata: { memoryId },
    });
  }

  async listConflicts(principal: Principal, memoryId: string): Promise<MemoryConflict[]> {
    const memory = await this.repos.memories.findAccessibleById(memoryId, principal.user.id);
    if (!memory) throw AetherError.notFound("Memória");
    this.assertKeyWorkspace(principal, memory.workspaceId);
    return this.repos.memories.listConflictsForMemory(memoryId);
  }

  async resolveConflict(
    principal: Principal,
    conflictId: string,
    resolution: "keep_new" | "keep_old" | "keep_both" | "dismiss",
    note?: string,
  ): Promise<void> {
    this.requireScope(principal, "memory:write");
    const conflict = await this.repos.memories.getConflict(conflictId);
    if (!conflict) throw AetherError.notFound("Conflito");
    if (conflict.status !== "open") throw AetherError.conflict("Este conflito já foi resolvido.");
    const newer = await this.repos.memories.findAccessibleById(
      conflict.memoryId,
      principal.user.id,
    );
    if (!newer) throw AetherError.notFound("Memória");
    this.assertKeyWorkspace(principal, conflict.workspaceId);
    await this.assertCanModify(principal, newer);
    const older = await this.repos.memories.findAccessibleById(
      conflict.conflictingMemoryId,
      principal.user.id,
    );
    const resolutionText = note?.trim() || resolution;
    await this.db.transaction(async (tx) => {
      const txRepos = createRepositories(tx);
      if (resolution === "keep_new" && older) {
        await this.assertCanModify(principal, older);
        await txRepos.memories.setStatus(older.id, "archived");
        await txRepos.memories.linkRelation({
          id: randomUUID(),
          workspaceId: newer.workspaceId,
          fromMemoryId: newer.id,
          toMemoryId: older.id,
          relationType: "supersedes",
          createdBy: principal.user.id,
        });
      } else if (resolution === "keep_old" && older) {
        await txRepos.memories.setStatus(newer.id, "archived");
        await txRepos.memories.linkRelation({
          id: randomUUID(),
          workspaceId: newer.workspaceId,
          fromMemoryId: older.id,
          toMemoryId: newer.id,
          relationType: "supersedes",
          createdBy: principal.user.id,
        });
      } else if (resolution === "keep_both" && older) {
        await txRepos.memories.setStatus(newer.id, "active");
        if (older.status !== "active") await txRepos.memories.setStatus(older.id, "active");
        await txRepos.memories.linkRelation({
          id: randomUUID(),
          workspaceId: newer.workspaceId,
          fromMemoryId: newer.id,
          toMemoryId: older.id,
          relationType: "related",
          createdBy: principal.user.id,
        });
      }
      await txRepos.memories.resolveConflict(
        conflictId,
        resolutionText,
        principal.user.id,
        resolution === "dismiss" ? "dismissed" : "resolved",
      );
    });
    if (resolution === "keep_new" || resolution === "keep_old") {
      await this.refreshReviewStatus(newer.id);
      if (older) await this.refreshReviewStatus(older.id);
    }
    await this.activity.log({
      workspaceId: conflict.workspaceId,
      userId: principal.user.id,
      actorType: principal.authType === "api_key" ? "agent" : "user",
      action: "memory.conflict_resolved",
      resourceType: "memory_conflict",
      resourceId: conflictId,
      metadata: { resolution, memoryId: conflict.memoryId },
    });
  }

  private async refreshReviewStatus(memoryId: string): Promise<void> {
    const memory = await this.repos.memories.findByIdInternal(memoryId);
    if (!memory || memory.status !== "needs_review") return;
    const conflicts = await this.repos.memories.listConflictsForMemory(memoryId);
    if (!conflicts.some((conflict) => conflict.status === "open")) {
      await this.repos.memories.setStatus(memoryId, "active");
    }
  }

  async createSuggestion(
    principal: Principal,
    memoryId: string,
    proposedContent: string,
    rationale: string,
  ): Promise<MemorySuggestion> {
    this.requireScope(principal, "memory:write");
    const memory = await this.repos.memories.findAccessibleById(memoryId, principal.user.id);
    if (!memory) throw AetherError.notFound("Memória");
    this.assertKeyWorkspace(principal, memory.workspaceId);
    if (memory.content.trim() === proposedContent.trim()) {
      throw AetherError.badRequest("A sugestão é idêntica ao conteúdo atual.");
    }
    const suggestionId = randomUUID();
    await this.repos.memories.createSuggestion({
      id: suggestionId,
      memoryId,
      workspaceId: memory.workspaceId,
      proposedContent,
      rationale,
      createdBy: principal.user.id,
    });
    await this.activity.log({
      workspaceId: memory.workspaceId,
      userId: principal.user.id,
      actorType: principal.authType === "api_key" ? "agent" : "user",
      action: "memory.suggestion_created",
      resourceType: "memory_suggestion",
      resourceId: suggestionId,
      metadata: { memoryId },
    });
    const suggestion = await this.repos.memories.getSuggestion(suggestionId);
    if (!suggestion) throw AetherError.notFound("Sugestão");
    return suggestion;
  }

  async resolveSuggestion(
    principal: Principal,
    suggestionId: string,
    resolution: "approve" | "reject",
    note?: string,
  ): Promise<void> {
    this.requireScope(principal, "memory:write");
    const suggestion = await this.repos.memories.getSuggestion(suggestionId);
    if (!suggestion) throw AetherError.notFound("Sugestão");
    if (suggestion.status !== "pending") throw AetherError.conflict("Esta sugestão já foi resolvida.");
    const memory = await this.repos.memories.findAccessibleById(
      suggestion.memoryId,
      principal.user.id,
    );
    if (!memory) throw AetherError.notFound("Memória");
    await this.assertCanModify(principal, memory);
    if (resolution === "approve") {
      await this.update(principal, memory.id, {
        content: suggestion.proposedContent,
        expectedVersion: memory.version,
        changeNote: `Sugestão aprovada${note ? `: ${note}` : ""}`,
        allowConflict: true,
        importance: memory.importance,
      });
    }
    await this.repos.memories.resolveSuggestion(
      suggestionId,
      resolution === "approve" ? "approved" : "rejected",
      principal.user.id,
    );
    await this.activity.log({
      workspaceId: memory.workspaceId,
      userId: principal.user.id,
      actorType: principal.authType === "api_key" ? "agent" : "user",
      action: resolution === "approve" ? "memory.suggestion_approved" : "memory.suggestion_rejected",
      resourceType: "memory_suggestion",
      resourceId: suggestionId,
      metadata: { memoryId: memory.id },
    });
  }
}
