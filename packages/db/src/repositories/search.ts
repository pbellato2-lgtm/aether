import type { SqlDatabase } from "../database.js";
import { toPgTextArray } from "../database.js";
import { accessibleMemorySql } from "../sql.js";
import type { MemoryFilterSql } from "./memories.js";

export interface TextCandidate {
  memoryId: string;
  rank: number;
  similarity: number;
  wordSimilarity: number;
  titleMatch: boolean;
  contentMatch: boolean;
  tagMatch: boolean;
}

export class SearchRepository {
  constructor(private readonly db: SqlDatabase) {}

  async textCandidates(
    workspaceId: string,
    userId: string,
    query: string,
    limit: number,
    filters: MemoryFilterSql = {},
  ): Promise<TextCandidate[]> {
    const values: Array<string | number | boolean | null> = [workspaceId, userId, query];
    const conditions = [
      "m.workspace_id = $1",
      accessibleMemorySql("m", "$2"),
      "m.deleted_at IS NULL",
    ];
    if (!filters.includeArchived) {
      conditions.push(
        filters.includeNeedsReview
          ? "m.status IN ('active', 'needs_review')"
          : "m.status = 'active'",
      );
    }
    if (filters.projectId) {
      values.push(filters.projectId);
      conditions.push(`m.project_id = $${values.length}`);
    }
    if (filters.category) {
      values.push(filters.category);
      conditions.push(`m.category = $${values.length}`);
    }
    if (filters.visibility) {
      values.push(filters.visibility);
      conditions.push(`m.visibility = $${values.length}`);
    }
    if (filters.minImportance) {
      values.push(filters.minImportance);
      conditions.push(`m.importance >= $${values.length}`);
    }
    if (filters.tags && filters.tags.length > 0) {
      values.push(toPgTextArray(filters.tags));
      conditions.push(`m.tags && $${values.length}::text[]`);
    }
    if (filters.from) {
      values.push(filters.from);
      conditions.push(`m.updated_at >= $${values.length}`);
    }
    if (filters.to) {
      values.push(filters.to);
      conditions.push(`m.updated_at <= $${values.length}`);
    }
    values.push(limit);
    const limitParam = `$${values.length}`;
    const result = await this.db.query<{
      id: string;
      rank: number;
      similarity: number;
      word_similarity: number;
      title_match: boolean;
      content_match: boolean;
      tag_match: boolean;
    }>(
      `WITH candidates AS (
         SELECT m.id, m.title, m.content, m.tags
         FROM memories m
         WHERE ${conditions.join(" AND ")}
       )
       SELECT c.id,
         ts_rank(aether_search_vector(c.title, c.content, c.tags), websearch_to_tsquery('simple', $3)) AS rank,
         similarity($3, c.title || ' ' || c.content) AS similarity,
         word_similarity($3, c.title || ' ' || c.content) AS word_similarity,
         POSITION(LOWER($3) IN LOWER(c.title)) > 0 AS title_match,
         POSITION(LOWER($3) IN LOWER(c.content)) > 0 AS content_match,
         EXISTS (SELECT 1 FROM unnest(c.tags) tag WHERE tag = LOWER($3)) AS tag_match
       FROM candidates c
       WHERE aether_search_vector(c.title, c.content, c.tags) @@ websearch_to_tsquery('simple', $3)
          OR similarity($3, c.title || ' ' || c.content) > 0.08
          OR word_similarity($3, c.title || ' ' || c.content) > 0.22
          OR POSITION(LOWER($3) IN LOWER(c.title)) > 0
          OR POSITION(LOWER($3) IN LOWER(c.content)) > 0
          OR EXISTS (SELECT 1 FROM unnest(c.tags) tag WHERE tag = LOWER($3))
       ORDER BY rank DESC, word_similarity DESC, similarity DESC
       LIMIT ${limitParam}`,
      values,
    );
    return result.rows.map((row) => ({
      memoryId: row.id,
      rank: Number(row.rank ?? 0),
      similarity: Number(row.similarity ?? 0),
      wordSimilarity: Number(row.word_similarity ?? 0),
      titleMatch: Boolean(row.title_match),
      contentMatch: Boolean(row.content_match),
      tagMatch: Boolean(row.tag_match),
    }));
  }
}
