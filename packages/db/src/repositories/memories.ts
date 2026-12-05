import { randomUUID } from "node:crypto";
import type {
  Memory,
  MemoryCategory,
  MemoryConflict,
  MemoryRelation,
  MemoryStatus,
  MemorySuggestion,
  MemoryVersion,
  MemoryVisibility,
  SourceType,
  VerificationState,
} from "@aether/core";
import type { SqlDatabase } from "../database.js";
import { toPgTextArray, toVectorLiteral } from "../database.js";
import { accessibleMemorySql } from "../sql.js";
import {
  asNumber,
  iso,
  mapMemory,
  mapMemoryVersion,
  mapSuggestion,
  type MemoryRow,
  type MemoryVersionRow,
  type SuggestionRow,
} from "../rows.js";

const MEMORY_SELECT = `
  SELECT m.*, p.name AS project_name
  FROM memories m
  LEFT JOIN projects p ON p.id = m.project_id
`;

export interface MemoryInsert {
  id: string;
  workspaceId: string;
  projectId: string | null;
  ownerId: string;
  createdBy: string;
  category: MemoryCategory;
  title: string;
  content: string;
  summary: string | null;
  tags: string[];
  importance: number;
  status: MemoryStatus;
  visibility: MemoryVisibility;
  verification: VerificationState;
  sourceType: SourceType;
  sourceRef: string | null;
  confidence: number;
  pinned: boolean;
  metadata: Record<string, unknown>;
  safetyFlags: string[];
}

export interface MemoryUpdateData {
  projectId: string | null;
  category: MemoryCategory;
  title: string;
  content: string;
  summary: string | null;
  tags: string[];
  importance: number;
  status: MemoryStatus;
  visibility: MemoryVisibility;
  verification: VerificationState;
  pinned: boolean;
  metadata: Record<string, unknown>;
  safetyFlags: string[];
}

export interface VersionInsert {
  id: string;
  memoryId: string;
  workspaceId: string;
  version: number;
  title: string;
  content: string;
  category: MemoryCategory;
  tags: string[];
  importance: number;
  status: MemoryStatus;
  visibility: MemoryVisibility;
  changedBy: string;
  changeType: "created" | "updated" | "restored" | "imported";
  changeNote: string | null;
}

export interface MemoryListFilters {
  query?: string;
  projectId?: string;
  category?: MemoryCategory;
  visibility?: MemoryVisibility;
  status?: MemoryStatus;
  tag?: string;
  pinned?: boolean;
  trashed?: boolean;
  page: number;
  pageSize: number;
  sort: "updated" | "created" | "importance" | "title";
  order: "asc" | "desc";
}

export interface MemoryFilterSql {
  category?: MemoryCategory;
  tags?: string[];
  visibility?: MemoryVisibility;
  projectId?: string;
  from?: string;
  to?: string;
  minImportance?: number;
  includeArchived?: boolean;
  includeNeedsReview?: boolean;
}

export interface EmbeddingJob {
  id: string;
  workspace_id: string;
  memory_id: string;
  attempts: number;
  status: string;
}

export interface EmbeddingRecord {
  memoryId: string;
  model: string;
  dimensions: number;
  provider: string;
  vector: number[];
}

export interface MemoryCounts {
  active: number;
  pendingEmbeddings: number;
  failedEmbeddings: number;
  openConflicts: number;
  storageBytes: number;
  stale: number;
  unverified: number;
  thisWeek: number;
}

export interface GraphMemoryRow {
  id: string;
  title: string;
  project_id: string | null;
  project_name: string | null;
  category: MemoryCategory;
  importance: number;
  tags: string[];
  updated_at: string;
}

export class MemoriesRepository {
  constructor(private readonly db: SqlDatabase) {}

  async insert(data: MemoryInsert): Promise<Memory> {
    const result = await this.db.query<MemoryRow>(
      `INSERT INTO memories
        (id, workspace_id, project_id, owner_id, created_by, category, title, content, summary,
         tags, importance, status, visibility, verification, source_type, source_ref, confidence,
         pinned, metadata, safety_flags, embedding_state)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::text[],$11,$12,$13,$14,$15,$16,$17,$18,$19::jsonb,$20::text[],'pending')
       RETURNING *`,
      [
        data.id,
        data.workspaceId,
        data.projectId,
        data.ownerId,
        data.createdBy,
        data.category,
        data.title,
        data.content,
        data.summary,
        toPgTextArray(data.tags),
        data.importance,
        data.status,
        data.visibility,
        data.verification,
        data.sourceType,
        data.sourceRef,
        data.confidence,
        data.pinned,
        JSON.stringify(data.metadata),
        toPgTextArray(data.safetyFlags),
      ],
    );
    const row = result.rows[0];
    if (!row) throw new Error("Falha ao armazenar memória.");
    return mapMemory(row);
  }

