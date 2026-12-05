import type { Project, ProjectMember, ProjectRole, WorkspaceRole } from "@aether/core";
import type { SqlDatabase } from "../database.js";
import { accessibleProjectSql } from "../sql.js";
import {
  mapProject,
  type ProjectMemberRow,
  type ProjectRow,
} from "../rows.js";

export interface ProjectAccess {
  project: Project;
  workspaceRole: WorkspaceRole;
  projectRole: ProjectRole | null;
  canManage: boolean;
  canWriteMemories: boolean;
}

export interface CreateProjectData {
  id: string;
  workspaceId: string;
  name: string;
  description: string;
  icon: string;
  color: string;
  tags: string[];
  visibility: "workspace" | "members";
  createdBy: string;
}

export class ProjectsRepository {
  constructor(private readonly db: SqlDatabase) {}

  async create(data: CreateProjectData): Promise<Project> {
    return this.db.transaction(async (tx) => {
      const result = await tx.query<ProjectRow>(
        `INSERT INTO projects
          (id, workspace_id, name, description, icon, color, tags, visibility, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7::text[], $8, $9)
         RETURNING *, 0 AS memory_count`,
        [
          data.id,
          data.workspaceId,
          data.name,
          data.description,
          data.icon,
          data.color,
          `{${data.tags.map((tag) => `"${tag.replaceAll('"', '\\"')}"`).join(",")}}`,
          data.visibility,
          data.createdBy,
        ],
      );
      await tx.query(
        `INSERT INTO project_members (project_id, user_id, role, added_by)
         VALUES ($1, $2, 'owner', $2)`,
        [data.id, data.createdBy],
      );
      const row = result.rows[0];
      if (!row) throw new Error("Falha ao criar projeto.");
      return mapProject(row);
    });
  }

  async listForUser(
    workspaceId: string,
    userId: string,
    includeArchived = false,
  ): Promise<Project[]> {
    const result = await this.db.query<ProjectRow>(
      `SELECT p.*,
        (SELECT COUNT(*) FROM memories m WHERE m.project_id = p.id AND m.deleted_at IS NULL) AS memory_count
       FROM projects p
       WHERE p.workspace_id = $2
         AND ${accessibleProjectSql("p", "$1")}
         AND ($3::boolean OR p.archived_at IS NULL)
       ORDER BY p.updated_at DESC`,
      [userId, workspaceId, includeArchived],
    );
    return result.rows.map(mapProject);
  }

  async findById(projectId: string): Promise<Project | null> {
    const result = await this.db.query<ProjectRow>(
      `SELECT p.*,
        (SELECT COUNT(*) FROM memories m WHERE m.project_id = p.id AND m.deleted_at IS NULL) AS memory_count
       FROM projects p WHERE p.id = $1`,
      [projectId],
    );
    return result.rows[0] ? mapProject(result.rows[0]) : null;
  }

  async getAccess(projectId: string, userId: string): Promise<ProjectAccess | null> {
    const result = await this.db.query<
      ProjectRow & { workspace_role: WorkspaceRole; project_role: ProjectRole | null }
    >(
      `SELECT p.*,
        (SELECT COUNT(*) FROM memories m WHERE m.project_id = p.id AND m.deleted_at IS NULL) AS memory_count,
        wm.role AS workspace_role,
        pm.role AS project_role
       FROM projects p
       JOIN workspace_members wm ON wm.workspace_id = p.workspace_id AND wm.user_id = $2
       LEFT JOIN project_members pm ON pm.project_id = p.id AND pm.user_id = $2
       WHERE p.id = $1`,
      [projectId, userId],
    );
    const row = result.rows[0];
    if (!row) return null;
    const canManage =
      row.workspace_role === "owner" ||
      row.workspace_role === "admin" ||
      row.project_role === "owner" ||
      row.project_role === "admin";
    const visible =
      row.visibility === "workspace" ||
      row.created_by === userId ||
      row.project_role !== null ||
      row.workspace_role === "owner" ||
      row.workspace_role === "admin";
    if (!visible) return null;
    return {
      project: mapProject(row),
      workspaceRole: row.workspace_role,
      projectRole: row.project_role,
      canManage,
      canWriteMemories: canManage || row.project_role !== null || row.visibility === "workspace",
    };
  }

