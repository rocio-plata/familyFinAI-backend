// src/contexts/ai-assistance/infrastructure/providers/llm/llm-client-from-env.ts
import { GroqLlmClient } from "./groq-llm-client.js";
import type { LlmClient } from "./llm-client.js";

const DEFAULT_GROQ_MODEL = "openai/gpt-oss-20b";

type AiProviderEnv = {
  AI_PROVIDER?: string;
  GROQ_API_KEY?: string;
  GROQ_MODEL?: string;
  GROQ_TIMEOUT_MS?: string;
  GROQ_REASONING_EFFORT?: string;
};

/**
 * Elige el proveedor de IA de forma explícita. `fake` (predeterminado) devuelve `undefined`
 * y el módulo usa los adaptadores deterministas. Una configuración incompleta lanza al
 * arrancar: nunca se vuelve en silencio al proveedor fake.
 */
function createLlmClientFromEnv(env: AiProviderEnv): LlmClient | undefined {
  const provider = env.AI_PROVIDER?.trim() || "fake";

  if (provider === "fake") return undefined;

  if (provider === "groq") {
    const apiKey = env.GROQ_API_KEY?.trim();
    if (!apiKey) throw new Error("GROQ_API_KEY es obligatoria cuando AI_PROVIDER=groq");
    const model = env.GROQ_MODEL?.trim() || DEFAULT_GROQ_MODEL;
    return new GroqLlmClient({
      apiKey,
      model,
      timeoutMs: parseTimeout(env.GROQ_TIMEOUT_MS),
      reasoningEffort: env.GROQ_REASONING_EFFORT?.trim() || defaultReasoningEffort(model),
    });
  }

  throw new Error(`AI_PROVIDER debe ser "fake" o "groq" (recibido: "${provider}")`);
}

/** gpt-oss razona con esfuerzo `medium` por defecto: lento (varios segundos) para extraer un gasto. */
function defaultReasoningEffort(model: string): string | undefined {
  return model.startsWith("openai/gpt-oss") ? "low" : undefined;
}

function parseTimeout(raw: string | undefined): number | undefined {
  if (raw === undefined || raw.trim() === "") return undefined;
  const value = Number(raw);
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error("GROQ_TIMEOUT_MS debe ser un entero positivo en milisegundos");
  }
  return value;
}

export type { AiProviderEnv };
export { createLlmClientFromEnv, DEFAULT_GROQ_MODEL };