  async findAccessibleById(
    memoryId: string,
    userId: string,
    options: { includeDeleted?: boolean } = {},
  ): Promise<Memory | null> {
    const result = await this.db.query<MemoryRow>(
      `${MEMORY_SELECT}
       WHERE m.id = $1
         AND ${accessibleMemorySql("m", "$2")}
         AND ($3::boolean OR m.deleted_at IS NULL)`,
      [memoryId, userId, options.includeDeleted ?? false],
    );
    return result.rows[0] ? mapMemory(result.rows[0]) : null;
  }

  async findByIdInternal(memoryId: string): Promise<Memory | null> {
    const result = await this.db.query<MemoryRow>(`${MEMORY_SELECT} WHERE m.id = $1`, [memoryId]);
    return result.rows[0] ? mapMemory(result.rows[0]) : null;
  }

  async listAccessible(
    workspaceId: string,
    userId: string,
    filters: MemoryListFilters,
  ): Promise<{ memories: Memory[]; total: number }> {
    const values: Array<string | number | boolean | null> = [workspaceId, userId];
    const conditions = [
      "m.workspace_id = $1",
      accessibleMemorySql("m", "$2"),
      filters.trashed ? "m.deleted_at IS NOT NULL" : "m.deleted_at IS NULL",
    ];
    if (filters.trashed) conditions.push("m.owner_id = $2");
    if (filters.query) {
      values.push(filters.query);
      const p = `$${values.length}`;
      conditions.push(
        `(POSITION(LOWER(${p}) IN LOWER(m.title)) > 0 OR POSITION(LOWER(${p}) IN LOWER(m.content)) > 0 OR EXISTS (SELECT 1 FROM unnest(m.tags) t WHERE POSITION(LOWER(${p}) IN t) > 0))`,
      );
    }
    if (filters.projectId) {
      values.push(filters.projectId);
      conditions.push(`m.project_id = $${values.length}`);
    }
    if (filters.category) {
      values.push(filters.category);
      conditions.push(`m.category = $${values.length}`);
    }
    if (filters.visibility) {
      values.push(filters.visibility);
      conditions.push(`m.visibility = $${values.length}`);
    }
    if (filters.status) {
      values.push(filters.status);
      conditions.push(`m.status = $${values.length}`);
    }
    if (filters.tag) {
      values.push(filters.tag);
      conditions.push(`$${values.length} = ANY(m.tags)`);
    }
    if (filters.pinned !== undefined) {
      values.push(filters.pinned);
      conditions.push(`m.pinned = $${values.length}`);
    }
    const where = conditions.join(" AND ");
    const countResult = await this.db.query<{ count: string }>(
      `SELECT COUNT(*)::text AS count FROM memories m WHERE ${where}`,
      values,
    );
    const total = Number(countResult.rows[0]?.count ?? 0);
    const sortColumn =
      filters.sort === "created"
        ? "m.created_at"
        : filters.sort === "importance"
          ? "m.importance"
          : filters.sort === "title"
            ? "m.title"
            : "m.updated_at";
    const order = filters.order === "asc" ? "ASC" : "DESC";
    const offset = (filters.page - 1) * filters.pageSize;
    values.push(filters.pageSize, offset);
    const result = await this.db.query<MemoryRow>(
      `${MEMORY_SELECT}
       WHERE ${where}
       ORDER BY m.pinned DESC, ${sortColumn} ${order}
       LIMIT $${values.length - 1} OFFSET $${values.length}`,
      values,
    );
    return { memories: result.rows.map(mapMemory), total };
  }

  async update(
    memoryId: string,
    expectedVersion: number,
    data: MemoryUpdateData,
    resetEmbedding = true,
  ): Promise<Memory | null> {
    const result = await this.db.query<MemoryRow>(
      `UPDATE memories SET
        project_id = $3,
        category = $4,
        title = $5,
        content = $6,
        summary = $7,
        tags = $8::text[],
        importance = $9,
        status = $10,
        visibility = $11,
        verification = $12,
        pinned = $13,
        metadata = $14::jsonb,
        safety_flags = $15::text[],
        version = version + 1,
        embedding_state = CASE WHEN $16::boolean THEN 'pending' ELSE embedding_state END,
        updated_at = NOW()
       WHERE id = $1 AND version = $2 AND deleted_at IS NULL
       RETURNING *`,
      [
        memoryId,
        expectedVersion,
        data.projectId,
        data.category,
        data.title,
        data.content,
        data.summary,
        toPgTextArray(data.tags),
        data.importance,
        data.status,
        data.visibility,
        data.verification,
        data.pinned,
        JSON.stringify(data.metadata),
        toPgTextArray(data.safetyFlags),
        resetEmbedding,
      ],
    );
    return result.rows[0] ? mapMemory(result.rows[0]) : null;
  }

  async setStatus(memoryId: string, status: MemoryStatus): Promise<void> {
    await this.db.query(
      "UPDATE memories SET status = $2, updated_at = NOW() WHERE id = $1 AND deleted_at IS NULL",
      [memoryId, status],
    );
  }

  async softDelete(memoryId: string): Promise<boolean> {
    const result = await this.db.query(
      "UPDATE memories SET deleted_at = NOW(), updated_at = NOW() WHERE id = $1 AND deleted_at IS NULL",
      [memoryId],
    );
    return result.rowCount > 0;
  }

