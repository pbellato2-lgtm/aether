import { randomUUID } from "node:crypto";
import {
  AetherError,
  type Workspace,
  type WorkspaceInvitation,
  type WorkspaceMember,
  type WorkspaceRole,
} from "@aether/core";
import type { Repositories } from "@aether/db";
import type { AppConfig } from "../config.js";
import { randomToken, sha256 } from "../security/crypto.js";
import type { EmailService } from "../security/email.js";
import { AccessService } from "./access.js";
import { ActivityService } from "./activity.js";
import type { Principal } from "./types.js";

export class WorkspaceService {
  constructor(
    private readonly repos: Repositories,
    private readonly config: AppConfig,
    private readonly email: EmailService,
    private readonly access: AccessService,
    private readonly activity: ActivityService,
  ) {}

  async list(principal: Principal): Promise<Workspace[]> {
    const workspaces = await this.repos.workspaces.listForUser(principal.user.id);
    if (principal.authType === "api_key") {
      return workspaces.filter((workspace) => workspace.id === principal.keyWorkspaceId);
    }
    return workspaces;
  }

  async create(principal: Principal, name: string): Promise<Workspace> {
    const workspace = await this.repos.workspaces.create({
      id: randomUUID(),
      name,
      ownerId: principal.user.id,
    });
    await this.activity.log({
      workspaceId: workspace.id,
      userId: principal.user.id,
      actorType: principal.authType === "api_key" ? "agent" : "user",
      action: "workspace.created",
      resourceType: "workspace",
      resourceId: workspace.id,
      metadata: { name: workspace.name },
    });
    return workspace;
  }

  async get(principal: Principal, workspaceId: string): Promise<Workspace> {
    const workspace = await this.repos.workspaces.findForUser(workspaceId, principal.user.id);
    if (!workspace) throw AetherError.notFound("Workspace");
    return workspace;
  }

  async update(principal: Principal, workspaceId: string, name: string): Promise<Workspace> {
    await this.access.requireRole(principal, workspaceId, "admin");
    await this.repos.workspaces.update(workspaceId, { name });
    await this.activity.log({
      workspaceId,
      userId: principal.user.id,
      actorType: "user",
      action: "workspace.updated",
      resourceType: "workspace",
      resourceId: workspaceId,
    });
    return this.get(principal, workspaceId);
  }

  async delete(principal: Principal, workspaceId: string, confirmation: string): Promise<void> {
    await this.access.requireRole(principal, workspaceId, "owner");
    if (confirmation !== "EXCLUIR") {
      throw AetherError.badRequest("Confirmação inválida. Digite EXCLUIR.");
    }
    const workspace = await this.repos.workspaces.findById(workspaceId);
    if (!workspace) throw AetherError.notFound("Workspace");
    await this.repos.workspaces.delete(workspaceId);
  }

  async listMembers(principal: Principal, workspaceId: string): Promise<WorkspaceMember[]> {
    await this.access.requireMembership(principal, workspaceId);
    return this.repos.workspaces.listMembers(workspaceId);
  }

  async listInvitations(
    principal: Principal,
    workspaceId: string,
  ): Promise<WorkspaceInvitation[]> {
    await this.access.requireRole(principal, workspaceId, "admin");
    return this.repos.workspaces.listInvitations(workspaceId);
  }

  async invite(
    principal: Principal,
    workspaceId: string,
    input: { email: string; role: "admin" | "member" },
  ): Promise<{ invitation: WorkspaceInvitation; inviteUrl: string; emailSent: boolean }> {
    const actorRole = await this.access.requireRole(principal, workspaceId, "admin");
    if (actorRole === "admin" && input.role === "admin") {
      throw AetherError.forbidden("Somente o proprietário pode convidar administradores.");
    }
    const target = await this.repos.users.findByEmail(input.email);
    if (target) {
      const role = await this.repos.workspaces.getMemberRole(workspaceId, target.id);
      if (role) throw AetherError.conflict("Este usuário já participa do workspace.");
    }
    const workspace = await this.repos.workspaces.findById(workspaceId);
    if (!workspace) throw AetherError.notFound("Workspace");
    const token = randomToken(32);
    const invitation = await this.repos.workspaces.createInvitation({
      id: randomUUID(),
      workspaceId,
      email: input.email,
      role: input.role,
      tokenHash: sha256(token),
      invitedBy: principal.user.id,
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
    });
    const inviteUrl = `${this.config.publicUrl}/invite?token=${encodeURIComponent(token)}`;
    let emailSent = false;
    if (this.email.configured) {
      try {
        await this.email.sendWorkspaceInvite(input.email, workspace.name, inviteUrl);
        emailSent = true;
      } catch {
        emailSent = false;
      }
    }
    await this.activity.log({
      workspaceId,
      userId: principal.user.id,
      actorType: "user",
      action: "workspace.invitation_created",
      resourceType: "workspace_invitation",
      resourceId: invitation.id,
      metadata: { role: input.role },
    });
    return { invitation, inviteUrl, emailSent };
  }

