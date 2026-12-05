import type { ContextSnapshot, ProjectContextSummary } from "@aether/core";
import type { SqlDatabase } from "../database.js";
import { asRecord, iso, asNumber } from "../rows.js";

interface SnapshotRow {
  id: string;
  workspace_id: string;
  project_id: string;
  name: string;
  summary: unknown;
  token_estimate: number;
  created_by: string;
  created_at: unknown;
}

function mapSnapshot(row: SnapshotRow): ContextSnapshot {
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    projectId: row.project_id,
    name: row.name,
    summary: asRecord(row.summary) as unknown as ProjectContextSummary,
    tokenEstimate: asNumber(row.token_estimate),
    createdBy: row.created_by,
    createdAt: iso(row.created_at),
  };
}

export class SnapshotsRepository {
  constructor(private readonly db: SqlDatabase) {}

  async create(data: {
    id: string;
    workspaceId: string;
    projectId: string;
    name: string;
    summary: ProjectContextSummary;
    tokenEstimate: number;
    createdBy: string;
  }): Promise<ContextSnapshot> {
    const result = await this.db.query<SnapshotRow>(
      `INSERT INTO context_snapshots
        (id, workspace_id, project_id, name, summary, token_estimate, created_by)
       VALUES ($1,$2,$3,$4,$5::jsonb,$6,$7)
       RETURNING *`,
      [
        data.id,
        data.workspaceId,
        data.projectId,
        data.name,
        JSON.stringify(data.summary),
        data.tokenEstimate,
        data.createdBy,
      ],
    );
    const row = result.rows[0];
    if (!row) throw new Error("Falha ao criar snapshot.");
    return mapSnapshot(row);
  }

  async list(projectId: string): Promise<ContextSnapshot[]> {
    const result = await this.db.query<SnapshotRow>(
      "SELECT * FROM context_snapshots WHERE project_id = $1 ORDER BY created_at DESC LIMIT 50",
      [projectId],
    );
    return result.rows.map(mapSnapshot);
  }

  async findById(snapshotId: string): Promise<ContextSnapshot | null> {
    const result = await this.db.query<SnapshotRow>(
      "SELECT * FROM context_snapshots WHERE id = $1",
      [snapshotId],
    );
    return result.rows[0] ? mapSnapshot(result.rows[0]) : null;
  }
}
