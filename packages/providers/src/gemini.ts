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

interface GeminiChatResponse {
  candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
}

interface GeminiEmbeddingResponse {
  embeddings?: Array<{ values?: number[] }>;
}

interface GeminiModelsResponse {
  models?: Array<{ name?: string }>;
}

export class GeminiAdapter extends ProviderAdapter {
  capabilities(): ProviderCapability[] {
    return ["chat", "embeddings"];
  }

  private headers(): Record<string, string> {
    if (!this.config.apiKey) {
      throw new ProviderError("API key do Gemini não configurada.", "gemini");
    }
    return { "x-goog-api-key": this.config.apiKey };
  }

  private url(path: string): string {
    return `${this.config.baseUrl}${path}`;
  }

  async listModels(): Promise<string[]> {
    const response = await providerJsonRequest<GeminiModelsResponse>(this.url("/models"), {
      method: "GET",
      kind: "gemini",
      headers: this.headers(),
      timeoutMs: 15_000,
      apiKey: this.config.apiKey,
    });
    return (response.models ?? [])
      .map((model) => (model.name ?? "").replace(/^models\//, ""))
      .filter(Boolean);
  }

  async chat(messages: ChatMessage[], options: { maxTokens?: number } = {}): Promise<ChatResult> {
    const headers = this.headers();
    if (!this.config.chatModel) {
      throw new ProviderError("Modelo de chat do Gemini não configurado.", "gemini");
    }
    const system = messages
      .filter((message) => message.role === "system")
      .map((message) => message.content)
      .join("\n\n");
    const contents = messages
      .filter((message) => message.role !== "system")
      .map((message) => ({
        role: message.role === "assistant" ? "model" : "user",
        parts: [{ text: message.content }],
      }));
    const response = await providerJsonRequest<GeminiChatResponse>(
      this.url(`/models/${encodeURIComponent(this.config.chatModel)}:generateContent`),
      {
        kind: "gemini",
        headers,
        timeoutMs: this.config.timeoutMs ?? 90_000,
        apiKey: this.config.apiKey,
        body: {
          contents,
          ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
          generationConfig: {
            temperature: 0.2,
            maxOutputTokens: options.maxTokens ?? 512,
          },
        },
      },
    );
    const text = (response.candidates?.[0]?.content?.parts ?? [])
      .map((part) => part.text ?? "")
      .join("");
    return {
      text,
      model: this.config.chatModel,
      usage: {
        inputTokens: response.usageMetadata?.promptTokenCount,
        outputTokens: response.usageMetadata?.candidatesTokenCount,
      },
    };
  }

  async embed(texts: string[]): Promise<EmbeddingResult> {
    const headers = this.headers();
    if (!this.config.embeddingModel) {
      throw new ProviderError("Modelo de embeddings do Gemini não configurado.", "gemini");
    }
    if (texts.length === 0) {
      throw new ProviderError("Nenhum texto para gerar embeddings.", "gemini");
    }
    const model = this.config.embeddingModel;
    const response = await providerJsonRequest<GeminiEmbeddingResponse>(
      this.url(`/models/${encodeURIComponent(model)}:batchEmbedContents`),
      {
        kind: "gemini",
        headers,
        timeoutMs: this.config.timeoutMs ?? 60_000,
        apiKey: this.config.apiKey,
        body: {
          requests: texts.map((text) => ({
            model: `models/${model}`,
            content: { parts: [{ text }] },
          })),
        },
      },
    );
    const vectors = (response.embeddings ?? []).map((embedding) => embedding.values ?? []);
    if (vectors.length !== texts.length) {
      throw new ProviderError("Gemini retornou uma quantidade inesperada de embeddings.", "gemini");
    }
    validateEmbeddingVectors(vectors, this.config.embeddingDimensions);
    return { vectors, model, dimensions: vectors[0]?.length ?? 0 };
  }

  async test(capability: ProviderCapability): Promise<ProviderTestResult> {
    const started = Date.now();
    let models: string[] = [];
    try {
      models = await this.listModels();
    } catch {
      // Model listing is optional for compatibility.
    }
    if (capability === "chat") {
      if (!this.config.chatModel) {
        throw new ProviderError("Configure o modelo de chat antes de testar.", "gemini");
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
      throw new ProviderError("Configure o modelo de embeddings antes de testar.", "gemini");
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
