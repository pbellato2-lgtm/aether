import "dotenv/config";
import path from "node:path";
import { createDatabase, createRepositories, runMigrations } from "@aether/db";
import { buildApp } from "./app.js";
import { loadConfig } from "./config.js";
import { startBackgroundJobs, type BackgroundJobs } from "./runtime.js";

async function main(): Promise<void> {
  const config = await loadConfig(process.env);
  const db = await createDatabase({
    mode: config.databaseMode,
    connectionString: config.databaseUrl ?? undefined,
    dataDir:
      config.databaseMode === "embedded"
        ? path.join(config.dataDir, "pglite")
        : undefined,
  });
  const migrations = await runMigrations(db, {
    migrationsDir: config.migrationsDir ?? undefined,
  });
  const repos = createRepositories(db);
  const app = await buildApp({ config, db, repos });
  let jobs: BackgroundJobs | null = null;
  if (config.inlineWorker) {
    jobs = startBackgroundJobs({ services: app.services, repos, config, logger: app.log });
  }
  const setupRequired =
    config.deploymentMode === "remote" && (await repos.users.count()) === 0;

  await app.listen({ host: config.host, port: config.port });
  app.log.info(
    {
      version: config.version,
      deploymentMode: config.deploymentMode,
      host: config.host,
      database: config.databaseMode,
      migrationsApplied: migrations.applied.length,
      migrationsSkipped: migrations.skipped.length,
      inlineWorker: config.inlineWorker,
      community: config.communityName,
      setupRequired,
    },
    config.deploymentMode === "local"
      ? `Aether iniciado em modo local em http://${config.host}:${config.port}. Workspace padrão: ${config.localWorkspaceName}.`
      : setupRequired
        ? "Aether iniciado. Nenhum usuário existe; o primeiro cadastro vira administrador."
        : "Aether iniciado em modo remoto.",
  );

  let shuttingDown = false;
  const shutdown = async (signal: string): Promise<void> => {
    if (shuttingDown) return;
    shuttingDown = true;
    app.log.info({ signal }, "Encerrando Aether");
    const force = setTimeout(() => {
      app.log.error("Encerramento forçado após timeout.");
      process.exit(1);
    }, 15_000);
    force.unref();
    try {
      if (jobs) await jobs.stop();
      await app.close();
      await db.close();
      clearTimeout(force);
      process.exit(0);
    } catch (error) {
      app.log.error({ err: error }, "Falha ao encerrar");
      process.exit(1);
    }
  };

  process.once("SIGINT", () => void shutdown("SIGINT"));
  process.once("SIGTERM", () => void shutdown("SIGTERM"));
}

main().catch((error) => {
  console.error("Falha ao iniciar o Aether:", error);
  process.exit(1);
});
