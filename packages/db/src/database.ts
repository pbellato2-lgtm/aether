import { mkdir } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import { vector } from "@electric-sql/pglite-pgvector";
import pg from "pg";

export type SqlValue = string | number | boolean | null;
export type SqlParams = readonly SqlValue[];

export interface QueryResult<T> {
  rows: T[];
  rowCount: number;
}

export interface SqlDatabase {
  readonly driver: "pglite" | "postgres";
  query<T = Record<string, unknown>>(sql: string, params?: SqlParams): Promise<QueryResult<T>>;
  exec(sql: string): Promise<void>;
  transaction<T>(callback: (tx: SqlDatabase) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

export interface DatabaseConfig {
  mode: "embedded" | "postgres";
  dataDir?: string | null;
  connectionString?: string;
  poolMax?: number;
}

class PgliteDatabase implements SqlDatabase {
  readonly driver = "pglite" as const;
  private readonly client: PGlite;

  constructor(client: PGlite) {
    this.client = client;
  }

  async query<T = Record<string, unknown>>(
    sql: string,
    params: SqlParams = [],
  ): Promise<QueryResult<T>> {
    const result = await this.client.query<T>(sql, params as unknown[]);
    return { rows: result.rows, rowCount: result.affectedRows ?? result.rows.length };
  }

  async exec(sql: string): Promise<void> {
    await this.client.exec(sql);
  }

  async transaction<T>(callback: (tx: SqlDatabase) => Promise<T>): Promise<T> {
    return this.client.transaction(async (tx) => {
      const scoped: SqlDatabase = {
        driver: "pglite",
        query: async <R>(sql: string, params: SqlParams = []) => {
          const result = await tx.query<R>(sql, params as unknown[]);
          return { rows: result.rows, rowCount: result.affectedRows ?? result.rows.length };
        },
        exec: async (sql: string) => {
          await tx.exec(sql);
        },
        transaction: async <R>(nested: (inner: SqlDatabase) => Promise<R>) => {
          // PGlite already provides savepoint-free serial execution; nested transactions
          // are flattened to avoid creating surprising partial commits.
          return nested(scoped);
        },
        close: async () => undefined,
      };
      return callback(scoped);
    });
  }

  async close(): Promise<void> {
    await this.client.close();
  }
}

class PostgresDatabase implements SqlDatabase {
  readonly driver = "postgres" as const;
  private readonly pool: pg.Pool;

  constructor(pool: pg.Pool) {
    this.pool = pool;
  }

  async query<T = Record<string, unknown>>(
    sql: string,
    params: SqlParams = [],
  ): Promise<QueryResult<T>> {
    const result = await this.pool.query(sql, params as unknown[]);
    return { rows: result.rows as T[], rowCount: result.rowCount ?? result.rows.length };
  }

  async exec(sql: string): Promise<void> {
    await this.pool.query(sql);
  }

  async transaction<T>(callback: (tx: SqlDatabase) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query("BEGIN");
      const scoped: SqlDatabase = {
        driver: "postgres",
        query: async <R>(sql: string, params: SqlParams = []) => {
          const result = await client.query(sql, params as unknown[]);
          return { rows: result.rows as R[], rowCount: result.rowCount ?? result.rows.length };
        },
        exec: async (sql: string) => {
          await client.query(sql);
        },
        transaction: async <R>(nested: (inner: SqlDatabase) => Promise<R>) => nested(scoped),
        close: async () => undefined,
      };
      const result = await callback(scoped);
      await client.query("COMMIT");
      return result;
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  }

  async close(): Promise<void> {
    await this.pool.end();
  }
}

export async function createDatabase(config: DatabaseConfig): Promise<SqlDatabase> {
  if (config.mode === "postgres") {
    if (!config.connectionString) {
      throw new Error("DATABASE_URL é obrigatória no modo PostgreSQL.");
    }
    const pool = new pg.Pool({
      connectionString: config.connectionString,
      max: config.poolMax ?? 10,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 10_000,
      application_name: "aether",
    });
    return new PostgresDatabase(pool);
  }

  if (config.dataDir) {
    await mkdir(config.dataDir, { recursive: true });
  }
  const client = new PGlite(
    config.dataDir
      ? {
          dataDir: config.dataDir,
          extensions: { vector, pg_trgm },
        }
      : {
          extensions: { vector, pg_trgm },
        },
  );
  return new PgliteDatabase(client);
}

export async function pingDatabase(db: SqlDatabase): Promise<boolean> {
  try {
    await db.query("SELECT 1");
    return true;
  } catch {
    return false;
  }
}

export function toPgTextArray(values: readonly string[]): string {
  return `{${values
    .map((value) => `"${value.replaceAll("\\", "\\\\").replaceAll('"', '\\"')}"`)
    .join(",")}}`;
}

export function toVectorLiteral(values: readonly number[]): string {
  return `[${values.map((value) => (Number.isFinite(value) ? value.toFixed(8) : "0")).join(",")}]`;
}
