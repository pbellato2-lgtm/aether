import {
  analyzeMemorySchema,
  createMemorySchema,
  createRelationSchema,
  createSuggestionSchema,
  deleteConfirmationSchema,
  idSchema,
  listMemoriesSchema,
  resolveConflictSchema,
  resolveSuggestionSchema,
  updateMemorySchema,
} from "@aether/core";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import type { AuthHooks } from "../http/auth.js";
import { parseInput } from "../http/validation.js";
import type { AppServices } from "../services/index.js";

interface MemoryRouteDeps {
  services: AppServices;
  hooks: AuthHooks;
}

const versionParamSchema = z.coerce.number().int().positive();

function param(request: { params: unknown }, name: string): string {
  return parseInput(idSchema, (request.params as Record<string, unknown>)[name]);
}

export async function registerMemoryRoutes(
  app: FastifyInstance,
  deps: MemoryRouteDeps,
): Promise<void> {
  const { services, hooks } = deps;

  app.get(
    "/api/v1/workspaces/:workspaceId/memories",
    { preHandler: [hooks.authenticate, hooks.scope("memory:read")] },
    async (request, reply) => {
      const workspaceId = param(request, "workspaceId");
      const filters = parseInput(listMemoriesSchema, request.query);
      return reply.send(
        await services.search.listMemories(request.principal!, workspaceId, filters),
      );
    },
  );

  app.post(
    "/api/v1/workspaces/:workspaceId/memories",
    { preHandler: [hooks.authenticate, hooks.scope("memory:write")] },
    async (request, reply) => {
      const workspaceId = param(request, "workspaceId");
      const input = parseInput(createMemorySchema, request.body);
      const result = await services.memories.create(request.principal!, workspaceId, input);
      return reply.status(201).send(result);
    },
  );

  app.post(
    "/api/v1/workspaces/:workspaceId/memories/analyze",
    { preHandler: [hooks.authenticate, hooks.scope("memory:read")] },
    async (request, reply) => {
      const workspaceId = param(request, "workspaceId");
      const input = parseInput(analyzeMemorySchema, request.body);
      return reply.send(await services.memories.analyze(request.principal!, workspaceId, input));
    },
  );

  app.get(
    "/api/v1/memories/:memoryId",
    { preHandler: [hooks.authenticate, hooks.scope("memory:read")] },
    async (request, reply) => {
      return reply.send(
        await services.memories.detail(request.principal!, param(request, "memoryId")),
      );
    },
  );

  app.patch(
    "/api/v1/memories/:memoryId",
    { preHandler: [hooks.authenticate, hooks.scope("memory:write")] },
    async (request, reply) => {
      const input = parseInput(updateMemorySchema, request.body);
      return reply.send(
        await services.memories.update(request.principal!, param(request, "memoryId"), input),
      );
    },
  );

  app.delete(
    "/api/v1/memories/:memoryId",
    { preHandler: [hooks.authenticate, hooks.scope("memory:delete")] },
    async (request, reply) => {
      await services.memories.softDelete(request.principal!, param(request, "memoryId"));
      return reply.status(204).send();
    },
  );

  app.post(
    "/api/v1/memories/:memoryId/restore",
    { preHandler: [hooks.authenticate, hooks.scope("memory:delete")] },
    async (request, reply) => {
      return reply.send(
        await services.memories.restore(request.principal!, param(request, "memoryId")),
      );
    },
  );

  app.delete(
    "/api/v1/memories/:memoryId/purge",
    { preHandler: [hooks.authenticate, hooks.scope("memory:delete")] },
    async (request, reply) => {
      const input = parseInput(deleteConfirmationSchema, request.body);
      await services.memories.purge(
        request.principal!,
        param(request, "memoryId"),
        input.confirmation,
      );
      return reply.status(204).send();
    },
  );

  app.get(
    "/api/v1/memories/:memoryId/history",
    { preHandler: [hooks.authenticate, hooks.scope("memory:read")] },
    async (request, reply) => {
      return reply.send(
        await services.search.getHistory(request.principal!, param(request, "memoryId")),
      );
    },
  );

  app.post(
    "/api/v1/memories/:memoryId/versions/:version/restore",
    { preHandler: [hooks.authenticate, hooks.scope("memory:write")] },
    async (request, reply) => {
      const params = request.params as { version?: unknown };
      const version = parseInput(versionParamSchema, params.version);
      return reply.send(
        await services.memories.restoreVersion(
          request.principal!,
          param(request, "memoryId"),
          version,
        ),
      );
    },
  );

  app.get(
    "/api/v1/memories/:memoryId/relations",
    { preHandler: [hooks.authenticate, hooks.scope("memory:read")] },
    async (request, reply) => {
      return reply.send(
        await services.search.getRelated(request.principal!, param(request, "memoryId")),
      );
    },
  );

  app.post(
    "/api/v1/memories/:memoryId/relations",
    { preHandler: [hooks.authenticate, hooks.scope("memory:write")] },
    async (request, reply) => {
      const input = parseInput(createRelationSchema, request.body);
      await services.memories.addRelation(
        request.principal!,
        param(request, "memoryId"),
        input.toMemoryId,
        input.relationType,
      );
      return reply.status(201).send({ ok: true });
    },
  );

  app.delete(
    "/api/v1/memories/:memoryId/relations/:relationId",
    { preHandler: [hooks.authenticate, hooks.scope("memory:write")] },
    async (request, reply) => {
      await services.memories.removeRelation(
        request.principal!,
        param(request, "memoryId"),
        param(request, "relationId"),
      );
      return reply.status(204).send();
    },
  );

  app.get(
    "/api/v1/memories/:memoryId/conflicts",
    { preHandler: [hooks.authenticate, hooks.scope("memory:read")] },
    async (request, reply) => {
      return reply.send(
        await services.memories.listConflicts(request.principal!, param(request, "memoryId")),
      );
    },
  );

  app.post(
    "/api/v1/conflicts/:conflictId/resolve",
    { preHandler: [hooks.authenticate, hooks.scope("memory:write")] },
    async (request, reply) => {
      const input = parseInput(resolveConflictSchema, request.body);
      await services.memories.resolveConflict(
        request.principal!,
        param(request, "conflictId"),
        input.resolution,
        input.note,
      );
      return reply.status(204).send();
    },
  );

  app.post(
    "/api/v1/memories/:memoryId/suggestions",
    { preHandler: [hooks.authenticate, hooks.scope("memory:write")] },
    async (request, reply) => {
      const input = parseInput(createSuggestionSchema, request.body);
      return reply
        .status(201)
        .send(
          await services.memories.createSuggestion(
            request.principal!,
            param(request, "memoryId"),
            input.proposedContent,
            input.rationale,
          ),
        );
    },
  );

  app.post(
    "/api/v1/suggestions/:suggestionId/resolve",
    { preHandler: [hooks.authenticate, hooks.scope("memory:write")] },
    async (request, reply) => {
      const input = parseInput(resolveSuggestionSchema, request.body);
      await services.memories.resolveSuggestion(
        request.principal!,
        param(request, "suggestionId"),
        input.resolution,
        input.note,
      );
      return reply.status(204).send();
    },
  );

  app.get(
    "/api/v1/memories/:memoryId/permissions",
    { preHandler: [hooks.authenticate, hooks.scope("memory:read")] },
    async (request, reply) => {
      return reply.send(
        await services.search.getPermissions(request.principal!, param(request, "memoryId")),
      );
    },
  );
}
