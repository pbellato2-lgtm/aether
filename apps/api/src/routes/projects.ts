import {
  addProjectMemberSchema,
  createProjectSchema,
  deleteConfirmationSchema,
  idSchema,
  updateProjectSchema,
} from "@aether/core";
import type { FastifyInstance } from "fastify";
import type { AuthHooks } from "../http/auth.js";
import { booleanParam, parseInput } from "../http/validation.js";
import type { AppServices } from "../services/index.js";

interface ProjectRouteDeps {
  services: AppServices;
  hooks: AuthHooks;
}

export async function registerProjectRoutes(
  app: FastifyInstance,
  deps: ProjectRouteDeps,
): Promise<void> {
  const { services, hooks } = deps;

  app.get(
    "/api/v1/workspaces/:workspaceId/projects",
    { preHandler: [hooks.authenticate, hooks.scope("projects:read")] },
    async (request, reply) => {
      const workspaceId = parseInput(idSchema, (request.params as { workspaceId?: unknown }).workspaceId);
      const query = request.query as { includeArchived?: unknown };
      return reply.send(
        await services.projects.list(
          request.principal!,
          workspaceId,
          booleanParam(query.includeArchived),
        ),
      );
    },
  );

  app.post(
    "/api/v1/workspaces/:workspaceId/projects",
    { preHandler: [hooks.authenticate, hooks.scope("projects:write")] },
    async (request, reply) => {
      const workspaceId = parseInput(idSchema, (request.params as { workspaceId?: unknown }).workspaceId);
      const input = parseInput(createProjectSchema, request.body);
      const project = await services.projects.create(request.principal!, workspaceId, input);
      return reply.status(201).send(project);
    },
  );

  app.get(
    "/api/v1/projects/:projectId",
    { preHandler: [hooks.authenticate, hooks.scope("projects:read")] },
    async (request, reply) => {
      const projectId = parseInput(idSchema, (request.params as { projectId?: unknown }).projectId);
      return reply.send(await services.projects.get(request.principal!, projectId));
    },
  );

  app.patch(
    "/api/v1/projects/:projectId",
    { preHandler: [hooks.authenticate, hooks.scope("projects:write")] },
    async (request, reply) => {
      const projectId = parseInput(idSchema, (request.params as { projectId?: unknown }).projectId);
      const input = parseInput(updateProjectSchema, request.body);
      return reply.send(await services.projects.update(request.principal!, projectId, input));
    },
  );

  app.post(
    "/api/v1/projects/:projectId/archive",
    { preHandler: [hooks.authenticate, hooks.scope("projects:write")] },
    async (request, reply) => {
      const projectId = parseInput(idSchema, (request.params as { projectId?: unknown }).projectId);
      await services.projects.archive(request.principal!, projectId);
      return reply.status(204).send();
    },
  );

  app.delete(
    "/api/v1/projects/:projectId",
    { preHandler: [hooks.authenticate, hooks.scope("projects:write")] },
    async (request, reply) => {
      const projectId = parseInput(idSchema, (request.params as { projectId?: unknown }).projectId);
      const input = parseInput(deleteConfirmationSchema, request.body);
      await services.projects.purge(request.principal!, projectId, input.confirmation);
      return reply.status(204).send();
    },
  );

  app.get(
    "/api/v1/projects/:projectId/members",
    { preHandler: [hooks.authenticate, hooks.scope("projects:read")] },
    async (request, reply) => {
      const projectId = parseInput(idSchema, (request.params as { projectId?: unknown }).projectId);
      return reply.send(await services.projects.listMembers(request.principal!, projectId));
    },
  );

  app.post(
    "/api/v1/projects/:projectId/members",
    { preHandler: [hooks.authenticate, hooks.scope("projects:write")] },
    async (request, reply) => {
      const projectId = parseInput(idSchema, (request.params as { projectId?: unknown }).projectId);
      const input = parseInput(addProjectMemberSchema, request.body);
      return reply.send(
        await services.projects.addMember(request.principal!, projectId, input),
      );
    },
  );

  app.patch(
    "/api/v1/projects/:projectId/members/:userId",
    { preHandler: [hooks.authenticate, hooks.scope("projects:write")] },
    async (request, reply) => {
      const projectId = parseInput(idSchema, (request.params as { projectId?: unknown }).projectId);
      const userId = parseInput(idSchema, (request.params as { userId?: unknown }).userId);
      const input = parseInput(addProjectMemberSchema.pick({ role: true }), request.body);
      await services.projects.updateMember(request.principal!, projectId, userId, input.role);
      return reply.status(204).send();
    },
  );

  app.delete(
    "/api/v1/projects/:projectId/members/:userId",
    { preHandler: [hooks.authenticate, hooks.scope("projects:write")] },
    async (request, reply) => {
      const projectId = parseInput(idSchema, (request.params as { projectId?: unknown }).projectId);
      const userId = parseInput(idSchema, (request.params as { userId?: unknown }).userId);
      await services.projects.removeMember(request.principal!, projectId, userId);
      return reply.status(204).send();
    },
  );
}
