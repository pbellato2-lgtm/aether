import type { ApiScope, ProjectRole, WorkspaceRole } from "./types.js";

export const SCOPE_DESCRIPTIONS: Record<ApiScope, string> = {
  "memory:read": "Ler e pesquisar memórias",
  "memory:write": "Criar e atualizar memórias",
  "memory:delete": "Mover memórias para a lixeira e restaurar",
  "projects:read": "Ler projetos e contexto consolidado",
  "projects:write": "Criar e alterar projetos",
};

export function hasScope(scopes: readonly ApiScope[], required: ApiScope): boolean {
  return scopes.includes(required);
}

export function hasEveryScope(scopes: readonly ApiScope[], required: readonly ApiScope[]): boolean {
  return required.every((scope) => scopes.includes(scope));
}

const workspaceRank: Record<WorkspaceRole, number> = { member: 0, admin: 1, owner: 2 };
const projectRank: Record<ProjectRole, number> = { member: 0, admin: 1, owner: 2 };

export function workspaceRoleAtLeast(role: WorkspaceRole, minimum: WorkspaceRole): boolean {
  return workspaceRank[role] >= workspaceRank[minimum];
}

export function projectRoleAtLeast(role: ProjectRole, minimum: ProjectRole): boolean {
  return projectRank[role] >= projectRank[minimum];
}

export function isWorkspaceAdmin(role: WorkspaceRole): boolean {
  return workspaceRoleAtLeast(role, "admin");
}
