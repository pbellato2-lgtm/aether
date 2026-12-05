import {
  idSchema,
  providerBulkConnectSchema,
  providerInputSchema,
  setDefaultProviderSchema,
  testProviderSchema,
} from "@aether/core";
import type { FastifyInstance } from "fastify";
import type { AuthHooks } from "../http/auth.js";
import { parseInput } from "../http/validation.js";
import type { AppServices } from "../services/index.js";

interface ProviderRouteDeps {
  services: AppServices;
  hooks: AuthHooks;
}

export async function registerProviderRoutes(
  app: FastifyInstance,
  deps: ProviderRouteDeps,
): Promise<void> {
  const { services, hooks } = deps;
  const guard = { preHandler: [hooks.authenticate, hooks.sessionOnly] };

  app.get("/api/v1/workspaces/:workspaceId/providers", guard, async (request, reply) => {
    const workspaceId = parseInput(
      idSchema,
      (request.params as { workspaceId?: unknown }).workspaceId,
    );
    return reply.send(await services.providers.list(request.principal!, workspaceId));
  });

  app.post("/api/v1/workspaces/:workspaceId/providers", guard, async (request, reply) => {
    const workspaceId = parseInput(
      idSchema,
      (request.params as { workspaceId?: unknown }).workspaceId,
    );
    const input = parseInput(providerInputSchema, request.body);
    return reply.status(201).send(
      await services.providers.create(request.principal!, workspaceId, input),
    );
  });

  app.post("/api/v1/workspaces/:workspaceId/providers/test", guard, async (request, reply) => {
    const workspaceId = parseInput(
      idSchema,
      (request.params as { workspaceId?: unknown }).workspaceId,
    );
    const input = parseInput(testProviderSchema, request.body);
    return reply.send(await services.providers.test(request.principal!, workspaceId, input));
  });

  app.post("/api/v1/workspaces/:workspaceId/providers/bulk", guard, async (request, reply) => {
    const workspaceId = parseInput(
      idSchema,
      (request.params as { workspaceId?: unknown }).workspaceId,
    );
    const input = parseInput(providerBulkConnectSchema, request.body);
    return reply.send(
      await services.providers.createMany(request.principal!, workspaceId, input.items),
    );
  });

  app.post(
    "/api/v1/workspaces/:workspaceId/providers/reindex",
    guard,
    async (request, reply) => {
      const workspaceId = parseInput(
        idSchema,
        (request.params as { workspaceId?: unknown }).workspaceId,
      );
      const count = await services.providers.requestReindex(request.principal!, workspaceId);
      return reply.send({ queued: count });
    },
  );

  app.patch(
    "/api/v1/workspaces/:workspaceId/providers/:providerId",
    guard,
    async (request, reply) => {
      const workspaceId = parseInput(
        idSchema,
        (request.params as { workspaceId?: unknown }).workspaceId,
      );
      const providerId = parseInput(
        idSchema,
        (request.params as { providerId?: unknown }).providerId,
      );
      const input = parseInput(providerInputSchema, request.body);
      return reply.send(
        await services.providers.update(request.principal!, workspaceId, providerId, input),
      );
    },
  );

  app.delete(
    "/api/v1/workspaces/:workspaceId/providers/:providerId",
    guard,
    async (request, reply) => {
      const workspaceId = parseInput(
        idSchema,
        (request.params as { workspaceId?: unknown }).workspaceId,
      );
      const providerId = parseInput(
        idSchema,
        (request.params as { providerId?: unknown }).providerId,
      );
      await services.providers.delete(request.principal!, workspaceId, providerId);
      return reply.status(204).send();
    },
  );

  app.post(
    "/api/v1/workspaces/:workspaceId/providers/:providerId/test",
    guard,
    async (request, reply) => {
      const workspaceId = parseInput(
        idSchema,
        (request.params as { workspaceId?: unknown }).workspaceId,
      );
      const providerId = parseInput(
        idSchema,
        (request.params as { providerId?: unknown }).providerId,
      );
      const input = parseInput(testProviderSchema, request.body);
      return reply.send(
        await services.providers.test(request.principal!, workspaceId, {
          ...input,
          existingProviderId: providerId,
        }),
      );
    },
  );

  app.post(
    "/api/v1/workspaces/:workspaceId/providers/:providerId/default",
    guard,
    async (request, reply) => {
      const workspaceId = parseInput(
        idSchema,
        (request.params as { workspaceId?: unknown }).workspaceId,
      );
      const providerId = parseInput(
        idSchema,
        (request.params as { providerId?: unknown }).providerId,
      );
      const input = parseInput(setDefaultProviderSchema, request.body);
      await services.providers.setDefault(
        request.principal!,
        workspaceId,
        providerId,
        input.capability,
      );
      return reply.status(204).send();
    },
  );
}
