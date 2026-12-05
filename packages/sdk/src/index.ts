import type {
  ActivityEvent,
  ApiScope,
  AuthSession,
  ContextResult,
  ContextSnapshot,
  CreateMemoryInput,
  ExportJob,
  GraphData,
  ImportReport,
  InstanceMeta,
  Memory,
  MemoryAnalysis,
  MemoryCategory,
  MemoryConflict,
  MemoryHealth,
  MemorySuggestion,
  MemoryVersion,
  MemoryVisibility,
  OverviewStats,
  Paginated,
  Project,
  ProjectContextSummary,
  ProjectMember,
  ProviderCapability,
  ProviderInfo,
  ProviderKind,
  SearchExplain,
  SearchResponse,
  UpdateMemoryInput,
  User,
  Workspace,
  WorkspaceMember,
} from "@aether/core";

export interface AetherClientOptions {
  /** URL base da instância, por exemplo https://aether.exemplo.com */
  baseUrl: string;
  /** Chave de API criada em Workspace → Integrações. */
  apiKey: string;
  /** Workspace padrão. Quando omitido, é resolvido pela sessão da chave. */
  workspaceId?: string;
  /** Implementação de fetch injetável (testes, runtimes alternativos). */
  fetch?: typeof fetch;
  timeoutMs?: number;
  userAgent?: string;
}

export interface AetherApiErrorBody {
  error: {
    code: string;
    message: string;
    details?: unknown;
    requestId?: string;
  };
}

export class AetherApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;
  readonly requestId?: string;

  constructor(
    message: string,
    status: number,
    code: string,
    details?: unknown,
    requestId?: string,
  ) {
    super(message);
    this.name = "AetherApiError";
    this.status = status;
    this.code = code;
    this.details = details;
    this.requestId = requestId;
  }
}

export interface MemoryWriteResult {
  memory: Memory;
  analysis: MemoryAnalysis;
  conflicts: MemoryConflict[];
}

export interface MemoryRelation {
  relationId: string;
  relationType: "related" | "supersedes" | "derived_from";
  memory: Memory;
}

export interface MemoryDetail {
  memory: Memory;
  versions: MemoryVersion[];
  conflicts: MemoryConflict[];
  related: MemoryRelation[];
  canEdit: boolean;
  canDelete: boolean;
}

export interface MemoryPermissions {
  memoryId: string;
  visibility: MemoryVisibility;
  owner: { id: string; name: string; email: string };
  workspaceRole: string;
  project: { id: string; name: string; visibility: string } | null;
  projectMembers: Array<{ userId: string; name: string; email: string; role: string }>;
  workspaceMemberCount: number;
  canEdit: boolean;
  canDelete: boolean;
  ownApiKeys: Array<{ id: string; name: string; scopes: string[]; lastUsedAt: string | null }>;
  explanation: string;
}

export interface SearchOptions {
  projectId?: string;
  category?: MemoryCategory;
  tags?: string[];
  visibility?: MemoryVisibility;
  from?: string;
  to?: string;
  mode?: "hybrid" | "text" | "semantic";
  limit?: number;
  minImportance?: number;
  includeArchived?: boolean;
  includeNeedsReview?: boolean;
}

export interface SearchResponseWithWarning extends SearchResponse {
  semanticWarning?: string;
}

export interface ListMemoriesOptions {
  query?: string;
  projectId?: string;
  category?: MemoryCategory;
  visibility?: MemoryVisibility;
  status?: Memory["status"];
  tag?: string;
  pinned?: boolean;
  trashed?: boolean;
  page?: number;
  pageSize?: number;
  sort?: "updated" | "created" | "importance" | "title";
  order?: "asc" | "desc";
}

export type CreateMemoryRequest = Partial<
  Pick<
    CreateMemoryInput,
    | "projectId"
    | "category"
    | "title"
    | "tags"
    | "importance"
    | "visibility"
    | "status"
    | "verification"
    | "sourceType"
    | "sourceRef"
    | "metadata"
    | "pinned"
    | "confirmCreate"
    | "allowConflict"
  >
> & { content: string };

