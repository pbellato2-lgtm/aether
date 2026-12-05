import {
  type InstanceMeta,
  type ProviderCapability,
  type SystemStatus,
} from "@aether/core";
import { pingDatabase, type Repositories, type SqlDatabase } from "@aether/db";
import type { AppConfig } from "../config.js";
import { AccessService } from "./access.js";
import type { Principal } from "./types.js";

export class SystemService {
  constructor(
    private readonly db: SqlDatabase,
    private readonly repos: Repositories,
    private readonly config: AppConfig,
    private readonly access: AccessService,
  ) {}

  async meta(): Promise<InstanceMeta> {
    const users = await this.repos.users.count();
    const isLocal = this.config.deploymentMode === "local";
    return {
      name: this.config.instanceName,
      version: this.config.version,
      communityName: this.config.communityName,
      communityUrl: this.config.communityUrl,
      deploymentMode: this.config.deploymentMode,
      authRequired: !isLocal,
      localWorkspaceName: isLocal ? this.config.localWorkspaceName : null,
      registrationEnabled: !isLocal && this.config.registrationEnabled,
      demoEnabled: this.config.demoEnabled,
      setupRequired: !isLocal && users === 0,
      license: "Apache-2.0",
      mcpHttpPath: "/mcp",
    };
  }

  async status(principal: Principal, workspaceId: string): Promise<SystemStatus> {
    await this.access.requireRole(principal, workspaceId, "admin");
    const databaseOk = await pingDatabase(this.db);
    const [migrations, providers, pending, failed, running] = await Promise.all([
      this.db.query<{ count: string }>(
        "SELECT COUNT(*)::text AS count FROM schema_migrations",
      ),
      this.repos.providers.list(workspaceId),
      this.repos.memories.pendingJobsCount(workspaceId),
      this.repos.memories.failedJobsCount(workspaceId),
      this.db.query<{ count: string }>(
        `SELECT COUNT(*)::text AS count FROM embedding_jobs
         WHERE status = 'running' AND locked_at > NOW() - INTERVAL '5 minutes'`,
      ),
    ]);
    const isInstanceAdmin = principal.user.role === "admin";
    const [userCount, workspaceCount, memoryCount] = isInstanceAdmin
      ? await Promise.all([
          this.repos.users.count(),
          this.repos.workspaces.count(),
          this.repos.memories.counts(workspaceId, principal.user.id).then((counts) => counts.active),
        ])
      : [null, null, null];
    const capabilities = (provider: (typeof providers)[number]): ProviderCapability[] =>
      provider.capabilities;
    return {
      version: this.config.version,
      uptimeSeconds: Math.floor(process.uptime()),
      database: databaseOk ? "ok" : "error",
      databaseMode: this.config.databaseMode,
      migrationCount: Number(migrations.rows[0]?.count ?? 0),
      jobs: {
        pendingEmbeddings: pending,
        failedEmbeddings: failed,
        runningWorker: this.config.inlineWorker || Number(running.rows[0]?.count ?? 0) > 0,
      },
      providers: providers.map((provider) => ({
        id: provider.id,
        name: provider.name,
        status: provider.enabled ? provider.status : "disabled",
        capabilities: capabilities(provider),
      })),
      trashRetentionDays: this.config.trashRetentionDays,
      instance: {
        userCount,
        workspaceCount,
        memoryCount,
      },
    };
  }

  async setupRequired(): Promise<boolean> {
    return (await this.repos.users.count()) === 0;
  }

  async health(): Promise<{
    status: "ok" | "error";
    database: "ok" | "error";
    version: string;
    uptimeSeconds: number;
  }> {
    const databaseOk = await pingDatabase(this.db);
    return {
      status: databaseOk ? "ok" : "error",
      database: databaseOk ? "ok" : "error",
      version: this.config.version,
      uptimeSeconds: Math.floor(process.uptime()),
    };
  }
}
