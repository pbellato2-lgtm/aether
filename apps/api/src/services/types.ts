import type { ApiScope, WorkspaceRole } from "@aether/core";
import type { UserRecord } from "@aether/db";
import type { FastifyBaseLogger } from "fastify";
import type { AppConfig } from "../config.js";

export interface Principal {
  authType: "session" | "api_key";
  user: UserRecord;
  scopes: ApiScope[];
  sessionId: string | null;
  apiKeyId: string | null;
  keyWorkspaceId: string | null;
  csrfHash: string | null;
  csrfToken: string | null;
  ip: string | null;
  userAgent: string | null;
}

export interface ServiceDependencies {
  config: AppConfig;
  logger: FastifyBaseLogger;
}

export interface ActivityActor {
  principal: Principal;
  workspaceId: string;
}

export type ServiceResult<T> = { data: T };
