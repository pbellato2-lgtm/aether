import type { ApiKeyInfo, ApiScope, WorkspaceRole } from "@aether/core";
import type { SqlDatabase } from "../database.js";
import { mapApiKey, mapUser, type ApiKeyRow, type UserRecord, type UserRow } from "../rows.js";

export interface ApiKeyAuth {
  apiKeyId: string;
  workspaceId: string;
  userId: string;
  scopes: ApiScope[];
  user: UserRecord;
  workspaceRole: WorkspaceRole;
}

export class ApiKeysRepository {
  constructor(private readonly db: SqlDatabase) {}

  async create(data: {
    id: string;
    workspaceId: string;
    userId: string;
    name: string;
    prefix: string;
    keyHash: string;
    scopes: ApiScope[];
    expiresAt: string | null;
  }): Promise<void> {
    await this.db.query(
      `INSERT INTO api_keys (id, workspace_id, user_id, name, prefix, key_hash, scopes, expires_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7::text[],$8)`,
      [
        data.id,
        data.workspaceId,
        data.userId,
        data.name,
        data.prefix,
        data.keyHash,
        `{${data.scopes.map((scope) => `"${scope}"`).join(",")}}`,
        data.expiresAt,
      ],
    );
  }

  async findByHash(keyHash: string): Promise<ApiKeyAuth | null> {
    const result = await this.db.query<
      ApiKeyRow & { u_id: string; ws_role: WorkspaceRole }
    >(
      `SELECT k.*, u.id AS u_id, wm.role AS ws_role
       FROM api_keys k
       JOIN users u ON u.id = k.user_id AND u.deleted_at IS NULL
       JOIN workspace_members wm ON wm.workspace_id = k.workspace_id AND wm.user_id = k.user_id
       WHERE k.key_hash = $1
         AND k.revoked_at IS NULL
         AND (k.expires_at IS NULL OR k.expires_at > NOW())`,
      [keyHash],
    );
    const row = result.rows[0];
    if (!row) return null;
    const userResult = await this.db.query<UserRow>("SELECT * FROM users WHERE id = $1", [
      row.user_id,
    ]);
    const userRow = userResult.rows[0];
    if (!userRow) return null;
    return {
      apiKeyId: row.id,
      workspaceId: row.workspace_id,
      userId: row.user_id,
      scopes: (Array.isArray(row.scopes) ? row.scopes : []) as ApiScope[],
      user: mapUser(userRow),
      workspaceRole: row.ws_role,
    };
  }

  async touch(apiKeyId: string): Promise<void> {
    await this.db.query(
      "UPDATE api_keys SET last_used_at = NOW() WHERE id = $1 AND (last_used_at IS NULL OR last_used_at < NOW() - INTERVAL '1 minute')",
      [apiKeyId],
    );
  }

  async list(workspaceId: string, userId: string): Promise<ApiKeyInfo[]> {
    const result = await this.db.query<ApiKeyRow>(
      `SELECT * FROM api_keys WHERE workspace_id = $1 AND user_id = $2
       ORDER BY revoked_at NULLS FIRST, created_at DESC`,
      [workspaceId, userId],
    );
    return result.rows.map(mapApiKey);
  }

  async countActive(workspaceId: string): Promise<number> {
    const result = await this.db.query<{ count: string }>(
      "SELECT COUNT(*)::text AS count FROM api_keys WHERE workspace_id = $1 AND revoked_at IS NULL",
      [workspaceId],
    );
    return Number(result.rows[0]?.count ?? 0);
  }

  async revoke(apiKeyId: string, workspaceId: string, userId: string): Promise<boolean> {
    const result = await this.db.query(
      `UPDATE api_keys SET revoked_at = NOW()
       WHERE id = $1 AND workspace_id = $2 AND user_id = $3 AND revoked_at IS NULL`,
      [apiKeyId, workspaceId, userId],
    );
    return result.rowCount > 0;
  }

  async revokeAsAdmin(apiKeyId: string, workspaceId: string): Promise<boolean> {
    const result = await this.db.query(
      `UPDATE api_keys SET revoked_at = NOW()
       WHERE id = $1 AND workspace_id = $2 AND revoked_at IS NULL`,
      [apiKeyId, workspaceId],
    );
    return result.rowCount > 0;
  }
}
