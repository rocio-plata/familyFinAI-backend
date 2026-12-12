// src/contexts/ai-assistance/infrastructure/providers/llm/ai-provider-config.ts

/**
 * Configuración genérica de un proveedor de IA. El texto (`AI_PROVIDER`) y los recibos
 * (`AI_RECEIPT_PROVIDER`) se eligen por separado. No se lee de variables genéricas
 * (`AI_MODEL`, ...): se deriva de las variables propias del proveedor (`<PREFIJO>_MODEL`,
 * `<PREFIJO>_RECEIPT_MODEL`, ...), de modo que un modelo de un proveedor nunca se envía a otro.
 */
type AiProviderConfig = {
  provider: AiProviderName;
  apiKey: string;
  model: string;
  /** `undefined`: no se envía y el modelo usa el suyo (no todos los modelos razonan). */
  reasoningEffort: string | undefined;
  timeoutMs: number | undefined;
};

type ProviderModel = {
  defaultModel: string;
  defaultReasoningEffort(model: string): string | undefined;
};

type ProviderDefinition = {
  envPrefix: string;
  text: ProviderModel;
  /** Los recibos necesitan un modelo que lea imágenes. */
  receipt: ProviderModel;
  /** El Asistente necesita un modelo que siga bien un esquema JSON y redacte en español. */
  assistant: ProviderModel;
};

/** Cada capacidad elige su proveedor y modelo por separado. */
type AiCapability = "text" | "receipt" | "assistant";

const CAPABILITIES = {
  text: {
    providerVariable: "AI_PROVIDER",
    derivedVariables: ["AI_MODEL", "AI_REASONING_EFFORT"],
    infix: "",
    defaultTimeoutMs: undefined,
  },
  receipt: {
    providerVariable: "AI_RECEIPT_PROVIDER",
    derivedVariables: ["AI_RECEIPT_MODEL", "AI_RECEIPT_REASONING_EFFORT"],
    infix: "RECEIPT_",
    // leer una imagen tarda más que una frase
    defaultTimeoutMs: 30_000,
  },
  assistant: {
    providerVariable: "AI_ASSISTANT_PROVIDER",
    derivedVariables: ["AI_ASSISTANT_MODEL", "AI_ASSISTANT_REASONING_EFFORT"],
    infix: "ASSISTANT_",
    // son dos llamadas al modelo (consulta y redacción); el tope de la app es 30 s en total
    defaultTimeoutMs: 15_000,
  },
} as const;

// `thinkingLevel` solo existe desde Gemini 3 (los 2.x responden error). Los flash-lite ya
// razonan lo mínimo por defecto; `low` es el nivel común a todos los demás.
const geminiModel: ProviderModel = {
  // gemini-2.5-flash está deprecado (Google lo redirige a este); flash-lite es el más rápido
  defaultModel: "gemini-3.5-flash-lite",
  defaultReasoningEffort: (model) =>
    /^gemini-([3-9]|\d{2,})/.test(model) && !model.includes("flash-lite") ? "low" : undefined,
};

// Para añadir un proveedor: una entrada aquí y su cliente en `createLlmClient`.
const PROVIDERS = {
  groq: {
    envPrefix: "GROQ",
    text: {
      defaultModel: "openai/gpt-oss-20b",
      // gpt-oss razona con `medium` por defecto: de 6 a 23 s por petición en la primera prueba
      defaultReasoningEffort: (model) => (model.startsWith("openai/gpt-oss") ? "low" : undefined),
    },
    receipt: {
      // modelo en "preview" en Groq: puede retirarse con poco aviso
      defaultModel: "qwen/qwen3.8-27b",
      defaultReasoningEffort: (model) => (model.startsWith("qwen/") ? "none" : undefined),
    },
    assistant: {
      defaultModel: "openai/gpt-oss-120b",
      defaultReasoningEffort: (model) => (model.startsWith("openai/gpt-oss") ? "low" : undefined),
    },
  },
  gemini: { envPrefix: "GEMINI", text: geminiModel, receipt: geminiModel, assistant: geminiModel },
} satisfies Record<string, ProviderDefinition>;

type AiProviderName = keyof typeof PROVIDERS;
type Env = Record<string, string | undefined>;

function resolveAiProviderConfig(
  env: Env,
  capability: AiCapability = "text",
): AiProviderConfig | undefined {
  const { providerVariable, derivedVariables, infix, defaultTimeoutMs } = CAPABILITIES[capability];
  const provider = read(env, providerVariable) ?? "fake";
  if (provider === "fake") return undefined;
  if (!isProviderName(provider)) {
    const valid = ["fake", ...Object.keys(PROVIDERS)].map((name) => `"${name}"`).join(", ");
    throw new Error(`${providerVariable} debe ser uno de ${valid} (recibido: "${provider}")`);
  }

  const definition: ProviderDefinition = PROVIDERS[provider];
  const prefix = definition.envPrefix;
  for (const name of derivedVariables) {
    if (read(env, name) !== undefined) {
      const specific = name.replace("AI_", `${prefix}_`);
      throw new Error(
        `${name} no se define a mano: se deriva de ${providerVariable}. ` +
          `Usa ${specific} para ${provider}.`,
      );
    }
  }

  const apiKey = read(env, `${prefix}_API_KEY`);
  if (!apiKey) {
    throw new Error(`${prefix}_API_KEY es obligatoria cuando ${providerVariable}=${provider}`);
  }
  const defaults = definition[capability];
  const variable = (name: string) => `${prefix}_${infix}${name}`;
  const model = read(env, variable("MODEL")) ?? defaults.defaultModel;

  return {
    provider,
    apiKey,
    model,
    reasoningEffort:
      read(env, variable("REASONING_EFFORT")) ?? defaults.defaultReasoningEffort(model),
    timeoutMs: parseTimeout(env, variable("TIMEOUT_MS")) ?? defaultTimeoutMs,
  };
}

/** Resumen para el log de arranque: nunca incluye la API key. */
function describeAiProviderConfig(
  config: AiProviderConfig | undefined,
  capability: AiCapability = "text",
): string {
  const { providerVariable } = CAPABILITIES[capability];
  if (!config) return `${providerVariable}=fake (adaptadores deterministas)`;
  const effort = config.reasoningEffort ?? "el del modelo";
  return `${providerVariable}=${config.provider}, modelo ${config.model}, razonamiento ${effort}`;
}

function isProviderName(value: string): value is AiProviderName {
  return Object.hasOwn(PROVIDERS, value);
}

function read(env: Env, name: string): string | undefined {
  const value = env[name]?.trim();
  return value ? value : undefined;
}

function parseTimeout(env: Env, name: string): number | undefined {
  const raw = read(env, name);
  if (raw === undefined) return undefined;
  const value = Number(raw);
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error(`${name} debe ser un entero positivo en milisegundos`);
  }
  return value;
}

export type { AiCapability, AiProviderConfig, AiProviderName };
export { describeAiProviderConfig, resolveAiProviderConfig };
