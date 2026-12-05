import { randomUUID } from "node:crypto";
import {
  AetherError,
  type AuthSession,
  type SessionInfo,
  type User,
  type Workspace,
} from "@aether/core";
import {
  createRepositories,
  publicUser,
  type Repositories,
  type SqlDatabase,
  type UserRecord,
} from "@aether/db";
import type { AppConfig } from "../config.js";
import {
  generateCsrfToken,
  generateSessionToken,
  hashPassword,
  isCommonPassword,
  randomToken,
  sha256,
  verifyPassword,
} from "../security/crypto.js";
import type { EmailService } from "../security/email.js";
import { ActivityService } from "./activity.js";
import type { Principal } from "./types.js";

export interface RequestMeta {
  ip: string | null;
  userAgent: string | null;
}

export interface AuthResult {
  user: User;
  workspace: Workspace;
  workspaces: Workspace[];
  csrfToken: string;
  sessionToken: string;
  expiresAt: string;
}

export interface LocalIdentity {
  user: UserRecord;
  workspace: Workspace;
}

const LOCAL_USER_ID = "c1f5a0d4-6e2b-4a8f-9d3c-7b1e5f0a2c64";
const LOCAL_USER_EMAIL = "local@aether.local";
const LOCAL_USER_NAME = "Aether Explorer";

export class AuthService {
  private dummyHash: Promise<string> | null = null;
  private localIdentity: LocalIdentity | null = null;

  constructor(
    private readonly db: SqlDatabase,
    private readonly repos: Repositories,
    private readonly config: AppConfig,
    private readonly email: EmailService,
    private readonly activity: ActivityService,
  ) {}

  private getDummyHash(): Promise<string> {
    this.dummyHash ??= hashPassword(`dummy-${randomToken(8)}`);
    return this.dummyHash;
  }

  async ensureLocalIdentity(): Promise<LocalIdentity> {
    if (this.config.deploymentMode !== "local") {
      throw AetherError.forbidden("Identidade local indisponível em modo remoto.");
    }
    if (this.localIdentity) return this.localIdentity;

    let user = await this.repos.users.findByEmail(LOCAL_USER_EMAIL);
    if (!user) {
      const existing = await this.repos.users.list(1, 0);
      const first = existing.users[0];
      if (first) user = await this.repos.users.findById(first.id);
    }
    if (!user) {
      const passwordHash = await hashPassword(randomToken(32));
      try {
        user = await this.repos.users.create({
          id: LOCAL_USER_ID,
          email: LOCAL_USER_EMAIL,
          name: LOCAL_USER_NAME,
          passwordHash,
          role: "admin",
        });
      } catch {
        user = await this.repos.users.findByEmail(LOCAL_USER_EMAIL);
      }
    }
    if (!user) throw new Error("Não foi possível provisionar a identidade local do Aether.");

    let workspace = await this.repos.workspaces.findForUser(
      this.config.localWorkspaceId,
      user.id,
    );
    if (!workspace) {
      const existing = (await this.repos.workspaces.listForUser(user.id)).find(
        (item) => !item.isDemo && item.name === this.config.localWorkspaceName,
      );
      workspace = existing ?? null;
    }
    if (!workspace) {
      workspace = await this.repos.workspaces.create({
        id: this.config.localWorkspaceId,
        name: this.config.localWorkspaceName,
        ownerId: user.id,
      });
      await this.activity.log({
        workspaceId: workspace.id,
        userId: user.id,
        actorType: "system",
        action: "workspace.local_provisioned",
        resourceType: "workspace",
        resourceId: workspace.id,
        metadata: { name: workspace.name },
      });
    }

    this.localIdentity = { user, workspace };
    return this.localIdentity;
  }

  async createLocalSession(meta: RequestMeta): Promise<AuthResult> {
    const identity = await this.ensureLocalIdentity();
    return this.startSession(identity.user, identity.workspace, meta, null);
  }

  async register(
    input: { name: string; email: string; password: string; workspaceName?: string },
    meta: RequestMeta,
  ): Promise<AuthResult> {
    if (!this.config.registrationEnabled) {
      throw AetherError.forbidden("O cadastro está desabilitado nesta instância.");
    }
    if (isCommonPassword(input.password)) {
      throw AetherError.badRequest("Escolha uma senha menos comum.");
    }
    const passwordHash = await hashPassword(input.password);
    const userId = randomUUID();
    const workspaceId = randomUUID();
    const workspaceName = input.workspaceName?.trim() || `Workspace de ${input.name.split(" ")[0]}`;

    const result = await this.db.transaction(async (tx) => {
      const txRepos = createRepositories(tx);
      if (tx.driver === "postgres") {
        await tx.query("SELECT pg_advisory_xact_lock(hashtext('aether:first-user'))");
      }
      const existing = await txRepos.users.findByEmail(input.email);
      if (existing) {
        throw AetherError.conflict("Não foi possível criar a conta com este e-mail.");
      }
      const userCount = await txRepos.users.count();
      const role = userCount === 0 ? "admin" : "user";
      const user = await txRepos.users.create({
        id: userId,
        email: input.email,
        name: input.name,
        passwordHash,
        role,
      });
      const workspace = await txRepos.workspaces.create({
        id: workspaceId,
        name: workspaceName,
        ownerId: user.id,
      });
      await txRepos.activity.record({
        id: randomUUID(),
        workspaceId: workspace.id,
        userId: user.id,
        actorType: "user",
        action: "user.registered",
        resourceType: "user",
        resourceId: user.id,
        result: "success",
        metadata: { firstUser: role === "admin" },
      });
      return { user, workspace };
    });

    if (this.config.emailVerificationRequired) {
      await this.issueEmailVerification(result.user.id, result.user.email);
    }

    return this.startSession(result.user, result.workspace, meta, "auth.login");
  }

