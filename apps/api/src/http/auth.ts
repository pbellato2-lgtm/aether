import { AetherError, API_SCOPES, type ApiScope } from "@aether/core";
import type { FastifyReply, FastifyRequest, preHandlerHookHandler } from "fastify";
import type { Repositories } from "@aether/db";
import type { AppConfig } from "../config.js";
import { sha256 } from "../security/crypto.js";
import type { AppServices } from "../services/index.js";
import type { Principal } from "../services/types.js";
import { CSRF_COOKIE, SESSION_COOKIE } from "./cookies.js";

export interface AuthHooks {
  authenticate: preHandlerHookHandler;
  optionalAuthenticate: preHandlerHookHandler;
  sessionOnly: preHandlerHookHandler;
  localOnly: preHandlerHookHandler;
  remoteOnly: preHandlerHookHandler;
  scope: (scope: ApiScope) => preHandlerHookHandler;
}

function isLoopbackAddress(value: string | undefined | null): boolean {
  if (!value) return false;
  const normalized = value.toLowerCase();
  return (
    normalized === "127.0.0.1" ||
    normalized === "::1" ||
    normalized === "::ffff:127.0.0.1" ||
    normalized.startsWith("127.")
  );
}

type RequestWithCookies = FastifyRequest & { cookies: Record<string, string | undefined> };

function headerValue(request: FastifyRequest, name: string): string | null {
  const value = request.headers[name];
  if (Array.isArray(value)) return value[0] ?? null;
  return typeof value === "string" && value.length > 0 ? value : null;
}

export function createAuthHooks(
  services: AppServices,
  repos: Repositories,
  config: AppConfig,
): AuthHooks {
  async function resolve(request: FastifyRequest): Promise<Principal | null> {
    const authorization = headerValue(request, "authorization");
    if (authorization) {
      const [scheme, token] = authorization.split(/\s+/, 2);
      if (!scheme || scheme.toLowerCase() !== "bearer" || !token) {
        throw AetherError.unauthorized("Cabeçalho Authorization inválido.");
      }
      const auth = await repos.apiKeys.findByHash(sha256(token));
      if (!auth) throw AetherError.unauthorized("Chave de API inválida ou expirada.");
      await repos.apiKeys.touch(auth.apiKeyId);
      return {
        authType: "api_key",
        user: auth.user,
        scopes: auth.scopes,
        sessionId: null,
        apiKeyId: auth.apiKeyId,
        keyWorkspaceId: auth.workspaceId,
        csrfHash: null,
        csrfToken: null,
        ip: request.ip ?? null,
        userAgent: headerValue(request, "user-agent"),
      };
    }

    const cookies = (request as RequestWithCookies).cookies ?? {};
    const sessionToken = cookies[SESSION_COOKIE];
    if (!sessionToken) return null;
    const session = await repos.sessions.findByTokenHash(sha256(sessionToken));
    if (!session) throw AetherError.unauthorized("Sessão expirada. Entre novamente.");
    await repos.sessions.touch(session.session.id);
    const headerToken = headerValue(request, "x-csrf-token");
    const cookieToken = cookies[CSRF_COOKIE] ?? null;
    const csrfHash = session.session.csrf_hash;
    const headerValid = headerToken !== null && sha256(headerToken) === csrfHash;
    const cookieValid = cookieToken !== null && sha256(cookieToken) === csrfHash;
    const safeMethod = ["GET", "HEAD", "OPTIONS"].includes(request.method.toUpperCase());
    if (!safeMethod) {
      const origin = headerValue(request, "origin");
      if (origin && !config.allowedOrigins.includes(origin)) {
        throw new AetherError("CSRF_FAILED", "Origem da requisição não permitida.", 403);
      }
      if (!headerValid) {
        throw new AetherError(
          "CSRF_FAILED",
          "Token CSRF ausente ou inválido. Recarregue a página e tente novamente.",
          403,
        );
      }
    }
    return {
      authType: "session",
      user: session.user,
      scopes: [...API_SCOPES],
      sessionId: session.session.id,
      apiKeyId: null,
      keyWorkspaceId: null,
      csrfHash,
      csrfToken: cookieValid ? cookieToken : headerValid ? headerToken : null,
      ip: request.ip ?? null,
      userAgent: headerValue(request, "user-agent"),
    };
  }

  const authenticate = async (request: FastifyRequest, _reply: FastifyReply): Promise<void> => {
    const principal = await resolve(request);
    if (!principal) throw AetherError.unauthorized();
    request.principal = principal;
  };

  const optionalAuthenticate = async (
    request: FastifyRequest,
    _reply: FastifyReply,
  ): Promise<void> => {
    if (!headerValue(request, "authorization") && !(request as RequestWithCookies).cookies?.[SESSION_COOKIE]) {
      request.principal = null;
      return;
    }
    request.principal = await resolve(request);
  };

  const sessionOnly = async (request: FastifyRequest): Promise<void> => {
    if (!request.principal) throw AetherError.unauthorized();
    if (request.principal.authType !== "session") {
      throw AetherError.forbidden("Esta operação exige uma sessão de navegador.");
    }
  };

  const scope = (required: ApiScope): preHandlerHookHandler => async (request) => {
    if (!request.principal) throw AetherError.unauthorized();
    if (
      request.principal.authType === "api_key" &&
      !request.principal.scopes.includes(required)
    ) {
      throw AetherError.forbidden(`A chave de API não possui o escopo ${required}.`);
    }
  };

  const localOnly = async (request: FastifyRequest): Promise<void> => {
    if (config.deploymentMode !== "local") {
      throw AetherError.notFound("Rota");
    }
    if (
      !isLoopbackAddress(request.ip) &&
      !isLoopbackAddress(request.socket.remoteAddress)
    ) {
      throw AetherError.forbidden("A sessão automática só está disponível via loopback.");
    }
  };

  const remoteOnly = async (): Promise<void> => {
    if (config.deploymentMode !== "remote") {
      throw AetherError.notFound("Rota");
    }
  };

  return {
    authenticate,
    optionalAuthenticate,
    sessionOnly,
    localOnly,
    remoteOnly,
    scope,
  };
}
