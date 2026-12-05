import type {
  Workspace,
  WorkspaceInvitation,
  WorkspaceMember,
  WorkspaceRole,
} from "@aether/core";
import type { SqlDatabase } from "../database.js";
import {
  mapInvitation,
  mapWorkspace,
  mapWorkspaceMember,
  type InvitationRow,
  type WorkspaceMemberRow,
  type WorkspaceRow,
} from "../rows.js";

export class WorkspacesRepository {
  constructor(private readonly db: SqlDatabase) {}

  async create(data: {
    id: string;
    name: string;
    ownerId: string;
    isDemo?: boolean;
  }): Promise<Workspace> {
    return this.db.transaction(async (tx) => {
      await tx.query(
        `INSERT INTO workspaces (id, name, owner_id, is_demo) VALUES ($1, $2, $3, $4)`,
        [data.id, data.name, data.ownerId, data.isDemo ?? false],
      );
      await tx.query(
        `INSERT INTO workspace_members (workspace_id, user_id, role) VALUES ($1, $2, 'owner')`,
        [data.id, data.ownerId],
      );
      const result = await tx.query<WorkspaceRow>(
        `SELECT w.*, wm.role FROM workspaces w
         JOIN workspace_members wm ON wm.workspace_id = w.id AND wm.user_id = $2
         WHERE w.id = $1`,
        [data.id, data.ownerId],
      );
      const row = result.rows[0];
      if (!row) throw new Error("Falha ao criar workspace.");
      return mapWorkspace(row);
    });
  }

  async listForUser(userId: string): Promise<Workspace[]> {
    const result = await this.db.query<WorkspaceRow>(
      `SELECT w.*, wm.role
       FROM workspaces w
       JOIN workspace_members wm ON wm.workspace_id = w.id
       WHERE wm.user_id = $1
       ORDER BY w.is_demo ASC, w.created_at ASC`,
      [userId],
    );
    return result.rows.map(mapWorkspace);
  }

  async findForUser(workspaceId: string, userId: string): Promise<Workspace | null> {
    const result = await this.db.query<WorkspaceRow>(
      `SELECT w.*, wm.role
       FROM workspaces w
       JOIN workspace_members wm ON wm.workspace_id = w.id
       WHERE w.id = $1 AND wm.user_id = $2`,
      [workspaceId, userId],
    );
    return result.rows[0] ? mapWorkspace(result.rows[0]) : null;
  }

  async findById(workspaceId: string): Promise<Workspace | null> {
    const result = await this.db.query<WorkspaceRow>("SELECT * FROM workspaces WHERE id = $1", [
      workspaceId,
    ]);
    return result.rows[0] ? mapWorkspace(result.rows[0]) : null;
  }

  async getMemberRole(workspaceId: string, userId: string): Promise<WorkspaceRole | null> {
    const result = await this.db.query<{ role: WorkspaceRole }>(
      "SELECT role FROM workspace_members WHERE workspace_id = $1 AND user_id = $2",
      [workspaceId, userId],
    );
    return result.rows[0]?.role ?? null;
  }

  async update(workspaceId: string, data: { name: string }): Promise<void> {
    await this.db.query("UPDATE workspaces SET name = $2, updated_at = NOW() WHERE id = $1", [
      workspaceId,
      data.name,
    ]);
  }

  async delete(workspaceId: string): Promise<void> {
    await this.db.query("DELETE FROM workspaces WHERE id = $1", [workspaceId]);
  }

  async countMembers(workspaceId: string): Promise<number> {
    const result = await this.db.query<{ count: string }>(
      "SELECT COUNT(*)::text AS count FROM workspace_members WHERE workspace_id = $1",
      [workspaceId],
    );
    return Number(result.rows[0]?.count ?? 0);
  }

  async listMembers(workspaceId: string): Promise<WorkspaceMember[]> {
    const result = await this.db.query<WorkspaceMemberRow>(
      `SELECT wm.user_id, wm.role, wm.created_at, u.name, u.email
       FROM workspace_members wm
       JOIN users u ON u.id = wm.user_id
       WHERE wm.workspace_id = $1
       ORDER BY CASE wm.role WHEN 'owner' THEN 0 WHEN 'admin' THEN 1 ELSE 2 END, u.name`,
      [workspaceId],
    );
    return result.rows.map(mapWorkspaceMember);
  }

