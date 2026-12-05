import type {
  ApiScope,
  ContextResult,
  MemoryAnalysis,
  MemorySuggestion,
  OverviewStats,
  Paginated,
  Project,
  Memory,
  SearchResponse,
} from "@aether/core";
import type {
  McpContextInput,
  McpCreateMemoryRequest,
  McpCreateResult,
  McpIdentity,
  McpListFilters,
  McpMemoryDetail,
  McpProjectContext,
  McpSearchOptions,
  McpTransferContext,
  McpUpdateMemoryRequest,
  MemoryClient,
} from "./types.js";

export class AetherClientError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(message: string, status: number, code: string, details?: unknown) {
    super(message);
    this.name = "AetherClientError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

interface SessionResponse {
  authType: "session" | "api_key";
  scopes: ApiScope[];
  workspace: { id: string } | null;
}

function queryString(values: Record<string, string | number | boolean | undefined>): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) {
    if (value !== undefined) params.set(key, String(value));
  }
  const result = params.toString();
  return result ? `?${result}` : "";
}

export class HttpMemoryClient implements MemoryClient {
  readonly workspaceId: string;
  private readonly baseUrl: string;
  private readonly apiKey: string;

  constructor(options: { baseUrl: string; apiKey: string; workspaceId: string }) {
    this.baseUrl = options.baseUrl.replace(/\/+$/, "");
    this.apiKey = options.apiKey;
    this.workspaceId = options.workspaceId;
  }