  async restore(memoryId: string): Promise<boolean> {
    const result = await this.db.query(
      "UPDATE memories SET deleted_at = NULL, updated_at = NOW() WHERE id = $1 AND deleted_at IS NOT NULL",
      [memoryId],
    );
    return result.rowCount > 0;
  }

  async purge(memoryId: string): Promise<boolean> {
    const result = await this.db.query("DELETE FROM memories WHERE id = $1", [memoryId]);
    return result.rowCount > 0;
  }

  async purgeExpiredTrash(retentionDays: number): Promise<number> {
    const result = await this.db.query(
      "DELETE FROM memories WHERE deleted_at IS NOT NULL AND deleted_at < NOW() - ($1::int * INTERVAL '1 day')",
      [retentionDays],
    );
    return result.rowCount;
  }

  async insertVersion(data: VersionInsert): Promise<void> {
    await this.db.query(
      `INSERT INTO memory_versions
        (id, memory_id, workspace_id, version, title, content, category, tags, importance,
         status, visibility, changed_by, change_type, change_note)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8::text[],$9,$10,$11,$12,$13,$14)
       ON CONFLICT (memory_id, version) DO NOTHING`,
      [
        data.id,
        data.memoryId,
        data.workspaceId,
        data.version,
        data.title,
        data.content,
        data.category,
        toPgTextArray(data.tags),
        data.importance,
        data.status,
        data.visibility,
        data.changedBy,
        data.changeType,
        data.changeNote,
      ],
    );
  }

  async listVersions(memoryId: string): Promise<MemoryVersion[]> {
    const result = await this.db.query<MemoryVersionRow>(
      `SELECT v.*, u.name AS changed_by_name
       FROM memory_versions v
       LEFT JOIN users u ON u.id = v.changed_by
       WHERE v.memory_id = $1
       ORDER BY v.version DESC`,
      [memoryId],
    );
    return result.rows.map(mapMemoryVersion);
  }

  async candidatesForAnalysis(
    workspaceId: string,
    userId: string,
    excludeId?: string,
    limit = 300,
  ): Promise<Memory[]> {
    const result = await this.db.query<MemoryRow>(
      `${MEMORY_SELECT}
       WHERE m.workspace_id = $1
         AND ${accessibleMemorySql("m", "$2")}
         AND m.deleted_at IS NULL
         AND m.status IN ('active', 'needs_review')
         AND ($3::uuid IS NULL OR m.id <> $3)
       ORDER BY m.updated_at DESC
       LIMIT $4`,
      [workspaceId, userId, excludeId ?? null, limit],
    );
    return result.rows.map(mapMemory);
  }

  async findAccessibleByIds(
    ids: string[],
    workspaceId: string,
    userId: string,
    filters: MemoryFilterSql = {},
  ): Promise<Memory[]> {
    if (ids.length === 0) return [];
    const values: Array<string | number | boolean | null> = [
      workspaceId,
      userId,
      toPgTextArray(ids),
    ];
    const conditions = [
      "m.workspace_id = $1",
      accessibleMemorySql("m", "$2"),
      "m.id = ANY($3::uuid[])",
      "m.deleted_at IS NULL",
    ];
    if (!filters.includeArchived) conditions.push("m.status <> 'archived'");
    if (!filters.includeNeedsReview) conditions.push("m.status <> 'needs_review'");
    if (filters.projectId) {
      values.push(filters.projectId);
      conditions.push(`m.project_id = $${values.length}`);
    }
    if (filters.category) {
      values.push(filters.category);
      conditions.push(`m.category = $${values.length}`);
    }
    if (filters.visibility) {
      values.push(filters.visibility);
      conditions.push(`m.visibility = $${values.length}`);
    }
    if (filters.minImportance) {
      values.push(filters.minImportance);
      conditions.push(`m.importance >= $${values.length}`);
    }
    if (filters.tags && filters.tags.length > 0) {
      values.push(toPgTextArray(filters.tags));
      conditions.push(`m.tags && $${values.length}::text[]`);
    }
    if (filters.from) {
      values.push(filters.from);
      conditions.push(`m.updated_at >= $${values.length}`);
    }
    if (filters.to) {
      values.push(filters.to);
      conditions.push(`m.updated_at <= $${values.length}`);
    }
    const result = await this.db.query<MemoryRow>(
      `${MEMORY_SELECT} WHERE ${conditions.join(" AND ")}`,
      values,
    );
    return result.rows.map(mapMemory);
  }

  async listRecent(workspaceId: string, userId: string, limit = 8): Promise<Memory[]> {
    const result = await this.db.query<MemoryRow>(
      `${MEMORY_SELECT}
       WHERE m.workspace_id = $1 AND ${accessibleMemorySql("m", "$2")}
         AND m.deleted_at IS NULL AND m.status = 'active'
       ORDER BY m.pinned DESC, m.updated_at DESC
       LIMIT $3`,
      [workspaceId, userId, limit],
    );
    return result.rows.map(mapMemory);
  }

