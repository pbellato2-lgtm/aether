import { randomUUID } from "node:crypto";
import {
  AetherError,
  type ProviderBulkItemResult,
  type ProviderBulkResult,
  type ProviderCapability,
  type ProviderInfo,
  type ProviderKind,
  type ProviderTestResult,
} from "@aether/core";
import type { ProviderStored, Repositories } from "@aether/db";
import {
  assertSafeProviderUrl,
  capabilitiesFor,
  createProviderAdapter,
  defaultBaseUrl,
  isLoopbackProviderUrl,
  ProviderError,
  type ProviderAdapter,
} from "@aether/providers";
import type { AppConfig } from "../config.js";
import { decryptSecret, encryptSecret, hintSecret } from "../security/crypto.js";
import { AccessService } from "./access.js";
import { ActivityService } from "./activity.js";
import type { Principal } from "./types.js";

export interface ProviderInput {
  name: string;
  kind: ProviderKind;
  baseUrl?: string;
  apiKey?: string;
  chatModel?: string;
  embeddingModel?: string;
  embeddingDimensions?: number;
  capabilities: ProviderCapability[];
  enabled: boolean;
}

export interface ResolvedEmbeddingProvider {
  adapter: ProviderAdapter;
  providerId: string;
  providerName: string;
  model: string;
  dimensions: number | null;
}

function providerEndpointKey(kind: ProviderKind, baseUrl: string): string {
  return `${kind}|${baseUrl.replace(/\/+$/, "").toLowerCase()}`;
}

export class ProviderService {
  constructor(
    private readonly repos: Repositories,
    private readonly config: AppConfig,
    private readonly access: AccessService,
    private readonly activity: ActivityService,
  ) {}

  private toPublic(provider: ProviderStored): ProviderInfo {
    const {
      apiKeyEncrypted: _encrypted,
      apiKeyHint: _hint,
      createdBy: _createdBy,
      ...publicFields
    } = provider;
    void _encrypted;
    void _hint;
    void _createdBy;
    return publicFields;
  }

  async list(principal: Principal, workspaceId: string): Promise<ProviderInfo[]> {
    await this.access.requireMembership(principal, workspaceId);
    const providers = await this.repos.providers.list(workspaceId);
    return providers.map((provider) => this.toPublic(provider));
  }

  private validateCapabilities(kind: ProviderKind, capabilities: ProviderCapability[]): void {
    const supported = capabilitiesFor(kind);
    for (const capability of capabilities) {
      if (!supported.includes(capability)) {
        throw AetherError.badRequest(
          `O provedor ${kind} não suporta ${capability} neste adaptador.`,
        );
      }
    }
  }

  private apiKeyRequired(kind: ProviderKind, baseUrl: string): boolean {
    if (kind === "ollama") return false;
    return !(kind === "openai_compatible" && isLoopbackProviderUrl(baseUrl));
  }

  private describeError(error: unknown): string {
    if (error instanceof AetherError || error instanceof ProviderError) return error.message;
    if (error instanceof Error) return error.message;
    return "Falha desconhecida.";
  }

  private baseUrlFor(kind: ProviderKind, baseUrl?: string): string {
    const value = baseUrl?.trim() || defaultBaseUrl(kind);
    if (!value) throw AetherError.badRequest("Informe a URL base do provedor.");
    return value.replace(/\/+$/, "");
  }

  private async validateUrl(kind: ProviderKind, baseUrl: string): Promise<void> {
    try {
      await assertSafeProviderUrl(baseUrl, {
        kind,
        allowPrivateNetwork:
          this.config.allowPrivateProviderUrls || kind === "ollama",
      });
    } catch (error) {
      if (error instanceof ProviderError) throw AetherError.badRequest(error.message);
      throw error;
    }
  }

  private adapterFor(provider: ProviderStored, apiKey: string | null): ProviderAdapter {
    return createProviderAdapter({
      kind: provider.kind,
      baseUrl: provider.baseUrl,
      apiKey,
      chatModel: provider.chatModel,
      embeddingModel: provider.embeddingModel,
      embeddingDimensions: provider.embeddingDimensions,
      allowPrivateNetwork:
        this.config.allowPrivateProviderUrls || provider.kind === "ollama",
    });
  }

