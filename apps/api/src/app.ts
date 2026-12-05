import { existsSync } from "node:fs";
import path from "node:path";
import Fastify, { type FastifyInstance } from "fastify";
import cookie from "@fastify/cookie";
import helmet from "@fastify/helmet";
import rateLimit from "@fastify/rate-limit";
import fastifyStatic from "@fastify/static";
import { AetherError, type ApiErrorBody } from "@aether/core";
import type { Repositories, SqlDatabase } from "@aether/db";
import { isLoopbackHostname, type AppConfig } from "./config.js";
import { createAuthHooks } from "./http/auth.js";
import { registerErrorHandlers } from "./http/errors.js";
import { createServices } from "./services/index.js";
import { registerApiKeyRoutes } from "./routes/api-keys.js";
import { registerAuthRoutes } from "./routes/auth.js";
import { registerContextRoutes } from "./routes/context.js";
import { registerDemoRoutes } from "./routes/demo.js";
import { registerImportExportRoutes } from "./routes/import-export.js";
import { registerMemoryRoutes } from "./routes/memories.js";
import { registerProjectRoutes } from "./routes/projects.js";
import { registerProviderRoutes } from "./routes/providers.js";
import { registerSearchRoutes } from "./routes/search.js";
import { registerSystemRoutes } from "./routes/system.js";
import { registerWorkspaceRoutes } from "./routes/workspaces.js";
import { registerMcpRoutes } from "./mcp.js";

export interface BuildAppOptions {
  config: AppConfig;
  db: SqlDatabase;
  repos: Repositories;
  serveWeb?: boolean;
  webDistPath?: string;
}

function requestHostname(hostHeader: string | undefined): string | null {
  if (!hostHeader) return null;
  try {
    return new URL(`http://${hostHeader}`).hostname;
  } catch {
    return null;
  }
}

export async function buildApp(options: BuildAppOptions): Promise<FastifyInstance> {
  const { config, db, repos } = options;
  const app = Fastify({
    logger:
      config.logLevel === "silent"
        ? false
        : {
            level: config.logLevel,
            redact: {
              paths: [
                "req.headers.authorization",
                "req.headers.cookie",
                'res.headers["set-cookie"]',
              ],
              censor: "[REDACTED]",
            },
          },
    trustProxy: config.trustProxy,
    bodyLimit: Math.max(config.maxUploadBytes * 2, 1024 * 1024),
    requestTimeout: 120_000,
    ignoreTrailingSlash: true,
  });

  app.decorateRequest("principal", null);

  await app.register(cookie, {
    parseOptions: {},
  });
  await app.register(helmet, {
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", "data:", "blob:"],
        fontSrc: ["'self'", "data:"],
        connectSrc: ["'self'"],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
        frameAncestors: ["'none'"],
      },
    },
    crossOriginEmbedderPolicy: false,
    hsts: config.isProduction,
  });
  await app.register(rateLimit, {
    global: true,
    max: config.rateLimitMax,
    timeWindow: config.rateLimitWindow,
    allowList: [],
  });

  const services = createServices({ db, repos, config, logger: app.log });
  app.decorate("services", services);
  const hooks = createAuthHooks(services, repos, config);

  if (config.deploymentMode === "local") {
    await services.auth.ensureLocalIdentity();
  }

  app.addHook("onRequest", async (request) => {
    if (config.deploymentMode === "local") {
      const hostname = requestHostname(request.headers.host);
      if (!hostname || !isLoopbackHostname(hostname)) {
        throw new AetherError(
          "FORBIDDEN",
          "Host não permitido. O modo local aceita apenas loopback.",
          403,
        );
      }
    }
    if (["GET", "HEAD", "OPTIONS"].includes(request.method.toUpperCase())) return;
    const origin = request.headers.origin;
    if (!origin) return;
    const ownOrigin = `${request.protocol}://${request.host}`;
    if (!config.allowedOrigins.includes(origin) && origin !== ownOrigin) {
      throw new AetherError("CSRF_FAILED", "Origem da requisição não permitida.", 403);
    }
  });

  app.addHook("onSend", async (request, reply, payload) => {
    reply.header("X-Content-Type-Options", "nosniff");
    reply.header("Referrer-Policy", "strict-origin-when-cross-origin");
    if (request.url.startsWith("/api/")) {
      reply.header("Cache-Control", "no-store");
    }
    return payload;
  });

  await registerSystemRoutes(app, { services, hooks });
  await registerAuthRoutes(app, { services, hooks, config });
  await registerWorkspaceRoutes(app, { services, hooks });
  await registerProjectRoutes(app, { services, hooks });
  await registerMemoryRoutes(app, { services, hooks });
  await registerSearchRoutes(app, { services, hooks });
  await registerContextRoutes(app, { services, hooks });
  await registerProviderRoutes(app, { services, hooks });
  await registerApiKeyRoutes(app, { services, hooks });
  await registerImportExportRoutes(app, { services, hooks });
  await registerDemoRoutes(app, { services, hooks });
  await registerMcpRoutes(app, { services, repos, config });

  const webDist = options.webDistPath ?? path.join(process.cwd(), "apps", "web", "dist");
  const serveWeb = options.serveWeb !== false && existsSync(path.join(webDist, "index.html"));
  if (serveWeb) {
    await app.register(fastifyStatic, {
      root: webDist,
      prefix: "/",
      index: ["index.html"],
      maxAge: config.isProduction ? "1h" : 0,
      immutable: false,
    });
  }

  registerErrorHandlers(app);

  app.setNotFoundHandler((request, reply) => {
    const acceptsHtml = (request.headers.accept ?? "").includes("text/html");
    const isApi =
      request.url.startsWith("/api/") ||
      (request.url.startsWith("/mcp") && !acceptsHtml);
    if (serveWeb && request.method === "GET" && !isApi && acceptsHtml) {
      return reply.sendFile("index.html");
    }
    return reply.status(404).send({
      error: {
        code: "NOT_FOUND",
        message: "Rota não encontrada.",
        requestId: request.id,
      },
    } satisfies ApiErrorBody);
  });

  return app;
}
