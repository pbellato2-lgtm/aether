import type { ProviderCapability, ProviderInfo, ProviderKind } from "@aether/core";
import type { SqlDatabase } from "../database.js";
import { mapProvider, type ProviderRow } from "../rows.js";

export interface ProviderStored extends ProviderInfo {
  apiKeyEncrypted: string | null;
  apiKeyHint: string | null;
  enabled: boolean;
  createdBy: string | null;
}

export interface ProviderUpsert {
  id: string;
  workspaceId: string;
  name: string;
  kind: ProviderKind;
  baseUrl: string;
  apiKeyEncrypted: string | null;
  apiKeyHint: string | null;
  chatModel: string | null;
  embeddingModel: string | null;
  embeddingDimensions: number | null;
  capabilities: ProviderCapability[];
  enabled: boolean;
  createdBy: string;
}

function stored(row: ProviderRow): ProviderStored {
  return {
    ...mapProvider(row),
    apiKeyEncrypted: row.api_key_encrypted,
    apiKeyHint: row.api_key_hint,
    enabled: row.enabled,
    createdBy: null,
  };
}

export class ProvidersRepository {
  constructor(private readonly db: SqlDatabase) {}

  async create(data: ProviderUpsert): Promise<ProviderStored> {
    const result = await this.db.query<ProviderRow>(
      `INSERT INTO providers
        (id, workspace_id, name, kind, base_url, api_key_encrypted, api_key_hint,
         chat_model, embedding_model, embedding_dimensions, capabilities, enabled, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::text[],$12,$13)
       RETURNING *`,
      [
        data.id,
        data.workspaceId,
        data.name,
        data.kind,
        data.baseUrl,
        data.apiKeyEncrypted,
        data.apiKeyHint,
        data.chatModel,
        data.embeddingModel,
        data.embeddingDimensions,
        `{${data.capabilities.map((capability) => `"${capability}"`).join(",")}}`,
        data.enabled,
        data.createdBy,
      ],
    );
    const row = result.rows[0];
    if (!row) throw new Error("Falha ao criar provedor.");
    return stored(row);
  }

  async list(workspaceId: string): Promise<ProviderStored[]> {
    const result = await this.db.query<ProviderRow>(
      "SELECT * FROM providers WHERE workspace_id = $1 ORDER BY created_at ASC",
      [workspaceId],
    );
    return result.rows.map(stored);
  }

  async findById(providerId: string, workspaceId: string): Promise<ProviderStored | null> {
    const result = await this.db.query<ProviderRow>(
      "SELECT * FROM providers WHERE id = $1 AND workspace_id = $2",
      [providerId, workspaceId],
    );
    return result.rows[0] ? stored(result.rows[0]) : null;
  }

  async update(
    providerId: string,
    data: {
      name: string;
      kind: ProviderKind;
      baseUrl: string;
      apiKeyEncrypted: string | null;
      apiKeyHint: string | null;
      chatModel: string | null;
      embeddingModel: string | null;
      embeddingDimensions: number | null;
      capabilities: ProviderCapability[];
      enabled: boolean;
    },
  ): Promise<ProviderStored | null> {
    const result = await this.db.query<ProviderRow>(
      `UPDATE providers SET
        name = $2, kind = $3, base_url = $4, api_key_encrypted = $5, api_key_hint = $6,
        chat_model = $7, embedding_model = $8, embedding_dimensions = $9,
        capabilities = $10::text[], enabled = $11, status = 'unverified', status_message = NULL,
        updated_at = NOW()
       WHERE id = $1
       RETURNING *`,
      [
        providerId,
        data.name,
        data.kind,
        data.baseUrl,
        data.apiKeyEncrypted,
        data.apiKeyHint,
        data.chatModel,
        data.embeddingModel,
        data.embeddingDimensions,
        `{${data.capabilities.map((capability) => `"${capability}"`).join(",")}}`,
        data.enabled,
      ],
    );
    return result.rows[0] ? stored(result.rows[0]) : null;
  }

  async delete(providerId: string, workspaceId: string): Promise<boolean> {
    const result = await this.db.query(
      "DELETE FROM providers WHERE id = $1 AND workspace_id = $2",
      [providerId, workspaceId],
    );
    return result.rowCount > 0;
  }

  async setDefault(
    providerId: string,
    workspaceId: string,
    capability: ProviderCapability,
  ): Promise<void> {
    await this.db.transaction(async (tx) => {
      if (capability === "chat") {
        await tx.query(
          "UPDATE providers SET is_default_chat = FALSE WHERE workspace_id = $1 AND is_default_chat = TRUE",
          [workspaceId],
        );
        await tx.query(
          "UPDATE providers SET is_default_chat = TRUE, updated_at = NOW() WHERE id = $1 AND workspace_id = $2 AND enabled = TRUE",
          [providerId, workspaceId],
        );
      } else {
        await tx.query(
          "UPDATE providers SET is_default_embeddings = FALSE WHERE workspace_id = $1 AND is_default_embeddings = TRUE",
          [workspaceId],
        );
        await tx.query(
          "UPDATE providers SET is_default_embeddings = TRUE, updated_at = NOW() WHERE id = $1 AND workspace_id = $2 AND enabled = TRUE",
          [providerId, workspaceId],
        );
      }
    });
  }

  async clearDefaults(workspaceId: string): Promise<void> {
    await this.db.query(
      "UPDATE providers SET is_default_chat = FALSE, is_default_embeddings = FALSE WHERE workspace_id = $1",
      [workspaceId],
    );
  }

  async getDefault(
    workspaceId: string,
    capability: ProviderCapability,
  ): Promise<ProviderStored | null> {
    const column = capability === "chat" ? "is_default_chat" : "is_default_embeddings";
    const result = await this.db.query<ProviderRow>(
      `SELECT * FROM providers WHERE workspace_id = $1 AND ${column} = TRUE AND enabled = TRUE LIMIT 1`,
      [workspaceId],
    );
    return result.rows[0] ? stored(result.rows[0]) : null;
  }

  async updateStatus(
    providerId: string,
    workspaceId: string,
    status: "unverified" | "ok" | "error" | "disabled",
    message: string | null,
  ): Promise<void> {
    await this.db.query(
      `UPDATE providers SET status = $3, status_message = $4, last_checked_at = NOW(), updated_at = NOW()
       WHERE id = $1 AND workspace_id = $2`,
      [providerId, workspaceId, status, message],
    );
  }

  async count(workspaceId: string): Promise<number> {
    const result = await this.db.query<{ count: string }>(
      "SELECT COUNT(*)::text AS count FROM providers WHERE workspace_id = $1",
      [workspaceId],
    );
    return Number(result.rows[0]?.count ?? 0);
  }
}