  async create(principal: Principal, workspaceId: string, input: ProviderInput): Promise<ProviderInfo> {
    await this.access.requireRole(principal, workspaceId, "admin");
    this.validateCapabilities(input.kind, input.capabilities);
    const baseUrl = this.baseUrlFor(input.kind, input.baseUrl);
    await this.validateUrl(input.kind, baseUrl);
    if (this.apiKeyRequired(input.kind, baseUrl) && input.capabilities.length > 0 && !input.apiKey) {
      throw AetherError.badRequest("Informe a API key do provedor.");
    }
    const provider = await this.repos.providers.create({
      id: randomUUID(),
      workspaceId,
      name: input.name,
      kind: input.kind,
      baseUrl,
      apiKeyEncrypted: input.apiKey ? encryptSecret(input.apiKey, this.config.encryptionKey) : null,
      apiKeyHint: input.apiKey ? hintSecret(input.apiKey) : null,
      chatModel: input.chatModel ?? null,
      embeddingModel: input.embeddingModel ?? null,
      embeddingDimensions: input.embeddingDimensions ?? null,
      capabilities: input.capabilities,
      enabled: input.enabled,
      createdBy: principal.user.id,
    });
    for (const capability of input.capabilities) {
      const existingDefault = await this.repos.providers.getDefault(workspaceId, capability);
      if (!existingDefault) {
        await this.repos.providers.setDefault(provider.id, workspaceId, capability);
      }
    }
    await this.activity.log({
      workspaceId,
      userId: principal.user.id,
      actorType: "user",
      action: "provider.created",
      resourceType: "provider",
      resourceId: provider.id,
      metadata: { kind: provider.kind, capabilities: input.capabilities },
    });
    return this.toPublic(provider);
  }

  async createMany(
    principal: Principal,
    workspaceId: string,
    inputs: ProviderInput[],
  ): Promise<ProviderBulkResult> {
    await this.access.requireRole(principal, workspaceId, "admin");
    const existing = await this.repos.providers.list(workspaceId);
    const endpoints = new Set(
      existing.map((provider) => providerEndpointKey(provider.kind, provider.baseUrl)),
    );
    const results: ProviderBulkItemResult[] = [];

    for (const [index, input] of inputs.entries()) {
      let baseUrl: string;
      try {
        baseUrl = this.baseUrlFor(input.kind, input.baseUrl);
      } catch (error) {
        results.push({
          index,
          name: input.name,
          providerId: null,
          status: "failed",
          message: this.describeError(error),
        });
        continue;
      }

      const endpointKey = providerEndpointKey(input.kind, baseUrl);
      if (endpoints.has(endpointKey)) {
        results.push({
          index,
          name: input.name,
          providerId: null,
          status: "skipped",
          message: "Este endpoint já está conectado neste workspace.",
        });
        continue;
      }

      try {
        const provider = await this.create(principal, workspaceId, { ...input, baseUrl });
        endpoints.add(endpointKey);
        results.push({
          index,
          name: provider.name,
          providerId: provider.id,
          status: "connected",
          message: null,
        });
      } catch (error) {
        results.push({
          index,
          name: input.name,
          providerId: null,
          status: "failed",
          message: this.describeError(error),
        });
      }
    }

    const connected = results.filter((result) => result.status === "connected").length;
    const skipped = results.filter((result) => result.status === "skipped").length;
    const failed = results.filter((result) => result.status === "failed").length;
    await this.activity.log({
      workspaceId,
      userId: principal.user.id,
      actorType: "user",
      action: "providers.bulk_connected",
      resourceType: "provider",
      resourceId: null,
      result:
        failed > 0
          ? connected > 0 || skipped > 0
            ? "partial"
            : "failure"
          : "success",
      metadata: { requested: inputs.length, connected, skipped, failed },
    });

    return { connected, skipped, failed, results };
  }

