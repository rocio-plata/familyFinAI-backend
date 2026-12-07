// src/contexts/ai-assistance/infrastructure/providers/llm/groq-llm-client.ts
import { AIProviderUnavailableError } from "../../../domain/errors/ai-provider-unavailable.error.js";
import type { LlmClient, LlmCompletion, LlmCompletionRequest } from "./llm-client.js";
import { LlmRequestRejectedError } from "./llm-request-rejected.error.js";

const GROQ_CHAT_COMPLETIONS_URL = "https://api.groq.com/openai/v1/chat/completions";
const DEFAULT_TIMEOUT_MS = 15_000;
const MAX_DETAIL_LENGTH = 200;

type GroqLlmClientOptions = {
  apiKey: string;
  model: string;
  timeoutMs?: number | undefined;
  fetchFn?: typeof fetch;
};

type GroqChatResponse = {
  choices?: Array<{ message?: { content?: unknown } }>;
  usage?: { prompt_tokens?: unknown; completion_tokens?: unknown };
};

/** Cliente de Groq por su API compatible con OpenAI, con `fetch` nativo y sin SDK. */
class GroqLlmClient implements LlmClient {
  private readonly apiKey: string;
  private readonly model: string;
  private readonly timeoutMs: number;
  private readonly fetchFn: typeof fetch;

  constructor(options: GroqLlmClientOptions) {
    if (options.apiKey.trim().length === 0) {
      throw new Error("GROQ_API_KEY es obligatoria para usar Groq");
    }
    this.apiKey = options.apiKey.trim();
    this.model = options.model;
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.fetchFn = options.fetchFn ?? fetch;
  }

  async complete(request: LlmCompletionRequest): Promise<LlmCompletion> {
    const response = await this.send(request);

    if (response.status === 429 || response.status >= 500) {
      throw new AIProviderUnavailableError(
        `Groq respondió ${response.status}: ${await this.errorDetail(response)}`,
      );
    }
    if (!response.ok) {
      throw new LlmRequestRejectedError("Groq", response.status, await this.errorDetail(response));
    }

    const body = await this.readJson(response);
    const content = body.choices?.[0]?.message?.content;
    if (typeof content !== "string") {
      throw new AIProviderUnavailableError("Groq respondió sin contenido de texto");
    }

    return { text: content, usage: toUsage(body.usage) };
  }

  private async send(request: LlmCompletionRequest): Promise<Response> {
    const body: Record<string, unknown> = {
      model: this.model,
      messages: [
        { role: "system", content: request.system },
        { role: "user", content: request.user },
      ],
      max_completion_tokens: request.maxTokens,
    };
    if (request.temperature !== undefined) body.temperature = request.temperature;
    if (request.jsonSchema) {
      body.response_format = {
        type: "json_schema",
        json_schema: {
          name: request.jsonSchema.name,
          strict: true,
          schema: request.jsonSchema.schema,
        },
      };
    }

    try {
      return await this.fetchFn(GROQ_CHAT_COMPLETIONS_URL, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (error) {
      // red caída o timeout (AbortSignal): fallo pasajero del proveedor
      throw new AIProviderUnavailableError(error);
    }
  }

  private async readJson(response: Response): Promise<GroqChatResponse> {
    try {
      return (await response.json()) as GroqChatResponse;
    } catch {
      throw new AIProviderUnavailableError("Groq respondió un cuerpo que no es JSON");
    }
  }

  private async errorDetail(response: Response): Promise<string> {
    let detail: string;
    try {
      const text = await response.text();
      try {
        const parsed = JSON.parse(text) as { error?: { message?: unknown } };
        detail = typeof parsed.error?.message === "string" ? parsed.error.message : text;
      } catch {
        detail = text;
      }
    } catch {
      detail = "sin detalle";
    }
    return detail.replaceAll(this.apiKey, "[redacted]").slice(0, MAX_DETAIL_LENGTH);
  }
}

function toUsage(usage: GroqChatResponse["usage"]): LlmCompletion["usage"] {
  if (typeof usage?.prompt_tokens !== "number" || typeof usage.completion_tokens !== "number") {
    return undefined;
  }
  return { inputTokens: usage.prompt_tokens, outputTokens: usage.completion_tokens };
}

export type { GroqLlmClientOptions };
export { GroqLlmClient, LlmRequestRejectedError };
