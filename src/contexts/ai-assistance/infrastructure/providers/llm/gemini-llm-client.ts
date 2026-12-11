// src/contexts/ai-assistance/infrastructure/providers/llm/gemini-llm-client.ts
import { AIProviderUnavailableError } from "../../../domain/errors/ai-provider-unavailable.error.js";
import type { LlmClient, LlmCompletion, LlmCompletionRequest } from "./llm-client.js";
import { LlmRequestRejectedError } from "./llm-request-rejected.error.js";

const GEMINI_API_BASE_URL = "https://generativelanguage.googleapis.com/v1beta/models";
const DEFAULT_TIMEOUT_MS = 15_000;
const MAX_DETAIL_LENGTH = 500;
const REQUEST_TIMEOUT_STATUS = 408;
const TOO_MANY_REQUESTS_STATUS = 429;

type GeminiLlmClientOptions = {
  apiKey: string;
  model: string;
  timeoutMs?: number | undefined;
  /**
   * `thinkingLevel` de Gemini (minimal/low/medium/high según el modelo). Solo lo admiten los
   * modelos 3 o posteriores: los 2.x responden error.
   */
  reasoningEffort?: string | undefined;
  fetchFn?: typeof fetch;
};

type GeminiErrorBody = {
  error?: { message?: unknown };
};

type GeminiPart = { text?: unknown; thought?: unknown };

type GeminiGenerateResponse = {
  candidates?: Array<{ content?: { parts?: GeminiPart[] }; finishReason?: unknown }>;
  promptFeedback?: { blockReason?: unknown };
  usageMetadata?: {
    promptTokenCount?: unknown;
    candidatesTokenCount?: unknown;
    thoughtsTokenCount?: unknown;
  };
};

/**
 * Cliente de Gemini por su API nativa `generateContent`, con `fetch` nativo y sin SDK. La key
 * va en la cabecera `x-goog-api-key` y nunca en la URL, para que no acabe en logs.
 */
class GeminiLlmClient implements LlmClient {
  private readonly apiKey: string;
  private readonly model: string;
  private readonly timeoutMs: number;
  private readonly fetchFn: typeof fetch;
  readonly reasoningEffort: string | undefined;

  constructor(options: GeminiLlmClientOptions) {
    if (options.apiKey.trim().length === 0) {
      throw new Error("GEMINI_API_KEY es obligatoria para usar Gemini");
    }
    this.apiKey = options.apiKey.trim();
    this.model = options.model;
    this.timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    this.fetchFn = options.fetchFn ?? fetch;
    this.reasoningEffort = options.reasoningEffort;
  }

  async complete(request: LlmCompletionRequest): Promise<LlmCompletion> {
    const response = await this.send(request);

    if (
      response.status === REQUEST_TIMEOUT_STATUS ||
      response.status === TOO_MANY_REQUESTS_STATUS ||
      response.status >= 500
    ) {
      const detail = await this.readError(response);
      throw new AIProviderUnavailableError(`Gemini respondió ${response.status}: ${detail}`);
    }
    if (!response.ok) {
      throw new LlmRequestRejectedError("Gemini", response.status, await this.readError(response));
    }

    const body = await this.readJson(response);
    // Los motivos de bloqueo y de corte son códigos del proveedor: nunca repiten el texto.
    const blockReason = body.promptFeedback?.blockReason;
    if (typeof blockReason === "string") {
      throw new AIProviderUnavailableError(`Gemini bloqueó el texto (${blockReason})`);
    }

    const candidate = body.candidates?.[0];
    const finishReason = candidate?.finishReason;
    if (typeof finishReason === "string" && finishReason !== "STOP") {
      throw new AIProviderUnavailableError(`Gemini cortó la respuesta (${finishReason})`);
    }

    const text = (candidate?.content?.parts ?? [])
      .filter((part) => part.thought !== true && typeof part.text === "string")
      .map((part) => part.text)
      .join("");
    if (text.length === 0) {
      throw new AIProviderUnavailableError("Gemini respondió sin contenido de texto");
    }

    return { text, usage: toUsage(body.usageMetadata) };
  }

  private async send(request: LlmCompletionRequest): Promise<Response> {
    // `temperature` no se envía: Gemini 3.6 o posterior la ignora y anuncia que la rechazará.
    // La salida queda acotada por el esquema JSON y se valida antes de construir los VOs.
    const generationConfig: Record<string, unknown> = { maxOutputTokens: request.maxTokens };
    if (request.jsonSchema) {
      generationConfig.responseMimeType = "application/json";
      generationConfig.responseJsonSchema = request.jsonSchema.schema;
    }
    if (this.reasoningEffort !== undefined) {
      generationConfig.thinkingConfig = { thinkingLevel: this.reasoningEffort.toUpperCase() };
    }

    const body = {
      systemInstruction: { parts: [{ text: request.system }] },
      contents: [{ role: "user", parts: toUserParts(request) }],
      generationConfig,
    };

    try {
      return await this.fetchFn(
        `${GEMINI_API_BASE_URL}/${encodeURIComponent(this.model)}:generateContent`,
        {
          method: "POST",
          headers: {
            "x-goog-api-key": this.apiKey,
            "Content-Type": "application/json",
          },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(this.timeoutMs),
        },
      );
    } catch (error) {
      // red caída o timeout (AbortSignal): fallo pasajero del proveedor
      throw new AIProviderUnavailableError(error);
    }
  }

  private async readJson(response: Response): Promise<GeminiGenerateResponse> {
    try {
      return (await response.json()) as GeminiGenerateResponse;
    } catch {
      throw new AIProviderUnavailableError("Gemini respondió un cuerpo que no es JSON");
    }
  }

  private async readError(response: Response): Promise<string> {
    let message = "sin detalle";
    try {
      const text = await response.text();
      message = text;
      try {
        const parsed = JSON.parse(text) as GeminiErrorBody;
        if (typeof parsed.error?.message === "string") message = parsed.error.message;
      } catch {
        // cuerpo que no es JSON: se usa el texto tal cual
      }
    } catch {
      // sin cuerpo legible
    }
    return message.replaceAll(this.apiKey, "[redacted]").slice(0, MAX_DETAIL_LENGTH);
  }
}

function toUserParts({ user, image }: LlmCompletionRequest) {
  const text = { text: user };
  if (!image) return [text];
  return [{ inlineData: { mimeType: image.mimeType, data: image.data } }, text];
}

function toUsage(usage: GeminiGenerateResponse["usageMetadata"]): LlmCompletion["usage"] {
  if (typeof usage?.promptTokenCount !== "number") return undefined;
  if (typeof usage.candidatesTokenCount !== "number") return undefined;
  // los tokens de razonamiento se facturan como salida
  const thoughts = typeof usage.thoughtsTokenCount === "number" ? usage.thoughtsTokenCount : 0;
  return {
    inputTokens: usage.promptTokenCount,
    outputTokens: usage.candidatesTokenCount + thoughts,
  };
}

export type { GeminiLlmClientOptions };
export { GeminiLlmClient };
