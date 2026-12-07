// src/contexts/ai-assistance/infrastructure/providers/llm/ai-provider-config.ts

/**
 * Configuración genérica del proveedor de IA activo. No se lee de variables genéricas
 * (`AI_MODEL`, `AI_REASONING_EFFORT`): se deriva de `AI_PROVIDER` y de las variables propias
 * de ese proveedor (`<PREFIJO>_MODEL`, `<PREFIJO>_REASONING_EFFORT`, ...). Así, cambiar de
 * proveedor es cambiar solo `AI_PROVIDER`, y un modelo de un proveedor nunca se envía a otro.
 */
type AiProviderConfig = {
  provider: AiProviderName;
  apiKey: string;
  model: string;
  /** `undefined`: no se envía y el modelo usa el suyo (no todos los modelos razonan). */
  reasoningEffort: string | undefined;
  timeoutMs: number | undefined;
};

type ProviderDefinition = {
  envPrefix: string;
  defaultModel: string;
  defaultReasoningEffort(model: string): string | undefined;
};

// Para añadir un proveedor: una entrada aquí y su cliente en `createLlmClient`.
const PROVIDERS = {
  groq: {
    envPrefix: "GROQ",
    defaultModel: "openai/gpt-oss-20b",
    // gpt-oss razona con `medium` por defecto: de 6 a 23 s por petición en la primera prueba
    defaultReasoningEffort: (model) => (model.startsWith("openai/gpt-oss") ? "low" : undefined),
  },
  gemini: {
    envPrefix: "GEMINI",
    // gemini-2.5-flash está deprecado (Google lo redirige a este); flash-lite es el más rápido
    defaultModel: "gemini-3.5-flash-lite",
    // `thinkingLevel` solo existe desde Gemini 3 (los 2.x responden error). Los flash-lite ya
    // razonan lo mínimo por defecto; `low` es el nivel común a todos los demás.
    defaultReasoningEffort: (model) =>
      /^gemini-([3-9]|\d{2,})/.test(model) && !model.includes("flash-lite") ? "low" : undefined,
  },
} satisfies Record<string, ProviderDefinition>;

type AiProviderName = keyof typeof PROVIDERS;
type Env = Record<string, string | undefined>;

const DERIVED_VARIABLES = ["AI_MODEL", "AI_REASONING_EFFORT"] as const;

function resolveAiProviderConfig(env: Env): AiProviderConfig | undefined {
  const provider = read(env, "AI_PROVIDER") ?? "fake";
  if (provider === "fake") return undefined;
  if (!isProviderName(provider)) {
    const valid = ["fake", ...Object.keys(PROVIDERS)].map((name) => `"${name}"`).join(", ");
    throw new Error(`AI_PROVIDER debe ser uno de ${valid} (recibido: "${provider}")`);
  }

  const definition: ProviderDefinition = PROVIDERS[provider];
  const prefix = definition.envPrefix;
  for (const name of DERIVED_VARIABLES) {
    if (read(env, name) !== undefined) {
      const specific = name.replace("AI_", `${prefix}_`);
      throw new Error(
        `${name} no se define a mano: se deriva de AI_PROVIDER. Usa ${specific} para ${provider}.`,
      );
    }
  }

  const apiKey = read(env, `${prefix}_API_KEY`);
  if (!apiKey) throw new Error(`${prefix}_API_KEY es obligatoria cuando AI_PROVIDER=${provider}`);
  const model = read(env, `${prefix}_MODEL`) ?? definition.defaultModel;

  return {
    provider,
    apiKey,
    model,
    reasoningEffort:
      read(env, `${prefix}_REASONING_EFFORT`) ?? definition.defaultReasoningEffort(model),
    timeoutMs: parseTimeout(env, `${prefix}_TIMEOUT_MS`),
  };
}

/** Resumen para el log de arranque: nunca incluye la API key. */
function describeAiProviderConfig(config: AiProviderConfig | undefined): string {
  if (!config) return "AI_PROVIDER=fake (adaptadores deterministas)";
  const effort = config.reasoningEffort ?? "el del modelo";
  return `AI_PROVIDER=${config.provider}, modelo ${config.model}, razonamiento ${effort}`;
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

export type { AiProviderConfig, AiProviderName };
export { describeAiProviderConfig, resolveAiProviderConfig };
