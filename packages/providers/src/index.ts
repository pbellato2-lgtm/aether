import type { ProviderCapability, ProviderKind } from "@aether/core";
import { AnthropicAdapter } from "./anthropic.js";
import { GeminiAdapter } from "./gemini.js";
import { OllamaAdapter } from "./ollama.js";
import { OpenAICompatibleAdapter } from "./openai.js";
import {
  ProviderAdapter,
  defaultBaseUrl,
  providerCapabilities,
  type ProviderConfig,
} from "./types.js";

export * from "./types.js";
export * from "./url-safety.js";
export { providerJsonRequest } from "./http.js";

export function createProviderAdapter(config: ProviderConfig): ProviderAdapter {
  const baseUrl = config.baseUrl || defaultBaseUrl(config.kind);
  const normalized: ProviderConfig = { ...config, baseUrl };
  switch (config.kind) {
    case "ollama":
      return new OllamaAdapter(normalized);
    case "anthropic":
      return new AnthropicAdapter(normalized);
    case "gemini":
      return new GeminiAdapter(normalized);
    case "openai":
    case "openai_compatible":
      return new OpenAICompatibleAdapter(normalized);
  }
}

export function capabilitiesFor(kind: ProviderKind): ProviderCapability[] {
  return providerCapabilities(kind);
}

export function supportsCapability(kind: ProviderKind, capability: ProviderCapability): boolean {
  return providerCapabilities(kind).includes(capability);
}
