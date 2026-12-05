import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import { argon2id, argon2Verify } from "hash-wasm";

const COMMON_PASSWORDS = new Set([
  "password",
  "password1",
  "password123",
  "senha12345",
  "1234567890",
  "123456789",
  "qwertyuiop",
  "aether12345",
  "admin12345",
  "changeme123",
  "letmein123",
  "welcome123",
]);

export function isCommonPassword(password: string): boolean {
  return COMMON_PASSWORDS.has(password.toLowerCase());
}

export async function hashPassword(password: string): Promise<string> {
  return argon2id({
    password,
    salt: randomBytes(16),
    parallelism: 1,
    iterations: 2,
    memorySize: 19_456,
    hashLength: 32,
    outputType: "encoded",
  });
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  try {
    return await argon2Verify({ password, hash });
  } catch {
    return false;
  }
}

export function sha256(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString("base64url");
}

export function generateSessionToken(): string {
  return `aeth_sess_${randomToken(32)}`;
}

export function generateCsrfToken(): string {
  return randomToken(24);
}

export function generateApiKey(): { token: string; prefix: string; hash: string } {
  const prefixBits = randomToken(6).replaceAll("-", "x").replaceAll("_", "y").slice(0, 8);
  const token = `aeth_sk_${prefixBits}_${randomToken(32)}`;
  return { token, prefix: `aeth_sk_${prefixBits}`, hash: sha256(token) };
}

export function constantTimeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

export function verifyTokenHash(token: string, expectedHash: string): boolean {
  return constantTimeEqual(sha256(token), expectedHash);
}

export function encryptSecret(plaintext: string, key: Buffer): string {
  if (key.length !== 32) throw new Error("Chave de criptografia inválida.");
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(Buffer.from("aether:provider-secret:v1", "utf8"));
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1.${iv.toString("base64url")}.${tag.toString("base64url")}.${encrypted.toString("base64url")}`;
}

export function decryptSecret(payload: string, key: Buffer): string {
  if (key.length !== 32) throw new Error("Chave de criptografia inválida.");
  const [version, ivPart, tagPart, dataPart] = payload.split(".");
  if (version !== "v1" || !ivPart || !tagPart || !dataPart) {
    throw new Error("Formato de segredo criptografado inválido.");
  }
  const iv = Buffer.from(ivPart, "base64url");
  const tag = Buffer.from(tagPart, "base64url");
  const data = Buffer.from(dataPart, "base64url");
  if (iv.length !== 12 || tag.length !== 16) {
    throw new Error("Metadados de criptografia inválidos.");
  }
  const decipher = createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAAD(Buffer.from("aether:provider-secret:v1", "utf8"));
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
}

export function hintSecret(plaintext: string): string {
  const trimmed = plaintext.trim();
  if (trimmed.length <= 4) return "••••";
  return `••••${trimmed.slice(-4)}`;
}
