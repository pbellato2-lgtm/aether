import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { IncomingMessage, ServerResponse } from "node:http";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { AetherError, type ApiScope } from "@aether/core";
import type { Repositories } from "@aether/db";
import {
  createAetherMcpServer,
  type McpContextInput,
  type McpCreateMemoryRequest,
  type McpCreateResult,
  type McpIdentity,
  type McpListFilters,
  type McpMemoryDetail,
  type McpProjectContext,
  type McpSearchOptions,
  type McpTransferContext,
  type McpUpdateMemoryRequest,
  type MemoryClient,
} from "@aether/mcp";
import type { AppConfig } from "./config.js";
import { sha256 } from "./security/crypto.js";
import type { AppServices } from "./services/index.js";
import type { Principal } from "./services/types.js";

/**
 * Implementação direta do contrato MCP sobre os serviços da API. Evita um
 * round-trip HTTP interno e mantém a autorização no mesmo processo.
 */
export class ServiceMemoryClient implements MemoryClient {
  readonly workspaceId: string;

  constructor(
    private readonly services: AppServices,
    private readonly principal: Principal,
    workspaceId: string,
  ) {
    this.workspaceId = workspaceId;
  }

  async search(query: string, options: McpSearchOptions = {}) {
    return this.services.search.search(this.principal, this.workspaceId, {
      query,
      projectId: options.projectId,
      category: options.category,
      tags: options.tags,
      visibility: undefined,
      from: undefined,
      to: undefined,
      mode: options.mode ?? "hybrid",
      limit: options.limit ?? 10,
      minImportance: undefined,
      includeArchived: options.includeArchived ?? false,
      includeNeedsReview: options.includeNeedsReview ?? false,
    });
  }

  async listMemories(filters: McpListFilters = {}) {
    return this.services.search.listMemories(this.principal, this.workspaceId, {
      projectId: filters.projectId,
      category: filters.category,
      status: filters.status,
      tag: filters.tag,
      trashed: filters.trashed ?? false,
      page: filters.page ?? 1,
      pageSize: filters.pageSize ?? 20,
      sort: filters.sort ?? "updated",
      order: filters.order ?? "desc",
    });
  }

  async getMemory(memoryId: string): Promise<McpMemoryDetail> {
    return this.services.memories.detail(this.principal, memoryId);
  }

  async createMemory(input: McpCreateMemoryRequest): Promise<McpCreateResult> {
    return this.services.memories.create(this.principal, this.workspaceId, {
      projectId: input.projectId ?? null,
      category: input.category,
      title: input.title,
      content: input.content,
      tags: input.tags ?? [],
      importance: input.importance ?? 3,
      visibility: input.visibility ?? "private",
      status: "active",
      metadata: input.metadata ?? {},
      pinned: input.pinned ?? false,
      confirmCreate: input.confirmCreate ?? false,
      allowConflict: input.allowConflict ?? false,
    });
  }

  async updateMemory(
    memoryId: string,
    input: McpUpdateMemoryRequest,
  ): Promise<McpCreateResult> {
    return this.services.memories.update(this.principal, memoryId, {
      projectId: input.projectId,
      category: input.category,
      title: input.title,
      content: input.content,
      tags: input.tags,
      importance: input.importance,
      visibility: input.visibility,
      status: input.status,
      pinned: input.pinned,
      expectedVersion: input.expectedVersion,
      changeNote: input.changeNote,
      allowConflict: input.allowConflict ?? false,
    });
  }

  async deleteMemory(memoryId: string): Promise<void> {
    await this.services.memories.softDelete(this.principal, memoryId);
  }

  async analyze(input: {
    content: string;
    title?: string;
    category?: McpCreateMemoryRequest["category"];
    tags?: string[];
    projectId?: string | null;
  }) {
    return this.services.memories.analyze(this.principal, this.workspaceId, input);
  }

  async retrieveContext(input: McpContextInput) {
    return this.services.context.retrieve(this.principal, this.workspaceId, {
      query: input.query,
      projectId: input.projectId ?? null,
      limit: input.limit ?? 12,
      maxTokens: input.maxTokens ?? 4000,
      includePrivate: true,
      categories: input.categories,
    });
  }

  async projectContext(projectId: string): Promise<McpProjectContext> {
    return this.services.context.projectContext(this.principal, projectId);
  }