export type UpdateMemoryRequest = Partial<
  Pick<
    UpdateMemoryInput,
    | "projectId"
    | "category"
    | "title"
    | "content"
    | "tags"
    | "importance"
    | "visibility"
    | "status"
    | "verification"
    | "pinned"
    | "metadata"
    | "expectedVersion"
    | "changeNote"
    | "allowConflict"
  >
>;

export interface AnalyzeMemoryRequest {
  content: string;
  title?: string;
  category?: MemoryCategory;
  tags?: string[];
  projectId?: string | null;
}

export interface RetrieveContextRequest {
  query: string;
  projectId?: string | null;
  limit?: number;
  maxTokens?: number;
  includePrivate?: boolean;
  categories?: MemoryCategory[];
}

export interface ProjectContextBundle {
  summary: ProjectContextSummary;
  latestSnapshot: ContextSnapshot | null;
}

export interface ContextTransferBundle {
  projectId: string;
  projectName: string;
  generatedAt: string;
  summary: ProjectContextSummary;
  contextText: string;
  estimatedTokens: number;
  tokenEstimate: "heuristic";
  memoryCount: number;
  safetyNotice: string;
}

export interface CreateProjectRequest {
  name: string;
  description?: string;
  icon?: string;
  color?: string;
  tags?: string[];
  visibility?: "workspace" | "members";
}

export type UpdateProjectRequest = Partial<CreateProjectRequest> & { archived?: boolean };

export interface GlobalSearchResult {
  query: string;
  memories: Array<{ memory: Memory; score: number; explain: SearchExplain }>;
  projects: Project[];
  activity: ActivityEvent[];
}

export interface CreateExportRequest {
  scope: "workspace" | "project" | "history";
  format: "json" | "markdown" | "csv";
  projectId?: string;
}

export interface ImportMemoriesRequest {
  format: "json" | "markdown" | "txt" | "csv";
  content: string;
  fileName?: string;
  projectId?: string | null;
  dryRun?: boolean;
  skipDuplicates?: boolean;
}

export interface ExportDownload {
  content: string;
  contentType: string;
  fileName: string | null;
}

export interface SystemHealth {
  status: "ok" | "degraded" | "error";
  version?: string;
  database?: string;
  [key: string]: unknown;
}

export interface ActivityPage extends Paginated<ActivityEvent> {}

export interface CreatedApiKey {
  key: import("@aether/core").ApiKeyInfo;
  secret: string;
  warnings: string[];
}

type QueryValue =
  | string
  | number
  | boolean
  | null
  | undefined
  | Array<string | number | boolean>;

interface RequestOptions {
  method?: "GET" | "POST" | "PATCH" | "DELETE" | "PUT";
  query?: Record<string, QueryValue>;
  body?: unknown;
  signal?: AbortSignal;
  timeoutMs?: number;
  expect?: "json" | "text" | "none";
}

function buildQuery(query?: Record<string, QueryValue>): string {
  if (!query) return "";
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null) continue;
    if (Array.isArray(value)) {
      for (const item of value) params.append(key, String(item));
    } else {
      params.set(key, String(value));
    }
  }
  const result = params.toString();
  return result ? `?${result}` : "";
}

function parseErrorPayload(payload: unknown): AetherApiErrorBody["error"] | null {
  if (!payload || typeof payload !== "object") return null;
  const error = (payload as { error?: unknown }).error;
  if (!error || typeof error !== "object") return null;
  const value = error as Record<string, unknown>;
  if (typeof value.code !== "string" || typeof value.message !== "string") return null;
  return {
    code: value.code,
    message: value.message,
    details: value.details,
    requestId: typeof value.requestId === "string" ? value.requestId : undefined,
  };
}

export class AetherClient {
  readonly baseUrl: string;
  private readonly apiKey: string;
  private readonly fetchImpl: typeof fetch;
  private readonly timeoutMs: number;
  private readonly userAgent: string;
  private workspaceId: string | null;
  private workspacePromise: Promise<string> | null = null;

  constructor(options: AetherClientOptions) {
    if (!options.baseUrl.trim()) throw new Error("baseUrl é obrigatório.");
    if (!options.apiKey.trim()) throw new Error("apiKey é obrigatória.");
    this.baseUrl = options.baseUrl.replace(/\/+$/, "");
    this.apiKey = options.apiKey;
    this.fetchImpl = options.fetch ?? globalThis.fetch;
    if (!this.fetchImpl) {
      throw new Error("fetch não está disponível neste runtime. Informe options.fetch.");
    }
    this.timeoutMs = options.timeoutMs ?? 45_000;
    this.userAgent = options.userAgent ?? "aether-sdk/0.1.0";
    this.workspaceId = options.workspaceId ?? null;
  }

