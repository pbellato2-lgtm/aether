import {
  changePasswordSchema,
  deleteAccountSchema,
  forgotPasswordSchema,
  idSchema,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
  sessionIdSchema,
  updateProfileSchema,
  verifyEmailSchema,
} from "@aether/core";
import type { FastifyInstance } from "fastify";
import type { AppConfig } from "../config.js";
import type { AuthHooks } from "../http/auth.js";
import { clearAuthCookies, setAuthCookies } from "../http/cookies.js";
import { parseInput } from "../http/validation.js";
import type { AppServices } from "../services/index.js";
import type { AuthResult } from "../services/auth.js";

interface AuthRouteDeps {
  services: AppServices;
  hooks: AuthHooks;
  config: AppConfig;
}

function sessionPayload(auth: AuthResult) {
  return {
    user: auth.user,
    workspace: auth.workspace,
    workspaces: auth.workspaces,
    csrfToken: auth.csrfToken,
    expiresAt: auth.expiresAt,
  };
}

export async function registerAuthRoutes(app: FastifyInstance, deps: AuthRouteDeps): Promise<void> {
  const { services, hooks, config } = deps;

  app.post(
    "/api/v1/auth/local",
    { preHandler: [hooks.localOnly] },
    async (request, reply) => {
      const auth = await services.auth.createLocalSession({
        ip: request.ip ?? null,
        userAgent: request.headers["user-agent"] ?? null,
      });
      setAuthCookies(reply, config, auth);
      return reply.send(sessionPayload(auth));
    },
  );

  app.post(
    "/api/v1/auth/register",
    {
      preHandler: [hooks.remoteOnly],
      config: { rateLimit: { max: 10, timeWindow: "15 minutes" } },
    },
    async (request, reply) => {
      const input = parseInput(registerSchema, request.body);
      const auth = await services.auth.register(input, {
        ip: request.ip ?? null,
        userAgent: request.headers["user-agent"] ?? null,
      });
      setAuthCookies(reply, config, auth);
      return reply.status(201).send(sessionPayload(auth));
    },
  );

  app.post(
    "/api/v1/auth/login",
    {
      preHandler: [hooks.remoteOnly],
      config: { rateLimit: { max: 20, timeWindow: "15 minutes" } },
    },
    async (request, reply) => {
      const input = parseInput(loginSchema, request.body);
      const auth = await services.auth.login(input, {
        ip: request.ip ?? null,
        userAgent: request.headers["user-agent"] ?? null,
      });
      setAuthCookies(reply, config, auth);
      return reply.send(sessionPayload(auth));
    },
  );

  app.post(
    "/api/v1/auth/logout",
    { preHandler: [hooks.authenticate, hooks.sessionOnly] },
    async (request, reply) => {
      await services.auth.logout(request.principal!);
      clearAuthCookies(reply, config);
      return reply.status(204).send();
    },
  );

  app.get(
    "/api/v1/auth/session",
    { preHandler: [hooks.authenticate] },
    async (request, reply) => {
      const query = request.query as { workspaceId?: string };
      const workspaceId = query.workspaceId ? parseInput(idSchema, query.workspaceId) : null;
      const session = await services.auth.getSession(request.principal!, workspaceId);
      return reply.send(session);
    },
  );

  app.get(
    "/api/v1/auth/sessions",
    { preHandler: [hooks.authenticate, hooks.sessionOnly] },
    async (request, reply) => {
      return reply.send(await services.auth.listSessions(request.principal!));
    },
  );

  app.delete(
    "/api/v1/auth/sessions/:sessionId",
    { preHandler: [hooks.authenticate, hooks.sessionOnly] },
    async (request, reply) => {
      const { sessionId } = parseInput(
        sessionIdSchema,
        request.params as Record<string, unknown>,
      );
      await services.auth.revokeSession(request.principal!, sessionId);
      return reply.status(204).send();
    },
  );

  app.post(
    "/api/v1/auth/sessions/revoke-others",
    { preHandler: [hooks.authenticate, hooks.sessionOnly] },
    async (request, reply) => {
      const count = await services.auth.revokeOtherSessions(request.principal!);
      return reply.send({ revoked: count });
    },
  );

  app.patch(
    "/api/v1/auth/profile",
    { preHandler: [hooks.authenticate, hooks.sessionOnly] },
    async (request, reply) => {
      const input = parseInput(updateProfileSchema, request.body);
      return reply.send(await services.auth.updateProfile(request.principal!, input));
    },
  );

  app.post(
    "/api/v1/auth/change-password",
    { preHandler: [hooks.remoteOnly, hooks.authenticate, hooks.sessionOnly] },
    async (request, reply) => {
      const input = parseInput(changePasswordSchema, request.body);
      await services.auth.changePassword(
        request.principal!,
        input.currentPassword,
        input.newPassword,
      );
      return reply.status(204).send();
    },
  );

  app.post(
    "/api/v1/auth/forgot-password",
    {
      preHandler: [hooks.remoteOnly],
      config: { rateLimit: { max: 5, timeWindow: "15 minutes" } },
    },
    async (request, reply) => {
      const input = parseInput(forgotPasswordSchema, request.body);
      const result = await services.auth.requestPasswordReset(input.email);
      return reply.send({
        message:
          "Se o e-mail existir, enviaremos instruções de redefinição. Verifique também a configuração de SMTP da instância.",
        ...result,
      });
    },
  );

  app.post(
    "/api/v1/auth/reset-password",
    {
      preHandler: [hooks.remoteOnly],
      config: { rateLimit: { max: 10, timeWindow: "15 minutes" } },
    },
    async (request, reply) => {
      const input = parseInput(resetPasswordSchema, request.body);
      await services.auth.resetPassword(input.token, input.password);
      clearAuthCookies(reply, config);
      return reply.status(204).send();
    },
  );

  app.post(
    "/api/v1/auth/verify-email",
    {
      preHandler: [hooks.remoteOnly],
      config: { rateLimit: { max: 10, timeWindow: "15 minutes" } },
    },
    async (request, reply) => {
      const input = parseInput(verifyEmailSchema, request.body);
      await services.auth.verifyEmail(input.token);
      return reply.status(204).send();
    },
  );

  app.post(
    "/api/v1/auth/verify-email/request",
    { preHandler: [hooks.remoteOnly, hooks.authenticate, hooks.sessionOnly] },
    async (request, reply) => {
      await services.auth.requestEmailVerification(request.principal!);
      return reply.status(204).send();
    },
  );

  app.delete(
    "/api/v1/auth/account",
    { preHandler: [hooks.remoteOnly, hooks.authenticate, hooks.sessionOnly] },
    async (request, reply) => {
      const input = parseInput(deleteAccountSchema, request.body);
      await services.auth.deleteAccount(
        request.principal!,
        input.password,
        input.confirmation,
      );
      clearAuthCookies(reply, config);
      return reply.status(204).send();
    },
  );

  app.get(
    "/api/v1/auth/invitations",
    { preHandler: [hooks.remoteOnly, hooks.authenticate, hooks.sessionOnly] },
    async (request, reply) => {
      return reply.send(await services.auth.pendingInvitations(request.principal!));
    },
  );
}