  async revokeInvitation(
    principal: Principal,
    workspaceId: string,
    invitationId: string,
  ): Promise<void> {
    await this.access.requireRole(principal, workspaceId, "admin");
    const revoked = await this.repos.workspaces.revokeInvitation(workspaceId, invitationId);
    if (!revoked) throw AetherError.notFound("Convite");
    await this.activity.log({
      workspaceId,
      userId: principal.user.id,
      actorType: "user",
      action: "workspace.invitation_revoked",
      resourceType: "workspace_invitation",
      resourceId: invitationId,
    });
  }

  async previewInvitation(token: string): Promise<{
    workspaceName: string;
    email: string;
    role: WorkspaceRole;
    expiresAt: string;
  }> {
    const invitation = await this.repos.workspaces.findInvitationByTokenHash(sha256(token));
    if (!invitation || invitation.status !== "pending") {
      throw AetherError.notFound("Convite");
    }
    return {
      workspaceName: invitation.workspaceName,
      email: invitation.email,
      role: invitation.role,
      expiresAt: invitation.expiresAt,
    };
  }

  async acceptInvitation(principal: Principal, token: string): Promise<Workspace> {
    const invitation = await this.repos.workspaces.findInvitationByTokenHash(sha256(token));
    if (!invitation || invitation.status !== "pending") {
      throw AetherError.notFound("Convite");
    }
    if (invitation.email.toLowerCase() !== principal.user.email.toLowerCase()) {
      throw AetherError.forbidden("Este convite pertence a outro e-mail.");
    }
    const accepted = await this.repos.workspaces.acceptInvitation({
      tokenHash: sha256(token),
      userId: principal.user.id,
    });
    if (!accepted) throw AetherError.conflict("Este convite não está mais disponível.");
    const workspace = await this.get(principal, accepted.workspaceId);
    await this.activity.log({
      workspaceId: workspace.id,
      userId: principal.user.id,
      actorType: "user",
      action: "workspace.member_joined",
      resourceType: "workspace_member",
      resourceId: principal.user.id,
      metadata: { role: accepted.role },
    });
    return workspace;
  }

  async updateMember(
    principal: Principal,
    workspaceId: string,
    userId: string,
    role: "admin" | "member",
  ): Promise<void> {
    const actorRole = await this.access.requireRole(principal, workspaceId, "admin");
    if (userId === principal.user.id) {
      throw AetherError.badRequest("Não é possível alterar o próprio papel.");
    }
    const targetRole = await this.repos.workspaces.getMemberRole(workspaceId, userId);
    if (!targetRole) throw AetherError.notFound("Membro");
    if (targetRole === "owner") {
      throw AetherError.forbidden("O papel do proprietário não pode ser alterado.");
    }
    if (actorRole === "admin" && targetRole === "admin") {
      throw AetherError.forbidden("Somente o proprietário pode alterar administradores.");
    }
    if (actorRole === "admin" && role === "admin") {
      throw AetherError.forbidden("Somente o proprietário pode promover administradores.");
    }
    await this.repos.workspaces.setMemberRole(workspaceId, userId, role);
    await this.activity.log({
      workspaceId,
      userId: principal.user.id,
      actorType: "user",
      action: "workspace.role_changed",
      resourceType: "workspace_member",
      resourceId: userId,
      metadata: { role },
    });
  }

  async removeMember(
    principal: Principal,
    workspaceId: string,
    userId: string,
  ): Promise<void> {
    const actorRole = await this.access.requireRole(principal, workspaceId, "admin");
    if (userId === principal.user.id) {
      throw AetherError.badRequest("Use a opção de sair do workspace.");
    }
    const targetRole = await this.repos.workspaces.getMemberRole(workspaceId, userId);
    if (!targetRole) throw AetherError.notFound("Membro");
    if (targetRole === "owner") {
      throw AetherError.forbidden("O proprietário não pode ser removido.");
    }
    if (actorRole === "admin" && targetRole === "admin") {
      throw AetherError.forbidden("Somente o proprietário pode remover administradores.");
    }
    await this.repos.workspaces.removeMember(workspaceId, userId);
    await this.activity.log({
      workspaceId,
      userId: principal.user.id,
      actorType: "user",
      action: "workspace.member_removed",
      resourceType: "workspace_member",
      resourceId: userId,
    });
  }

  async leave(principal: Principal, workspaceId: string): Promise<void> {
    const role = await this.access.requireMembership(principal, workspaceId);
    if (role === "owner") {
      throw AetherError.conflict(
        "O proprietário não pode sair. Exclua o workspace ou transfira a propriedade.",
      );
    }
    await this.repos.workspaces.removeMember(workspaceId, principal.user.id);
    await this.activity.log({
      workspaceId,
      userId: principal.user.id,
      actorType: "user",
      action: "workspace.member_left",
      resourceType: "workspace_member",
      resourceId: principal.user.id,
    });
  }
}
