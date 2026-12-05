import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomBytes } from "node:crypto";

export interface AppConfig {
  nodeEnv: "development" | "production" | "test";
  isProduction: boolean;
  isTest: boolean;
  deploymentMode: "local" | "remote";
  host: string;
  port: number;
  publicUrl: string;
  version: string;
  instanceName: string;
  localWorkspaceName: string;
  localWorkspaceId: string;
  communityName: string;
  communityUrl: string | null;
  databaseMode: "embedded" | "postgres";
  databaseUrl: string | null;
  dataDir: string;
  migrationsDir: string | null;
  encryptionKey: Buffer;
  encryptionKeySource: "env" | "development-file";
  sessionTtlDays: number;
  cookieSecure: boolean;
  registrationEnabled: boolean;
  demoEnabled: boolean;
  devExposeResetToken: boolean;
  trustProxy: boolean;
  allowedOrigins: string[];
  smtp: {
    host: string;
    port: number;
    user: string | null;
    password: string | null;
    from: string;
    secure: boolean;
  } | null;
  allowPrivateProviderUrls: boolean;
  maxUploadBytes: number;
  trashRetentionDays: number;
  activityRetentionDays: number;
  inlineWorker: boolean;
  embeddingWorkerIntervalMs: number;
  mcpHttpEnabled: boolean;
  logLevel: string;
  rateLimitMax: number;
  rateLimitWindow: string;
  emailVerificationRequired: boolean;
}

function envValue(env: NodeJS.ProcessEnv, key: string): string | undefined {
  const value = env[key];
  if (value === undefined) return undefined;
  const trimmed = value.trim();
  return trimmed.length === 0 ? undefined : trimmed;
}

function envBool(env: NodeJS.ProcessEnv, key: string, fallback: boolean): boolean {
  const value = envValue(env, key);
  if (value === undefined) return fallback;
  return ["1", "true", "yes", "on"].includes(value.toLowerCase());
}

function envInt(
  env: NodeJS.ProcessEnv,
  key: string,
  fallback: number,
  min: number,
  max: number,
): number {
  const value = envValue(env, key);
  if (!value) return fallback;
  const parsed = Number.parseInt(value, 10);
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
    throw new Error(`${key} deve ser um inteiro entre ${min} e ${max}.`);
  }
  return parsed;
}

export function isLoopbackHostname(hostname: string): boolean {
  const normalized = hostname.trim().toLowerCase().replace(/^\[|\]$/g, "");
  return (
    normalized === "localhost" ||
    normalized === "127.0.0.1" ||
    normalized === "::1" ||
    normalized.endsWith(".localhost")
  );
}

function parseEncryptionKey(value: string): Buffer {
  const trimmed = value.trim();
  const key = /^[0-9a-fA-F]{64}$/.test(trimmed)
    ? Buffer.from(trimmed, "hex")
    : Buffer.from(trimmed, "base64");
  if (key.length !== 32) {
    throw new Error(
      "AETHER_ENCRYPTION_KEY deve ter 32 bytes (64 caracteres hex ou 44 em base64).",
    );
  }
  return key;
}

async function resolveEncryptionKey(
  env: NodeJS.ProcessEnv,
  dataDir: string,
  isProduction: boolean,
): Promise<{ key: Buffer; source: "env" | "development-file" }> {
  const configured = envValue(env, "AETHER_ENCRYPTION_KEY");
  if (configured) return { key: parseEncryptionKey(configured), source: "env" };
  if (isProduction) {
    throw new Error(
      "AETHER_ENCRYPTION_KEY é obrigatória em produção. Gere uma com: node -e \"console.log(require('crypto').randomBytes(32).toString('hex'))\"",
    );
  }
  await mkdir(dataDir, { recursive: true });
  const secretPath = path.join(dataDir, "dev-secrets.json");
  try {
    const stored = JSON.parse(await readFile(secretPath, "utf8")) as { encryptionKey?: string };
    if (stored.encryptionKey) {
      return { key: parseEncryptionKey(stored.encryptionKey), source: "development-file" };
    }
  } catch {
    // File may not exist yet.
  }
  const generated = randomBytes(32).toString("hex");
  await writeFile(
    secretPath,
    JSON.stringify(
      {
        warning:
          "Chave de desenvolvimento gerada automaticamente. Nunca use este arquivo em produção.",
        encryptionKey: generated,
        createdAt: new Date().toISOString(),
      },
      null,
      2,
    ),
    { mode: 0o600 },
  );
  return { key: parseEncryptionKey(generated), source: "development-file" };
}

function normalizeUrl(value: string, name: string): string {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`${name} deve ser uma URL absoluta válida.`);
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error(`${name} deve usar http ou https.`);
  }
  return url.toString().replace(/\/$/, "");
}

