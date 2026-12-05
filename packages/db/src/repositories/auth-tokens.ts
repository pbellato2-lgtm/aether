import { randomUUID } from "node:crypto";
import type { SqlDatabase } from "../database.js";

export type AuthTokenKind = "password_reset" | "email_verification";

export class AuthTokensRepository {
  constructor(private readonly db: SqlDatabase) {}

  async create(data: {
    userId: string;
    kind: AuthTokenKind;
    tokenHash: string;
    expiresAt: string;
  }): Promise<void> {
    await this.db.query(
      "UPDATE auth_tokens SET used_at = NOW() WHERE user_id = $1 AND kind = $2 AND used_at IS NULL",
      [data.userId, data.kind],
    );
    await this.db.query(
      `INSERT INTO auth_tokens (id, user_id, kind, token_hash, expires_at)
       VALUES ($1, $2, $3, $4, $5)`,
      [randomUUID(), data.userId, data.kind, data.tokenHash, data.expiresAt],
    );
  }

  async consume(kind: AuthTokenKind, tokenHash: string): Promise<string | null> {
    const result = await this.db.query<{ user_id: string }>(
      `UPDATE auth_tokens SET used_at = NOW()
       WHERE kind = $1 AND token_hash = $2 AND used_at IS NULL AND expires_at > NOW()
       RETURNING user_id`,
      [kind, tokenHash],
    );
    return result.rows[0]?.user_id ?? null;
  }

  async deleteForUser(userId: string): Promise<void> {
    await this.db.query("DELETE FROM auth_tokens WHERE user_id = $1", [userId]);
  }
}
