import type {
  ActivityEvent,
  ApiKeyInfo,
  ApiScope,
  Memory,
  MemoryCategory,
  MemoryStatus,
  MemorySuggestion,
  MemoryVersion,
  MemoryVisibility,
  Project,
  ProjectRole,
  ProviderInfo,
  ProviderKind,
  SessionInfo,
  SourceType,
  User,
  VerificationState,
  Workspace,
  WorkspaceInvitation,
  WorkspaceMember,
  WorkspaceRole,
} from "@aether/core";

export function iso(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  return String(value);
}

export function isoOrNull(value: unknown): string | null {
  return value === null || value === undefined ? null : iso(value);
}

export function asNumber(value: unknown): number {
  return typeof value === "number" ? value : Number(value ?? 0);
}

export function asNumberOrNull(value: unknown): number | null {
  return value === null || value === undefined ? null : asNumber(value);
}

export function asStringArray(value: unknown): string[] {
  if (Array.isArray(value)) return value.map(String);
  return [];
}

export function asRecord(value: unknown): Record<string, unknown> {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return {};
}

export function asBoolean(value: unknown): boolean {
  return value === true || value === "t" || value === 1;
}

export interface UserRow {
  id: string;
  email: string;
  name: string;
  password_hash: string;
  role: "user" | "admin";
  email_verified_at: unknown;
  onboarding_completed_at: unknown;
  failed_login_count: unknown;
  locked_until: unknown;
  created_at: unknown;
  updated_at: unknown;
  deleted_at: unknown;
}

export interface UserRecord extends User {
  passwordHash: string;
  failedLoginCount: number;
  lockedUntil: string | null;
  updatedAt: string;
}

export function mapUser(row: UserRow): UserRecord {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    passwordHash: row.password_hash,
    role: row.role,
    emailVerified: row.email_verified_at !== null && row.email_verified_at !== undefined,
    onboardingCompletedAt: isoOrNull(row.onboarding_completed_at),
    failedLoginCount: asNumber(row.failed_login_count),
    lockedUntil: isoOrNull(row.locked_until),
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
  };
}

export function publicUser(user: UserRecord): User {
  const { passwordHash: _passwordHash, failedLoginCount: _failed, lockedUntil: _locked, updatedAt: _updated, ...rest } =
    user;
  void _passwordHash;
  void _failed;
  void _locked;
  void _updated;
  return rest;
}

export interface WorkspaceRow {
  id: string;
  name: string;
  owner_id: string;
  is_demo: boolean;
  settings: unknown;
  created_at: unknown;
  updated_at: unknown;
  role?: WorkspaceRole;
}

export function mapWorkspace(row: WorkspaceRow): Workspace {
  return {
    id: row.id,
    name: row.name,
    ownerId: row.owner_id,
    role: row.role ?? "member",
    isDemo: asBoolean(row.is_demo),
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
  };
}

export interface ProjectRow {
  id: string;
  workspace_id: string;
  name: string;
  description: string;
  icon: string;
  color: string;
  tags: unknown;
  visibility: "workspace" | "members";
  created_by: string;
  settings: unknown;
  created_at: unknown;
  updated_at: unknown;
  archived_at: unknown;
  memory_count?: unknown;
}

export function mapProject(row: ProjectRow): Project {
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    name: row.name,
    description: row.description,
    icon: row.icon,
    color: row.color,
    tags: asStringArray(row.tags),
    visibility: row.visibility,
    createdBy: row.created_by,
    memoryCount: row.memory_count === undefined ? undefined : asNumber(row.memory_count),
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
    archivedAt: isoOrNull(row.archived_at),
  };
}

export interface MemoryRow {
  id: string;
  workspace_id: string;
  project_id: string | null;
  project_name?: string | null;
  owner_id: string;
  created_by: string;
  category: MemoryCategory;
  title: string;
  content: string;
  summary: string | null;
  tags: unknown;
  importance: unknown;
  status: MemoryStatus;
  visibility: MemoryVisibility;
  verification: VerificationState;
  source_type: SourceType;
  source_ref: string | null;
  confidence: unknown;
  pinned: boolean;
  version: unknown;
  metadata: unknown;
  safety_flags: unknown;
  embedding_state: string;
  created_at: unknown;
  updated_at: unknown;
  deleted_at: unknown;
}

