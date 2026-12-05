import { providerJsonRequest } from "./http.js";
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

interface OllamaTagsResponse {
  models?: Array<{ name?: string; model?: string }>;
}

interface OllamaChatResponse {
  message?: { content?: string };
  prompt_eval_count?: number;
  eval_count?: number;
  error?: string;
}

interface OllamaEmbedResponse {
  embeddings?: number[][];
}

interface OllamaLegacyEmbedResponse {
  embedding?: number[];
}

export class OllamaAdapter extends ProviderAdapter {
  private headers(): Record<string, string> {
    return this.config.apiKey ? { authorization: `Bearer ${this.config.apiKey}` } : {};
  }

  capabilities(): ProviderCapability[] {
    return ["chat", "embeddings"];
  }

  private url(path: string): string {
    return `${this.config.baseUrl}${path}`;
  }

  async listModels(): Promise<string[]> {
    const response = await providerJsonRequest<OllamaTagsResponse>(this.url("/api/tags"), {
      method: "GET",
      kind: "ollama",
      headers: this.headers(),
      timeoutMs: 10_000,
      allowPrivateNetwork: true,
      apiKey: this.config.apiKey,
    });
    return (response.models ?? [])
      .map((model) => model.name ?? model.model ?? "")
      .filter((name) => name.length > 0);
  }

  async chat(messages: ChatMessage[], options: { maxTokens?: number } = {}): Promise<ChatResult> {
    const model = this.config.chatModel;
    if (!model) throw new ProviderError("Modelo de chat do Ollama não configurado.", "ollama");
    const response = await providerJsonRequest<OllamaChatResponse>(this.url("/api/chat"), {
      kind: "ollama",
      headers: this.headers(),
      timeoutMs: this.config.timeoutMs ?? 120_000,
      allowPrivateNetwork: true,
      apiKey: this.config.apiKey,
      body: {
        model,
        messages,
        stream: false,
        options: { temperature: 0.2, num_predict: options.maxTokens ?? 512 },
      },
    });
    if (response.error) {
      throw new ProviderError(`Ollama: ${response.error}`, "ollama");
    }
    return {
      text: response.message?.content ?? "",
      model,
      usage: {
        inputTokens: response.prompt_eval_count,
        outputTokens: response.eval_count,
      },
    };
  }

  async embed(texts: string[]): Promise<EmbeddingResult> {
    const model = this.config.embeddingModel;
    if (!model) throw new ProviderError("Modelo de embeddings do Ollama não configurado.", "ollama");
    if (texts.length === 0) throw new ProviderError("Nenhum texto para gerar embeddings.", "ollama");
    try {
      const response = await providerJsonRequest<OllamaEmbedResponse>(this.url("/api/embed"), {
        kind: "ollama",
        headers: this.headers(),
        timeoutMs: this.config.timeoutMs ?? 60_000,
        allowPrivateNetwork: true,
        apiKey: this.config.apiKey,
        body: { model, input: texts },
      });
      if (!response.embeddings || response.embeddings.length !== texts.length) {
        throw new ProviderError("Ollama retornou uma quantidade inesperada de embeddings.", "ollama");
      }
      validateEmbeddingVectors(response.embeddings, this.config.embeddingDimensions);
      return { vectors: response.embeddings, model, dimensions: response.embeddings[0]?.length ?? 0 };
    } catch (error) {
      if (!(error instanceof ProviderError) || error.statusCode !== 404) throw error;
      // Older Ollama releases only expose /api/embeddings.
      const vectors: number[][] = [];
      for (const text of texts) {
        const response = await providerJsonRequest<OllamaLegacyEmbedResponse>(
          this.url("/api/embeddings"),
          {
            kind: "ollama",
            headers: this.headers(),
            timeoutMs: this.config.timeoutMs ?? 60_000,
            allowPrivateNetwork: true,
            apiKey: this.config.apiKey,
            body: { model, prompt: text },
          },
        );
        if (!response.embedding) {
          throw new ProviderError("Ollama não retornou embedding.", "ollama");
        }
        vectors.push(response.embedding);
      }
      validateEmbeddingVectors(vectors, this.config.embeddingDimensions);
      return { vectors, model, dimensions: vectors[0]?.length ?? 0 };
    }
  }

  async test(capability: ProviderCapability): Promise<ProviderTestResult> {
    const started = Date.now();
    let models: string[] = [];
    try {
      models = await this.listModels();
    } catch {
      // /api/tags is not required for chat/embed calls; report the real call result below.
    }
    if (capability === "chat") {
      if (!this.config.chatModel) {
        throw new ProviderError("Configure o modelo de chat antes de testar.", "ollama");
      }
      if (models.length > 0 && !models.includes(this.config.chatModel)) {
        throw new ProviderError(
          `Modelo “${this.config.chatModel}” não encontrado no Ollama. Disponíveis: ${models.slice(0, 8).join(", ")}`,
          "ollama",
        );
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
      throw new ProviderError("Configure o modelo de embeddings antes de testar.", "ollama");
    }
    if (models.length > 0 && !models.includes(this.config.embeddingModel)) {
      throw new ProviderError(
        `Modelo “${this.config.embeddingModel}” não encontrado no Ollama. Disponíveis: ${models.slice(0, 8).join(", ")}`,
        "ollama",
      );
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