  async addMember(
    workspaceId: string,
    userId: string,
    role: WorkspaceRole,
  ): Promise<void> {
    await this.db.query(
      `INSERT INTO workspace_members (workspace_id, user_id, role)
       VALUES ($1, $2, $3)
       ON CONFLICT (workspace_id, user_id) DO UPDATE SET role = EXCLUDED.role`,
      [workspaceId, userId, role],
    );
  }

  async setMemberRole(workspaceId: string, userId: string, role: WorkspaceRole): Promise<void> {
    await this.db.query(
      "UPDATE workspace_members SET role = $3 WHERE workspace_id = $1 AND user_id = $2",
      [workspaceId, userId, role],
    );
  }

  async removeMember(workspaceId: string, userId: string): Promise<void> {
    await this.db.query(
      "DELETE FROM workspace_members WHERE workspace_id = $1 AND user_id = $2",
      [workspaceId, userId],
    );
  }

  async createInvitation(data: {
    id: string;
    workspaceId: string;
    email: string;
    role: "admin" | "member";
    tokenHash: string;
    invitedBy: string;
    expiresAt: string;
  }): Promise<WorkspaceInvitation> {
    const result = await this.db.query<InvitationRow>(
      `INSERT INTO workspace_invitations
        (id, workspace_id, email, role, token_hash, invited_by, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING *`,
      [
        data.id,
        data.workspaceId,
        data.email.toLowerCase(),
        data.role,
        data.tokenHash,
        data.invitedBy,
        data.expiresAt,
      ],
    );
    const row = result.rows[0];
    if (!row) throw new Error("Falha ao criar convite.");
    return mapInvitation(row);
  }

  async listInvitations(workspaceId: string): Promise<WorkspaceInvitation[]> {
    const result = await this.db.query<InvitationRow>(
      `SELECT * FROM workspace_invitations
       WHERE workspace_id = $1 AND revoked_at IS NULL
       ORDER BY created_at DESC`,
      [workspaceId],
    );
    return result.rows.map(mapInvitation);
  }

  async findInvitationByTokenHash(tokenHash: string): Promise<
    | (WorkspaceInvitation & { workspaceName: string; tokenHash: string })
    | null
  > {
    const result = await this.db.query<InvitationRow & { workspace_name: string }>(
      `SELECT i.*, w.name AS workspace_name
       FROM workspace_invitations i
       JOIN workspaces w ON w.id = i.workspace_id
       WHERE i.token_hash = $1`,
      [tokenHash],
    );
    const row = result.rows[0];
    if (!row) return null;
    return {
      ...mapInvitation(row),
      workspaceName: row.workspace_name,
      tokenHash: row.token_hash,
    };
  }

  async revokeInvitation(workspaceId: string, invitationId: string): Promise<boolean> {
    const result = await this.db.query(
      `UPDATE workspace_invitations SET revoked_at = NOW()
       WHERE id = $1 AND workspace_id = $2 AND accepted_at IS NULL AND revoked_at IS NULL`,
      [invitationId, workspaceId],
    );
    return result.rowCount > 0;
  }

  async acceptInvitation(data: {
    tokenHash: string;
    userId: string;
  }): Promise<{ workspaceId: string; role: WorkspaceRole } | null> {
    return this.db.transaction(async (tx) => {
      const result = await tx.query<InvitationRow>(
        `UPDATE workspace_invitations
         SET accepted_at = NOW(), accepted_by = $2
         WHERE token_hash = $1
           AND accepted_at IS NULL
           AND revoked_at IS NULL
           AND expires_at > NOW()
         RETURNING *`,
        [data.tokenHash, data.userId],
      );
      const invitation = result.rows[0];
      if (!invitation) return null;
      await tx.query(
        `INSERT INTO workspace_members (workspace_id, user_id, role)
         VALUES ($1, $2, $3)
         ON CONFLICT (workspace_id, user_id) DO NOTHING`,
        [invitation.workspace_id, data.userId, invitation.role],
      );
      return { workspaceId: invitation.workspace_id, role: invitation.role };
    });
  }

  async listPendingInvitationsForEmail(email: string): Promise<WorkspaceInvitation[]> {
    const result = await this.db.query<InvitationRow>(
      `SELECT * FROM workspace_invitations
       WHERE LOWER(email) = LOWER($1)
         AND accepted_at IS NULL AND revoked_at IS NULL AND expires_at > NOW()
       ORDER BY created_at DESC`,
      [email],
    );
    return result.rows.map(mapInvitation);
  }

  async count(): Promise<number> {
    const result = await this.db.query<{ count: string }>(
      "SELECT COUNT(*)::text AS count FROM workspaces",
    );
    return Number(result.rows[0]?.count ?? 0);
  }
}
