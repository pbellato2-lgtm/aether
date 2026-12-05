import type { ExportJob, ImportReport } from "@aether/core";
import type { SqlDatabase } from "../database.js";
import { asNumber, asRecord, iso, isoOrNull } from "../rows.js";

interface ImportRow {
  id: string;
  status: ImportReport["status"];
  format: ImportReport["format"];
  file_name: string;
  total: number;
  created: number;
  skipped_duplicates: number;
  failed: number;
  preview: unknown;
  errors: unknown;
  created_at: unknown;
  completed_at: unknown;
}

function mapImport(row: ImportRow): ImportReport {
  return {
    id: row.id,
    status: row.status,
    format: row.format,
    fileName: row.file_name,
    total: asNumber(row.total),
    created: asNumber(row.created),
    skippedDuplicates: asNumber(row.skipped_duplicates),
    failed: asNumber(row.failed),
    preview: Array.isArray(row.preview) ? (row.preview as ImportReport["preview"]) : [],
    errors: Array.isArray(row.errors) ? (row.errors as string[]) : [],
    createdAt: iso(row.created_at),
    completedAt: isoOrNull(row.completed_at),
  };
}

interface ExportRow {
  id: string;
  user_id: string;
  status: ExportJob["status"];
  format: ExportJob["format"];
  scope: ExportJob["scope"];
  project_id: string | null;
  file_name: string | null;
  file_path: string | null;
  size_bytes: number;
  memory_count: number;
  error: string | null;
  created_at: unknown;
  completed_at: unknown;
}

function mapExport(row: ExportRow): ExportJob {
  return {
    id: row.id,
    status: row.status,
    format: row.format,
    scope: row.scope,
    projectId: row.project_id,
    fileName: row.file_name,
    sizeBytes: asNumber(row.size_bytes),
    memoryCount: asNumber(row.memory_count),
    createdAt: iso(row.created_at),
    completedAt: isoOrNull(row.completed_at),
    error: row.error,
  };
}

export interface ExportRecord extends ExportJob {
  userId: string;
  filePath: string | null;
}

export class ImportsRepository {
  constructor(private readonly db: SqlDatabase) {}

  async create(data: {
    id: string;
    workspaceId: string;
    userId: string;
    status: ImportReport["status"];
    format: ImportReport["format"];
    fileName: string;
  }): Promise<ImportReport> {
    const result = await this.db.query<ImportRow>(
      `INSERT INTO imports (id, workspace_id, user_id, status, format, file_name)
       VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
      [data.id, data.workspaceId, data.userId, data.status, data.format, data.fileName],
    );
    const row = result.rows[0];
    if (!row) throw new Error("Falha ao registrar importação.");
    return mapImport(row);
  }

  async finish(
    importId: string,
    data: {
      status: ImportReport["status"];
      total: number;
      created: number;
      skippedDuplicates: number;
      failed: number;
      preview: ImportReport["preview"];
      errors: string[];
    },
  ): Promise<ImportReport> {
    const result = await this.db.query<ImportRow>(
      `UPDATE imports SET status=$2, total=$3, created=$4, skipped_duplicates=$5, failed=$6,
         preview=$7::jsonb, errors=$8::jsonb, completed_at=NOW()
       WHERE id=$1 RETURNING *`,
      [
        importId,
        data.status,
        data.total,
        data.created,
        data.skippedDuplicates,
        data.failed,
        JSON.stringify(data.preview),
        JSON.stringify(data.errors),
      ],
    );
    const row = result.rows[0];
    if (!row) throw new Error("Falha ao atualizar importação.");
    return mapImport(row);
  }

  async findById(importId: string, workspaceId: string): Promise<ImportReport | null> {
    const result = await this.db.query<ImportRow>(
      "SELECT * FROM imports WHERE id = $1 AND workspace_id = $2",
      [importId, workspaceId],
    );
    return result.rows[0] ? mapImport(result.rows[0]) : null;
  }

  async list(workspaceId: string): Promise<ImportReport[]> {
    const result = await this.db.query<ImportRow>(
      "SELECT * FROM imports WHERE workspace_id = $1 ORDER BY created_at DESC LIMIT 50",
      [workspaceId],
    );
    return result.rows.map(mapImport);
  }
}

export class ExportsRepository {
  constructor(private readonly db: SqlDatabase) {}

  async create(data: {
    id: string;
    workspaceId: string;
    userId: string;
    format: ExportJob["format"];
    scope: ExportJob["scope"];
    projectId: string | null;
  }): Promise<ExportJob> {
    const result = await this.db.query<ExportRow>(
      `INSERT INTO exports (id, workspace_id, user_id, status, format, scope, project_id)
       VALUES ($1,$2,$3,'queued',$4,$5,$6) RETURNING *`,
      [data.id, data.workspaceId, data.userId, data.format, data.scope, data.projectId],
    );
    const row = result.rows[0];
    if (!row) throw new Error("Falha ao registrar exportação.");
    return mapExport(row);
  }

  async complete(
    exportId: string,
    data: {
      fileName: string;
      filePath: string;
      sizeBytes: number;
      memoryCount: number;
    },
  ): Promise<ExportJob> {
    const result = await this.db.query<ExportRow>(
      `UPDATE exports SET status='completed', file_name=$2, file_path=$3, size_bytes=$4,
         memory_count=$5, completed_at=NOW(), error=NULL WHERE id=$1 RETURNING *`,
      [exportId, data.fileName, data.filePath, data.sizeBytes, data.memoryCount],
    );
    const row = result.rows[0];
    if (!row) throw new Error("Falha ao concluir exportação.");
    return mapExport(row);
  }

  async fail(exportId: string, error: string): Promise<void> {
    await this.db.query(
      "UPDATE exports SET status='failed', error=$2, completed_at=NOW() WHERE id=$1",
      [exportId, error.slice(0, 1000)],
    );
  }

  async findById(exportId: string, workspaceId: string): Promise<ExportRecord | null> {
    const result = await this.db.query<ExportRow>(
      "SELECT * FROM exports WHERE id = $1 AND workspace_id = $2",
      [exportId, workspaceId],
    );
    const row = result.rows[0];
    if (!row) return null;
    return { ...mapExport(row), userId: row.user_id, filePath: row.file_path };
  }

  async list(workspaceId: string, userId: string): Promise<ExportJob[]> {
    const result = await this.db.query<ExportRow>(
      "SELECT * FROM exports WHERE workspace_id = $1 AND user_id = $2 ORDER BY created_at DESC LIMIT 50",
      [workspaceId, userId],
    );
    return result.rows.map(mapExport);
  }
}
