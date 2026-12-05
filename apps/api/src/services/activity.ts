import type { ActivityEvent } from "@aether/core";
import type { Repositories } from "@aether/db";
import type { FastifyBaseLogger } from "fastify";

export interface ActivityLogInput {
  workspaceId: string;
  userId: string | null;
  actorType: "user" | "agent" | "system";
  action: string;
  resourceType: string;
  resourceId: string | null;
  result?: "success" | "failure" | "partial";
  metadata?: Record<string, unknown>;
}

export class ActivityService {
  constructor(
    private readonly repos: Repositories,
    private readonly logger: FastifyBaseLogger,
  ) {}

  async log(input: ActivityLogInput): Promise<void> {
    try {
      await this.repos.activity.record({
        id: crypto.randomUUID(),
        workspaceId: input.workspaceId,
        userId: input.userId,
        actorType: input.actorType,
        action: input.action,
        resourceType: input.resourceType,
        resourceId: input.resourceId,
        result: input.result ?? "success",
        metadata: sanitizeMetadata(input.metadata ?? {}),
      });
    } catch (error) {
      this.logger.warn(
        { err: error, action: input.action, resourceType: input.resourceType },
        "Falha ao registrar atividade",
      );
    }
  }

  async list(
    workspaceId: string,
    filters: { action?: string; resourceType?: string; result?: string },
    page: number,
    pageSize: number,
  ): Promise<{ items: ActivityEvent[]; total: number }> {
    return this.repos.activity.list(workspaceId, filters, page, pageSize);
  }
}

function sanitizeMetadata(metadata: Record<string, unknown>): Record<string, unknown> {
  const json = JSON.stringify(metadata);
  if (json.length > 4000) {
    return { truncated: true, reason: "metadata_exceeded_limit" };
  }
  return metadata;
}
