// src/contexts/ai-assistance/infrastructure/providers/llm/groq-llm-client.ts
import { AIProviderUnavailableError } from "../../../domain/errors/ai-provider-unavailable.error.js";
import type { LlmClient, LlmCompletion, LlmCompletionRequest } from "./llm-client.js";
import { LlmRequestRejectedError } from "./llm-request-rejected.error.js";

const GROQ_CHAT_COMPLETIONS_URL = "https://api.groq.com/openai/v1/chat/completions";
const DEFAULT_TIMEOUT_MS = 15_000;
const MAX_DETAIL_LENGTH = 500;
const SCHEMA_VALIDATION_FAILED = "json_validate_failed";

type GroqLlmClientOptions = {
  apiKey: string;
  model: string;
  timeoutMs?: number | undefined;
  /** `reasoning_effort` de Groq; cada modelo admite valores distintos (gpt-oss: low/medium/high). */
  reasoningEffort?: string | undefined;
  fetchFn?: typeof fetch;
};

type GroqErrorBody = {
  error?: { message?: unknown; code?: unknown };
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
  readonly reasoningEffort: string | undefined;

  constructor(options: GroqLlmClientOptions) {
    if (options.apiKey.trim().length === 0) {
      throw new Error("GROQ_API_KEY es obligatoria para usar Groq");
    }
    this.apiKey = options.apiKey.trim();
    this.model = options.model;
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.fetchFn = options.fetchFn ?? fetch;
    this.reasoningEffort = options.reasoningEffort;
  }

  async complete(request: LlmCompletionRequest): Promise<LlmCompletion> {
    const response = await this.send(request);

    if (response.status === 429 || response.status >= 500) {
      const error = await this.readError(response);
      throw new AIProviderUnavailableError(`Groq respondió ${response.status}: ${error.message}`);
    }
    if (!response.ok) {
      const error = await this.readError(response);
      // el modelo generó JSON fuera del esquema: fallo de generación, no de configuración.
      // `failed_generation` no se registra porque contiene el texto del usuario.
      if (
        error.code === SCHEMA_VALIDATION_FAILED ||
        error.message.includes("does not match the expected schema")
      ) {
        throw new AIProviderUnavailableError(
          `Groq generó una respuesta fuera del esquema: ${error.message}`,
        );
      }
      throw new LlmRequestRejectedError("Groq", response.status, error.message);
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
        { role: "user", content: toUserContent(request) },
      ],
      max_completion_tokens: request.maxTokens,
    };
    if (request.temperature !== undefined) body.temperature = request.temperature;
    if (this.reasoningEffort !== undefined) body.reasoning_effort = this.reasoningEffort;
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

  private async readError(response: Response): Promise<{ message: string; code?: string }> {
    let message = "sin detalle";
    let code: string | undefined;
    try {
      const text = await response.text();
      message = text;
      try {
        const parsed = JSON.parse(text) as GroqErrorBody;
        if (typeof parsed.error?.message === "string") message = parsed.error.message;
        if (typeof parsed.error?.code === "string") code = parsed.error.code;
      } catch {
        // cuerpo que no es JSON: se usa el texto tal cual
      }
    } catch {
      // sin cuerpo legible
    }
    const safe = message.replaceAll(this.apiKey, "[redacted]").slice(0, MAX_DETAIL_LENGTH);
    return code === undefined ? { message: safe } : { message: safe, code };
  }
}

function toUserContent({ user, image }: LlmCompletionRequest) {
  if (!image) return user;
  return [
    { type: "text", text: user },
    { type: "image_url", image_url: { url: `data:${image.mimeType};base64,${image.data}` } },
  ];
}

function toUsage(usage: GroqChatResponse["usage"]): LlmCompletion["usage"] {
  if (typeof usage?.prompt_tokens !== "number" || typeof usage.completion_tokens !== "number") {
    return undefined;
  }
  return { inputTokens: usage.prompt_tokens, outputTokens: usage.completion_tokens };
}

export type { GroqLlmClientOptions };
export { GroqLlmClient, LlmRequestRejectedError };