  /** Workspace associado à chave, descoberto na primeira chamada quando omitido. */
  async getWorkspaceId(): Promise<string> {
    if (this.workspaceId) return this.workspaceId;
    this.workspacePromise ??= this.loadWorkspaceId();
    try {
      return await this.workspacePromise;
    } catch (error) {
      this.workspacePromise = null;
      throw error;
    }
  }

  private async loadWorkspaceId(): Promise<string> {
    const session = await this.getSession();
    if (!session.workspace) {
      throw new AetherApiError(
        "A chave de API não está associada a um workspace.",
        403,
        "WORKSPACE_REQUIRED",
      );
    }
    this.workspaceId = session.workspace.id;
    return this.workspaceId;
  }

  private async request<T>(path: string, options: RequestOptions = {}): Promise<T> {
    const timeout = options.timeoutMs ?? this.timeoutMs;
    const signal = options.signal
      ? AbortSignal.any([options.signal, AbortSignal.timeout(timeout)])
      : AbortSignal.timeout(timeout);
    const headers: Record<string, string> = {
      authorization: `Bearer ${this.apiKey}`,
      accept:
        options.expect === "text"
          ? "text/plain, text/markdown, text/csv, application/json"
          : "application/json",
      "user-agent": this.userAgent,
    };
    if (options.body !== undefined) headers["content-type"] = "application/json";

    let response: Response;
    try {
      response = await this.fetchImpl(`${this.baseUrl}${path}${buildQuery(options.query)}`, {
        method: options.method ?? "GET",
        headers,
        body: options.body === undefined ? undefined : JSON.stringify(options.body),
        signal,
      });
    } catch (error) {
      if (error instanceof Error && error.name === "TimeoutError") {
        throw new AetherApiError("A requisição ao Aether excedeu o tempo limite.", 0, "TIMEOUT");
      }
      throw new AetherApiError(
        `Não foi possível conectar ao Aether: ${error instanceof Error ? error.message : "erro de rede"}`,
        0,
        "NETWORK_ERROR",
      );
    }

    if (!response.ok) {
      let message = `A API respondeu ${response.status}.`;
      let code = "HTTP_ERROR";
      let details: unknown;
      let requestId: string | undefined;
      try {
        const payload = (await response.json()) as unknown;
        const parsed = parseErrorPayload(payload);
        if (parsed) {
          message = parsed.message;
          code = parsed.code;
          details = parsed.details;
          requestId = parsed.requestId;
        }
      } catch {
        // Corpo não JSON: mantém a mensagem genérica.
      }
      throw new AetherApiError(message, response.status, code, details, requestId);
    }

    if (options.expect === "none" || response.status === 204) return undefined as T;
    if (options.expect === "text") return (await response.text()) as T;
    if (response.status === 204) return undefined as T;
    return (await response.json()) as T;
  }

  // --- Sessão e metadados -------------------------------------------------

  getSession(workspaceId?: string): Promise<AuthSession> {
    return this.request<AuthSession>("/api/v1/auth/session", {
      query: { workspaceId },
    });
  }

  getCurrentUser(): Promise<User> {
    return this.getSession().then((session) => session.user);
  }

  systemMeta(): Promise<InstanceMeta> {
    return this.request<InstanceMeta>("/api/v1/system/meta");
  }

  systemHealth(): Promise<SystemHealth> {
    return this.request<SystemHealth>("/api/v1/system/health");
  }

  // --- Workspaces ---------------------------------------------------------

  listWorkspaces(): Promise<Workspace[]> {
    return this.request<Workspace[]>("/api/v1/workspaces");
  }

  async getWorkspace(workspaceId?: string): Promise<Workspace> {
    const id = workspaceId ?? (await this.getWorkspaceId());
    return this.request<Workspace>(`/api/v1/workspaces/${encodeURIComponent(id)}`);
  }

