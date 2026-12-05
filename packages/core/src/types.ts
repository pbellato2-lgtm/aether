export const MEMORY_CATEGORIES = [
  "semantic",
  "episodic",
  "procedural",
  "preference",
  "decision",
  "task",
  "observation",
] as const;
export type MemoryCategory = (typeof MEMORY_CATEGORIES)[number];

export const MEMORY_VISIBILITIES = ["private", "project", "workspace"] as const;
export type MemoryVisibility = (typeof MEMORY_VISIBILITIES)[number];

export const MEMORY_STATUSES = ["active", "needs_review", "archived"] as const;
export type MemoryStatus = (typeof MEMORY_STATUSES)[number];

export const VERIFICATION_STATES = [
  "unverified",
  "user_confirmed",
  "ai_extracted",
  "imported",
] as const;
export type VerificationState = (typeof VERIFICATION_STATES)[number];

export const SOURCE_TYPES = ["user", "agent", "import", "demo", "system"] as const;
export type SourceType = (typeof SOURCE_TYPES)[number];

export const WORKSPACE_ROLES = ["owner", "admin", "member"] as const;
export type WorkspaceRole = (typeof WORKSPACE_ROLES)[number];

export const PROJECT_ROLES = ["owner", "admin", "member"] as const;
export type ProjectRole = (typeof PROJECT_ROLES)[number];

export const API_SCOPES = [
  "memory:read",
  "memory:write",
  "memory:delete",
  "projects:read",
  "projects:write",
] as const;
export type ApiScope = (typeof API_SCOPES)[number];

export const PROVIDER_KINDS = [
  "ollama",
  "openai",
  "anthropic",
  "gemini",
  "openai_compatible",
] as const;
export type ProviderKind = (typeof PROVIDER_KINDS)[number];

export type ProviderCapability = "chat" | "embeddings";

export interface User {
  id: string;
  email: string;
  name: string;
  role: "user" | "admin";
  emailVerified: boolean;
  onboardingCompletedAt: string | null;
  createdAt: string;
}