  async categoryBreakdown(
    workspaceId: string,
    userId: string,
  ): Promise<Array<{ category: MemoryCategory; count: number }>> {
    const result = await this.db.query<{ category: MemoryCategory; count: string }>(
      `SELECT m.category, COUNT(*)::text AS count
       FROM memories m
       WHERE m.workspace_id = $1 AND ${accessibleMemorySql("m", "$2")}
         AND m.deleted_at IS NULL AND m.status = 'active'
       GROUP BY m.category
       ORDER BY COUNT(*) DESC`,
      [workspaceId, userId],
    );
    return result.rows.map((row) => ({ category: row.category, count: Number(row.count) }));
  }

  async counts(workspaceId: string, userId: string): Promise<MemoryCounts> {
    const result = await this.db.query<{
      active: string;
      pending_embeddings: string;
      failed_embeddings: string;
      open_conflicts: string;
      storage_bytes: string;
      stale: string;
      unverified: string;
      this_week: string;
    }>(
      `SELECT
        COUNT(*) FILTER (WHERE m.status = 'active')::text AS active,
        COUNT(*) FILTER (WHERE m.embedding_state = 'pending')::text AS pending_embeddings,
        COUNT(*) FILTER (WHERE m.embedding_state = 'failed')::text AS failed_embeddings,
        COUNT(*) FILTER (WHERE m.status = 'needs_review')::text AS open_conflicts,
        COALESCE(SUM(LENGTH(m.content)), 0)::text AS storage_bytes,
        COUNT(*) FILTER (WHERE m.status = 'active' AND m.updated_at < NOW() - INTERVAL '120 days')::text AS stale,
        COUNT(*) FILTER (WHERE m.verification = 'unverified')::text AS unverified,
        COUNT(*) FILTER (WHERE m.status = 'active' AND m.updated_at >= NOW() - INTERVAL '7 days')::text AS this_week
       FROM memories m
       WHERE m.workspace_id = $1 AND ${accessibleMemorySql("m", "$2")} AND m.deleted_at IS NULL`,
      [workspaceId, userId],
    );
    const row = result.rows[0];
    return {
      active: Number(row?.active ?? 0),
      pendingEmbeddings: Number(row?.pending_embeddings ?? 0),
      failedEmbeddings: Number(row?.failed_embeddings ?? 0),
      openConflicts: Number(row?.open_conflicts ?? 0),
      storageBytes: Number(row?.storage_bytes ?? 0),
      stale: Number(row?.stale ?? 0),
      unverified: Number(row?.unverified ?? 0),
      thisWeek: Number(row?.this_week ?? 0),
    };
  }

  // ---------- Embeddings ----------

  async enqueueEmbedding(memoryId: string, workspaceId: string): Promise<void> {
    await this.db.query(
      `INSERT INTO embedding_jobs (id, workspace_id, memory_id, status, attempts, run_after)
       VALUES ($3, $1, $2, 'pending', 0, NOW())
       ON CONFLICT (memory_id) DO UPDATE
         SET status = 'pending', attempts = 0, last_error = NULL, run_after = NOW(), updated_at = NOW()`,
      [workspaceId, memoryId, randomUUID()],
    );
    await this.db.query(
      "UPDATE memories SET embedding_state = 'pending' WHERE id = $1 AND deleted_at IS NULL",
      [memoryId],
    );
  }

  async enqueueAllEmbeddings(workspaceId: string): Promise<number> {
    const result = await this.db.query<{ id: string }>(
      "SELECT id FROM memories WHERE workspace_id = $1 AND deleted_at IS NULL LIMIT 5000",
      [workspaceId],
    );
    for (const row of result.rows) {
      await this.enqueueEmbedding(row.id, workspaceId);
    }
    return result.rows.length;
  }

  async claimEmbeddingJobs(limit: number): Promise<EmbeddingJob[]> {
    const result = await this.db.query<EmbeddingJob>(
      `WITH picked AS (
         SELECT id FROM embedding_jobs
         WHERE status IN ('pending', 'failed') AND run_after <= NOW() AND attempts < 5
         ORDER BY run_after
         LIMIT $1
         FOR UPDATE SKIP LOCKED
       )
       UPDATE embedding_jobs j
       SET status = 'running', locked_at = NOW(), updated_at = NOW()
       FROM picked
       WHERE j.id = picked.id
       RETURNING j.*`,
      [limit],
    );
    return result.rows;
  }

  async completeEmbeddingJob(jobId: string, memoryId: string): Promise<void> {
    await this.db.query("DELETE FROM embedding_jobs WHERE id = $1", [jobId]);
    await this.db.query(
      "UPDATE memories SET embedding_state = 'ready' WHERE id = $1 AND deleted_at IS NULL",
      [memoryId],
    );
  }

  async deferEmbeddingJob(
    jobId: string,
    memoryId: string,
    minutes: number,
  ): Promise<void> {
    await this.db.query(
      `UPDATE embedding_jobs
       SET status = 'pending', locked_at = NULL,
           run_after = NOW() + ($2::int * INTERVAL '1 minute'), updated_at = NOW()
       WHERE id = $1`,
      [jobId, minutes],
    );
    await this.db.query(
      "UPDATE memories SET embedding_state = 'not_configured' WHERE id = $1 AND deleted_at IS NULL",
      [memoryId],
    );
  }

