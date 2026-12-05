import { AetherError, type ProjectRole, type Workspace, type WorkspaceRole } from "@aether/core";
import type { ProjectAccess, Repositories, SqlDatabase } from "@aether/db";
import type { Principal } from "./types.js";

export class AccessService {
  constructor(private readonly db: SqlDatabase, private readonly repos: Repositories) {}

  async resolveWorkspace(principal: Principal, requestedId?: string | null): Promise<Workspace> {
    if (principal.authType === "api_key") {
      const workspace = await this.repos.workspaces.findForUser(
        principal.keyWorkspaceId ?? "",
        principal.user.id,
      );
      if (!workspace) throw AetherError.forbidden("A chave de API não está mais autorizada.");
      if (requestedId && requestedId !== workspace.id) {
        throw AetherError.forbidden("A chave de API pertence a outro workspace.");
      }
      return workspace;
    }
    if (requestedId) {
      const workspace = await this.repos.workspaces.findForUser(requestedId, principal.user.id);
      if (!workspace) throw AetherError.notFound("Workspace");
      return workspace;
    }
    const workspaces = await this.repos.workspaces.listForUser(principal.user.id);
    const workspace = workspaces.find((item) => !item.isDemo) ?? workspaces[0];
    if (!workspace) throw AetherError.forbidden("Nenhum workspace disponível para este usuário.");
    return workspace;
  }

  private assertKeyWorkspace(principal: Principal, workspaceId: string): void {
    if (principal.authType === "api_key" && principal.keyWorkspaceId !== workspaceId) {
      throw AetherError.notFound("Workspace");
    }
  }

  async requireRole(
    principal: Principal,
    workspaceId: string,
    minimum: WorkspaceRole,
  ): Promise<WorkspaceRole> {
    this.assertKeyWorkspace(principal, workspaceId);
    const role = await this.repos.workspaces.getMemberRole(workspaceId, principal.user.id);
    if (!role) throw AetherError.notFound("Workspace");
    const rank = { member: 0, admin: 1, owner: 2 } as const;
    if (rank[role] < rank[minimum]) {
      throw AetherError.forbidden("Permissão insuficiente neste workspace.");
    }
    return role;
  }

  async requireMembership(principal: Principal, workspaceId: string): Promise<WorkspaceRole> {
    this.assertKeyWorkspace(principal, workspaceId);
    const role = await this.repos.workspaces.getMemberRole(workspaceId, principal.user.id);
    if (!role) throw AetherError.notFound("Workspace");
    return role;
  }

  async requireProject(
    principal: Principal,
    projectId: string,
    options: { write?: boolean; manage?: boolean } = {},
  ): Promise<ProjectAccess> {
    const access = await this.repos.projects.getAccess(projectId, principal.user.id);
    if (!access) throw AetherError.notFound("Projeto");
    this.assertKeyWorkspace(principal, access.project.workspaceId);
    if (access.project.archivedAt) {
      throw AetherError.conflict("Este projeto está arquivado.");
    }
    if (options.manage && !access.canManage) {
      throw AetherError.forbidden("Você não pode gerenciar este projeto.");
    }
    if (options.write && !access.canWriteMemories) {
      throw AetherError.forbidden("Você não pode escrever neste projeto.");
    }
    return access;
  }

  async projectRole(principal: Principal, projectId: string): Promise<ProjectRole | null> {
    if (!(await this.repos.projects.isMember(projectId, principal.user.id))) return null;
    const members = await this.repos.projects.listMembers(projectId);
    return members.find((member) => member.userId === principal.user.id)?.role ?? null;
  }

  async isWorkspaceAdmin(principal: Principal, workspaceId: string): Promise<boolean> {
    this.assertKeyWorkspace(principal, workspaceId);
    const role = await this.repos.workspaces.getMemberRole(workspaceId, principal.user.id);
    return role === "owner" || role === "admin";
  }
}
