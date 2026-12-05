import type { ProviderCapability, ProviderKind } from "@aether/core";

export type { ProviderCapability, ProviderKind } from "@aether/core";

export interface ProviderConfig {
  kind: ProviderKind;
  baseUrl: string;
  apiKey?: string | null;
  chatModel?: string | null;
  embeddingModel?: string | null;
  embeddingDimensions?: number | null;
  allowPrivateNetwork?: boolean;
  timeoutMs?: number;
}

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface ChatResult {
  text: string;
  model: string;
  usage?: { inputTokens?: number; outputTokens?: number };
}

export interface EmbeddingResult {
  vectors: number[][];
  model: string;
  dimensions: number;
}

export interface ProviderTestResult {
  ok: boolean;
  capability: ProviderCapability;
  message: string;
  latencyMs: number;
  models?: string[];
}

export class ProviderError extends Error {
  readonly providerKind: ProviderKind;
  readonly statusCode: number | null;
  readonly retryable: boolean;

  constructor(
    message: string,
    providerKind: ProviderKind,
    options: { statusCode?: number | null; retryable?: boolean; cause?: unknown } = {},
  ) {
    super(message, options.cause === undefined ? undefined : { cause: options.cause });
    this.name = "ProviderError";
    this.providerKind = providerKind;
    this.statusCode = options.statusCode ?? null;
    this.retryable = options.retryable ?? false;
  }
}

export abstract class ProviderAdapter {
  readonly config: ProviderConfig;

  constructor(config: ProviderConfig) {
    this.config = { ...config, baseUrl: config.baseUrl.replace(/\/+$/, "") };
  }

  abstract capabilities(): ProviderCapability[];
  abstract chat(messages: ChatMessage[], options?: { maxTokens?: number }): Promise<ChatResult>;
  abstract embed(texts: string[]): Promise<EmbeddingResult>;
  abstract test(capability: ProviderCapability): Promise<ProviderTestResult>;
  abstract listModels(): Promise<string[]>;
}

export function providerCapabilities(kind: ProviderKind): ProviderCapability[] {
  switch (kind) {
    case "ollama":
    case "openai":
    case "openai_compatible":
    case "gemini":
      return ["chat", "embeddings"];
    case "anthropic":
      return ["chat"];
  }
}

export function defaultBaseUrl(kind: ProviderKind): string {
  switch (kind) {
    case "ollama":
      return "http://127.0.0.1:11434";
    case "openai":
      return "https://api.openai.com/v1";
    case "anthropic":
      return "https://api.anthropic.com/v1";
    case "gemini":
      return "https://generativelanguage.googleapis.com/v1beta";
    case "openai_compatible":
      return "";
  }
}

export function validateEmbeddingVectors(vectors: number[][], expectedDimensions?: number | null): void {
  if (vectors.length === 0) throw new Error("O provedor não retornou embeddings.");
  const dimensions = vectors[0]?.length ?? 0;
  if (dimensions < 8) throw new Error("Dimensão de embedding inválida.");
  if (expectedDimensions && dimensions !== expectedDimensions) {
    throw new Error(`Dimensão de embedding inesperada: ${dimensions} (esperado ${expectedDimensions}).`);
  }
  for (const vector of vectors) {
    if (vector.length !== dimensions) throw new Error("Vetores com dimensões inconsistentes.");
    if (!vector.every((value) => Number.isFinite(value))) {
      throw new Error("O provedor retornou valores de embedding inválidos.");
    }
  }
}