export interface Workspace {
  id: string;
  name: string;
  ownerId: string;
  role: WorkspaceRole;
  isDemo: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface WorkspaceMember {
  userId: string;
  name: string;
  email: string;
  role: WorkspaceRole;
  joinedAt: string;
}

export interface WorkspaceInvitation {
  id: string;
  workspaceId: string;
  email: string;
  role: WorkspaceRole;
  expiresAt: string;
  createdAt: string;
  invitedBy: string;
  status: "pending" | "accepted" | "revoked" | "expired";
}

export interface Project {
  id: string;
  workspaceId: string;
  name: string;
  description: string;
  icon: string;
  color: string;
  tags: string[];
  visibility: "workspace" | "members";
  createdBy: string;
  memoryCount?: number;
  createdAt: string;
  updatedAt: string;
  archivedAt: string | null;
}

export interface ProjectMember {
  userId: string;
  name: string;
  email: string;
  role: ProjectRole;
  addedAt: string;
}

export interface Memory {
  id: string;
  workspaceId: string;
  projectId: string | null;
  projectName?: string | null;
  ownerId: string;
  createdBy: string;
  category: MemoryCategory;
  title: string;
  content: string;
  summary: string | null;
  tags: string[];
  importance: number;
  status: MemoryStatus;
  visibility: MemoryVisibility;
  verification: VerificationState;
  sourceType: SourceType;
  sourceRef: string | null;
  confidence: number;
  pinned: boolean;
  version: number;
  metadata: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
  embeddingStatus?: EmbeddingStatus;
}

export type EmbeddingStatus = "ready" | "pending" | "failed" | "not_configured";

export interface MemoryVersion {
  id: string;
  memoryId: string;
  version: number;
  title: string;
  content: string;
  category: MemoryCategory;
  tags: string[];
  importance: number;
  status: MemoryStatus;
  visibility: MemoryVisibility;
  changedBy: string;
  changedByName?: string;
  changeType: "created" | "updated" | "restored" | "imported";
  changeNote: string | null;
  createdAt: string;
}

export interface MemoryRelation {
  id: string;
  fromMemoryId: string;
  toMemoryId: string;
  relationType: "related" | "supersedes" | "derived_from";
  createdAt: string;
}

export interface MemoryConflict {
  id: string;
  memoryId: string;
  conflictingMemoryId: string;
  severity: "low" | "medium" | "high";
  reason: string;
  details: string;
  status: "open" | "resolved" | "dismissed";
  resolution: string | null;
  resolvedBy: string | null;
  createdAt: string;
  resolvedAt: string | null;
  conflictingMemory?: Pick<Memory, "id" | "title" | "content" | "updatedAt" | "status">;
}

export interface MemorySuggestion {
  id: string;
  memoryId: string;
  workspaceId: string;
  proposedContent: string;
  rationale: string;
  status: "pending" | "approved" | "rejected";
  createdBy: string;
  createdAt: string;
  resolvedAt: string | null;
  memoryTitle?: string;
}

export interface ExtractedFacts {
  technologies: string[];
  urls: string[];
  dates: string[];
  versions: string[];
  people: string[];
  tasks: string[];
  decisions: string[];
  preferences: string[];
}

export interface MemoryAnalysis {
  normalizedContent: string;
  title: string;
  category: MemoryCategory;
  tags: string[];
  facts: ExtractedFacts;
  safetyFlags: string[];
  duplicateCandidates: DuplicateCandidate[];
  conflicts: ConflictCandidate[];
  suggestedActions: Array<"save" | "update_existing" | "review_conflict">;
}

export interface DuplicateCandidate {
  memoryId: string;
  title: string;
  score: number;
  reason: string;
  updatedAt: string;
}

export interface ConflictCandidate {
  memoryId: string;
  title: string;
  severity: "low" | "medium" | "high";
  reason: string;
  details: string;
  updatedAt: string;
}

export interface SearchExplain {
  semanticScore: number;
  textScore: number;
  importanceScore: number;
  recencyScore: number;
  projectScore: number;
  finalScore: number;
  matchedFields: string[];
  reason: string;
  semanticModel: string | null;
}

export interface MemorySearchResult {
  memory: Memory;
  score: number;
  explain: SearchExplain;
}

export interface SearchResponse {
  results: MemorySearchResult[];
  total: number;
  mode: "hybrid" | "text" | "semantic";
  semanticAvailable: boolean;
  elapsedMs: number;
  query: string;
}

export interface RetrievedMemory {
  memory: Memory;
  score: number;
  explain: SearchExplain;
  estimatedTokens: number;
}

export interface ContextResult {
  query: string;
  projectId: string | null;
  projectName: string | null;
  memories: RetrievedMemory[];
  contextText: string;
  estimatedTokens: number;
  budget: number;
  tokenEstimate: "heuristic";
  truncated: boolean;
  omittedCount: number;
  generatedAt: string;
  safetyNotice: string;
}

export interface ContextSnapshot {
  id: string;
  projectId: string;
  workspaceId: string;
  name: string;
  summary: ProjectContextSummary;
  tokenEstimate: number;
  createdBy: string;
  createdAt: string;
}

export interface ProjectContextSummary {
  projectId: string;
  projectName: string;
  generatedAt: string;
  memoryCount: number;
  overview: string;
  technologies: string[];
  decisions: Array<{ memoryId: string; title: string; updatedAt: string }>;
  currentState: Array<{ memoryId: string; title: string; updatedAt: string }>;
  openTasks: Array<{ memoryId: string; title: string; updatedAt: string }>;
  preferences: Array<{ memoryId: string; title: string; updatedAt: string }>;
  recentActivity: Array<{ memoryId: string; title: string; updatedAt: string }>;
  conflicts: Array<{ memoryId: string; title: string; reason: string }>;
  sources: Array<{ memoryId: string; title: string; updatedAt: string }>;
  tokenEstimate: number;
  limitations: string[];
}

export interface ActivityEvent {
  id: string;
  workspaceId: string;
  userId: string | null;
  actorType: "user" | "agent" | "system";
  action: string;
  resourceType: string;
  resourceId: string | null;
  result: "success" | "failure" | "partial";
  metadata: Record<string, unknown>;
  createdAt: string;
  userName?: string | null;
}

export interface ProviderInfo {
  id: string;
  workspaceId: string;
  name: string;
  kind: ProviderKind;
  baseUrl: string;
  chatModel: string | null;
  embeddingModel: string | null;
  embeddingDimensions: number | null;
  capabilities: ProviderCapability[];
  enabled: boolean;
  isDefaultChat: boolean;
  isDefaultEmbeddings: boolean;
  status: "unverified" | "ok" | "error" | "disabled";
  statusMessage: string | null;
  lastCheckedAt: string | null;
  hasApiKey: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ProviderTestResult {
  ok: boolean;
  capability: ProviderCapability;
  message: string;
  latencyMs: number;
  models?: string[];
}

export type ProviderBulkItemStatus = "connected" | "skipped" | "failed";

export interface ProviderBulkItemResult {
  index: number;
  name: string;
  providerId: string | null;
  status: ProviderBulkItemStatus;
  message: string | null;
}

export interface ProviderBulkResult {
  connected: number;
  skipped: number;
  failed: number;
  results: ProviderBulkItemResult[];
}

export interface ApiKeyInfo {
  id: string;
  workspaceId: string;
  userId: string;
  name: string;
  prefix: string;
  scopes: ApiScope[];
  lastUsedAt: string | null;
  expiresAt: string | null;
  revokedAt: string | null;
  createdAt: string;
}

export interface SessionInfo {
  id: string;
  current: boolean;
  ip: string | null;
  userAgent: string | null;
  createdAt: string;
  lastSeenAt: string;
  expiresAt: string;
}

export interface AuthSession {
  user: User;
  workspace: Workspace | null;
  workspaces: Workspace[];
  csrfToken: string;
  authType: "session" | "api_key";
  scopes: ApiScope[];
}

export type DeploymentMode = "local" | "remote";

export interface InstanceMeta {
  name: string;
  version: string;
  communityName: string;
  communityUrl: string | null;
  deploymentMode: DeploymentMode;
  authRequired: boolean;
  localWorkspaceName: string | null;
  registrationEnabled: boolean;
  demoEnabled: boolean;
  setupRequired: boolean;
  license: string;
  mcpHttpPath: string;
}

export interface OverviewStats {
  workspaceId: string;
  memoryCount: number;
  activeMemoryCount: number;
  projectCount: number;
  integrationCount: number;
  providerCount: number;
  searchCount: number;
  pendingEmbeddings: number;
  openConflicts: number;
  storageBytes: number;
  memoriesThisWeek: number;
  recentMemories: Memory[];
  recentActivity: ActivityEvent[];
  categoryBreakdown: Array<{ category: MemoryCategory; count: number }>;
  activityByDay: Array<{ date: string; count: number }>;
  health: MemoryHealth;
}

export interface MemoryHealth {
  totalActive: number;
  staleCount: number;
  duplicateGroups: number;
  openConflicts: number;
  unverifiedCount: number;
  pendingEmbeddings: number;
  failedEmbeddings: number;
  orphanCount: number;
  items: MemoryHealthItem[];
}

export interface MemoryHealthItem {
  kind:
    | "stale"
    | "duplicate"
    | "conflict"
    | "unverified"
    | "pending_embedding"
    | "orphan_project";
  severity: "info" | "warning" | "danger";
  title: string;
  description: string;
  memoryIds: string[];
  action: string;
}

export interface GraphNode {
  id: string;
  label: string;
  type: "project" | "memory" | "tag";
  category?: MemoryCategory;
  importance?: number;
}

export interface GraphEdge {
  id: string;
  source: string;
  target: string;
  type: "contains" | "tagged" | "related";
  weight: number;
}

export interface GraphData {
  nodes: GraphNode[];
  edges: GraphEdge[];
  generatedAt: string;
}

export interface ImportReport {
  id: string;
  status: "queued" | "preview" | "running" | "completed" | "failed" | "cancelled";
  format: "json" | "markdown" | "txt" | "csv";
  fileName: string;
  total: number;
  created: number;
  skippedDuplicates: number;
  failed: number;
  preview: Array<{
    index: number;
    title: string;
    category: MemoryCategory;
    contentPreview: string;
    duplicateOf?: string;
    error?: string;
  }>;
  errors: string[];
  createdAt: string;
  completedAt: string | null;
}

export interface ExportJob {
  id: string;
  status: "queued" | "running" | "completed" | "failed";
  format: "json" | "markdown" | "csv";
  scope: "workspace" | "project" | "history";
  projectId: string | null;
  fileName: string | null;
  sizeBytes: number;
  memoryCount: number;
  createdAt: string;
  completedAt: string | null;
  error: string | null;
}

export interface SystemStatus {
  version: string;
  uptimeSeconds: number;
  database: "ok" | "error";
  databaseMode: "embedded" | "postgres";
  migrationCount: number;
  jobs: {
    pendingEmbeddings: number;
    failedEmbeddings: number;
    runningWorker: boolean;
  };
  providers: Array<{
    id: string;
    name: string;
    status: string;
    capabilities: ProviderCapability[];
  }>;
  trashRetentionDays: number;
  instance: {
    userCount: number | null;
    workspaceCount: number | null;
    memoryCount: number | null;
  };
}

export interface Paginated<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}