  async failEmbeddingJob(
    jobId: string,
    memoryId: string,
    error: string,
    nextRunMinutes: number,
    permanent: boolean,
  ): Promise<void> {
    await this.db.query(
      `UPDATE embedding_jobs
       SET status = $2, attempts = attempts + 1, last_error = $3,
           locked_at = NULL, run_after = NOW() + ($4::int * INTERVAL '1 minute'), updated_at = NOW()
       WHERE id = $1`,
      [jobId, permanent ? "failed" : "pending", error.slice(0, 1000), nextRunMinutes],
    );
    await this.db.query(
      `UPDATE memories SET embedding_state = $2 WHERE id = $1 AND deleted_at IS NULL`,
      [memoryId, permanent ? "failed" : "pending"],
    );
  }

  async recoverStuckJobs(): Promise<number> {
    const result = await this.db.query(
      `UPDATE embedding_jobs SET status = 'pending', locked_at = NULL, updated_at = NOW()
       WHERE status = 'running' AND locked_at < NOW() - INTERVAL '15 minutes'`,
    );
    return result.rowCount;
  }

  async markEmbeddingsNotConfigured(workspaceId: string): Promise<void> {
    await this.db.query(
      "UPDATE memories SET embedding_state = 'not_configured' WHERE workspace_id = $1 AND embedding_state = 'pending' AND deleted_at IS NULL",
      [workspaceId],
    );
  }

  async saveEmbedding(data: {
    id: string;
    workspaceId: string;
    memoryId: string;
    provider: string;
    model: string;
    dimensions: number;
    vector: number[];
  }): Promise<void> {
    await this.db.query(
      `INSERT INTO embeddings (id, workspace_id, memory_id, provider, model, dimensions, embedding)
       VALUES ($1,$2,$3,$4,$5,$6,$7::vector)
       ON CONFLICT (memory_id, model) DO UPDATE
         SET provider = EXCLUDED.provider, dimensions = EXCLUDED.dimensions,
             embedding = EXCLUDED.embedding, created_at = NOW()`,
      [
        data.id,
        data.workspaceId,
        data.memoryId,
        data.provider,
        data.model,
        data.dimensions,
        toVectorLiteral(data.vector),
      ],
    );
  }

  async vectorCandidates(
    workspaceId: string,
    userId: string,
    model: string,
    vector: number[],
    limit: number,
    filters: MemoryFilterSql = {},
  ): Promise<Array<{ memoryId: string; distance: number }>> {
    const values: Array<string | number | boolean | null> = [
      workspaceId,
      userId,
      model,
      toVectorLiteral(vector),
      limit,
    ];
    const conditions = [
      "m.workspace_id = $1",
      accessibleMemorySql("m", "$2"),
      "m.deleted_at IS NULL",
      "e.model = $3",
    ];
    if (!filters.includeArchived) {
      conditions.push(
        filters.includeNeedsReview
          ? "m.status IN ('active', 'needs_review')"
          : "m.status = 'active'",
      );
    }
    if (filters.projectId) {
      values.push(filters.projectId);
      conditions.push(`m.project_id = $${values.length}`);
    }
    if (filters.category) {
      values.push(filters.category);
      conditions.push(`m.category = $${values.length}`);
    }
    if (filters.visibility) {
      values.push(filters.visibility);
      conditions.push(`m.visibility = $${values.length}`);
    }
    if (filters.minImportance) {
      values.push(filters.minImportance);
      conditions.push(`m.importance >= $${values.length}`);
    }
    if (filters.tags && filters.tags.length > 0) {
      values.push(toPgTextArray(filters.tags));
      conditions.push(`m.tags && $${values.length}::text[]`);
    }
    if (filters.from) {
      values.push(filters.from);
      conditions.push(`m.updated_at >= $${values.length}`);
    }
    if (filters.to) {
      values.push(filters.to);
      conditions.push(`m.updated_at <= $${values.length}`);
    }
    const result = await this.db.query<{ memory_id: string; distance: number }>(
      `SELECT e.memory_id, (e.embedding <=> $4::vector) AS distance
       FROM embeddings e
       JOIN memories m ON m.id = e.memory_id
       WHERE ${conditions.join(" AND ")}
       ORDER BY e.embedding <=> $4::vector
       LIMIT $5`,
      values,
    );
    return result.rows.map((row) => ({ memoryId: row.memory_id, distance: Number(row.distance) }));
  }

  async listEmbeddings(
    workspaceId: string,
    userId: string,
    model: string,
    limit = 1000,
  ): Promise<EmbeddingRecord[]> {
    const result = await this.db.query<{
      memory_id: string;
      model: string;
      dimensions: number;
      provider: string;
      embedding_text: string;
    }>(
      `SELECT e.memory_id, e.model, e.dimensions, e.provider, e.embedding::text AS embedding_text
       FROM embeddings e
       JOIN memories m ON m.id = e.memory_id
       WHERE m.workspace_id = $1 AND ${accessibleMemorySql("m", "$2")}
         AND e.model = $3 AND m.deleted_at IS NULL AND m.status = 'active'
       LIMIT $4`,
      [workspaceId, userId, model, limit],
    );
    return result.rows.map((row) => ({
      memoryId: row.memory_id,
      model: row.model,
      dimensions: Number(row.dimensions),
      provider: row.provider,
      vector: JSON.parse(row.embedding_text) as number[],
    }));
  }

