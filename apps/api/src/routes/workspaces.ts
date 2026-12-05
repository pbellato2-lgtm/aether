import {
  AetherError,
  createWorkspaceSchema,
  deleteConfirmationSchema,
  idSchema,
  inviteMemberSchema,
  invitationTokenSchema,
  updateMemberSchema,
  updateWorkspaceSchema,
} from "@aether/core";
import type { FastifyInstance } from "fastify";
import type { AuthHooks } from "../http/auth.js";
import { parseInput } from "../http/validation.js";
import type { AppServices } from "../services/index.js";

interface WorkspaceRouteDeps {
  services: AppServices;
  hooks: AuthHooks;
}

function workspaceId(params: unknown): string {
  return parseInput(idSchema, (params as { workspaceId?: unknown }).workspaceId);
}

export async function registerWorkspaceRoutes(
  app: FastifyInstance,
  deps: WorkspaceRouteDeps,
): Promise<void> {
  const { services, hooks } = deps;

  app.get("/api/v1/workspaces", { preHandler: [hooks.authenticate] }, async (request, reply) => {
    return reply.send(await services.workspaces.list(request.principal!));
  });

  app.post("/api/v1/workspaces", { preHandler: [hooks.authenticate] }, async (request, reply) => {
    const input = parseInput(createWorkspaceSchema, request.body);
    const workspace = await services.workspaces.create(request.principal!, input.name);
    return reply.status(201).send(workspace);
  });

  app.get(
    "/api/v1/workspaces/:workspaceId",
    { preHandler: [hooks.authenticate, hooks.scope("projects:read")] },
    async (request, reply) => {
      return reply.send(
        await services.workspaces.get(request.principal!, workspaceId(request.params)),
      );
    },
  );

  app.patch(
    "/api/v1/workspaces/:workspaceId",
    { preHandler: [hooks.authenticate] },
    async (request, reply) => {
      const id = workspaceId(request.params);
      const input = parseInput(updateWorkspaceSchema, request.body);
      if (!input.name) throw AetherError.badRequest("Informe o nome do workspace.");
      return reply.send(await services.workspaces.update(request.principal!, id, input.name));
    },
  );

  app.delete(
    "/api/v1/workspaces/:workspaceId",
    { preHandler: [hooks.authenticate, hooks.sessionOnly] },
    async (request, reply) => {
      const id = workspaceId(request.params);
      const input = parseInput(deleteConfirmationSchema, request.body);
      await services.workspaces.delete(request.principal!, id, input.confirmation);
      return reply.status(204).send();
    },
  );

  app.get(
    "/api/v1/workspaces/:workspaceId/members",
    { preHandler: [hooks.authenticate] },
    async (request, reply) => {
      return reply.send(
        await services.workspaces.listMembers(request.principal!, workspaceId(request.params)),
      );
    },
  );

  app.patch(
    "/api/v1/workspaces/:workspaceId/members/:userId",
    { preHandler: [hooks.authenticate] },
    async (request, reply) => {
      const id = workspaceId(request.params);
      const params = request.params as { userId?: unknown };
      const userId = parseInput(idSchema, params.userId);
      const input = parseInput(updateMemberSchema, request.body);
      await services.workspaces.updateMember(request.principal!, id, userId, input.role);
      return reply.status(204).send();
    },
  );

  app.delete(
    "/api/v1/workspaces/:workspaceId/members/:userId",
    { preHandler: [hooks.authenticate] },
    async (request, reply) => {
      const id = workspaceId(request.params);
      const params = request.params as { userId?: unknown };
      const userId = parseInput(idSchema, params.userId);
      await services.workspaces.removeMember(request.principal!, id, userId);
      return reply.status(204).send();
    },
  );

  app.post(
    "/api/v1/workspaces/:workspaceId/leave",
    { preHandler: [hooks.authenticate, hooks.sessionOnly] },
    async (request, reply) => {
      await services.workspaces.leave(request.principal!, workspaceId(request.params));
      return reply.status(204).send();
    },
  );

  app.get(
    "/api/v1/workspaces/:workspaceId/invitations",
    { preHandler: [hooks.authenticate] },
    async (request, reply) => {
      return reply.send(
        await services.workspaces.listInvitations(request.principal!, workspaceId(request.params)),
      );
    },
  );

  app.post(
    "/api/v1/workspaces/:workspaceId/invitations",
    { preHandler: [hooks.authenticate] },
    async (request, reply) => {
      const input = parseInput(inviteMemberSchema, request.body);
      const result = await services.workspaces.invite(
        request.principal!,
        workspaceId(request.params),
        input,
      );
      return reply.status(201).send(result);
    },
  );

  app.delete(
    "/api/v1/workspaces/:workspaceId/invitations/:invitationId",
    { preHandler: [hooks.authenticate] },
    async (request, reply) => {
      const id = workspaceId(request.params);
      const params = request.params as { invitationId?: unknown };
      const invitationId = parseInput(idSchema, params.invitationId);
      await services.workspaces.revokeInvitation(request.principal!, id, invitationId);
      return reply.status(204).send();
    },
  );

  app.get("/api/v1/invitations/:token", async (request, reply) => {
    const params = request.params as { token?: unknown };
    const token = parseInput(invitationTokenSchema.shape.token, params.token);
    return reply.send(await services.workspaces.previewInvitation(token));
  });

  app.post(
    "/api/v1/invitations/:token/accept",
    { preHandler: [hooks.authenticate, hooks.sessionOnly] },
    async (request, reply) => {
      const params = request.params as { token?: unknown };
      const token = parseInput(invitationTokenSchema.shape.token, params.token);
      const workspace = await services.workspaces.acceptInvitation(request.principal!, token);
      return reply.send(workspace);
    },
  );

  app.get(
    "/api/v1/workspaces/:workspaceId/activity",
    { preHandler: [hooks.authenticate, hooks.scope("projects:read")] },
    async (request, reply) => {
      const id = workspaceId(request.params);
      await services.access.requireMembership(request.principal!, id);
      const query = request.query as Record<string, unknown>;
      const { page, pageSize, ...filters } = query;
      const result = await services.activity.list(
        id,
        {
          action: typeof filters.action === "string" ? filters.action : undefined,
          resourceType:
            typeof filters.resourceType === "string" ? filters.resourceType : undefined,
          result: typeof filters.result === "string" ? filters.result : undefined,
        },
        Math.max(1, Number(page ?? 1) || 1),
        Math.min(100, Math.max(1, Number(pageSize ?? 30) || 30)),
      );
      return reply.send(result);
    },
  );
}