  async login(
    input: { email: string; password: string },
    meta: RequestMeta,
  ): Promise<AuthResult> {
    const user = await this.repos.users.findByEmail(input.email);
    if (!user) {
      await verifyPassword(input.password, await this.getDummyHash());
      throw new AetherError("INVALID_CREDENTIALS", "E-mail ou senha incorretos.", 401);
    }
    if (user.lockedUntil && new Date(user.lockedUntil).getTime() > Date.now()) {
      throw new AetherError(
        "ACCOUNT_LOCKED",
        "Conta temporariamente bloqueada por muitas tentativas. Tente novamente mais tarde.",
        423,
      );
    }
    const valid = await verifyPassword(input.password, user.passwordHash);
    if (!valid) {
      const failed = user.failedLoginCount + 1;
      const lockUntil =
        failed >= 5 ? new Date(Date.now() + 15 * 60 * 1000).toISOString() : null;
      await this.repos.users.registerLoginFailure(user.id, failed, lockUntil);
      throw new AetherError("INVALID_CREDENTIALS", "E-mail ou senha incorretos.", 401);
    }
    if (this.config.emailVerificationRequired && !user.emailVerified) {
      throw new AetherError(
        "FORBIDDEN",
        "Confirme seu e-mail antes de entrar. Verifique sua caixa de entrada.",
        403,
      );
    }
    await this.repos.users.clearLoginFailures(user.id);
    const workspaces = await this.repos.workspaces.listForUser(user.id);
    const workspace = workspaces.find((item) => !item.isDemo) ?? workspaces[0];
    if (!workspace) throw AetherError.forbidden("Nenhum workspace disponível.");
    return this.startSession(user, workspace, meta, "auth.login");
  }

  private async startSession(
    user: UserRecord,
    workspace: Workspace,
    meta: RequestMeta,
    activityAction: string | null,
  ): Promise<AuthResult> {
    const sessionToken = generateSessionToken();
    const csrfToken = generateCsrfToken();
    const expiresAt = new Date(
      Date.now() + this.config.sessionTtlDays * 24 * 60 * 60 * 1000,
    ).toISOString();
    await this.repos.sessions.create({
      id: randomUUID(),
      userId: user.id,
      tokenHash: sha256(sessionToken),
      csrfHash: sha256(csrfToken),
      ip: meta.ip,
      userAgent: meta.userAgent,
      expiresAt,
    });
    if (activityAction) {
      await this.activity.log({
        workspaceId: workspace.id,
        userId: user.id,
        actorType: "user",
        action: activityAction,
        resourceType: "session",
        resourceId: null,
        metadata: {},
      });
    }
    const workspaces = await this.repos.workspaces.listForUser(user.id);
    return {
      user: publicUser(user),
      workspace,
      workspaces,
      csrfToken,
      sessionToken,
      expiresAt,
    };
  }

  async logout(principal: Principal): Promise<void> {
    if (principal.sessionId) {
      await this.repos.sessions.revoke(principal.sessionId, principal.user.id);
    }
  }

  async getSession(principal: Principal, requestedWorkspaceId?: string | null): Promise<AuthSession> {
    const allWorkspaces = await this.repos.workspaces.listForUser(principal.user.id);
    const workspaces =
      principal.authType === "api_key"
        ? allWorkspaces.filter((item) => item.id === principal.keyWorkspaceId)
        : allWorkspaces;
    let workspace =
      workspaces.find((item) => item.id === principal.keyWorkspaceId) ??
      (this.config.deploymentMode === "local"
        ? workspaces.find((item) => item.id === this.config.localWorkspaceId)
        : undefined) ??
      workspaces.find((item) => !item.isDemo) ??
      workspaces[0] ??
      null;
    if (requestedWorkspaceId) {
      const requested = workspaces.find((item) => item.id === requestedWorkspaceId);
      if (!requested) throw AetherError.notFound("Workspace");
      workspace = requested;
    }
    return {
      user: publicUser(principal.user),
      workspace,
      workspaces,
      csrfToken:
        principal.authType === "session"
          ? (principal.csrfToken ?? "")
          : "",
      authType: principal.authType,
      scopes: principal.scopes,
    };
  }

  async listSessions(principal: Principal): Promise<SessionInfo[]> {
    if (principal.authType !== "session" || !principal.sessionId) return [];
    return this.repos.sessions.listForUser(principal.user.id, principal.sessionId);
  }

