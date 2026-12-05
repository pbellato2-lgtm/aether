import type { SqlDatabase } from "../database.js";
import { ActivityRepository } from "./activity.js";
import { ApiKeysRepository } from "./api-keys.js";
import { AuthTokensRepository } from "./auth-tokens.js";
import { ExportsRepository, ImportsRepository } from "./imports.js";
import { MemoriesRepository } from "./memories.js";
import { ProjectsRepository } from "./projects.js";
import { ProvidersRepository } from "./providers.js";
import { SearchRepository } from "./search.js";
import { SessionsRepository } from "./sessions.js";
import { SnapshotsRepository } from "./snapshots.js";
import { UsersRepository } from "./users.js";
import { WorkspacesRepository } from "./workspaces.js";

export interface Repositories {
  users: UsersRepository;
  sessions: SessionsRepository;
  workspaces: WorkspacesRepository;
  projects: ProjectsRepository;
  memories: MemoriesRepository;
  search: SearchRepository;
  providers: ProvidersRepository;
  apiKeys: ApiKeysRepository;
  authTokens: AuthTokensRepository;
  activity: ActivityRepository;
  snapshots: SnapshotsRepository;
  imports: ImportsRepository;
  exports: ExportsRepository;
}

export function createRepositories(db: SqlDatabase): Repositories {
  return {
    users: new UsersRepository(db),
    sessions: new SessionsRepository(db),
    workspaces: new WorkspacesRepository(db),
    projects: new ProjectsRepository(db),
    memories: new MemoriesRepository(db),
    search: new SearchRepository(db),
    providers: new ProvidersRepository(db),
    apiKeys: new ApiKeysRepository(db),
    authTokens: new AuthTokensRepository(db),
    activity: new ActivityRepository(db),
    snapshots: new SnapshotsRepository(db),
    imports: new ImportsRepository(db),
    exports: new ExportsRepository(db),
  };
}

export * from "./users.js";
export * from "./sessions.js";
export * from "./workspaces.js";
export * from "./projects.js";
export * from "./memories.js";
export * from "./search.js";
export * from "./providers.js";
export * from "./api-keys.js";
export * from "./auth-tokens.js";
export * from "./activity.js";
export * from "./snapshots.js";
export * from "./imports.js";