  async updateWorkspace(name: string, workspaceId?: string): Promise<Workspace> {
    const id = workspaceId ?? (await this.getWorkspaceId());
    return this.request<Workspace>(`/api/v1/workspaces/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: { name },
    });
  }

  async listMembers(workspaceId?: string): Promise<WorkspaceMember[]> {
    const id = workspaceId ?? (await this.getWorkspaceId());
    return this.request<WorkspaceMember[]>(
      `/api/v1/workspaces/${encodeURIComponent(id)}/members`,
    );
  }

  async listActivity(
    options: {
      action?: string;
      resourceType?: string;
      result?: "success" | "failure" | "partial";
      page?: number;
      pageSize?: number;
      workspaceId?: string;
    } = {},
  ): Promise<Paginated<ActivityEvent>> {
    const id = options.workspaceId ?? (await this.getWorkspaceId());
    return this.request<Paginated<ActivityEvent>>(
      `/api/v1/workspaces/${encodeURIComponent(id)}/activity`,
      {
        query: {
          action: options.action,
          resourceType: options.resourceType,
          result: options.result,
          page: options.page,
          pageSize: options.pageSize,
        },
      },
    );
  }

  // --- Projetos -----------------------------------------------------------

  async listProjects(
    options: { includeArchived?: boolean; workspaceId?: string } = {},
  ): Promise<Project[]> {
    const id = options.workspaceId ?? (await this.getWorkspaceId());
    return this.request<Project[]>(`/api/v1/workspaces/${encodeURIComponent(id)}/projects`, {
      query: { includeArchived: options.includeArchived },
    });
  }

  async createProject(input: CreateProjectRequest, workspaceId?: string): Promise<Project> {
    const id = workspaceId ?? (await this.getWorkspaceId());
    return this.request<Project>(`/api/v1/workspaces/${encodeURIComponent(id)}/projects`, {
      method: "POST",
      body: input,
    });
  }

  getProject(projectId: string): Promise<Project> {
    return this.request<Project>(`/api/v1/projects/${encodeURIComponent(projectId)}`);
  }

  updateProject(projectId: string, input: UpdateProjectRequest): Promise<Project> {
    return this.request<Project>(`/api/v1/projects/${encodeURIComponent(projectId)}`, {
      method: "PATCH",
      body: input,
    });
  }

  archiveProject(projectId: string): Promise<void> {
    return this.request<void>(`/api/v1/projects/${encodeURIComponent(projectId)}/archive`, {
      method: "POST",
      expect: "none",
    });
  }

  deleteProject(projectId: string): Promise<void> {
    return this.request<void>(`/api/v1/projects/${encodeURIComponent(projectId)}`, {
      method: "DELETE",
      body: { confirmation: "EXCLUIR" },
      expect: "none",
    });
  }

  listProjectMembers(projectId: string): Promise<ProjectMember[]> {
    return this.request<ProjectMember[]>(
      `/api/v1/projects/${encodeURIComponent(projectId)}/members`,
    );
  }

  addProjectMember(
    projectId: string,
    input: { email: string; role?: "admin" | "member" },
  ): Promise<ProjectMember[]> {
    return this.request<ProjectMember[]>(
      `/api/v1/projects/${encodeURIComponent(projectId)}/members`,
      { method: "POST", body: input },
    );
  }

  updateProjectMember(
    projectId: string,
    userId: string,
    role: "admin" | "member",
  ): Promise<void> {
    return this.request<void>(
      `/api/v1/projects/${encodeURIComponent(projectId)}/members/${encodeURIComponent(userId)}`,
      { method: "PATCH", body: { role }, expect: "none" },
    );
  }

  removeProjectMember(projectId: string, userId: string): Promise<void> {
    return this.request<void>(
      `/api/v1/projects/${encodeURIComponent(projectId)}/members/${encodeURIComponent(userId)}`,
      { method: "DELETE", expect: "none" },
    );
  }

  // --- Memórias -----------------------------------------------------------

  async search(query: string, options: SearchOptions = {}): Promise<SearchResponseWithWarning> {
    const workspaceId = await this.getWorkspaceId();
    return this.request<SearchResponseWithWarning>(
      `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/search`,
      {
        method: "POST",
        body: {
          query,
          projectId: options.projectId,
          category: options.category,
          tags: options.tags,
          visibility: options.visibility,
          from: options.from,
          to: options.to,
          mode: options.mode ?? "hybrid",
          limit: options.limit ?? 12,
          minImportance: options.minImportance,
          includeArchived: options.includeArchived ?? false,
          includeNeedsReview: options.includeNeedsReview ?? false,
        },
      },
    );
  }

  async listMemories(
    options: ListMemoriesOptions & { workspaceId?: string } = {},
  ): Promise<Paginated<Memory>> {
    const workspaceId = options.workspaceId ?? (await this.getWorkspaceId());
    return this.request<Paginated<Memory>>(
      `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/memories`,
      {
        query: {
          query: options.query,
          projectId: options.projectId,
          category: options.category,
          visibility: options.visibility,
          status: options.status,
          tag: options.tag,
          pinned: options.pinned,
          trashed: options.trashed,
          page: options.page,
          pageSize: options.pageSize,
          sort: options.sort,
          order: options.order,
        },
      },
    );
  }

  async analyzeMemory(input: AnalyzeMemoryRequest): Promise<MemoryAnalysis> {
    const workspaceId = await this.getWorkspaceId();
    return this.request<MemoryAnalysis>(
      `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/memories/analyze`,
      { method: "POST", body: input },
    );
  }

  async createMemory(input: CreateMemoryRequest, workspaceId?: string): Promise<MemoryWriteResult> {
    const id = workspaceId ?? (await this.getWorkspaceId());
    return this.request<MemoryWriteResult>(
      `/api/v1/workspaces/${encodeURIComponent(id)}/memories`,
      { method: "POST", body: input },
    );
  }

  getMemory(memoryId: string): Promise<MemoryDetail> {
    return this.request<MemoryDetail>(`/api/v1/memories/${encodeURIComponent(memoryId)}`);
  }

  updateMemory(memoryId: string, input: UpdateMemoryRequest): Promise<MemoryWriteResult> {
    return this.request<MemoryWriteResult>(
      `/api/v1/memories/${encodeURIComponent(memoryId)}`,
      { method: "PATCH", body: input },
    );
  }

  deleteMemory(memoryId: string): Promise<void> {
    return this.request<void>(`/api/v1/memories/${encodeURIComponent(memoryId)}`, {
      method: "DELETE",
      expect: "none",
    });
  }

  restoreMemory(memoryId: string): Promise<Memory> {
    return this.request<Memory>(`/api/v1/memories/${encodeURIComponent(memoryId)}/restore`, {
      method: "POST",
    });
  }

  purgeMemory(memoryId: string): Promise<void> {
    return this.request<void>(`/api/v1/memories/${encodeURIComponent(memoryId)}/purge`, {
      method: "DELETE",
      body: { confirmation: "EXCLUIR" },
      expect: "none",
    });
  }

  getMemoryHistory(memoryId: string): Promise<MemoryVersion[]> {
    return this.request<MemoryVersion[]>(
      `/api/v1/memories/${encodeURIComponent(memoryId)}/history`,
    );
  }

  restoreMemoryVersion(memoryId: string, version: number): Promise<Memory> {
    return this.request<Memory>(
      `/api/v1/memories/${encodeURIComponent(memoryId)}/versions/${version}/restore`,
      { method: "POST" },
    );
  }

  listRelations(memoryId: string): Promise<MemoryRelation[]> {
    return this.request<MemoryRelation[]>(
      `/api/v1/memories/${encodeURIComponent(memoryId)}/relations`,
    );
  }

  addRelation(
    memoryId: string,
    input: { toMemoryId: string; relationType: "related" | "supersedes" | "derived_from" },
  ): Promise<{ ok: boolean }> {
    return this.request<{ ok: boolean }>(
      `/api/v1/memories/${encodeURIComponent(memoryId)}/relations`,
      { method: "POST", body: input },
    );
  }

  removeRelation(memoryId: string, relationId: string): Promise<void> {
    return this.request<void>(
      `/api/v1/memories/${encodeURIComponent(memoryId)}/relations/${encodeURIComponent(relationId)}`,
      { method: "DELETE", expect: "none" },
    );
  }

  listMemoryConflicts(memoryId: string): Promise<MemoryConflict[]> {
    return this.request<MemoryConflict[]>(
      `/api/v1/memories/${encodeURIComponent(memoryId)}/conflicts`,
    );
  }

  resolveConflict(
    conflictId: string,
    resolution: "keep_new" | "keep_old" | "keep_both" | "dismiss",
    note?: string,
  ): Promise<void> {
    return this.request<void>(`/api/v1/conflicts/${encodeURIComponent(conflictId)}/resolve`, {
      method: "POST",
      body: { resolution, note },
      expect: "none",
    });
  }

  createSuggestion(
    memoryId: string,
    proposedContent: string,
    rationale: string,
  ): Promise<MemorySuggestion> {
    return this.request<MemorySuggestion>(
      `/api/v1/memories/${encodeURIComponent(memoryId)}/suggestions`,
      { method: "POST", body: { proposedContent, rationale } },
    );
  }

  resolveSuggestion(
    suggestionId: string,
    resolution: "approve" | "reject",
    note?: string,
  ): Promise<void> {
    return this.request<void>(
      `/api/v1/suggestions/${encodeURIComponent(suggestionId)}/resolve`,
      { method: "POST", body: { resolution, note }, expect: "none" },
    );
  }

  getMemoryPermissions(memoryId: string): Promise<MemoryPermissions> {
    return this.request<MemoryPermissions>(
      `/api/v1/memories/${encodeURIComponent(memoryId)}/permissions`,
    );
  }

  // --- Contexto -----------------------------------------------------------

  async retrieveContext(input: RetrieveContextRequest): Promise<ContextResult> {
    const workspaceId = await this.getWorkspaceId();
    return this.request<ContextResult>(
      `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/context`,
      {
        method: "POST",
        body: {
          query: input.query,
          projectId: input.projectId,
          limit: input.limit ?? 12,
          maxTokens: input.maxTokens ?? 4000,
          includePrivate: input.includePrivate ?? true,
          categories: input.categories,
        },
      },
    );
  }

  projectContext(projectId: string): Promise<ProjectContextBundle> {
    return this.request<ProjectContextBundle>(
      `/api/v1/projects/${encodeURIComponent(projectId)}/context`,
    );
  }

  transferContext(projectId: string, maxTokens = 8000): Promise<ContextTransferBundle> {
    return this.request<ContextTransferBundle>(
      `/api/v1/projects/${encodeURIComponent(projectId)}/context/transfer`,
      { method: "POST", body: { maxTokens } },
    );
  }

  listSnapshots(projectId: string): Promise<ContextSnapshot[]> {
    return this.request<ContextSnapshot[]>(
      `/api/v1/projects/${encodeURIComponent(projectId)}/snapshots`,
    );
  }

  createSnapshot(projectId: string, name: string): Promise<ContextSnapshot> {
    return this.request<ContextSnapshot>(
      `/api/v1/projects/${encodeURIComponent(projectId)}/snapshots`,
      { method: "POST", body: { name } },
    );
  }

  getSnapshot(projectId: string, snapshotId: string): Promise<ContextSnapshot> {
    return this.request<ContextSnapshot>(
      `/api/v1/projects/${encodeURIComponent(projectId)}/snapshots/${encodeURIComponent(snapshotId)}`,
    );
  }

  // --- Busca e saúde ------------------------------------------------------

  async globalSearch(query: string, limit = 8): Promise<GlobalSearchResult> {
    const workspaceId = await this.getWorkspaceId();
    return this.request<GlobalSearchResult>(
      `/api/v1/workspaces/${encodeURIComponent(workspaceId)}/global-search`,
      { query: { query, limit } },
    );
  }

  async overview(workspaceId?: string): Promise<OverviewStats> {
    const id = workspaceId ?? (await this.getWorkspaceId());
    return this.request<OverviewStats>(
      `/api/v1/workspaces/${encodeURIComponent(id)}/overview`,
    );
  }

  async health(workspaceId?: string): Promise<MemoryHealth> {
    const id = workspaceId ?? (await this.getWorkspaceId());
    return this.request<MemoryHealth>(
      `/api/v1/workspaces/${encodeURIComponent(id)}/health`,
    );
  }

  async graph(
    options: { projectId?: string; limit?: number; workspaceId?: string } = {},
  ): Promise<GraphData> {
    const id = options.workspaceId ?? (await this.getWorkspaceId());
    return this.request<GraphData>(`/api/v1/workspaces/${encodeURIComponent(id)}/graph`, {
      query: { projectId: options.projectId, limit: options.limit },
    });
  }

  async timeline(
    options: { projectId?: string; workspaceId?: string } = {},
  ): Promise<Array<MemoryVersion & { memoryTitle: string; statusNow: string }>> {
    const id = options.workspaceId ?? (await this.getWorkspaceId());
    return this.request<Array<MemoryVersion & { memoryTitle: string; statusNow: string }>>(
      `/api/v1/workspaces/${encodeURIComponent(id)}/timeline`,
      { query: { projectId: options.projectId } },
    );
  }

  async listOpenConflicts(workspaceId?: string): Promise<MemoryConflict[]> {
    const id = workspaceId ?? (await this.getWorkspaceId());
    return this.request<MemoryConflict[]>(
      `/api/v1/workspaces/${encodeURIComponent(id)}/conflicts`,
    );
  }

  async listSuggestions(workspaceId?: string): Promise<MemorySuggestion[]> {
    const id = workspaceId ?? (await this.getWorkspaceId());
    return this.request<MemorySuggestion[]>(
      `/api/v1/workspaces/${encodeURIComponent(id)}/suggestions`,
    );
  }

  // --- Importação e exportação -------------------------------------------

  async listImports(workspaceId?: string): Promise<ImportReport[]> {
    const id = workspaceId ?? (await this.getWorkspaceId());
    return this.request<ImportReport[]>(
      `/api/v1/workspaces/${encodeURIComponent(id)}/imports`,
    );
  }

  async importMemories(
    input: ImportMemoriesRequest,
    workspaceId?: string,
  ): Promise<ImportReport> {
    const id = workspaceId ?? (await this.getWorkspaceId());
    return this.request<ImportReport>(
      `/api/v1/workspaces/${encodeURIComponent(id)}/imports`,
      { method: "POST", body: input },
    );
  }

  async listExports(workspaceId?: string): Promise<ExportJob[]> {
    const id = workspaceId ?? (await this.getWorkspaceId());
    return this.request<ExportJob[]>(
      `/api/v1/workspaces/${encodeURIComponent(id)}/exports`,
    );
  }

  async createExport(input: CreateExportRequest, workspaceId?: string): Promise<ExportJob> {
    const id = workspaceId ?? (await this.getWorkspaceId());
    return this.request<ExportJob>(`/api/v1/workspaces/${encodeURIComponent(id)}/exports`, {
      method: "POST",
      body: input,
    });
  }

  async downloadExport(exportId: string, workspaceId?: string): Promise<ExportDownload> {
    const id = workspaceId ?? (await this.getWorkspaceId());
    const fetchImpl = this.fetchImpl;
    const response = await fetchImpl(
      `${this.baseUrl}/api/v1/workspaces/${encodeURIComponent(id)}/exports/${encodeURIComponent(exportId)}/download`,
      {
        headers: {
          authorization: `Bearer ${this.apiKey}`,
          accept: "application/json, text/markdown, text/csv, text/plain",
          "user-agent": this.userAgent,
        },
        signal: AbortSignal.timeout(this.timeoutMs),
      },
    );
    if (!response.ok) {
      let message = `A API respondeu ${response.status}.`;
      let code = "HTTP_ERROR";
      let details: unknown;
      let requestId: string | undefined;
      try {
        const parsed = parseErrorPayload(await response.json());
        if (parsed) {
          message = parsed.message;
          code = parsed.code;
          details = parsed.details;
          requestId = parsed.requestId;
        }
      } catch {
        // mantém mensagem genérica
      }
      throw new AetherApiError(message, response.status, code, details, requestId);
    }
    const disposition = response.headers.get("content-disposition") ?? "";
    const match = /filename="([^"]+)"/i.exec(disposition);
    return {
      content: await response.text(),
      contentType: response.headers.get("content-type") ?? "application/octet-stream",
      fileName: match?.[1] ?? null,
    };
  }
}

export function createAetherClient(options: AetherClientOptions): AetherClient {
  return new AetherClient(options);
}

export type { ProviderCapability, ProviderInfo, ProviderKind, ApiScope };
