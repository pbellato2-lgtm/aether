import { randomUUID } from "node:crypto";
import { AetherError, type Project, type ProjectMember } from "@aether/core";
import type { Repositories } from "@aether/db";
import { AccessService } from "./access.js";
import { ActivityService } from "./activity.js";
import type { Principal } from "./types.js";

export class ProjectService {
  constructor(
    private readonly repos: Repositories,
    private readonly access: AccessService,
    private readonly activity: ActivityService,
  ) {}

  async list(principal: Principal, workspaceId: string, includeArchived = false): Promise<Project[]> {
    await this.access.requireMembership(principal, workspaceId);
    return this.repos.projects.listForUser(workspaceId, principal.user.id, includeArchived);
  }

  async create(
    principal: Principal,
    workspaceId: string,
    input: {
      name: string;
      description: string;
      icon: string;
      color: string;
      tags: string[];
      visibility: "workspace" | "members";
    },
  ): Promise<Project> {
    await this.access.requireMembership(principal, workspaceId);
    const project = await this.repos.projects.create({
      id: randomUUID(),
      workspaceId,
      ...input,
      createdBy: principal.user.id,
    });
    await this.activity.log({
      workspaceId,
      userId: principal.user.id,
      actorType: principal.authType === "api_key" ? "agent" : "user",
      action: "project.created",
      resourceType: "project",
      resourceId: project.id,
      metadata: { name: project.name },
    });
    return project;
  }

  async get(principal: Principal, projectId: string): Promise<Project> {
    const access = await this.access.requireProject(principal, projectId);
    return access.project;
  }

  async update(
    principal: Principal,
    projectId: string,
    input: {
      name?: string;
      description?: string;
      icon?: string;
      color?: string;
      tags?: string[];
      visibility?: "workspace" | "members";
      archived?: boolean;
    },
  ): Promise<Project> {
    const access = await this.access.requireProject(principal, projectId, { manage: true });
    const project = await this.repos.projects.update(projectId, input);
    if (!project) throw AetherError.notFound("Projeto");
    await this.activity.log({
      workspaceId: access.project.workspaceId,
      userId: principal.user.id,
      actorType: principal.authType === "api_key" ? "agent" : "user",
      action: input.archived === true ? "project.archived" : "project.updated",
      resourceType: "project",
      resourceId: projectId,
    });
    return project;
  }

  async archive(principal: Principal, projectId: string): Promise<void> {
    const access = await this.access.requireProject(principal, projectId, { manage: true });
    await this.repos.projects.archive(projectId);
    await this.activity.log({
      workspaceId: access.project.workspaceId,
      userId: principal.user.id,
      actorType: "user",
      action: "project.archived",
      resourceType: "project",
      resourceId: projectId,
    });
  }

  async purge(principal: Principal, projectId: string, confirmation: string): Promise<void> {
    const access = await this.access.requireProject(principal, projectId, { manage: true });
    if (confirmation !== "EXCLUIR") {
      throw AetherError.badRequest("Confirmação inválida. Digite EXCLUIR.");
    }
    const isWorkspaceAdmin = await this.access.isWorkspaceAdmin(
      principal,
      access.project.workspaceId,
    );
    if (!isWorkspaceAdmin && access.project.createdBy !== principal.user.id) {
      throw AetherError.forbidden("Somente o proprietário do projeto ou um administrador pode excluí-lo.");
    }
    await this.repos.projects.purge(projectId);
    await this.activity.log({
      workspaceId: access.project.workspaceId,
      userId: principal.user.id,
      actorType: "user",
      action: "project.deleted",
      resourceType: "project",
      resourceId: projectId,
    });
  }

  async listMembers(principal: Principal, projectId: string): Promise<ProjectMember[]> {
    await this.access.requireProject(principal, projectId);
    return this.repos.projects.listMembers(projectId);
  }

  async addMember(
    principal: Principal,
    projectId: string,
    input: { email: string; role: "admin" | "member" },
  ): Promise<ProjectMember[]> {
    const access = await this.access.requireProject(principal, projectId, { manage: true });
    const target = await this.repos.users.findByEmail(input.email);
    if (!target) throw AetherError.notFound("Usuário");
    const workspaceRole = await this.repos.workspaces.getMemberRole(
      access.project.workspaceId,
      target.id,
    );
    if (!workspaceRole) {
      throw AetherError.conflict("O usuário precisa participar do workspace antes de entrar no projeto.");
    }
    await this.repos.projects.addMember(projectId, target.id, input.role, principal.user.id);
    await this.activity.log({
      workspaceId: access.project.workspaceId,
      userId: principal.user.id,
      actorType: "user",
      action: "project.member_added",
      resourceType: "project_member",
      resourceId: target.id,
      metadata: { role: input.role },
    });
    return this.repos.projects.listMembers(projectId);
  }

  async updateMember(
    principal: Principal,
    projectId: string,
    userId: string,
    role: "admin" | "member",
  ): Promise<void> {
    const access = await this.access.requireProject(principal, projectId, { manage: true });
    const members = await this.repos.projects.listMembers(projectId);
    const target = members.find((member) => member.userId === userId);
    if (!target) throw AetherError.notFound("Membro do projeto");
    if (target.role === "owner") {
      throw AetherError.forbidden("O papel do proprietário do projeto não pode ser alterado.");
    }
    if (userId === principal.user.id && target.role === "admin") {
      throw AetherError.badRequest("Não é possível rebaixar o próprio papel.");
    }
    await this.repos.projects.setMemberRole(projectId, userId, role);
    await this.activity.log({
      workspaceId: access.project.workspaceId,
      userId: principal.user.id,
      actorType: "user",
      action: "project.role_changed",
      resourceType: "project_member",
      resourceId: userId,
      metadata: { role },
    });
  }

  async removeMember(principal: Principal, projectId: string, userId: string): Promise<void> {
    const access = await this.access.requireProject(principal, projectId, { manage: true });
    const members = await this.repos.projects.listMembers(projectId);
    const target = members.find((member) => member.userId === userId);
    if (!target) throw AetherError.notFound("Membro do projeto");
    if (target.role === "owner") {
      throw AetherError.forbidden("O proprietário do projeto não pode ser removido.");
    }
    await this.repos.projects.removeMember(projectId, userId);
    await this.activity.log({
      workspaceId: access.project.workspaceId,
      userId: principal.user.id,
      actorType: "user",
      action: "project.member_removed",
      resourceType: "project_member",
      resourceId: userId,
    });
  }
}
