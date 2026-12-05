import {
  exportRequestSchema,
  idSchema,
  importRequestSchema,
} from "@aether/core";
import type { FastifyInstance } from "fastify";
import path from "node:path";
import type { AuthHooks } from "../http/auth.js";
import { parseInput } from "../http/validation.js";
import type { AppServices } from "../services/index.js";

interface ImportExportRouteDeps {
  services: AppServices;
  hooks: AuthHooks;
}

const CONTENT_TYPES: Record<string, string> = {
  json: "application/json; charset=utf-8",
  csv: "text/csv; charset=utf-8",
  md: "text/markdown; charset=utf-8",
  markdown: "text/markdown; charset=utf-8",
};

export async function registerImportExportRoutes(
  app: FastifyInstance,
  deps: ImportExportRouteDeps,
): Promise<void> {
  const { services, hooks } = deps;

  app.get(
    "/api/v1/workspaces/:workspaceId/imports",
    { preHandler: [hooks.authenticate, hooks.scope("memory:read")] },
    async (request, reply) => {
      const workspaceId = parseInput(
        idSchema,
        (request.params as { workspaceId?: unknown }).workspaceId,
      );
      return reply.send(await services.importExport.listImports(request.principal!, workspaceId));
    },
  );

  app.post(
    "/api/v1/workspaces/:workspaceId/imports",
    { preHandler: [hooks.authenticate, hooks.scope("memory:write")] },
    async (request, reply) => {
      const workspaceId = parseInput(
        idSchema,
        (request.params as { workspaceId?: unknown }).workspaceId,
      );
      const input = parseInput(importRequestSchema, request.body);
      return reply.send(
        await services.importExport.importMemories(request.principal!, workspaceId, input),
      );
    },
  );

  app.get(
    "/api/v1/workspaces/:workspaceId/exports",
    { preHandler: [hooks.authenticate, hooks.scope("memory:read")] },
    async (request, reply) => {
      const workspaceId = parseInput(
        idSchema,
        (request.params as { workspaceId?: unknown }).workspaceId,
      );
      return reply.send(await services.importExport.listExports(request.principal!, workspaceId));
    },
  );

  app.post(
    "/api/v1/workspaces/:workspaceId/exports",
    { preHandler: [hooks.authenticate, hooks.scope("memory:read")] },
    async (request, reply) => {
      const workspaceId = parseInput(
        idSchema,
        (request.params as { workspaceId?: unknown }).workspaceId,
      );
      const input = parseInput(exportRequestSchema, request.body);
      return reply.send(
        await services.importExport.createExport(request.principal!, workspaceId, input),
      );
    },
  );

  app.get(
    "/api/v1/workspaces/:workspaceId/exports/:exportId/download",
    { preHandler: [hooks.authenticate, hooks.scope("memory:read")] },
    async (request, reply) => {
      const workspaceId = parseInput(
        idSchema,
        (request.params as { workspaceId?: unknown }).workspaceId,
      );
      const exportId = parseInput(
        idSchema,
        (request.params as { exportId?: unknown }).exportId,
      );
      const download = await services.importExport.download(
        request.principal!,
        workspaceId,
        exportId,
      );
      const extension = path.extname(download.fileName).replace(".", "") || "json";
      const safeName = download.fileName.replace(/["\r\n]/g, "_");
      return reply
        .header("Content-Type", CONTENT_TYPES[extension] ?? "application/octet-stream")
        .header("Content-Disposition", `attachment; filename="${safeName}"`)
        .send(download.content);
    },
  );
}
