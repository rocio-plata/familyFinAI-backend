// src/contexts/ai-assistance/infrastructure/providers/llm/create-llm-client.ts
import type { AiProviderConfig } from "./ai-provider-config.js";
import { GeminiLlmClient } from "./gemini-llm-client.js";
import { GroqLlmClient } from "./groq-llm-client.js";
import type { LlmClient } from "./llm-client.js";

/**
 * Crea el cliente del proveedor resuelto. Sin configuración (`AI_PROVIDER=fake`) devuelve
 * `undefined` y el módulo usa los adaptadores deterministas.
 */
function createLlmClient(config: AiProviderConfig | undefined): LlmClient | undefined {
  if (!config) return undefined;
  switch (config.provider) {
    case "groq":
      return new GroqLlmClient({
        apiKey: config.apiKey,
        model: config.model,
        reasoningEffort: config.reasoningEffort,
        timeoutMs: config.timeoutMs,
      });
    case "gemini":
      return new GeminiLlmClient({
        apiKey: config.apiKey,
        model: config.model,
        reasoningEffort: config.reasoningEffort,
        timeoutMs: config.timeoutMs,
      });
  }
}

export { createLlmClient };
