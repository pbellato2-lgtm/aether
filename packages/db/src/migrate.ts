import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import type { SqlDatabase } from "./database.js";

export interface MigrationOptions {
  migrationsDir?: string;
}

export interface MigrationResult {
  applied: string[];
  skipped: string[];
}

export function resolveMigrationsDir(explicit?: string): string {
  return (
    explicit ??
    process.env.AETHER_MIGRATIONS_DIR ??
    path.resolve(process.cwd(), "database", "migrations")
  );
}

async function ensureMigrationTable(db: SqlDatabase): Promise<void> {
  await db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);
}

export async function runMigrations(
  db: SqlDatabase,
  options: MigrationOptions = {},
): Promise<MigrationResult> {
  const directory = resolveMigrationsDir(options.migrationsDir);
  await ensureMigrationTable(db);
  const files = (await readdir(directory))
    .filter((file) => file.endsWith(".sql"))
    .sort((a, b) => a.localeCompare(b));
  const appliedRows = await db.query<{ version: string }>("SELECT version FROM schema_migrations");
  const applied = new Set(appliedRows.rows.map((row) => row.version));
  const result: MigrationResult = { applied: [], skipped: [] };

  for (const file of files) {
    if (applied.has(file)) {
      result.skipped.push(file);
      continue;
    }
    const sql = await readFile(path.join(directory, file), "utf8");
    await db.transaction(async (tx) => {
      if (tx.driver === "postgres") {
        await tx.query("SELECT pg_advisory_xact_lock(hashtext('aether:migrations'))");
      }
      const already = await tx.query<{ version: string }>(
        "SELECT version FROM schema_migrations WHERE version = $1",
        [file],
      );
      if (already.rows.length > 0) {
        result.skipped.push(file);
        return;
      }
      await tx.exec(sql);
      await tx.query("INSERT INTO schema_migrations (version) VALUES ($1)", [file]);
      result.applied.push(file);
    });
  }

  return result;
}

export async function getMigrationStatus(
  db: SqlDatabase,
  options: MigrationOptions = {},
): Promise<{ applied: string[]; pending: string[] }> {
  const directory = resolveMigrationsDir(options.migrationsDir);
  const files = (await readdir(directory))
    .filter((file) => file.endsWith(".sql"))
    .sort((a, b) => a.localeCompare(b));
  await ensureMigrationTable(db);
  const rows = await db.query<{ version: string }>("SELECT version FROM schema_migrations");
  const applied = new Set(rows.rows.map((row) => row.version));
  return {
    applied: files.filter((file) => applied.has(file)),
    pending: files.filter((file) => !applied.has(file)),
  };
}
