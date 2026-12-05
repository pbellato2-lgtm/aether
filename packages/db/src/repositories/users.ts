import type { User } from "@aether/core";
import type { SqlDatabase } from "../database.js";
import { isoOrNull, mapUser, publicUser, type UserRecord, type UserRow } from "../rows.js";

export interface CreateUserData {
  id: string;
  email: string;
  name: string;
  passwordHash: string;
  role?: "user" | "admin";
}

export class UsersRepository {
  constructor(private readonly db: SqlDatabase) {}

  async create(data: CreateUserData): Promise<UserRecord> {
    const result = await this.db.query<UserRow>(
      `INSERT INTO users (id, email, name, password_hash, role)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING *`,
      [data.id, data.email.toLowerCase(), data.name, data.passwordHash, data.role ?? "user"],
    );
    const row = result.rows[0];
    if (!row) throw new Error("Falha ao criar usuário.");
    return mapUser(row);
  }

  async findById(id: string): Promise<UserRecord | null> {
    const result = await this.db.query<UserRow>(
      "SELECT * FROM users WHERE id = $1 AND deleted_at IS NULL",
      [id],
    );
    return result.rows[0] ? mapUser(result.rows[0]) : null;
  }

  async findByEmail(email: string): Promise<UserRecord | null> {
    const result = await this.db.query<UserRow>(
      "SELECT * FROM users WHERE LOWER(email) = LOWER($1) AND deleted_at IS NULL",
      [email.trim()],
    );
    return result.rows[0] ? mapUser(result.rows[0]) : null;
  }

  async count(): Promise<number> {
    const result = await this.db.query<{ count: string }>(
      "SELECT COUNT(*)::text AS count FROM users WHERE deleted_at IS NULL",
    );
    return Number(result.rows[0]?.count ?? 0);
  }

  async list(pageSize: number, offset: number): Promise<{ users: User[]; total: number }> {
    const total = await this.count();
    const result = await this.db.query<UserRow>(
      `SELECT * FROM users WHERE deleted_at IS NULL ORDER BY created_at DESC LIMIT $1 OFFSET $2`,
      [pageSize, offset],
    );
    return { users: result.rows.map((row) => publicUser(mapUser(row))), total };
  }

  async updateProfile(
    id: string,
    data: { name?: string; onboardingCompleted?: boolean },
  ): Promise<UserRecord | null> {
    const result = await this.db.query<UserRow>(
      `UPDATE users
       SET name = COALESCE($2, name),
           onboarding_completed_at = CASE
             WHEN $3::boolean IS NULL THEN onboarding_completed_at
             WHEN $3::boolean THEN COALESCE(onboarding_completed_at, NOW())
             ELSE NULL
           END,
           updated_at = NOW()
       WHERE id = $1 AND deleted_at IS NULL
       RETURNING *`,
      [id, data.name ?? null, data.onboardingCompleted ?? null],
    );
    return result.rows[0] ? mapUser(result.rows[0]) : null;
  }

  async setRole(id: string, role: "user" | "admin"): Promise<void> {
    await this.db.query("UPDATE users SET role = $2, updated_at = NOW() WHERE id = $1", [
      id,
      role,
    ]);
  }

  async markEmailVerified(id: string): Promise<void> {
    await this.db.query(
      "UPDATE users SET email_verified_at = COALESCE(email_verified_at, NOW()), updated_at = NOW() WHERE id = $1",
      [id],
    );
  }

  async updatePassword(id: string, passwordHash: string): Promise<void> {
    await this.db.query(
      "UPDATE users SET password_hash = $2, failed_login_count = 0, locked_until = NULL, updated_at = NOW() WHERE id = $1",
      [id, passwordHash],
    );
  }

  async registerLoginFailure(id: string, failedCount: number, lockedUntil: string | null): Promise<void> {
    await this.db.query(
      "UPDATE users SET failed_login_count = $2, locked_until = $3, updated_at = NOW() WHERE id = $1",
      [id, failedCount, lockedUntil],
    );
  }

  async clearLoginFailures(id: string): Promise<void> {
    await this.db.query(
      "UPDATE users SET failed_login_count = 0, locked_until = NULL, updated_at = NOW() WHERE id = $1",
      [id],
    );
  }

  async delete(id: string): Promise<void> {
    // Hard delete. Foreign keys cascade workspace/project/memory ownership; audit rows
    // keep their action but lose the user identifier through ON DELETE SET NULL.
    await this.db.query("DELETE FROM users WHERE id = $1", [id]);
  }

  toPublic(user: UserRecord): User {
    return publicUser(user);
  }

  async lockedUntil(id: string): Promise<string | null> {
    const result = await this.db.query<{ locked_until: unknown }>(
      "SELECT locked_until FROM users WHERE id = $1",
      [id],
    );
    return isoOrNull(result.rows[0]?.locked_until);
  }
}
