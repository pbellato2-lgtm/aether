import type { SessionInfo } from "@aether/core";
import { iso, mapSession, mapUser, type SessionRow, type UserRecord, type UserRow } from "../rows.js";
import type { SqlDatabase } from "../database.js";

export interface SessionWithUser {
  session: SessionRow;
  user: UserRecord;
}

export class SessionsRepository {
  constructor(private readonly db: SqlDatabase) {}

  async create(data: {
    id: string;
    userId: string;
    tokenHash: string;
    csrfHash: string;
    ip: string | null;
    userAgent: string | null;
    expiresAt: string;
  }): Promise<void> {
    await this.db.query(
      `INSERT INTO sessions (id, user_id, token_hash, csrf_hash, ip, user_agent, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        data.id,
        data.userId,
        data.tokenHash,
        data.csrfHash,
        data.ip,
        data.userAgent,
        data.expiresAt,
      ],
    );
  }

  async findByTokenHash(tokenHash: string): Promise<SessionWithUser | null> {
    const result = await this.db.query<SessionRow & UserRow>(
      `SELECT s.*, u.id AS u_id
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = $1
         AND s.revoked_at IS NULL
         AND s.expires_at > NOW()
         AND u.deleted_at IS NULL`,
      [tokenHash],
    );
    const row = result.rows[0];
    if (!row) return null;
    const userResult = await this.db.query<UserRow>("SELECT * FROM users WHERE id = $1", [
      row.user_id,
    ]);
    const userRow = userResult.rows[0];
    if (!userRow) return null;
    return { session: row, user: mapUser(userRow) };
  }

  async touch(id: string): Promise<void> {
    await this.db.query(
      "UPDATE sessions SET last_seen_at = NOW() WHERE id = $1 AND last_seen_at < NOW() - INTERVAL '5 minutes'",
      [id],
    );
  }

  async listForUser(userId: string, currentSessionId: string): Promise<SessionInfo[]> {
    const result = await this.db.query<SessionRow>(
      `SELECT * FROM sessions
       WHERE user_id = $1 AND revoked_at IS NULL AND expires_at > NOW()
       ORDER BY last_seen_at DESC
       LIMIT 50`,
      [userId],
    );
    return result.rows.map((row) => mapSession(row, currentSessionId));
  }

  async revoke(id: string, userId: string): Promise<boolean> {
    const result = await this.db.query(
      "UPDATE sessions SET revoked_at = NOW() WHERE id = $1 AND user_id = $2 AND revoked_at IS NULL",
      [id, userId],
    );
    return result.rowCount > 0;
  }

  async revokeAll(userId: string, exceptSessionId?: string): Promise<number> {
    const result = await this.db.query(
      `UPDATE sessions SET revoked_at = NOW()
       WHERE user_id = $1 AND revoked_at IS NULL AND ($2::uuid IS NULL OR id <> $2)`,
      [userId, exceptSessionId ?? null],
    );
    return result.rowCount;
  }

  async deleteExpired(): Promise<number> {
    const result = await this.db.query(
      "DELETE FROM sessions WHERE expires_at < NOW() - INTERVAL '7 days' OR revoked_at < NOW() - INTERVAL '7 days'",
    );
    return result.rowCount;
  }
}

export function sessionExpiry(days: number): string {
  return iso(new Date(Date.now() + days * 24 * 60 * 60 * 1000));
}