export function mapMemory(row: MemoryRow): Memory {
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    projectId: row.project_id,
    projectName: row.project_name ?? null,
    ownerId: row.owner_id,
    createdBy: row.created_by,
    category: row.category,
    title: row.title,
    content: row.content,
    summary: row.summary,
    tags: asStringArray(row.tags),
    importance: asNumber(row.importance),
    status: row.status,
    visibility: row.visibility,
    verification: row.verification,
    sourceType: row.source_type,
    sourceRef: row.source_ref,
    confidence: asNumber(row.confidence),
    pinned: asBoolean(row.pinned),
    version: asNumber(row.version),
    metadata: asRecord(row.metadata),
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
    deletedAt: isoOrNull(row.deleted_at),
    embeddingStatus:
      row.embedding_state === "ready"
        ? "ready"
        : row.embedding_state === "failed"
          ? "failed"
          : row.embedding_state === "not_configured"
            ? "not_configured"
            : "pending",
  };
}

export interface MemoryVersionRow {
  id: string;
  memory_id: string;
  version: unknown;
  title: string;
  content: string;
  category: MemoryCategory;
  tags: unknown;
  importance: unknown;
  status: MemoryStatus;
  visibility: MemoryVisibility;
  changed_by: string | null;
  changed_by_name?: string | null;
  change_type: "created" | "updated" | "restored" | "imported";
  change_note: string | null;
  created_at: unknown;
}

export function mapMemoryVersion(row: MemoryVersionRow): MemoryVersion {
  return {
    id: row.id,
    memoryId: row.memory_id,
    version: asNumber(row.version),
    title: row.title,
    content: row.content,
    category: row.category,
    tags: asStringArray(row.tags),
    importance: asNumber(row.importance),
    status: row.status,
    visibility: row.visibility,
    changedBy: row.changed_by ?? "",
    changedByName: row.changed_by_name ?? undefined,
    changeType: row.change_type,
    changeNote: row.change_note,
    createdAt: iso(row.created_at),
  };
}

export interface ProviderRow {
  id: string;
  workspace_id: string;
  name: string;
  kind: ProviderKind;
  base_url: string;
  api_key_encrypted: string | null;
  api_key_hint: string | null;
  chat_model: string | null;
  embedding_model: string | null;
  embedding_dimensions: unknown;
  capabilities: unknown;
  is_default_chat: boolean;
  is_default_embeddings: boolean;
  status: ProviderInfo["status"];
  status_message: string | null;
  last_checked_at: unknown;
  enabled: boolean;
  created_at: unknown;
  updated_at: unknown;
}

export function mapProvider(row: ProviderRow): ProviderInfo {
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    name: row.name,
    kind: row.kind,
    baseUrl: row.base_url,
    chatModel: row.chat_model,
    embeddingModel: row.embedding_model,
    embeddingDimensions: asNumberOrNull(row.embedding_dimensions),
    capabilities: asStringArray(row.capabilities).filter(
      (value): value is "chat" | "embeddings" => value === "chat" || value === "embeddings",
    ),
    enabled: asBoolean(row.enabled),
    isDefaultChat: asBoolean(row.is_default_chat),
    isDefaultEmbeddings: asBoolean(row.is_default_embeddings),
    status: row.status,
    statusMessage: row.status_message,
    lastCheckedAt: isoOrNull(row.last_checked_at),
    hasApiKey: Boolean(row.api_key_encrypted),
    createdAt: iso(row.created_at),
    updatedAt: iso(row.updated_at),
  };
}

export interface ApiKeyRow {
  id: string;
  workspace_id: string;
  user_id: string;
  name: string;
  prefix: string;
  key_hash: string;
  scopes: unknown;
  last_used_at: unknown;
  expires_at: unknown;
  revoked_at: unknown;
  created_at: unknown;
}

