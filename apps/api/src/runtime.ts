import type { Repositories } from "@aether/db";
import type { FastifyBaseLogger } from "fastify";
import type { AppConfig } from "./config.js";
import type { AppServices } from "./services/index.js";

export interface BackgroundJobs {
  stop: () => Promise<void>;
  runEmbeddingBatch: () => Promise<void>;
  runMaintenance: () => Promise<void>;
}

export function startBackgroundJobs(input: {
  services: AppServices;
  repos: Repositories;
  config: AppConfig;
  logger: FastifyBaseLogger;
}): BackgroundJobs {
  const { services, repos, config, logger } = input;
  let stopped = false;
  let embeddingTimer: NodeJS.Timeout | null = null;
  let maintenanceTimer: NodeJS.Timeout | null = null;
  let embeddingRunning = false;
  let maintenanceRunning = false;

  const runEmbeddingBatch = async (): Promise<void> => {
    if (embeddingRunning) return;
    embeddingRunning = true;
    try {
      const result = await services.embeddings.processBatch(20);
      if (result.claimed > 0) {
        logger.info(
          {
            claimed: result.claimed,
            completed: result.completed,
            failed: result.failed,
            deferred: result.deferred,
          },
          "Lote de embeddings processado",
        );
      }
    } catch (error) {
      logger.error({ err: error }, "Falha no worker de embeddings");
    } finally {
      embeddingRunning = false;
    }
  };

  const runMaintenance = async (): Promise<void> => {
    if (maintenanceRunning) return;
    maintenanceRunning = true;
    try {
      const [sessions, trashed, activity] = await Promise.all([
        repos.sessions.deleteExpired(),
        repos.memories.purgeExpiredTrash(config.trashRetentionDays),
        repos.activity.purgeOlderThan(config.activityRetentionDays),
      ]);
      logger.info(
        { sessions, trashed, activity },
        "Manutenção de retenção concluída",
      );
    } catch (error) {
      logger.error({ err: error }, "Falha na manutenção de retenção");
    } finally {
      maintenanceRunning = false;
    }
  };

  const scheduleEmbeddings = (): void => {
    if (stopped) return;
    embeddingTimer = setTimeout(() => {
      void runEmbeddingBatch().finally(scheduleEmbeddings);
    }, config.embeddingWorkerIntervalMs);
  };

  const scheduleMaintenance = (): void => {
    if (stopped) return;
    maintenanceTimer = setTimeout(() => {
      void runMaintenance().finally(scheduleMaintenance);
    }, 6 * 60 * 60 * 1000);
  };

  void runEmbeddingBatch();
  scheduleEmbeddings();
  maintenanceTimer = setTimeout(() => {
    void runMaintenance().finally(scheduleMaintenance);
  }, 30_000);

  return {
    runEmbeddingBatch,
    runMaintenance,
    stop: async () => {
      stopped = true;
      if (embeddingTimer) clearTimeout(embeddingTimer);
      if (maintenanceTimer) clearTimeout(maintenanceTimer);
    },
  };
}