  async update(
    principal: Principal,
    workspaceId: string,
    providerId: string,
    input: ProviderInput,
  ): Promise<ProviderInfo> {
    await this.access.requireRole(principal, workspaceId, "admin");
    const existing = await this.repos.providers.findById(providerId, workspaceId);
    if (!existing) throw AetherError.notFound("Provedor");
    this.validateCapabilities(input.kind, input.capabilities);
    const baseUrl = this.baseUrlFor(input.kind, input.baseUrl ?? existing.baseUrl);
    await this.validateUrl(input.kind, baseUrl);
    const apiKey =
      input.apiKey === undefined
        ? existing.apiKeyEncrypted
        : input.apiKey === ""
          ? null
          : encryptSecret(input.apiKey, this.config.encryptionKey);
    if (this.apiKeyRequired(input.kind, baseUrl) && input.capabilities.length > 0 && !apiKey) {
      throw AetherError.badRequest("Informe a API key do provedor.");
    }
    const updated = await this.repos.providers.update(providerId, {
      name: input.name,
      kind: input.kind,
      baseUrl,
      apiKeyEncrypted: apiKey,
      apiKeyHint:
        input.apiKey === undefined
          ? existing.apiKeyHint
          : input.apiKey === ""
            ? null
            : hintSecret(input.apiKey),
      chatModel: input.chatModel ?? null,
      embeddingModel: input.embeddingModel ?? null,
      embeddingDimensions: input.embeddingDimensions ?? null,
      capabilities: input.capabilities,
      enabled: input.enabled,
    });
    if (!updated) throw AetherError.notFound("Provedor");
    await this.activity.log({
      workspaceId,
      userId: principal.user.id,
      actorType: "user",
      action: "provider.updated",
      resourceType: "provider",
      resourceId: providerId,
      metadata: { kind: updated.kind, capabilities: input.capabilities },
    });
    return this.toPublic(updated);
  }

  async delete(principal: Principal, workspaceId: string, providerId: string): Promise<void> {
    await this.access.requireRole(principal, workspaceId, "admin");
    const deleted = await this.repos.providers.delete(providerId, workspaceId);
    if (!deleted) throw AetherError.notFound("Provedor");
    await this.activity.log({
      workspaceId,
      userId: principal.user.id,
      actorType: "user",
      action: "provider.deleted",
      resourceType: "provider",
      resourceId: providerId,
    });
  }

  async setDefault(
    principal: Principal,
    workspaceId: string,
    providerId: string,
    capability: ProviderCapability,
  ): Promise<void> {
    await this.access.requireRole(principal, workspaceId, "admin");
    const provider = await this.repos.providers.findById(providerId, workspaceId);
    if (!provider) throw AetherError.notFound("Provedor");
    if (!provider.enabled) throw AetherError.conflict("Ative o provedor antes de defini-lo como padrão.");
    if (!provider.capabilities.includes(capability)) {
      throw AetherError.badRequest("O provedor não oferece esta capacidade.");
    }
    await this.repos.providers.setDefault(providerId, workspaceId, capability);
    await this.activity.log({
      workspaceId,
      userId: principal.user.id,
      actorType: "user",
      action: "provider.default_changed",
      resourceType: "provider",
      resourceId: providerId,
      metadata: { capability },
    });
  }

  private async buildDraftAdapter(
    principal: Principal,
    workspaceId: string,
    input: {
      kind: ProviderKind;
      baseUrl?: string;
      apiKey?: string;
      chatModel?: string;
      embeddingModel?: string;
      existingProviderId?: string;
      embeddingDimensions?: number;
    },
  ): Promise<ProviderAdapter> {
    await this.access.requireRole(principal, workspaceId, "admin");
    let existing: ProviderStored | null = null;
    if (input.existingProviderId) {
      existing = await this.repos.providers.findById(input.existingProviderId, workspaceId);
      if (!existing) throw AetherError.notFound("Provedor");
    }
    const baseUrl = this.baseUrlFor(input.kind, input.baseUrl ?? existing?.baseUrl);
    await this.validateUrl(input.kind, baseUrl);
    const encrypted = input.apiKey
      ? encryptSecret(input.apiKey, this.config.encryptionKey)
      : (existing?.apiKeyEncrypted ?? null);
    const apiKey = encrypted ? decryptSecret(encrypted, this.config.encryptionKey) : null;
    if (this.apiKeyRequired(input.kind, baseUrl) && !apiKey) {
      throw AetherError.badRequest("Informe a API key para testar este provedor.");
    }
    return createProviderAdapter({
      kind: input.kind,
      baseUrl,
      apiKey,
      chatModel: input.chatModel ?? existing?.chatModel ?? null,
      embeddingModel: input.embeddingModel ?? existing?.embeddingModel ?? null,
      embeddingDimensions:
        input.embeddingDimensions ?? existing?.embeddingDimensions ?? null,
      allowPrivateNetwork: this.config.allowPrivateProviderUrls || input.kind === "ollama",
    });
  }