  async pendingInvitations(principal: Principal) {
    return this.repos.workspaces.listPendingInvitationsForEmail(principal.user.email);
  }

  async revokeSession(principal: Principal, sessionId: string): Promise<void> {
    const revoked = await this.repos.sessions.revoke(sessionId, principal.user.id);
    if (!revoked) throw AetherError.notFound("Sessão");
  }

  async revokeOtherSessions(principal: Principal): Promise<number> {
    return this.repos.sessions.revokeAll(principal.user.id, principal.sessionId ?? undefined);
  }

  async updateProfile(
    principal: Principal,
    input: { name?: string; onboardingCompleted?: boolean },
  ): Promise<User> {
    const updated = await this.repos.users.updateProfile(principal.user.id, input);
    if (!updated) throw AetherError.notFound("Usuário");
    return publicUser(updated);
  }

  async changePassword(
    principal: Principal,
    currentPassword: string,
    newPassword: string,
  ): Promise<void> {
    const valid = await verifyPassword(currentPassword, principal.user.passwordHash);
    if (!valid) throw new AetherError("INVALID_CREDENTIALS", "Senha atual incorreta.", 401);
    if (isCommonPassword(newPassword)) {
      throw AetherError.badRequest("Escolha uma senha menos comum.");
    }
    const hash = await hashPassword(newPassword);
    await this.repos.users.updatePassword(principal.user.id, hash);
    await this.repos.sessions.revokeAll(principal.user.id, principal.sessionId ?? undefined);
    const workspace = await this.repos.workspaces.listForUser(principal.user.id);
    if (workspace[0]) {
      await this.activity.log({
        workspaceId: workspace[0].id,
        userId: principal.user.id,
        actorType: "user",
        action: "auth.password_changed",
        resourceType: "user",
        resourceId: principal.user.id,
      });
    }
  }

  async requestPasswordReset(
    emailInput: string,
  ): Promise<{ developmentToken?: string; developmentUrl?: string }> {
    const user = await this.repos.users.findByEmail(emailInput);
    if (!user) return {};
    const token = randomToken(32);
    await this.repos.authTokens.create({
      userId: user.id,
      kind: "password_reset",
      tokenHash: sha256(token),
      expiresAt: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
    });
    const resetUrl = `${this.config.publicUrl}/reset-password?token=${encodeURIComponent(token)}`;
    if (this.email.configured) {
      await this.email.sendPasswordReset(user.email, resetUrl).catch(() => undefined);
      return {};
    }
    if (!this.config.isProduction && this.config.devExposeResetToken) {
      return { developmentToken: token, developmentUrl: resetUrl };
    }
    return {};
  }

  async resetPassword(token: string, newPassword: string): Promise<void> {
    if (isCommonPassword(newPassword)) {
      throw AetherError.badRequest("Escolha uma senha menos comum.");
    }
    const userId = await this.repos.authTokens.consume("password_reset", sha256(token));
    if (!userId) {
      throw AetherError.badRequest("Token de redefinição inválido ou expirado.");
    }
    const hash = await hashPassword(newPassword);
    await this.repos.users.updatePassword(userId, hash);
    await this.repos.sessions.revokeAll(userId);
  }

  private async issueEmailVerification(userId: string, email: string): Promise<void> {
    const token = randomToken(32);
    await this.repos.authTokens.create({
      userId,
      kind: "email_verification",
      tokenHash: sha256(token),
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
    });
    if (this.email.configured) {
      const verifyUrl = `${this.config.publicUrl}/verify-email?token=${encodeURIComponent(token)}`;
      await this.email.sendEmailVerification(email, verifyUrl).catch(() => undefined);
    }
  }

  async requestEmailVerification(principal: Principal): Promise<void> {
    if (principal.user.emailVerified) return;
    await this.issueEmailVerification(principal.user.id, principal.user.email);
  }

  async verifyEmail(token: string): Promise<void> {
    const userId = await this.repos.authTokens.consume("email_verification", sha256(token));
    if (!userId) throw AetherError.badRequest("Token de verificação inválido ou expirado.");
    await this.repos.users.markEmailVerified(userId);
  }

  async deleteAccount(
    principal: Principal,
    password: string,
    confirmation: string,
  ): Promise<void> {
    if (confirmation !== "EXCLUIR") {
      throw AetherError.badRequest("Confirmação inválida. Digite EXCLUIR.");
    }
    const valid = await verifyPassword(password, principal.user.passwordHash);
    if (!valid) throw new AetherError("INVALID_CREDENTIALS", "Senha incorreta.", 401);
    const workspaces = await this.repos.workspaces.listForUser(principal.user.id);
    for (const workspace of workspaces.filter((item) => item.role === "owner")) {
      const members = await this.repos.workspaces.countMembers(workspace.id);
      if (members > 1) {
        throw AetherError.conflict(
          `Transfira ou exclua o workspace “${workspace.name}” antes de apagar a conta.`,
          { workspaceId: workspace.id },
        );
      }
    }
    await this.repos.users.delete(principal.user.id);
  }
}
