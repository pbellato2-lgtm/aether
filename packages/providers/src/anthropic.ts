import { providerJsonRequest } from "./http.js";
import {
  ProviderAdapter,
  ProviderError,
  type ChatMessage,
  type ChatResult,
  type EmbeddingResult,
  type ProviderCapability,
  type ProviderTestResult,
} from "./types.js";

interface AnthropicMessageResponse {
  content?: Array<{ type?: string; text?: string }>;
  model?: string;
  usage?: { input_tokens?: number; output_tokens?: number };
}

interface AnthropicModelsResponse {
  data?: Array<{ id?: string }>;
}

export class AnthropicAdapter extends ProviderAdapter {
  capabilities(): ProviderCapability[] {
    return ["chat"];
  }

  private headers(): Record<string, string> {
    if (!this.config.apiKey) {
      throw new ProviderError("API key da Anthropic não configurada.", "anthropic");
    }
    return {
      "x-api-key": this.config.apiKey,
      "anthropic-version": "2023-06-01",
    };
  }

  private url(path: string): string {
    return `${this.config.baseUrl}${path}`;
  }

  async listModels(): Promise<string[]> {
    const response = await providerJsonRequest<AnthropicModelsResponse>(this.url("/models"), {
      method: "GET",
      kind: "anthropic",
      headers: this.headers(),
      timeoutMs: 15_000,
      apiKey: this.config.apiKey,
    });
    return (response.data ?? []).map((model) => model.id ?? "").filter(Boolean);
  }

  async chat(messages: ChatMessage[], options: { maxTokens?: number } = {}): Promise<ChatResult> {
    const headers = this.headers();
    if (!this.config.chatModel) {
      throw new ProviderError("Modelo de chat da Anthropic não configurado.", "anthropic");
    }
    const system = messages
      .filter((message) => message.role === "system")
      .map((message) => message.content)
      .join("\n\n");
    const anthropicMessages = messages
      .filter((message) => message.role !== "system")
      .map((message) => ({ role: message.role, content: message.content }));
    const response = await providerJsonRequest<AnthropicMessageResponse>(
      this.url("/messages"),
      {
        kind: "anthropic",
        headers,
        timeoutMs: this.config.timeoutMs ?? 90_000,
        apiKey: this.config.apiKey,
        body: {
          model: this.config.chatModel,
          max_tokens: options.maxTokens ?? 512,
          temperature: 0.2,
          ...(system ? { system } : {}),
          messages: anthropicMessages,
        },
      },
    );
    const text = (response.content ?? [])
      .filter((block) => block.type === "text" || block.text)
      .map((block) => block.text ?? "")
      .join("\n");
    return {
      text,
      model: response.model ?? this.config.chatModel,
      usage: {
        inputTokens: response.usage?.input_tokens,
        outputTokens: response.usage?.output_tokens,
      },
    };
  }

  async embed(): Promise<EmbeddingResult> {
    throw new ProviderError(
      "A Anthropic não oferece uma API de embeddings. Configure outro provedor para embeddings.",
      "anthropic",
    );
  }

  async test(capability: ProviderCapability): Promise<ProviderTestResult> {
    if (capability !== "chat") {
      throw new ProviderError("A Anthropic só suporta geração de texto no Aether.", "anthropic");
    }
    const started = Date.now();
    let models: string[] = [];
    try {
      models = await this.listModels();
    } catch {
      // Model listing is optional.
    }
    if (!this.config.chatModel) {
      throw new ProviderError("Configure o modelo de chat antes de testar.", "anthropic");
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
}