  private async request<T>(
    method: "GET" | "POST" | "PATCH" | "DELETE",
    apiPath: string,
    body?: unknown,
  ): Promise<T> {
    const response = await fetch(`${this.baseUrl}${apiPath}`, {
      method,
      headers: {
        authorization: `Bearer ${this.apiKey}`,
        accept: "application/json",
        ...(body === undefined ? {} : { "content-type": "application/json" }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(45_000),
    });
    if (!response.ok) {
      let message = `A API respondeu ${response.status}.`;
      let code = "HTTP_ERROR";
      let details: unknown;
      try {
        const payload = (await response.json()) as {
          error?: { message?: string; code?: string; details?: unknown };
        };
        message = payload.error?.message ?? message;
        code = payload.error?.code ?? code;
        details = payload.error?.details;
      } catch {
        // Keep the generic message when the body is not JSON.
      }
      throw new AetherClientError(message, response.status, code, details);
    }
    if (response.status === 204) return undefined as T;
    return (await response.json()) as T;
  }

  async search(query: string, options: McpSearchOptions = {}): Promise<SearchResponse> {
    return this.request<SearchResponse>(
      "POST",
      `/api/v1/workspaces/${this.workspaceId}/search`,
      {
        query,
        projectId: options.projectId,
        category: options.category,
        tags: options.tags,
        mode: options.mode ?? "hybrid",
        limit: options.limit ?? 10,
        includeArchived: options.includeArchived ?? false,
        includeNeedsReview: options.includeNeedsReview ?? false,
      },
    );
  }

  async listMemories(filters: McpListFilters = {}): Promise<Paginated<Memory>> {
    return this.request<Paginated<Memory>>(
      "GET",
      `/api/v1/workspaces/${this.workspaceId}/memories${queryString({
        projectId: filters.projectId,
        category: filters.category,
        status: filters.status,
        tag: filters.tag,
        trashed: filters.trashed,
        page: filters.page,
        pageSize: filters.pageSize,
        sort: filters.sort,
        order: filters.order,
      })}`,
    );
  }

  async getMemory(memoryId: string): Promise<McpMemoryDetail> {
    return this.request<McpMemoryDetail>(
      "GET",
      `/api/v1/memories/${encodeURIComponent(memoryId)}`,
    );
  }

  async createMemory(input: McpCreateMemoryRequest): Promise<McpCreateResult> {
    return this.request<McpCreateResult>(
      "POST",
      `/api/v1/workspaces/${this.workspaceId}/memories`,
      {
        projectId: input.projectId ?? null,
        category: input.category,
        title: input.title,
        content: input.content,
        tags: input.tags ?? [],
        importance: input.importance ?? 3,
        visibility: input.visibility ?? "private",
        metadata: input.metadata ?? {},
        pinned: input.pinned ?? false,
        confirmCreate: input.confirmCreate ?? false,
        allowConflict: input.allowConflict ?? false,
      },
    );
  }

  async updateMemory(memoryId: string, input: McpUpdateMemoryRequest): Promise<McpCreateResult> {
    return this.request<McpCreateResult>(
      "PATCH",
      `/api/v1/memories/${encodeURIComponent(memoryId)}`,
      {
        ...input,
        allowConflict: input.allowConflict ?? false,
      },
    );
  }

  async deleteMemory(memoryId: string): Promise<void> {
    await this.request<void>("DELETE", `/api/v1/memories/${encodeURIComponent(memoryId)}`);
  }

  async analyze(input: {
    content: string;
    title?: string;
    category?: McpCreateMemoryRequest["category"];
    tags?: string[];
    projectId?: string | null;
  }): Promise<MemoryAnalysis> {
    return this.request<MemoryAnalysis>(
      "POST",
      `/api/v1/workspaces/${this.workspaceId}/memories/analyze`,
      {
        content: input.content,
        title: input.title,
        category: input.category,
        tags: input.tags ?? [],
        projectId: input.projectId ?? null,
      },
    );
  }

  async retrieveContext(input: McpContextInput): Promise<ContextResult> {
    return this.request<ContextResult>(
      "POST",
      `/api/v1/workspaces/${this.workspaceId}/context`,
      {
        query: input.query,
        projectId: input.projectId ?? null,
        limit: input.limit ?? 12,
        maxTokens: input.maxTokens ?? 4000,
        includePrivate: true,
        categories: input.categories,
      },
    );
  }

  async projectContext(projectId: string): Promise<McpProjectContext> {
    return this.request<McpProjectContext>(
      "GET",
      `/api/v1/projects/${encodeURIComponent(projectId)}/context`,
    );
  }

  async transferContext(projectId: string, maxTokens: number): Promise<McpTransferContext> {
    return this.request<McpTransferContext>(
      "POST",
      `/api/v1/projects/${encodeURIComponent(projectId)}/context/transfer`,
      { maxTokens },
    );
  }

  async listProjects(): Promise<Project[]> {
    return this.request<Project[]>(
      "GET",
      `/api/v1/workspaces/${this.workspaceId}/projects`,
    );
  }

  async overview(): Promise<OverviewStats> {
    return this.request<OverviewStats>(
      "GET",
      `/api/v1/workspaces/${this.workspaceId}/overview`,
    );
  }

  async createSuggestion(
    memoryId: string,
    proposedContent: string,
    rationale: string,
  ): Promise<MemorySuggestion> {
    return this.request<MemorySuggestion>(
      "POST",
      `/api/v1/memories/${encodeURIComponent(memoryId)}/suggestions`,
      { proposedContent, rationale },
    );
  }
}

export async function resolveIdentity(
  baseUrl: string,
  apiKey: string,
): Promise<McpIdentity> {
  const response = await fetch(`${baseUrl.replace(/\/+$/, "")}/api/v1/auth/session`, {
    headers: {
      authorization: `Bearer ${apiKey}`,
      accept: "application/json",
    },
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) {
    throw new AetherClientError(
      "Não foi possível autenticar a chave de API no Aether.",
      response.status,
      "AUTH_FAILED",
    );
  }
  const session = (await response.json()) as SessionResponse;
  if (!session.workspace) {
    throw new AetherClientError(
      "A chave de API não está associada a um workspace.",
      403,
      "WORKSPACE_REQUIRED",
    );
  }
  return {
    workspaceId: session.workspace.id,
    authType: session.authType,
    scopes: session.scopes,
  };
}

export function createHttpMemoryClient(options: {
  baseUrl: string;
  apiKey: string;
  workspaceId: string;
}): HttpMemoryClient {
  return new HttpMemoryClient(options);
}
