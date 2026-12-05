import { createApiKeySchema, idSchema } from "@aether/core";
import type { FastifyInstance } from "fastify";
import type { AuthHooks } from "../http/auth.js";
import { parseInput } from "../http/validation.js";
import type { AppServices } from "../services/index.js";

interface ApiKeyRouteDeps {
  services: AppServices;
  hooks: AuthHooks;
}

export async function registerApiKeyRoutes(
  app: FastifyInstance,
  deps: ApiKeyRouteDeps,
): Promise<void> {
  const { services, hooks } = deps;
  const guard = { preHandler: [hooks.authenticate, hooks.sessionOnly] };

  app.get("/api/v1/workspaces/:workspaceId/api-keys", guard, async (request, reply) => {
    const workspaceId = parseInput(
      idSchema,
      (request.params as { workspaceId?: unknown }).workspaceId,
    );
    return reply.send(await services.apiKeys.list(request.principal!, workspaceId));
  });

  app.post("/api/v1/workspaces/:workspaceId/api-keys", guard, async (request, reply) => {
    const workspaceId = parseInput(
      idSchema,
      (request.params as { workspaceId?: unknown }).workspaceId,
    );
    const input = parseInput(createApiKeySchema, request.body);
    const result = await services.apiKeys.create(request.principal!, workspaceId, input);
    return reply.status(201).send({
      key: result.key,
      secret: result.secret,
      warnings: services.apiKeys.scopeWarnings(input.scopes),
    });
  });

  app.post(
    "/api/v1/workspaces/:workspaceId/api-keys/local",
    { preHandler: [hooks.authenticate, hooks.sessionOnly, hooks.localOnly] },
    async (request, reply) => {
      const workspaceId = parseInput(
        idSchema,
        (request.params as { workspaceId?: unknown }).workspaceId,
      );
      const result = await services.apiKeys.createLocalInstanceKey(
        request.principal!,
        workspaceId,
      );
      return reply.status(201).send({
        key: result.key,
        secret: result.secret,
        warnings: services.apiKeys.scopeWarnings(result.key.scopes),
      });
    },
  );

  app.delete(
    "/api/v1/workspaces/:workspaceId/api-keys/:keyId",
    guard,
    async (request, reply) => {
      const workspaceId = parseInput(
        idSchema,
        (request.params as { workspaceId?: unknown }).workspaceId,
      );
      const keyId = parseInput(idSchema, (request.params as { keyId?: unknown }).keyId);
      await services.apiKeys.revoke(request.principal!, workspaceId, keyId);
      return reply.status(204).send();
    },
  );
}