  async pendingJobsCount(workspaceId: string): Promise<number> {
    const result = await this.db.query<{ count: string }>(
      "SELECT COUNT(*)::text AS count FROM embedding_jobs WHERE workspace_id = $1 AND status <> 'failed'",
      [workspaceId],
    );
    return Number(result.rows[0]?.count ?? 0);
  }

  async failedJobsCount(workspaceId: string): Promise<number> {
    const result = await this.db.query<{ count: string }>(
      "SELECT COUNT(*)::text AS count FROM embedding_jobs WHERE workspace_id = $1 AND status = 'failed' AND attempts >= 5",
      [workspaceId],
    );
    return Number(result.rows[0]?.count ?? 0);
  }

  // ---------- Relations ----------

  async linkRelation(data: {
    id: string;
    workspaceId: string;
    fromMemoryId: string;
    toMemoryId: string;
    relationType: "related" | "supersedes" | "derived_from";
    createdBy: string;
  }): Promise<void> {
    await this.db.query(
      `INSERT INTO memory_relations
        (id, workspace_id, from_memory_id, to_memory_id, relation_type, created_by)
       VALUES ($1,$2,$3,$4,$5,$6)
       ON CONFLICT (from_memory_id, to_memory_id, relation_type) DO NOTHING`,
      [
        data.id,
        data.workspaceId,
        data.fromMemoryId,
        data.toMemoryId,
        data.relationType,
        data.createdBy,
      ],
    );
  }

  async deleteRelation(
    relationId: string,
    workspaceId: string,
    userId: string,
  ): Promise<boolean> {
    const result = await this.db.query(
      `DELETE FROM memory_relations r
       USING memories m
       WHERE r.id = $1 AND r.workspace_id = $2
         AND m.id = r.from_memory_id AND ${accessibleMemorySql("m", "$3")}`,
      [relationId, workspaceId, userId],
    );
    return result.rowCount > 0;
  }

  async listRelations(
    memoryId: string,
    workspaceId: string,
    userId: string,
  ): Promise<Array<MemoryRelation & { related: Memory }>> {
    const result = await this.db.query<
      MemoryRow & {
        relation_id: string;
        relation_type: MemoryRelation["relationType"];
        relation_created_at: unknown;
        related_id: string;
      }
    >(
      `SELECT m.*, p.name AS project_name,
              r.id AS relation_id, r.relation_type, r.created_at AS relation_created_at,
              m.id AS related_id
       FROM memory_relations r
       JOIN memories m ON m.id = CASE WHEN r.from_memory_id = $1 THEN r.to_memory_id ELSE r.from_memory_id END
       LEFT JOIN projects p ON p.id = m.project_id
       WHERE (r.from_memory_id = $1 OR r.to_memory_id = $1)
         AND r.workspace_id = $2
         AND m.deleted_at IS NULL
         AND ${accessibleMemorySql("m", "$3")}
       ORDER BY r.created_at DESC
       LIMIT 50`,
      [memoryId, workspaceId, userId],
    );
    return result.rows.map((row) => ({
      id: row.relation_id,
      fromMemoryId: memoryId,
      toMemoryId: row.related_id,
      relationType: row.relation_type,
      createdAt: iso(row.relation_created_at),
      related: mapMemory(row),
    }));
  }

  // ---------- Conflicts ----------

