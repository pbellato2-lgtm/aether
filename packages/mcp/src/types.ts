import type {
  ApiScope,
  ContextResult,
  ContextSnapshot,
  CreateMemoryInput,
  Memory,
  MemoryAnalysis,
  MemoryCategory,
  MemoryConflict,
  MemorySearchResult,
  MemorySuggestion,
  MemoryVersion,
  MemoryVisibility,
  OverviewStats,
  Paginated,
  Project,
  ProjectContextSummary,
  SearchResponse,
} from "@aether/core";

export interface McpIdentity {
  workspaceId: string;
  authType: "session" | "api_key";
  scopes: ApiScope[];
}

export interface McpSearchOptions {
  projectId?: string;
  category?: MemoryCategory;
  tags?: string[];
  mode?: "hybrid" | "text" | "semantic";
  limit?: number;
  includeArchived?: boolean;
  includeNeedsReview?: boolean;
}

export interface McpListFilters {
  projectId?: string;
  category?: MemoryCategory;
  status?: "active" | "needs_review" | "archived";
  tag?: string;
  trashed?: boolean;
  page?: number;
  pageSize?: number;
  sort?: "updated" | "created" | "importance" | "title";
  order?: "asc" | "desc";
}

export interface McpCreateMemoryRequest {
  content: string;
  title?: string;
  category?: MemoryCategory;
  tags?: string[];
  importance?: number;
  visibility?: MemoryVisibility;
  projectId?: string | null;
  pinned?: boolean;
  confirmCreate?: boolean;
  allowConflict?: boolean;
  metadata?: Record<string, unknown>;
}

export interface McpUpdateMemoryRequest {
  title?: string;
  content?: string;
  category?: MemoryCategory;
  tags?: string[];
  importance?: number;
  visibility?: MemoryVisibility;
  projectId?: string | null;
  pinned?: boolean;
  status?: "active" | "needs_review" | "archived";
  expectedVersion?: number;
  changeNote?: string;
  allowConflict?: boolean;
}

export interface McpMemoryDetail {
  memory: Memory;
  versions: MemoryVersion[];
  conflicts: MemoryConflict[];
  related: Array<{ relationId: string; relationType: string; memory: Memory }>;
  canEdit: boolean;
  canDelete: boolean;
}

export interface McpCreateResult {
  memory: Memory;
  analysis: MemoryAnalysis;
  conflicts: MemoryConflict[];
}

export interface McpProjectContext {
  summary: ProjectContextSummary;
  latestSnapshot: ContextSnapshot | null;
}

export interface McpTransferContext {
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

export interface McpContextInput {
  query: string;
  projectId?: string | null;
  limit?: number;
  maxTokens?: number;
  categories?: MemoryCategory[];
}

export interface MemoryClient {
  readonly workspaceId: string;
  search(query: string, options?: McpSearchOptions): Promise<SearchResponse>;
  listMemories(filters?: McpListFilters): Promise<Paginated<Memory>>;
  getMemory(memoryId: string): Promise<McpMemoryDetail>;
  createMemory(input: McpCreateMemoryRequest): Promise<McpCreateResult>;
  updateMemory(memoryId: string, input: McpUpdateMemoryRequest): Promise<McpCreateResult>;
  deleteMemory(memoryId: string): Promise<void>;
  analyze(input: {
    content: string;
    title?: string;
    category?: MemoryCategory;
    tags?: string[];
    projectId?: string | null;
  }): Promise<MemoryAnalysis>;
  retrieveContext(input: McpContextInput): Promise<ContextResult>;
  projectContext(projectId: string): Promise<McpProjectContext>;
  transferContext(projectId: string, maxTokens: number): Promise<McpTransferContext>;
  listProjects(): Promise<Project[]>;
  overview(): Promise<OverviewStats>;
  createSuggestion(
    memoryId: string,
    proposedContent: string,
    rationale: string,
  ): Promise<MemorySuggestion>;
}

export type { CreateMemoryInput, MemorySearchResult };
