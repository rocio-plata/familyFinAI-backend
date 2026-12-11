// src/contexts/ai-assistance/infrastructure/providers/llm/llm-client.ts

type LlmJsonSchema = {
  name: string;
  schema: Record<string, unknown>;
};

type LlmImage = {
  mimeType: string;
  /** Bytes de la imagen en base64. */
  data: string;
};

type LlmCompletionRequest = {
  system: string;
  user: string;
  /** Imagen que acompaña al mensaje; exige un modelo con visión. */
  image?: LlmImage;
  maxTokens: number;
  temperature?: number;
  /** Si está presente, el proveedor debe responder JSON que cumpla el esquema. */
  jsonSchema?: LlmJsonSchema;
};

type LlmUsage = {
  inputTokens: number;
  outputTokens: number;
};

type LlmCompletion = {
  text: string;
  usage?: LlmUsage | undefined;
};

/**
 * Cliente de un modelo de lenguaje, independiente del proveedor. Vive en infraestructura:
 * el dominio pide capacidades (p. ej. `NaturalLanguageParserPort`), no habla con modelos.
 *
 * Las implementaciones lanzan `AIProviderUnavailableError` ante fallos pasajeros (red,
 * timeout, límite de uso, error del proveedor) y `LlmRequestRejectedError` cuando el
 * proveedor rechaza la petición por configuración (key inválida, modelo inexistente).
 */
interface LlmClient {
  complete(request: LlmCompletionRequest): Promise<LlmCompletion>;
}

export type { LlmClient, LlmCompletion, LlmCompletionRequest, LlmImage, LlmJsonSchema, LlmUsage };
