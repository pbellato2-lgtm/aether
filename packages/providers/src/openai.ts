import { providerJsonRequest } from "./http.js";
import { isLoopbackProviderUrl } from "./url-safety.js";
import {
  ProviderAdapter,
  ProviderError,
  type ChatMessage,
  type ChatResult,
  type EmbeddingResult,
  type ProviderCapability,
  type ProviderTestResult,
  validateEmbeddingVectors,
} from "./types.js";

interface OpenAIChatResponse {
  choices?: Array<{ message?: { content?: string | Array<{ text?: string }> } }>;
  usage?: { prompt_tokens?: number; completion_tokens?: number };
  model?: string;
}

interface OpenAIEmbeddingResponse {
  data?: Array<{ embedding?: number[]; index?: number }>;
  model?: string;
}

interface OpenAIModelsResponse {
  data?: Array<{ id?: string }>;
}

export class OpenAICompatibleAdapter extends ProviderAdapter {
  capabilities(): ProviderCapability[] {
    return ["chat", "embeddings"];
  }

  private url(path: string): string {
    return `${this.config.baseUrl}${path}`;
  }

  private headers(): Record<string, string> {
    if (!this.config.apiKey) return {};
    return { authorization: `Bearer ${this.config.apiKey}` };
  }

  private requireKey(): void {
    if (!this.config.apiKey && !isLoopbackProviderUrl(this.config.baseUrl)) {
      throw new ProviderError("API key não configurada para este provedor.", this.config.kind);
    }
  }

  async listModels(): Promise<string[]> {
    this.requireKey();
    const response = await providerJsonRequest<OpenAIModelsResponse>(this.url("/models"), {
      method: "GET",
      kind: this.config.kind,
      headers: this.headers(),
      timeoutMs: 15_000,
      allowPrivateNetwork: this.config.allowPrivateNetwork,
      apiKey: this.config.apiKey,
    });
    return (response.data ?? [])
      .map((model) => model.id ?? "")
      .filter((id) => id.length > 0);
  }

  async chat(messages: ChatMessage[], options: { maxTokens?: number } = {}): Promise<ChatResult> {
    this.requireKey();
    if (!this.config.chatModel) {
      throw new ProviderError("Modelo de chat não configurado.", this.config.kind);
    }
    const response = await providerJsonRequest<OpenAIChatResponse>(this.url("/chat/completions"), {
      kind: this.config.kind,
      headers: this.headers(),
      timeoutMs: this.config.timeoutMs ?? 90_000,
      allowPrivateNetwork: this.config.allowPrivateNetwork,
      apiKey: this.config.apiKey,
      body: {
        model: this.config.chatModel,
        messages,
        temperature: 0.2,
        max_tokens: options.maxTokens ?? 512,
      },
    });
    const content = response.choices?.[0]?.message?.content;
    const text =
      typeof content === "string"
        ? content
        : Array.isArray(content)
          ? content.map((part) => part.text ?? "").join("")
          : "";
    return {
      text,
      model: response.model ?? this.config.chatModel,
      usage: {
        inputTokens: response.usage?.prompt_tokens,
        outputTokens: response.usage?.completion_tokens,
      },
    };
  }

  async embed(texts: string[]): Promise<EmbeddingResult> {
    this.requireKey();
    if (!this.config.embeddingModel) {
      throw new ProviderError("Modelo de embeddings não configurado.", this.config.kind);
    }
    if (texts.length === 0) {
      throw new ProviderError("Nenhum texto para gerar embeddings.", this.config.kind);
    }
    const response = await providerJsonRequest<OpenAIEmbeddingResponse>(this.url("/embeddings"), {
      kind: this.config.kind,
      headers: this.headers(),
      timeoutMs: this.config.timeoutMs ?? 60_000,
      allowPrivateNetwork: this.config.allowPrivateNetwork,
      apiKey: this.config.apiKey,
      body: {
        model: this.config.embeddingModel,
        input: texts,
        ...(this.config.embeddingDimensions ? { dimensions: this.config.embeddingDimensions } : {}),
      },
    });
    const data = [...(response.data ?? [])].sort((a, b) => (a.index ?? 0) - (b.index ?? 0));
    const vectors = data.map((item) => item.embedding ?? []);
    if (vectors.length !== texts.length) {
      throw new ProviderError("O provedor retornou uma quantidade inesperada de embeddings.", this.config.kind);
    }
    validateEmbeddingVectors(vectors, this.config.embeddingDimensions);
    return {
      vectors,
      model: response.model ?? this.config.embeddingModel,
      dimensions: vectors[0]?.length ?? 0,
    };
  }

  async test(capability: ProviderCapability): Promise<ProviderTestResult> {
    this.requireKey();
    const started = Date.now();
    let models: string[] = [];
    try {
      models = await this.listModels();
    } catch {
      // Some OpenAI-compatible local servers do not implement /models.
    }
    if (capability === "chat") {
      if (!this.config.chatModel) {
        throw new ProviderError("Configure o modelo de chat antes de testar.", this.config.kind);
      }
      const result = await this.chat([{ role: "user", content: "Responda apenas: OK" }], {
        maxTokens: 8,
      });
      return {
        ok: true,
        capability,
        message: `Conexão OK. Resposta: ${result.text.trim().slice(0, 60) || "(vazia)"}`,
        latencyMs: Date.now() - started,
        models,
      };
    }
    if (!this.config.embeddingModel) {
      throw new ProviderError("Configure o modelo de embeddings antes de testar.", this.config.kind);
    }
    const result = await this.embed(["teste de conexão do aether"]);
    return {
      ok: true,
      capability,
      message: `Conexão OK. Embeddings com ${result.dimensions} dimensões.`,
      latencyMs: Date.now() - started,
      models,
    };
  }
}
