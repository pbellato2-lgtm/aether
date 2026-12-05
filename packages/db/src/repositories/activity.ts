import type { ActivityEvent } from "@aether/core";
import type { SqlDatabase } from "../database.js";
import { mapActivity, type ActivityRow } from "../rows.js";

export interface ActivityInput {
  id: string;
  workspaceId: string;
  userId: string | null;
  actorType: "user" | "agent" | "system";
  action: string;
  resourceType: string;
  resourceId: string | null;
  result: "success" | "failure" | "partial";
  metadata: Record<string, unknown>;
}

export class ActivityRepository {
  constructor(private readonly db: SqlDatabase) {}

  async record(data: ActivityInput): Promise<void> {
    await this.db.query(
      `INSERT INTO activity
        (id, workspace_id, user_id, actor_type, action, resource_type, resource_id, result, metadata)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb)`,
      [
        data.id,
        data.workspaceId,
        data.userId,
        data.actorType,
        data.action,
        data.resourceType,
        data.resourceId,
        data.result,
        JSON.stringify(data.metadata),
      ],
    );
  }

  async list(
    workspaceId: string,
    filters: { action?: string; resourceType?: string; result?: string },
    page: number,
    pageSize: number,
  ): Promise<{ items: ActivityEvent[]; total: number }> {
    const values: Array<string | number> = [workspaceId];
    const conditions = ["a.workspace_id = $1"];
    if (filters.action) {
      values.push(filters.action);
      conditions.push(`a.action = $${values.length}`);
    }
    if (filters.resourceType) {
      values.push(filters.resourceType);
      conditions.push(`a.resource_type = $${values.length}`);
    }
    if (filters.result) {
      values.push(filters.result);
      conditions.push(`a.result = $${values.length}`);
    }
    const countResult = await this.db.query<{ count: string }>(
      `SELECT COUNT(*)::text AS count FROM activity a WHERE ${conditions.join(" AND ")}`,
      values,
    );
    values.push(pageSize, (page - 1) * pageSize);
    const result = await this.db.query<ActivityRow>(
      `SELECT a.*, u.name AS user_name
       FROM activity a LEFT JOIN users u ON u.id = a.user_id
       WHERE ${conditions.join(" AND ")}
       ORDER BY a.created_at DESC
       LIMIT $${values.length - 1} OFFSET $${values.length}`,
      values,
    );
    return {
      items: result.rows.map(mapActivity),
      total: Number(countResult.rows[0]?.count ?? 0),
    };
  }

  async recent(workspaceId: string, limit = 8): Promise<ActivityEvent[]> {
    const result = await this.db.query<ActivityRow>(
      `SELECT a.*, u.name AS user_name
       FROM activity a LEFT JOIN users u ON u.id = a.user_id
       WHERE a.workspace_id = $1
       ORDER BY a.created_at DESC LIMIT $2`,
      [workspaceId, limit],
    );
    return result.rows.map(mapActivity);
  }

  async byDay(workspaceId: string): Promise<Array<{ date: string; count: number }>> {
    const result = await this.db.query<{ date: string; count: string }>(
      `SELECT TO_CHAR(created_at::date, 'YYYY-MM-DD') AS date, COUNT(*)::text AS count
       FROM activity
       WHERE workspace_id = $1 AND created_at >= NOW() - INTERVAL '14 days'
       GROUP BY created_at::date
       ORDER BY created_at::date ASC`,
      [workspaceId],
    );
    return result.rows.map((row) => ({ date: row.date, count: Number(row.count) }));
  }

  async countAll(): Promise<number> {
    const result = await this.db.query<{ count: string }>(
      "SELECT COUNT(*)::text AS count FROM activity",
    );
    return Number(result.rows[0]?.count ?? 0);
  }

  async countByActionPrefix(workspaceId: string, prefix: string): Promise<number> {
    const result = await this.db.query<{ count: string }>(
      "SELECT COUNT(*)::text AS count FROM activity WHERE workspace_id = $1 AND action LIKE $2",
      [workspaceId, `${prefix}%`],
    );
    return Number(result.rows[0]?.count ?? 0);
  }

  async purgeOlderThan(days: number): Promise<number> {
    const result = await this.db.query(
      "DELETE FROM activity WHERE created_at < NOW() - ($1::int * INTERVAL '1 day')",
      [days],
    );
    return result.rowCount;
  }
}