  async transferContext(projectId: string, maxTokens: number): Promise<McpTransferContext> {
    return this.services.context.transfer(this.principal, projectId, maxTokens);
  }

  async listProjects() {
    return this.services.projects.list(this.principal, this.workspaceId);
  }

  async overview() {
    return this.services.search.overview(this.principal, this.workspaceId);
  }

  async createSuggestion(memoryId: string, proposedContent: string, rationale: string) {
    return this.services.memories.createSuggestion(
      this.principal,
      memoryId,
      proposedContent,
      rationale,
    );
  }
}

function headerValue(request: FastifyRequest, name: string): string | null {
  const value = request.headers[name];
  if (Array.isArray(value)) return value[0] ?? null;
  return typeof value === "string" && value.length > 0 ? value : null;
}

/**
 * O endpoint MCP aceita somente chaves de API: sessões de navegador não são
 * credenciais adequadas para clientes MCP de longa duração.
 */
async function resolveApiKeyPrincipal(
  request: FastifyRequest,
  repos: Repositories,
): Promise<Principal> {
  const authorization = headerValue(request, "authorization");
  if (!authorization) {
    throw AetherError.unauthorized(
      "Informe uma chave de API no cabeçalho Authorization: Bearer <chave>.",
    );
  }
  const [scheme, token] = authorization.split(/\s+/, 2);
  if (!scheme || scheme.toLowerCase() !== "bearer" || !token) {
    throw AetherError.unauthorized("Cabeçalho Authorization inválido.");
  }
  const auth = await repos.apiKeys.findByHash(sha256(token));
  if (!auth) throw AetherError.unauthorized("Chave de API inválida ou expirada.");
  await repos.apiKeys.touch(auth.apiKeyId);
  return {
    authType: "api_key",
    user: auth.user,
    scopes: auth.scopes,
    sessionId: null,
    apiKeyId: auth.apiKeyId,
    keyWorkspaceId: auth.workspaceId,
    csrfHash: null,
    csrfToken: null,
    ip: request.ip ?? null,
    userAgent: headerValue(request, "user-agent"),
  };
}

function methodNotAllowed(reply: FastifyReply): void {
  reply
    .code(405)
    .header("allow", "POST")
    .send({
      jsonrpc: "2.0",
      error: { code: -32000, message: "Use POST para o transporte Streamable HTTP do MCP." },
      id: null,
    });
}

export interface McpRouteDeps {
  services: AppServices;
  repos: Repositories;
  config: AppConfig;
}

export async function registerMcpRoutes(
  app: FastifyInstance,
  deps: McpRouteDeps,
): Promise<void> {
  const { services, repos, config } = deps;
  if (!config.mcpHttpEnabled) return;

  app.all("/mcp", async (request, reply) => {
    if (request.method === "GET" && (request.headers.accept ?? "").includes("text/html")) {
      // Navegação de navegador para a página /mcp: deixa o fallback da SPA responder.
      return reply.callNotFound();
    }
    if (request.method !== "POST") {
      return methodNotAllowed(reply);
    }

    const principal = await resolveApiKeyPrincipal(request, repos);
    const workspaceId = principal.keyWorkspaceId;
    if (!workspaceId) {
      throw AetherError.forbidden("A chave de API não está associada a um workspace.");
    }
    const identity: McpIdentity = {
      workspaceId,
      authType: "api_key",
      scopes: principal.scopes as ApiScope[],
    };
    const client = new ServiceMemoryClient(services, principal, workspaceId);
    const server = createAetherMcpServer(client, identity);
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
    });

    reply.hijack();
    const raw = reply.raw as ServerResponse;
    raw.once("close", () => {
      void transport.close().catch(() => undefined);
      void server.close().catch(() => undefined);
    });

    try {
      await server.connect(transport);
      await transport.handleRequest(
        request.raw as IncomingMessage,
        raw,
        request.body,
      );
    } catch (error) {
      request.log.error({ err: error }, "Falha ao processar requisição MCP");
      if (!raw.headersSent) {
        raw.statusCode = 500;
        raw.setHeader("content-type", "application/json");
        raw.end(
          JSON.stringify({
            jsonrpc: "2.0",
            error: { code: -32603, message: "Erro interno ao processar a requisição MCP." },
            id: null,
          }),
        );
      } else if (!raw.writableEnded) {
        raw.end();
      }
    }
  });
}