export function mapApiKey(row: ApiKeyRow): ApiKeyInfo {
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    userId: row.user_id,
    name: row.name,
    prefix: row.prefix,
    scopes: asStringArray(row.scopes).filter((scope): scope is ApiScope =>
      ["memory:read", "memory:write", "memory:delete", "projects:read", "projects:write"].includes(
        scope,
      ),
    ),
    lastUsedAt: isoOrNull(row.last_used_at),
    expiresAt: isoOrNull(row.expires_at),
    revokedAt: isoOrNull(row.revoked_at),
    createdAt: iso(row.created_at),
  };
}

export interface WorkspaceMemberRow {
  user_id: string;
  name: string;
  email: string;
  role: WorkspaceRole;
  created_at: unknown;
}

export function mapWorkspaceMember(row: WorkspaceMemberRow): WorkspaceMember {
  return {
    userId: row.user_id,
    name: row.name,
    email: row.email,
    role: row.role,
    joinedAt: iso(row.created_at),
  };
}

export interface InvitationRow {
  id: string;
  workspace_id: string;
  email: string;
  role: WorkspaceRole;
  token_hash: string;
  expires_at: unknown;
  created_at: unknown;
  invited_by: string;
  accepted_at: unknown;
  revoked_at: unknown;
}

export function mapInvitation(row: InvitationRow): WorkspaceInvitation {
  const expired = new Date(iso(row.expires_at)).getTime() < Date.now();
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    email: row.email,
    role: row.role,
    expiresAt: iso(row.expires_at),
    createdAt: iso(row.created_at),
    invitedBy: row.invited_by,
    status:
      row.accepted_at !== null && row.accepted_at !== undefined
        ? "accepted"
        : row.revoked_at !== null && row.revoked_at !== undefined
          ? "revoked"
          : expired
            ? "expired"
            : "pending",
  };
}

export interface ActivityRow {
  id: string;
  workspace_id: string;
  user_id: string | null;
  user_name?: string | null;
  actor_type: "user" | "agent" | "system";
  action: string;
  resource_type: string;
  resource_id: string | null;
  result: "success" | "failure" | "partial";
  metadata: unknown;
  created_at: unknown;
}

export function mapActivity(row: ActivityRow): ActivityEvent {
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    userId: row.user_id,
    userName: row.user_name ?? null,
    actorType: row.actor_type,
    action: row.action,
    resourceType: row.resource_type,
    resourceId: row.resource_id,
    result: row.result,
    metadata: asRecord(row.metadata),
    createdAt: iso(row.created_at),
  };
}

export interface SuggestionRow {
  id: string;
  memory_id: string;
  workspace_id: string;
  proposed_content: string;
  rationale: string;
  status: "pending" | "approved" | "rejected";
  created_by: string;
  created_at: unknown;
  resolved_at: unknown;
  memory_title?: string | null;
}

export function mapSuggestion(row: SuggestionRow): MemorySuggestion {
  return {
    id: row.id,
    memoryId: row.memory_id,
    workspaceId: row.workspace_id,
    proposedContent: row.proposed_content,
    rationale: row.rationale,
    status: row.status,
    createdBy: row.created_by,
    createdAt: iso(row.created_at),
    resolvedAt: isoOrNull(row.resolved_at),
    memoryTitle: row.memory_title ?? undefined,
  };
}

export interface SessionRow {
  id: string;
  user_id: string;
  token_hash: string;
  csrf_hash: string;
  ip: string | null;
  user_agent: string | null;
  created_at: unknown;
  last_seen_at: unknown;
  expires_at: unknown;
  revoked_at: unknown;
}

export function mapSession(row: SessionRow, currentId?: string): SessionInfo {
  return {
    id: row.id,
    current: currentId === row.id,
    ip: row.ip,
    userAgent: row.user_agent,
    createdAt: iso(row.created_at),
    lastSeenAt: iso(row.last_seen_at),
    expiresAt: iso(row.expires_at),
  };
}

export interface ProjectMemberRow {
  user_id: string;
  name: string;
  email: string;
  role: ProjectRole;
  created_at: unknown;
}
