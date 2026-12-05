import { describe, expect, it } from "vitest";
import { isLoopbackHostname } from "../apps/api/src/config.js";
import {
  assertSafeProviderUrl,
  isLoopbackProviderUrl,
} from "../packages/providers/src/url-safety.js";
import { ProviderError } from "../packages/providers/src/types.js";
import {
  constantTimeEqual,
  generateApiKey,
  hashPassword,
  isCommonPassword,
  sha256,
  verifyPassword,
} from "../apps/api/src/security/crypto.js";

describe("isLoopbackHostname", () => {
  it("accepts loopback hosts used by local mode", () => {
    expect(isLoopbackHostname("127.0.0.1")).toBe(true);
    expect(isLoopbackHostname("localhost")).toBe(true);
    expect(isLoopbackHostname("::1")).toBe(true);
    expect(isLoopbackHostname("[::1]")).toBe(true);
    expect(isLoopbackHostname("app.localhost")).toBe(true);
    expect(isLoopbackHostname(" LOCALHOST ")).toBe(true);
  });

  it("rejects network and public hosts", () => {
    expect(isLoopbackHostname("0.0.0.0")).toBe(false);
    expect(isLoopbackHostname("192.168.0.10")).toBe(false);
    expect(isLoopbackHostname("aether.example")).toBe(false);
    expect(isLoopbackHostname("localhost.example")).toBe(false);
    expect(isLoopbackHostname("")).toBe(false);
  });
});

describe("provider URL safety", () => {
  it("identifies loopback endpoints for keyless local providers", () => {
    expect(isLoopbackProviderUrl("http://127.0.0.1:11434")).toBe(true);
    expect(isLoopbackProviderUrl("http://127.0.0.2:8000/v1")).toBe(true);
    expect(isLoopbackProviderUrl("http://localhost:1234/v1")).toBe(true);
    expect(isLoopbackProviderUrl("http://[::1]:8080/v1")).toBe(true);
    expect(isLoopbackProviderUrl("http://[::ffff:127.0.0.1]:8000/v1")).toBe(true);
    expect(isLoopbackProviderUrl("https://api.openai.com/v1")).toBe(false);
    expect(isLoopbackProviderUrl("http://192.168.1.10:8000")).toBe(false);
    expect(isLoopbackProviderUrl("not-a-url")).toBe(false);
  });

  it("allows loopback for openai-compatible providers", async () => {
    await expect(
      assertSafeProviderUrl("http://127.0.0.1:8000/v1", { kind: "openai_compatible" }),
    ).resolves.toBeInstanceOf(URL);
    await expect(
      assertSafeProviderUrl("http://localhost:11434", { kind: "openai_compatible" }),
    ).resolves.toBeInstanceOf(URL);
    await expect(
      assertSafeProviderUrl("http://[::1]:1234/v1", { kind: "openai_compatible" }),
    ).resolves.toBeInstanceOf(URL);
    await expect(
      assertSafeProviderUrl("http://[::ffff:127.0.0.1]:8000/v1", { kind: "openai_compatible" }),
    ).resolves.toBeInstanceOf(URL);
  });

  it("blocks private LAN addresses unless explicitly allowed", async () => {
    await expect(
      assertSafeProviderUrl("http://192.168.1.10:8000/v1", { kind: "openai_compatible" }),
    ).rejects.toBeInstanceOf(ProviderError);
    await expect(
      assertSafeProviderUrl("http://10.0.0.5:8000/v1", { kind: "ollama" }),
    ).rejects.toBeInstanceOf(ProviderError);
    await expect(
      assertSafeProviderUrl("http://[::ffff:192.168.1.10]:8000/v1", {
        kind: "openai_compatible",
      }),
    ).rejects.toBeInstanceOf(ProviderError);
    await expect(
      assertSafeProviderUrl("http://192.168.1.10:8000/v1", {
        kind: "openai_compatible",
        allowPrivateNetwork: true,
      }),
    ).resolves.toBeInstanceOf(URL);
  });

  it("blocks metadata endpoints even with private network allowed", async () => {
    await expect(
      assertSafeProviderUrl("http://169.254.169.254/latest/meta-data", {
        kind: "openai_compatible",
        allowPrivateNetwork: true,
      }),
    ).rejects.toThrow(/metadados/i);
    await expect(
      assertSafeProviderUrl("http://[::ffff:169.254.169.254]/latest/meta-data", {
        kind: "openai_compatible",
        allowPrivateNetwork: true,
      }),
    ).rejects.toThrow(/metadados/i);
  });

  it("rejects credentials, invalid protocols and malformed URLs", async () => {
    await expect(
      assertSafeProviderUrl("http://user:pass@127.0.0.1:8000/v1", { kind: "openai_compatible" }),
    ).rejects.toThrow(/credenciais/i);
    await expect(
      assertSafeProviderUrl("file:///etc/passwd", { kind: "openai_compatible" }),
    ).rejects.toThrow(/HTTP ou HTTPS/i);
    await expect(
      assertSafeProviderUrl("não é uma url", { kind: "openai_compatible" }),
    ).rejects.toThrow(/inválida/i);
  });
});

describe("crypto helpers", () => {
  it("hashes and verifies passwords", async () => {
    const hash = await hashPassword("Aether!Test2026");
    expect(hash).not.toContain("Aether!Test2026");
    expect(await verifyPassword("Aether!Test2026", hash)).toBe(true);
    expect(await verifyPassword("wrong-password", hash)).toBe(false);
  });

  it("generates API keys with prefix and stable hash", () => {
    const key = generateApiKey();
    expect(key.token.startsWith("aeth_sk_")).toBe(true);
    expect(key.prefix.startsWith("aeth_sk_")).toBe(true);
    expect(key.token.startsWith(key.prefix)).toBe(true);
    expect(key.hash).toBe(sha256(key.token));
    expect(key.hash).toHaveLength(64);
  });

  it("compares values without early exit", () => {
    expect(constantTimeEqual("aether", "aether")).toBe(true);
    expect(constantTimeEqual("aether", "aethEr")).toBe(false);
    expect(constantTimeEqual("aether", "aether!")).toBe(false);
  });

  it("recognizes common passwords", () => {
    expect(isCommonPassword("password123")).toBe(true);
    expect(isCommonPassword("Aether!Test2026")).toBe(false);
  });
});
