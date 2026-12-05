import type { FastifyInstance } from "fastify";
import type { AuthHooks } from "../http/auth.js";
import { parseInput } from "../http/validation.js";
import type { AppServices } from "../services/index.js";
import { idSchema } from "@aether/core";

interface SystemRouteDeps {
  services: AppServices;
  hooks: AuthHooks;
}

export async function registerSystemRoutes(
  app: FastifyInstance,
  deps: SystemRouteDeps,
): Promise<void> {
  const { services, hooks } = deps;

  app.get("/api/v1/system/meta", async (_request, reply) => {
    return reply.send(await services.system.meta());
  });

  app.get("/api/v1/system/health", async (_request, reply) => {
    const health = await services.system.health();
    return reply.status(health.status === "ok" ? 200 : 503).send(health);
  });

  app.get(
    "/api/v1/workspaces/:workspaceId/system",
    { preHandler: [hooks.authenticate, hooks.sessionOnly] },
    async (request, reply) => {
      const workspaceId = parseInput(
        idSchema,
        (request.params as { workspaceId?: unknown }).workspaceId,
      );
      return reply.send(await services.system.status(request.principal!, workspaceId));
    },
  );
}