  async createConflict(data: {
    id: string;
    workspaceId: string;
    memoryId: string;
    conflictingMemoryId: string;
    severity: "low" | "medium" | "high";
    reason: string;
    details: string;
  }): Promise<void> {
    const existing = await this.db.query(
      `SELECT 1 FROM memory_conflicts
       WHERE memory_id = $1 AND conflicting_memory_id = $2 AND status = 'open'`,
      [data.memoryId, data.conflictingMemoryId],
    );
    if (existing.rows.length > 0) return;
    await this.db.query(
      `INSERT INTO memory_conflicts
        (id, workspace_id, memory_id, conflicting_memory_id, severity, reason, details)
       VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [
        data.id,
        data.workspaceId,
        data.memoryId,
        data.conflictingMemoryId,
        data.severity,
        data.reason,
        data.details,
      ],
    );
  }

  async listConflictsForMemory(memoryId: string): Promise<MemoryConflict[]> {
    const result = await this.db.query<
      Record<string, unknown> & {
        id: string;
        memory_id: string;
        conflicting_memory_id: string;
        severity: "low" | "medium" | "high";
        reason: string;
        details: string;
        status: "open" | "resolved" | "dismissed";
        resolution: string | null;
        resolved_by: string | null;
        created_at: unknown;
        resolved_at: unknown;
        conflicting_title: string | null;
        conflicting_content: string | null;
        conflicting_updated_at: unknown;
      }
    >(
      `SELECT c.*, m.title AS conflicting_title, m.content AS conflicting_content,
              m.updated_at AS conflicting_updated_at
       FROM memory_conflicts c
       LEFT JOIN memories m ON m.id = c.conflicting_memory_id
       WHERE c.memory_id = $1
       ORDER BY c.created_at DESC`,
      [memoryId],
    );
    return result.rows.map((row) => ({
      id: row.id,
      memoryId: row.memory_id,
      conflictingMemoryId: row.conflicting_memory_id,
      severity: row.severity,
      reason: row.reason,
      details: row.details,
      status: row.status,
      resolution: row.resolution,
      resolvedBy: row.resolved_by,
      createdAt: iso(row.created_at),
      resolvedAt: row.resolved_at ? iso(row.resolved_at) : null,
      conflictingMemory: row.conflicting_title
        ? {
            id: row.conflicting_memory_id,
            title: row.conflicting_title,
            content: row.conflicting_content ?? "",
            updatedAt: iso(row.conflicting_updated_at),
            status: "active",
          }
        : undefined,
    }));
  }

  async listOpenConflicts(
    workspaceId: string,
    userId: string,
  ): Promise<
    Array<{
      id: string;
      memoryId: string;
      conflictingMemoryId: string;
      severity: "low" | "medium" | "high";
      reason: string;
      details: string;
      createdAt: string;
      memoryTitle: string | null;
      conflictingTitle: string | null;
    }>
  > {
    const result = await this.db.query<Record<string, unknown>>(
      `SELECT c.*, m1.title AS memory_title, m2.title AS conflicting_title
       FROM memory_conflicts c
       JOIN memories m1 ON m1.id = c.memory_id
       LEFT JOIN memories m2 ON m2.id = c.conflicting_memory_id AND ${accessibleMemorySql("m2", "$2")}
       WHERE c.workspace_id = $1 AND c.status = 'open'
         AND ${accessibleMemorySql("m1", "$2")}
       ORDER BY c.created_at DESC LIMIT 100`,
      [workspaceId, userId],
    );
    return result.rows.map((row) => ({
      id: String(row.id),
      memoryId: String(row.memory_id),
      conflictingMemoryId: String(row.conflicting_memory_id),
      severity: row.severity as "low" | "medium" | "high",
      reason: String(row.reason),
      details: String(row.details),
      createdAt: iso(row.created_at),
      memoryTitle: (row.memory_title as string | null) ?? null,
      conflictingTitle: (row.conflicting_title as string | null) ?? null,
    }));
  }

  async getConflict(
    conflictId: string,
  ): Promise<{ workspaceId: string; memoryId: string; conflictingMemoryId: string; status: string } | null> {
    const result = await this.db.query<{
      workspace_id: string;
      memory_id: string;
      conflicting_memory_id: string;
      status: string;
    }>("SELECT workspace_id, memory_id, conflicting_memory_id, status FROM memory_conflicts WHERE id = $1", [
      conflictId,
    ]);
    const row = result.rows[0];
    return row
      ? {
          workspaceId: row.workspace_id,
          memoryId: row.memory_id,
          conflictingMemoryId: row.conflicting_memory_id,
          status: row.status,
        }
      : null;
  }

  async resolveConflict(
    conflictId: string,
    resolution: string,
    resolvedBy: string,
    status: "resolved" | "dismissed",
  ): Promise<void> {
    await this.db.query(
      `UPDATE memory_conflicts SET status = $2, resolution = $3, resolved_by = $4, resolved_at = NOW()
       WHERE id = $1`,
      [conflictId, status, resolution, resolvedBy],
    );
  }

  // ---------- Suggestions ----------

  async createSuggestion(data: {
    id: string;
    memoryId: string;
    workspaceId: string;
    proposedContent: string;
    rationale: string;
    createdBy: string;
  }): Promise<void> {
    await this.db.query(
      `INSERT INTO memory_suggestions
        (id, workspace_id, memory_id, proposed_content, rationale, created_by)
       VALUES ($1,$2,$3,$4,$5,$6)`,
      [
        data.id,
        data.workspaceId,
        data.memoryId,
        data.proposedContent,
        data.rationale,
        data.createdBy,
      ],
    );
  }

  async listSuggestions(workspaceId: string, userId: string): Promise<MemorySuggestion[]> {
    const result = await this.db.query<SuggestionRow>(
      `SELECT s.*, m.title AS memory_title
       FROM memory_suggestions s
       JOIN memories m ON m.id = s.memory_id
       WHERE s.workspace_id = $1 AND s.status = 'pending'
         AND ${accessibleMemorySql("m", "$2")}
       ORDER BY s.created_at DESC LIMIT 100`,
      [workspaceId, userId],
    );
    return result.rows.map(mapSuggestion);
  }

  async getSuggestion(suggestionId: string): Promise<MemorySuggestion | null> {
    const result = await this.db.query<SuggestionRow>(
      `SELECT s.*, m.title AS memory_title FROM memory_suggestions s
       JOIN memories m ON m.id = s.memory_id WHERE s.id = $1`,
      [suggestionId],
    );
    return result.rows[0] ? mapSuggestion(result.rows[0]) : null;
  }

  async resolveSuggestion(
    suggestionId: string,
    status: "approved" | "rejected",
    resolvedBy: string,
  ): Promise<void> {
    await this.db.query(
      `UPDATE memory_suggestions SET status = $2, resolved_by = $3, resolved_at = NOW()
       WHERE id = $1 AND status = 'pending'`,
      [suggestionId, status, resolvedBy],
    );
  }

  // ---------- Graph and timeline ----------

  async graphMemories(
    workspaceId: string,
    userId: string,
    projectId: string | undefined,
    limit: number,
  ): Promise<GraphMemoryRow[]> {
    const values: Array<string | number | boolean | null> = [workspaceId, userId];
    const conditions = [
      "m.workspace_id = $1",
      accessibleMemorySql("m", "$2"),
      "m.deleted_at IS NULL",
      "m.status = 'active'",
    ];
    if (projectId) {
      values.push(projectId);
      conditions.push(`m.project_id = $${values.length}`);
    }
    values.push(limit);
    const result = await this.db.query<MemoryRow>(
      `SELECT m.*, p.name AS project_name FROM memories m
       LEFT JOIN projects p ON p.id = m.project_id
       WHERE ${conditions.join(" AND ")}
       ORDER BY m.pinned DESC, m.importance DESC, m.updated_at DESC
       LIMIT $${values.length}`,
      values,
    );
    return result.rows.map((row) => ({
      id: row.id,
      title: row.title,
      project_id: row.project_id,
      project_name: row.project_name ?? null,
      category: row.category,
      importance: asNumber(row.importance),
      tags: (Array.isArray(row.tags) ? row.tags as string[] : []),
      updated_at: iso(row.updated_at),
    }));
  }

  async relationsForMemories(memoryIds: string[], userId: string): Promise<MemoryRelation[]> {
    if (memoryIds.length === 0) return [];
    const result = await this.db.query<{
      id: string;
      from_memory_id: string;
      to_memory_id: string;
      relation_type: MemoryRelation["relationType"];
      created_at: unknown;
    }>(
      `SELECT r.id, r.from_memory_id, r.to_memory_id, r.relation_type, r.created_at
       FROM memory_relations r
       JOIN memories m ON m.id = r.from_memory_id
       WHERE r.from_memory_id = ANY($1::uuid[]) AND r.to_memory_id = ANY($1::uuid[])
         AND ${accessibleMemorySql("m", "$2")}
       LIMIT 500`,
      [toPgTextArray(memoryIds), userId],
    );
    return result.rows.map((row) => ({
      id: row.id,
      fromMemoryId: row.from_memory_id,
      toMemoryId: row.to_memory_id,
      relationType: row.relation_type,
      createdAt: iso(row.created_at),
    }));
  }

  async projectMemoriesForContext(
    projectId: string,
    userId: string,
    limit = 400,
  ): Promise<Memory[]> {
    const result = await this.db.query<MemoryRow>(
      `${MEMORY_SELECT}
       WHERE m.project_id = $1 AND m.deleted_at IS NULL
         AND m.status IN ('active', 'needs_review')
         AND ${accessibleMemorySql("m", "$2")}
       ORDER BY m.updated_at DESC
       LIMIT $3`,
      [projectId, userId, limit],
    );
    return result.rows.map(mapMemory);
  }

  async timeline(
    workspaceId: string,
    userId: string,
    projectId: string | undefined,
    limit = 50,
  ): Promise<Array<MemoryVersion & { memoryTitle: string; statusNow: MemoryStatus }>> {
    const values: Array<string | number | boolean | null> = [workspaceId, userId];
    const conditions = [
      "m.workspace_id = $1",
      accessibleMemorySql("m", "$2"),
      "m.deleted_at IS NULL",
    ];
    if (projectId) {
      values.push(projectId);
      conditions.push(`m.project_id = $${values.length}`);
    }
    values.push(limit);
    const result = await this.db.query<
      MemoryVersionRow & { memory_title: string; status_now: MemoryStatus }
    >(
      `SELECT v.*, u.name AS changed_by_name, m.title AS memory_title, m.status AS status_now
       FROM memory_versions v
       JOIN memories m ON m.id = v.memory_id
       LEFT JOIN users u ON u.id = v.changed_by
       WHERE ${conditions.join(" AND ")}
       ORDER BY v.created_at DESC LIMIT $${values.length}`,
      values,
    );
    return result.rows.map((row) => ({
      ...mapMemoryVersion(row),
      memoryTitle: row.memory_title,
      statusNow: row.status_now,
    }));
  }

  async totalContentChars(workspaceId: string): Promise<number> {
    const result = await this.db.query<{ chars: string }>(
      "SELECT COALESCE(SUM(LENGTH(content)), 0)::text AS chars FROM memories WHERE workspace_id = $1",
      [workspaceId],
    );
    return Number(result.rows[0]?.chars ?? 0);
  }
}