  async test(
    principal: Principal,
    workspaceId: string,
    input: {
      kind: ProviderKind;
      baseUrl?: string;
      apiKey?: string;
      chatModel?: string;
      embeddingModel?: string;
      capability: ProviderCapability;
      existingProviderId?: string;
    },
  ): Promise<ProviderTestResult> {
    this.validateCapabilities(input.kind, [input.capability]);
    let adapter: ProviderAdapter;
    try {
      adapter = await this.buildDraftAdapter(principal, workspaceId, input);
    } catch (error) {
      if (error instanceof AetherError) throw error;
      return {
        ok: false,
        capability: input.capability,
        message: error instanceof Error ? error.message : "Falha ao preparar o provedor.",
        latencyMs: 0,
      };
    }
    const started = Date.now();
    try {
      const result = await adapter.test(input.capability);
      if (input.existingProviderId) {
        await this.repos.providers.updateStatus(
          input.existingProviderId,
          workspaceId,
          "ok",
          result.message,
        );
      }
      await this.activity.log({
        workspaceId,
        userId: principal.user.id,
        actorType: "user",
        action: "provider.test",
        resourceType: "provider",
        resourceId: input.existingProviderId ?? null,
        result: "success",
        metadata: { capability: input.capability, kind: input.kind },
      });
      return result;
    } catch (error) {
      const message =
        error instanceof ProviderError || error instanceof Error
          ? error.message
          : "Falha desconhecida ao testar o provedor.";
      if (input.existingProviderId) {
        await this.repos.providers.updateStatus(
          input.existingProviderId,
          workspaceId,
          "error",
          message.slice(0, 500),
        );
      }
      await this.activity.log({
        workspaceId,
        userId: principal.user.id,
        actorType: "user",
        action: "provider.test",
        resourceType: "provider",
        resourceId: input.existingProviderId ?? null,
        result: "failure",
        metadata: { capability: input.capability, kind: input.kind },
      });
      return {
        ok: false,
        capability: input.capability,
        message,
        latencyMs: Date.now() - started,
      };
    }
  }

  async resolveEmbeddingProvider(workspaceId: string): Promise<ResolvedEmbeddingProvider> {
    const provider = await this.repos.providers.getDefault(workspaceId, "embeddings");
    if (!provider || !provider.embeddingModel || !provider.enabled) {
      throw new AetherError(
        "EMBEDDING_UNAVAILABLE",
        "Nenhum provedor de embeddings está configurado como padrão.",
        503,
      );
    }
    if (!provider.capabilities.includes("embeddings")) {
      throw new AetherError("EMBEDDING_UNAVAILABLE", "O provedor padrão não gera embeddings.", 503);
    }
    const apiKey = provider.apiKeyEncrypted
      ? decryptSecret(provider.apiKeyEncrypted, this.config.encryptionKey)
      : null;
    const adapter = this.adapterFor(provider, apiKey);
    return {
      adapter,
      providerId: provider.id,
      providerName: provider.name,
      model: provider.embeddingModel,
      dimensions: provider.embeddingDimensions,
    };
  }

  async resolveChatProvider(workspaceId: string): Promise<{
    adapter: ProviderAdapter;
    providerId: string;
    providerName: string;
    model: string;
  }> {
    const provider = await this.repos.providers.getDefault(workspaceId, "chat");
    if (!provider || !provider.chatModel || !provider.enabled) {
      throw new AetherError("PROVIDER_UNAVAILABLE", "Nenhum provedor de chat padrão configurado.", 503);
    }
    const apiKey = provider.apiKeyEncrypted
      ? decryptSecret(provider.apiKeyEncrypted, this.config.encryptionKey)
      : null;
    return {
      adapter: this.adapterFor(provider, apiKey),
      providerId: provider.id,
      providerName: provider.name,
      model: provider.chatModel,
    };
  }

  async requestReindex(principal: Principal, workspaceId: string): Promise<number> {
    await this.access.requireRole(principal, workspaceId, "admin");
    const count = await this.repos.memories.enqueueAllEmbeddings(workspaceId);
    await this.activity.log({
      workspaceId,
      userId: principal.user.id,
      actorType: "user",
      action: "embeddings.reindex_requested",
      resourceType: "embedding",
      resourceId: null,
      metadata: { count },
    });
    return count;
  }
}
