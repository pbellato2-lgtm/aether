import {
  createSnapshotSchema,
  idSchema,
  retrieveContextSchema,
  transferContextSchema,
} from "@aether/core";
import type { FastifyInstance } from "fastify";
import type { AuthHooks } from "../http/auth.js";
import { parseInput } from "../http/validation.js";
import type { AppServices } from "../services/index.js";

interface ContextRouteDeps {
  services: AppServices;
  hooks: AuthHooks;
}

function projectParam(request: { params: unknown }): string {
  return parseInput(idSchema, (request.params as { projectId?: unknown }).projectId);
}

export async function registerContextRoutes(
  app: FastifyInstance,
  deps: ContextRouteDeps,
): Promise<void> {
  const { services, hooks } = deps;

  app.post(
    "/api/v1/workspaces/:workspaceId/context",
    { preHandler: [hooks.authenticate, hooks.scope("memory:read")] },
    async (request, reply) => {
      const workspaceId = parseInput(
        idSchema,
        (request.params as { workspaceId?: unknown }).workspaceId,
      );
      const input = parseInput(retrieveContextSchema, request.body);
      return reply.send(
        await services.context.retrieve(request.principal!, workspaceId, input),
      );
    },
  );

  app.get(
    "/api/v1/projects/:projectId/context",
    { preHandler: [hooks.authenticate, hooks.scope("projects:read")] },
    async (request, reply) => {
      return reply.send(await services.context.projectContext(request.principal!, projectParam(request)));
    },
  );

  app.post(
    "/api/v1/projects/:projectId/context/transfer",
    { preHandler: [hooks.authenticate, hooks.scope("projects:read")] },
    async (request, reply) => {
      const input = parseInput(transferContextSchema, request.body);
      return reply.send(
        await services.context.transfer(request.principal!, projectParam(request), input.maxTokens),
      );
    },
  );

  app.get(
    "/api/v1/projects/:projectId/snapshots",
    { preHandler: [hooks.authenticate, hooks.scope("projects:read")] },
    async (request, reply) => {
      return reply.send(
        await services.context.listSnapshots(request.principal!, projectParam(request)),
      );
    },
  );

  app.post(
    "/api/v1/projects/:projectId/snapshots",
    { preHandler: [hooks.authenticate, hooks.scope("projects:read")] },
    async (request, reply) => {
      const input = parseInput(createSnapshotSchema, request.body);
      const snapshot = await services.context.createSnapshot(
        request.principal!,
        projectParam(request),
        input.name,
      );
      return reply.status(201).send(snapshot);
    },
  );

  app.get(
    "/api/v1/projects/:projectId/snapshots/:snapshotId",
    { preHandler: [hooks.authenticate, hooks.scope("projects:read")] },
    async (request, reply) => {
      const snapshotId = parseInput(
        idSchema,
        (request.params as { snapshotId?: unknown }).snapshotId,
      );
      return reply.send(
        await services.context.getSnapshot(
          request.principal!,
          projectParam(request),
          snapshotId,
        ),
      );
    },
  );
}
