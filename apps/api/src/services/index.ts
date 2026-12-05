import type { Repositories, SqlDatabase } from "@aether/db";
import type { FastifyBaseLogger } from "fastify";
import type { AppConfig } from "../config.js";
import { EmailService } from "../security/email.js";
import { AccessService } from "./access.js";
import { ActivityService } from "./activity.js";
import { ApiKeyService } from "./api-keys.js";
import { AuthService } from "./auth.js";
import { ContextService } from "./context.js";
import { DemoService } from "./demo.js";
import { EmbeddingProcessor } from "./embeddings.js";
import { ImportExportService } from "./import-export.js";
import { MemoryService } from "./memories.js";
import { ProjectService } from "./projects.js";
import { ProviderService } from "./providers.js";
import { SearchService } from "./search.js";
import { SystemService } from "./system.js";
import { WorkspaceService } from "./workspaces.js";

export interface AppServices {
  email: EmailService;
  activity: ActivityService;
  access: AccessService;
  auth: AuthService;
  workspaces: WorkspaceService;
  projects: ProjectService;
  memories: MemoryService;
  search: SearchService;
  context: ContextService;
  providers: ProviderService;
  apiKeys: ApiKeyService;
  importExport: ImportExportService;
  demo: DemoService;
  system: SystemService;
  embeddings: EmbeddingProcessor;
}

export interface ServiceContainerInput {
  db: SqlDatabase;
  repos: Repositories;
  config: AppConfig;
  logger: FastifyBaseLogger;
}

export function createServices(input: ServiceContainerInput): AppServices {
  const { db, repos, config, logger } = input;
  const email = new EmailService(config);
  const activity = new ActivityService(repos, logger);
  const access = new AccessService(db, repos);
  const auth = new AuthService(db, repos, config, email, activity);
  const workspaces = new WorkspaceService(repos, config, email, access, activity);
  const projects = new ProjectService(repos, access, activity);
  const providers = new ProviderService(repos, config, access, activity);
  const memories = new MemoryService(db, repos, access, activity);
  const search = new SearchService(repos, access, providers, activity);
  const context = new ContextService(repos, access, activity, search);
  const apiKeys = new ApiKeyService(repos, config, access, activity);
  const importExport = new ImportExportService(repos, config, access, activity, memories);
  const demo = new DemoService(repos, config, access, activity, memories);
  const system = new SystemService(db, repos, config, access);
  const embeddings = new EmbeddingProcessor(repos, providers, logger);
  return {
    email,
    activity,
    access,
    auth,
    workspaces,
    projects,
    memories,
    search,
    context,
    providers,
    apiKeys,
    importExport,
    demo,
    system,
    embeddings,
  };
}

export * from "./types.js";
export * from "./auth.js";
export * from "./access.js";
export * from "./activity.js";
export * from "./workspaces.js";
export * from "./projects.js";
export * from "./memories.js";
export * from "./search.js";
export * from "./context.js";
export * from "./providers.js";
export * from "./api-keys.js";
export * from "./import-export.js";
export * from "./demo.js";
export * from "./system.js";
export * from "./embeddings.js";
