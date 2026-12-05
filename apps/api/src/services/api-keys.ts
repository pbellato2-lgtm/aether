import { randomUUID } from "node:crypto";
import { API_SCOPES, AetherError, type ApiKeyInfo, type ApiScope } from "@aether/core";
import type { Repositories } from "@aether/db";
import type { AppConfig } from "../config.js";
import { generateApiKey } from "../security/crypto.js";
import { AccessService } from "./access.js";
import { ActivityService } from "./activity.js";
import type { Principal } from "./types.js";

export interface CreatedApiKey {
  key: ApiKeyInfo;
  secret: string;
}

const KEY_PREFIX = "aether";
const LOCAL_MCP_KEY_NAME = "MCP local";

function formatKey(): { secret: string; prefix: string; hash: string } {
  const generated = generateApiKey();
  return { secret: generated.token, prefix: generated.prefix, hash: generated.hash };
}

export class ApiKeyService {
  constructor(
    private readonly repos: Repositories,
    private readonly config: AppConfig,
    private readonly access: AccessService,
    private readonly activity: ActivityService,
  ) {}

  async list(principal: Principal, workspaceId: string): Promise<ApiKeyInfo[]> {
    await this.access.requireMembership(principal, workspaceId);
    return this.repos.apiKeys.list(workspaceId, principal.user.id);
  }

  async create(
    principal: Principal,
    workspaceId: string,
    input: { name: string; scopes: ApiScope[]; expiresAt?: string | null },
  ): Promise<CreatedApiKey> {
    await this.access.requireMembership(principal, workspaceId);
    if (principal.authType === "api_key") {
      throw AetherError.forbidden("Crie chaves de API a partir de uma sessão, não de outra chave.");
    }
    if (input.expiresAt && new Date(input.expiresAt).getTime() <= Date.now()) {
      throw AetherError.badRequest("A data de expiração deve estar no futuro.");
    }
    const uniqueScopes = [...new Set(input.scopes)];
    if (uniqueScopes.length === 0) {
      throw AetherError.badRequest("Selecione ao menos um escopo.");
    }
    const { secret, prefix, hash } = formatKey();
    const id = randomUUID();
    await this.repos.apiKeys.create({
      id,
      workspaceId,
      userId: principal.user.id,
      name: input.name,
      prefix,
      keyHash: hash,
      scopes: uniqueScopes,
      expiresAt: input.expiresAt ?? null,
    });
    const keys = await this.repos.apiKeys.list(workspaceId, principal.user.id);
    const key = keys.find((item) => item.id === id);
    if (!key) throw new Error("Falha ao recuperar a chave criada.");
    await this.activity.log({
      workspaceId,
      userId: principal.user.id,
      actorType: "user",
      action: "api_key.created",
      resourceType: "api_key",
      resourceId: id,
      metadata: { scopes: uniqueScopes, name: input.name },
    });
    return { key, secret };
  }

  /**
   * Gera a chave de instância usada por clientes MCP no modo local. A chave
   * anterior é revogada para manter apenas um segredo ativo por instância.
   */
  async createLocalInstanceKey(
    principal: Principal,
    workspaceId: string,
  ): Promise<CreatedApiKey> {
    if (principal.authType !== "session") {
      throw AetherError.forbidden("Gere a chave MCP local a partir de uma sessão de navegador.");
    }
    const existing = await this.repos.apiKeys.list(workspaceId, principal.user.id);
    for (const key of existing) {
      if (key.name === LOCAL_MCP_KEY_NAME && !key.revokedAt) {
        await this.revoke(principal, workspaceId, key.id);
      }
    }
    return this.create(principal, workspaceId, {
      name: LOCAL_MCP_KEY_NAME,
      scopes: [...API_SCOPES],
    });
  }

  async revoke(principal: Principal, workspaceId: string, keyId: string): Promise<void> {
    await this.access.requireMembership(principal, workspaceId);
    const keys = await this.repos.apiKeys.list(workspaceId, principal.user.id);
    const key = keys.find((item) => item.id === keyId);
    if (key) {
      const revoked = await this.repos.apiKeys.revoke(keyId, workspaceId, principal.user.id);
      if (!revoked) throw AetherError.notFound("Chave de API");
    } else {
      const workspaceRole = await this.access.requireMembership(principal, workspaceId);
      if (!["owner", "admin"].includes(workspaceRole)) {
        throw AetherError.notFound("Chave de API");
      }
      const revoked = await this.repos.apiKeys.revokeAsAdmin(keyId, workspaceId);
      if (!revoked) throw AetherError.notFound("Chave de API");
    }
    await this.activity.log({
      workspaceId,
      userId: principal.user.id,
      actorType: principal.authType === "api_key" ? "agent" : "user",
      action: "api_key.revoked",
      resourceType: "api_key",
      resourceId: keyId,
    });
  }

  scopeWarnings(scopes: ApiScope[]): string[] {
    const warnings: string[] = [];
    if (scopes.includes("memory:delete")) {
      warnings.push("memory:delete permite mover memórias para a lixeira e restaurá-las.");
    }
    if (scopes.includes("memory:write") && scopes.includes("memory:read")) {
      warnings.push("Esta chave pode ler e gravar memórias visíveis ao usuário proprietário.");
    }
    return warnings;
  }

  get keyPrefix(): string {
    return `${KEY_PREFIX}_`;
  }
}
