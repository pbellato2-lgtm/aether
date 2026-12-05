import type { FastifyReply } from "fastify";
import type { AuthResult } from "../services/auth.js";
import type { AppConfig } from "../config.js";

export const SESSION_COOKIE = "aether_session";
export const CSRF_COOKIE = "aether_csrf";

export function setAuthCookies(
  reply: FastifyReply,
  config: AppConfig,
  auth: Pick<AuthResult, "sessionToken" | "csrfToken" | "expiresAt">,
): void {
  const expires = new Date(auth.expiresAt);
  reply.setCookie(SESSION_COOKIE, auth.sessionToken, {
    path: "/",
    httpOnly: true,
    secure: config.cookieSecure,
    sameSite: "lax",
    expires,
  });
  reply.setCookie(CSRF_COOKIE, auth.csrfToken, {
    path: "/",
    httpOnly: false,
    secure: config.cookieSecure,
    sameSite: "lax",
    expires,
  });
}

export function clearAuthCookies(reply: FastifyReply, config: AppConfig): void {
  reply.clearCookie(SESSION_COOKIE, {
    path: "/",
    httpOnly: true,
    secure: config.cookieSecure,
    sameSite: "lax",
  });
  reply.clearCookie(CSRF_COOKIE, {
    path: "/",
    httpOnly: false,
    secure: config.cookieSecure,
    sameSite: "lax",
  });
}
