import type { ProviderKind } from "@aether/core";
import { assertSafeProviderUrl } from "./url-safety.js";
import { ProviderError } from "./types.js";

const MAX_BODY_BYTES = 8 * 1024 * 1024;

async function readLimited(response: Response): Promise<string> {
  if (!response.body) return "";
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    total += value.byteLength;
    if (total > MAX_BODY_BYTES) {
      await reader.cancel();
      throw new Error("A resposta do provedor excedeu o limite permitido.");
    }
    chunks.push(value);
  }
  const buffer = Buffer.concat(chunks.map((chunk) => Buffer.from(chunk)));
  return buffer.toString("utf8");
}

function sanitizeMessage(value: string, apiKey?: string | null): string {
  let message = value.replace(/\s+/g, " ").trim().slice(0, 500);
  if (apiKey && apiKey.length >= 8) {
    message = message.split(apiKey).join("[REDACTED]");
  }
  return message;
}

export interface JsonRequestOptions {
  method?: "GET" | "POST";
  headers?: Record<string, string>;
  body?: unknown;
  timeoutMs?: number;
  kind: ProviderKind;
  allowPrivateNetwork?: boolean;
  apiKey?: string | null;
}

export async function providerJsonRequest<T>(
  rawUrl: string,
  options: JsonRequestOptions,
): Promise<T> {
  const url = await assertSafeProviderUrl(rawUrl, {
    kind: options.kind,
    allowPrivateNetwork:
      options.allowPrivateNetwork ||
      process.env.AETHER_ALLOW_PRIVATE_PROVIDER_URLS === "true",
  });
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? 30_000);
  try {
    const response = await fetch(url, {
      method: options.method ?? "POST",
      headers: {
        accept: "application/json",
        ...(options.body === undefined ? {} : { "content-type": "application/json" }),
        ...options.headers,
      },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      redirect: "manual",
      signal: controller.signal,
    });

    if (response.status >= 300 && response.status < 400) {
      throw new ProviderError("O provedor tentou redirecionar a requisição; redirecionamentos são bloqueados.", options.kind, {
        statusCode: response.status,
      });
    }

    const text = await readLimited(response);
    if (!response.ok) {
      let detail = text;
      try {
        const parsed = JSON.parse(text) as { error?: { message?: string } | string; message?: string };
        detail =
          (typeof parsed.error === "string" ? parsed.error : parsed.error?.message) ??
          parsed.message ??
          text;
      } catch {
        // Keep the raw body when it is not JSON.
      }
      throw new ProviderError(
        `Provedor respondeu ${response.status}: ${sanitizeMessage(detail, options.apiKey)}`,
        options.kind,
        {
          statusCode: response.status,
          retryable: response.status === 429 || response.status >= 500,
        },
      );
    }

    if (!text) {
      throw new ProviderError("O provedor retornou uma resposta vazia.", options.kind);
    }
    try {
      return JSON.parse(text) as T;
    } catch (error) {
      throw new ProviderError("O provedor retornou JSON inválido.", options.kind, { cause: error });
    }
  } catch (error) {
    if (error instanceof ProviderError) throw error;
    if (error instanceof Error && error.name === "AbortError") {
      throw new ProviderError("O provedor excedeu o tempo limite.", options.kind, {
        retryable: true,
        cause: error,
      });
    }
    throw new ProviderError(
      `Falha de comunicação com o provedor: ${error instanceof Error ? error.message : "erro desconhecido"}`,
      options.kind,
      { retryable: true, cause: error },
    );
  } finally {
    clearTimeout(timeout);
  }
}