export async function loadConfig(env: NodeJS.ProcessEnv = process.env): Promise<AppConfig> {
  const nodeEnvRaw = envValue(env, "NODE_ENV") ?? "development";
  if (!["development", "production", "test"].includes(nodeEnvRaw)) {
    throw new Error("NODE_ENV deve ser development, production ou test.");
  }
  const nodeEnv = nodeEnvRaw as AppConfig["nodeEnv"];
  const isProduction = nodeEnv === "production";
  const isTest = nodeEnv === "test";
  const deploymentModeRaw = envValue(env, "AETHER_DEPLOYMENT_MODE") ?? "local";
  if (deploymentModeRaw !== "local" && deploymentModeRaw !== "remote") {
    throw new Error("AETHER_DEPLOYMENT_MODE deve ser local ou remote.");
  }
  const deploymentMode = deploymentModeRaw as AppConfig["deploymentMode"];
  const dataDir = path.resolve(
    envValue(env, "AETHER_DATA_DIR") ?? path.join(process.cwd(), ".data"),
  );
  const port = envInt(env, "PORT", 4000, 1, 65535);
  const host = envValue(env, "HOST") ?? (deploymentMode === "local" ? "127.0.0.1" : "0.0.0.0");
  if (deploymentMode === "local" && !isLoopbackHostname(host)) {
    throw new Error(
      "No modo local, HOST deve apontar para loopback (127.0.0.1, ::1 ou localhost). " +
        "Para expor o Aether na rede, use AETHER_DEPLOYMENT_MODE=remote com autenticação.",
    );
  }
  const publicUrl = normalizeUrl(
    envValue(env, "AETHER_PUBLIC_URL") ??
      `http://${isLoopbackHostname(host) ? (host.includes(":") && !host.startsWith("[") ? `[${host}]` : host) : "localhost"}:${port}`,
    "AETHER_PUBLIC_URL",
  );
  const encryption = await resolveEncryptionKey(env, dataDir, isProduction);
  const databaseUrl = envValue(env, "DATABASE_URL") ?? null;
  const databaseModeRaw =
    envValue(env, "AETHER_DATABASE_MODE") ?? (databaseUrl ? "postgres" : "embedded");
  if (databaseModeRaw !== "embedded" && databaseModeRaw !== "postgres") {
    throw new Error("AETHER_DATABASE_MODE deve ser embedded ou postgres.");
  }
  if (databaseModeRaw === "postgres" && !databaseUrl) {
    throw new Error("DATABASE_URL é obrigatória quando AETHER_DATABASE_MODE=postgres.");
  }
  const communityName = envValue(env, "COMMUNITY_NAME") ?? "Code Nexus";
  const communityUrlRaw = envValue(env, "COMMUNITY_URL");
  const communityUrl = communityUrlRaw
    ? normalizeUrl(communityUrlRaw, "COMMUNITY_URL")
    : null;
  const devOrigin = envValue(env, "AETHER_DEV_ORIGIN") ?? "http://localhost:5173";
  const smtpHost = envValue(env, "SMTP_HOST");
  const smtp = smtpHost
    ? {
        host: smtpHost,
        port: envInt(env, "SMTP_PORT", 587, 1, 65535),
        user: envValue(env, "SMTP_USER") ?? null,
        password: envValue(env, "SMTP_PASSWORD") ?? null,
        from: envValue(env, "SMTP_FROM") ?? "Aether <no-reply@localhost>",
        secure: envBool(env, "SMTP_SECURE", false),
      }
    : null;
  return {
    nodeEnv,
    isProduction,
    isTest,
    deploymentMode,
    host,
    port,
    publicUrl,
    version: envValue(env, "AETHER_VERSION") ?? "0.1.0",
    instanceName: "Aether",
    localWorkspaceName: envValue(env, "AETHER_LOCAL_WORKSPACE_NAME") ?? "My Aether Space",
    localWorkspaceId: "a7e3f2c8-4b19-4f6d-8e2a-6c5d7b9a1e20",
    communityName,
    communityUrl,
    databaseMode: databaseModeRaw,
    databaseUrl,
    dataDir,
    migrationsDir: envValue(env, "AETHER_MIGRATIONS_DIR") ?? null,
    encryptionKey: encryption.key,
    encryptionKeySource: encryption.source,
    sessionTtlDays: envInt(env, "AETHER_SESSION_TTL_DAYS", 30, 1, 365),
    cookieSecure: envBool(env, "AETHER_SECURE_COOKIES", publicUrl.startsWith("https://")),
    registrationEnabled: envBool(env, "AETHER_ALLOW_REGISTRATION", true),
    demoEnabled: envBool(env, "AETHER_DEMO_ENABLED", true),
    devExposeResetToken: envBool(env, "AETHER_DEV_EXPOSE_RESET_TOKEN", false),
    trustProxy: envBool(env, "AETHER_TRUST_PROXY", false),
    allowedOrigins: [...new Set([new URL(publicUrl).origin, new URL(devOrigin).origin])],
    smtp,
    allowPrivateProviderUrls: envBool(env, "AETHER_ALLOW_PRIVATE_PROVIDER_URLS", false),
    maxUploadBytes: envInt(env, "AETHER_MAX_UPLOAD_MB", 3, 1, 20) * 1024 * 1024,
    trashRetentionDays: envInt(env, "AETHER_TRASH_RETENTION_DAYS", 30, 1, 365),
    activityRetentionDays: envInt(env, "AETHER_ACTIVITY_RETENTION_DAYS", 365, 7, 3650),
    inlineWorker: envBool(env, "AETHER_INLINE_WORKER", !isProduction || databaseModeRaw === "embedded"),
    embeddingWorkerIntervalMs: envInt(
      env,
      "AETHER_EMBEDDING_WORKER_INTERVAL_MS",
      15_000,
      2_000,
      3_600_000,
    ),
    mcpHttpEnabled: envBool(env, "AETHER_MCP_HTTP_ENABLED", true),
    logLevel: envValue(env, "AETHER_LOG_LEVEL") ?? (isTest ? "silent" : "info"),
    rateLimitMax: envInt(env, "AETHER_RATE_LIMIT_MAX", 300, 10, 100_000),
    rateLimitWindow: envValue(env, "AETHER_RATE_LIMIT_WINDOW") ?? "1 minute",
    emailVerificationRequired: envBool(env, "AETHER_EMAIL_VERIFICATION_REQUIRED", false),
  };
}
