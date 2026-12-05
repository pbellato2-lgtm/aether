import {
  globalSearchSchema,
  graphQuerySchema,
  idSchema,
  memorySearchSchema,
} from "@aether/core";
import type { FastifyInstance } from "fastify";
import type { AuthHooks } from "../http/auth.js";
import { parseInput } from "../http/validation.js";
import type { AppServices } from "../services/index.js";

interface SearchRouteDeps {
  services: AppServices;
  hooks: AuthHooks;
}

function workspaceParam(request: { params: unknown }): string {
  return parseInput(idSchema, (request.params as { workspaceId?: unknown }).workspaceId);
}

export async function registerSearchRoutes(
  app: FastifyInstance,
  deps: SearchRouteDeps,
): Promise<void> {
  const { services, hooks } = deps;

  app.post(
    "/api/v1/workspaces/:workspaceId/search",
    { preHandler: [hooks.authenticate, hooks.scope("memory:read")] },
    async (request, reply) => {
      const input = parseInput(memorySearchSchema, request.body);
      return reply.send(
        await services.search.search(request.principal!, workspaceParam(request), input),
      );
    },
  );

  app.get(
    "/api/v1/workspaces/:workspaceId/global-search",
    { preHandler: [hooks.authenticate, hooks.scope("memory:read")] },
    async (request, reply) => {
      const input = parseInput(globalSearchSchema, request.query);
      return reply.send(
        await services.search.globalSearch(
          request.principal!,
          workspaceParam(request),
          input.query,
          input.limit,
        ),
      );
    },
  );

  app.get(
    "/api/v1/workspaces/:workspaceId/overview",
    { preHandler: [hooks.authenticate, hooks.scope("memory:read")] },
    async (request, reply) => {
      return reply.send(
        await services.search.overview(request.principal!, workspaceParam(request)),
      );
    },
  );

  app.get(
    "/api/v1/workspaces/:workspaceId/health",
    { preHandler: [hooks.authenticate, hooks.scope("memory:read")] },
    async (request, reply) => {
      return reply.send(
        await services.search.memoryHealth(request.principal!, workspaceParam(request)),
      );
    },
  );

  app.get(
    "/api/v1/workspaces/:workspaceId/graph",
    { preHandler: [hooks.authenticate, hooks.scope("memory:read")] },
    async (request, reply) => {
      const input = parseInput(graphQuerySchema, request.query);
      return reply.send(
        await services.search.graph(
          request.principal!,
          workspaceParam(request),
          input.projectId,
          input.limit,
        ),
      );
    },
  );

  app.get(
    "/api/v1/workspaces/:workspaceId/timeline",
    { preHandler: [hooks.authenticate, hooks.scope("memory:read")] },
    async (request, reply) => {
      const query = request.query as { projectId?: string };
      const projectId = query.projectId ? parseInput(idSchema, query.projectId) : undefined;
      return reply.send(
        await services.search.timeline(request.principal!, workspaceParam(request), projectId),
      );
    },
  );

  app.get(
    "/api/v1/workspaces/:workspaceId/conflicts",
    { preHandler: [hooks.authenticate, hooks.scope("memory:read")] },
    async (request, reply) => {
      return reply.send(
        await services.search.listConflicts(request.principal!, workspaceParam(request)),
      );
    },
  );

  app.get(
    "/api/v1/workspaces/:workspaceId/suggestions",
    { preHandler: [hooks.authenticate, hooks.scope("memory:read")] },
    async (request, reply) => {
      return reply.send(
        await services.search.listSuggestions(request.principal!, workspaceParam(request)),
      );
    },
  );
}
