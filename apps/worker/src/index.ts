import "dotenv/config";
import {
  createDatabase,
  createRepositories,
  runMigrations,
} from "@aether/db";
import { buildApp } from "../../api/src/app.js";
import { loadConfig } from "../../api/src/config.js";
import { startBackgroundJobs } from "../../api/src/runtime.js";

async function main(): Promise<void> {
  const config = await loadConfig(process.env);
  if (config.databaseMode !== "postgres") {
    throw new Error(
      "O worker standalone exige PostgreSQL. No modo embedded, o worker roda dentro da API (AETHER_INLINE_WORKER=true).",
    );
  }
  const db = await createDatabase({
    mode: "postgres",
    connectionString: config.databaseUrl ?? undefined,
  });
  const migrations = await runMigrations(db, {
    migrationsDir: config.migrationsDir ?? undefined,
  });
  const repos = createRepositories(db);
  const app = await buildApp({ config, db, repos, serveWeb: false });
  const jobs = startBackgroundJobs({ services: app.services, repos, config, logger: app.log });
  app.log.info(
    {
      migrationsApplied: migrations.applied.length,
      intervalMs: config.embeddingWorkerIntervalMs,
    },
    "Worker Aether iniciado em modo PostgreSQL.",
  );

  let stopping = false;
  const shutdown = async (signal: string): Promise<void> => {
    if (stopping) return;
    stopping = true;
    app.log.info({ signal }, "Encerrando worker");
    await jobs.stop();
    await app.close();
    await db.close();
    process.exit(0);
  };
  process.once("SIGINT", () => void shutdown("SIGINT"));
  process.once("SIGTERM", () => void shutdown("SIGTERM"));
}

main().catch((error) => {
  console.error("Falha ao iniciar o worker:", error);
  process.exit(1);
});