  async update(
    projectId: string,
    data: {
      name?: string;
      description?: string;
      icon?: string;
      color?: string;
      tags?: string[];
      visibility?: "workspace" | "members";
      archived?: boolean;
    },
  ): Promise<Project | null> {
    const result = await this.db.query<ProjectRow>(
      `UPDATE projects SET
        name = COALESCE($2, name),
        description = COALESCE($3, description),
        icon = COALESCE($4, icon),
        color = COALESCE($5, color),
        tags = COALESCE($6::text[], tags),
        visibility = COALESCE($7, visibility),
        archived_at = CASE WHEN $8::boolean IS TRUE THEN NOW() WHEN $8::boolean IS FALSE THEN NULL ELSE archived_at END,
        updated_at = NOW()
       WHERE id = $1
       RETURNING *, 0 AS memory_count`,
      [
        projectId,
        data.name ?? null,
        data.description ?? null,
        data.icon ?? null,
        data.color ?? null,
        data.tags
          ? `{${data.tags.map((tag) => `"${tag.replaceAll('"', '\\"')}"`).join(",")}}`
          : null,
        data.visibility ?? null,
        data.archived ?? null,
      ],
    );
    return result.rows[0] ? mapProject(result.rows[0]) : null;
  }

  async archive(projectId: string): Promise<void> {
    await this.db.query("UPDATE projects SET archived_at = NOW(), updated_at = NOW() WHERE id = $1", [
      projectId,
    ]);
  }

  async purge(projectId: string): Promise<void> {
    await this.db.query("DELETE FROM projects WHERE id = $1", [projectId]);
  }

  async listMembers(projectId: string): Promise<ProjectMember[]> {
    const result = await this.db.query<ProjectMemberRow>(
      `SELECT pm.user_id, pm.role, pm.created_at, u.name, u.email
       FROM project_members pm
       JOIN users u ON u.id = pm.user_id
       WHERE pm.project_id = $1
       ORDER BY CASE pm.role WHEN 'owner' THEN 0 WHEN 'admin' THEN 1 ELSE 2 END, u.name`,
      [projectId],
    );
    return result.rows.map((row) => ({
      userId: row.user_id,
      name: row.name,
      email: row.email,
      role: row.role,
      addedAt: String(row.created_at),
    }));
  }

  async addMember(
    projectId: string,
    userId: string,
    role: ProjectRole,
    addedBy: string,
  ): Promise<void> {
    await this.db.query(
      `INSERT INTO project_members (project_id, user_id, role, added_by)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (project_id, user_id) DO UPDATE SET role = EXCLUDED.role`,
      [projectId, userId, role, addedBy],
    );
  }

  async setMemberRole(projectId: string, userId: string, role: ProjectRole): Promise<void> {
    await this.db.query(
      "UPDATE project_members SET role = $3 WHERE project_id = $1 AND user_id = $2",
      [projectId, userId, role],
    );
  }

  async removeMember(projectId: string, userId: string): Promise<void> {
    await this.db.query(
      "DELETE FROM project_members WHERE project_id = $1 AND user_id = $2",
      [projectId, userId],
    );
  }

  async isMember(projectId: string, userId: string): Promise<boolean> {
    const result = await this.db.query(
      "SELECT 1 FROM project_members WHERE project_id = $1 AND user_id = $2",
      [projectId, userId],
    );
    return result.rows.length > 0;
  }

  async getMemberRole(projectId: string, userId: string): Promise<ProjectRole | null> {
    const result = await this.db.query<{ role: ProjectRole }>(
      "SELECT role FROM project_members WHERE project_id = $1 AND user_id = $2",
      [projectId, userId],
    );
    return result.rows[0]?.role ?? null;
  }

  async countForWorkspace(workspaceId: string): Promise<number> {
    const result = await this.db.query<{ count: string }>(
      "SELECT COUNT(*)::text AS count FROM projects WHERE workspace_id = $1 AND archived_at IS NULL",
      [workspaceId],
    );
    return Number(result.rows[0]?.count ?? 0);
  }
}
