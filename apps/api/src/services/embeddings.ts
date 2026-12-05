import { randomUUID } from "node:crypto";
import { AetherError } from "@aether/core";
import type { Repositories } from "@aether/db";
import { ProviderError } from "@aether/providers";
import type { FastifyBaseLogger } from "fastify";
import type { ProviderService, ResolvedEmbeddingProvider } from "./providers.js";

export interface EmbeddingBatchResult {
  claimed: number;
  completed: number;
  failed: number;
  deferred: number;
}

export class EmbeddingProcessor {
  constructor(
    private readonly repos: Repositories,
    private readonly providers: ProviderService,
    private readonly logger: FastifyBaseLogger,
  ) {}

  async processBatch(limit = 10): Promise<EmbeddingBatchResult> {
    await this.repos.memories.recoverStuckJobs();
    const jobs = await this.repos.memories.claimEmbeddingJobs(Math.max(1, Math.min(limit, 100)));
    const result: EmbeddingBatchResult = {
      claimed: jobs.length,
      completed: 0,
      failed: 0,
      deferred: 0,
    };
    const providerCache = new Map<string, ResolvedEmbeddingProvider | null>();
    for (const job of jobs) {
      try {
        const memory = await this.repos.memories.findByIdInternal(job.memory_id);
        if (!memory || memory.deletedAt) {
          await this.repos.memories.completeEmbeddingJob(job.id, job.memory_id);
          result.completed += 1;
          continue;
        }
        let provider = providerCache.get(job.workspace_id);
        if (provider === undefined) {
          try {
            provider = await this.providers.resolveEmbeddingProvider(job.workspace_id);
          } catch (error) {
            if (error instanceof AetherError && error.code === "EMBEDDING_UNAVAILABLE") {
              provider = null;
            } else {
              throw error;
            }
          }
          providerCache.set(job.workspace_id, provider);
        }
        if (!provider) {
          await this.repos.memories.deferEmbeddingJob(job.id, job.memory_id, 30);
          result.deferred += 1;
          continue;
        }
        const text = [
          memory.title,
          memory.content,
          memory.tags.length > 0 ? `Tags: ${memory.tags.join(", ")}` : "",
        ]
          .filter(Boolean)
          .join("\n\n")
          .slice(0, 16_000);
        const embedding = await provider.adapter.embed([text]);
        const vector = embedding.vectors[0];
        if (!vector || vector.length === 0) {
          throw new ProviderError("O provedor retornou um embedding vazio.", provider.adapter.config.kind, {
            retryable: true,
          });
        }
        await this.repos.memories.saveEmbedding({
          id: randomUUID(),
          workspaceId: job.workspace_id,
          memoryId: job.memory_id,
          provider: provider.providerName,
          model: provider.model,
          dimensions: vector.length,
          vector,
        });
        await this.repos.memories.completeEmbeddingJob(job.id, job.memory_id);
        result.completed += 1;
      } catch (error) {
        const message = error instanceof Error ? error.message : "Falha ao gerar embedding.";
        const attempts = job.attempts + 1;
        const permanent = attempts >= 5;
        const retryable =
          error instanceof ProviderError ? error.retryable : !(error instanceof AetherError);
        const nextMinutes = Math.min(60, 2 ** Math.min(attempts, 6));
        await this.repos.memories.failEmbeddingJob(
          job.id,
          job.memory_id,
          message.slice(0, 1000),
          retryable ? nextMinutes : 24 * 60,
          permanent || !retryable,
        );
        result.failed += 1;
        this.logger.warn(
          { err: error, memoryId: job.memory_id, attempts, permanent },
          "Falha ao processar embedding",
        );
      }
    }
    return result;
  }
}
