/**
 * SQL predicates that enforce workspace, project and memory visibility before
 * any ranking or pagination happens. These are deliberately centralized so a
 * single mistake cannot silently widen access.
 */

export function accessibleMemorySql(alias: string, userParam: string): string {
  const a = alias;
  const u = userParam;
  return `
    EXISTS (
      SELECT 1 FROM workspace_members wm_access
      WHERE wm_access.workspace_id = ${a}.workspace_id AND wm_access.user_id = ${u}
    )
    AND (
      ${a}.owner_id = ${u}
      OR ${a}.visibility = 'workspace'
      OR (
        ${a}.visibility = 'project'
        AND (
          EXISTS (
            SELECT 1 FROM projects p_access
            WHERE p_access.id = ${a}.project_id AND p_access.visibility = 'workspace'
          )
          OR EXISTS (
            SELECT 1 FROM project_members pm_access
            WHERE pm_access.project_id = ${a}.project_id AND pm_access.user_id = ${u}
          )
          OR EXISTS (
            SELECT 1 FROM workspace_members wma_access
            WHERE wma_access.workspace_id = ${a}.workspace_id
              AND wma_access.user_id = ${u}
              AND wma_access.role IN ('owner', 'admin')
          )
        )
      )
    )
  `;
}

export function accessibleProjectSql(alias: string, userParam: string): string {
  const p = alias;
  const u = userParam;
  return `
    EXISTS (
      SELECT 1 FROM workspace_members wm_project
      WHERE wm_project.workspace_id = ${p}.workspace_id AND wm_project.user_id = ${u}
    )
    AND (
      ${p}.visibility = 'workspace'
      OR ${p}.created_by = ${u}
      OR EXISTS (
        SELECT 1 FROM project_members pm_project
        WHERE pm_project.project_id = ${p}.id AND pm_project.user_id = ${u}
      )
      OR EXISTS (
        SELECT 1 FROM workspace_members wma_project
        WHERE wma_project.workspace_id = ${p}.workspace_id
          AND wma_project.user_id = ${u}
          AND wma_project.role IN ('owner', 'admin')
      )
    )
  `;
}
