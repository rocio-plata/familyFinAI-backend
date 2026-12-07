// tests/unit/contexts/ai-assistance/infrastructure/ai-provider-config.test.ts
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  describeAiProviderConfig,
  resolveAiProviderConfig,
} from "../../../../../src/contexts/ai-assistance/infrastructure/providers/llm/ai-provider-config.js";

describe("resolveAiProviderConfig", () => {
  test("sin AI_PROVIDER usa fake y no resuelve configuración de proveedor", () => {
    assert.equal(resolveAiProviderConfig({}), undefined);
    assert.equal(resolveAiProviderConfig({ AI_PROVIDER: "fake", GROQ_API_KEY: "k" }), undefined);
  });

  test("resuelve la configuración genérica desde las variables del proveedor activo", () => {
    const config = resolveAiProviderConfig({
      AI_PROVIDER: "groq",
      GROQ_API_KEY: " k ",
      GROQ_MODEL: "qwen/qwen3.8-27b",
      GROQ_REASONING_EFFORT: "medium",
      GROQ_TIMEOUT_MS: "8000",
    });

    assert.deepEqual(config, {
      provider: "groq",
      apiKey: "k",
      model: "qwen/qwen3.8-27b",
      reasoningEffort: "medium",
      timeoutMs: 8000,
    });
  });

  test("usa los valores por defecto del proveedor cuando faltan sus variables", () => {
    const config = resolveAiProviderConfig({ AI_PROVIDER: "groq", GROQ_API_KEY: "k" });

    assert.equal(config?.model, "openai/gpt-oss-20b");
    assert.equal(config?.reasoningEffort, "low");
    assert.equal(config?.timeoutMs, undefined);
  });

  test("solo pone razonamiento bajo por defecto en modelos que lo admiten", () => {
    const config = resolveAiProviderConfig({
      AI_PROVIDER: "groq",
      GROQ_API_KEY: "k",
      GROQ_MODEL: "llama-3.1-8b-instant",
    });

    assert.equal(config?.reasoningEffort, undefined);
  });

  test("ignora las variables de otro proveedor", () => {
    const config = resolveAiProviderConfig({
      AI_PROVIDER: "groq",
      GROQ_API_KEY: "k",
      OPENAI_MODEL: "gpt-5",
    });

    assert.equal(config?.model, "openai/gpt-oss-20b");
  });

  test("falla al arrancar si se definen a mano AI_MODEL o AI_REASONING_EFFORT", () => {
    for (const name of ["AI_MODEL", "AI_REASONING_EFFORT"]) {
      assert.throws(
        () => resolveAiProviderConfig({ AI_PROVIDER: "groq", GROQ_API_KEY: "k", [name]: "x" }),
        new RegExp(`${name}.*GROQ_`),
      );
    }
  });

  test("falla al arrancar si falta la key del proveedor activo", () => {
    assert.throws(() => resolveAiProviderConfig({ AI_PROVIDER: "groq" }), /GROQ_API_KEY/);
  });

  test("rechaza un proveedor desconocido", () => {
    assert.throws(() => resolveAiProviderConfig({ AI_PROVIDER: "grok" }), /AI_PROVIDER/);
  });

  test("rechaza un timeout que no es un entero positivo", () => {
    assert.throws(
      () =>
        resolveAiProviderConfig({ AI_PROVIDER: "groq", GROQ_API_KEY: "k", GROQ_TIMEOUT_MS: "abc" }),
      /GROQ_TIMEOUT_MS/,
    );
  });
});

describe("describeAiProviderConfig", () => {
  test("resume la configuración para el log sin la API key", () => {
    const text = describeAiProviderConfig(
      resolveAiProviderConfig({ AI_PROVIDER: "groq", GROQ_API_KEY: "secreta" }),
    );

    assert.match(text, /groq/);
    assert.match(text, /openai\/gpt-oss-20b/);
    assert.match(text, /low/);
    assert.doesNotMatch(text, /secreta/);
    assert.equal(
      describeAiProviderConfig(undefined),
      "AI_PROVIDER=fake (adaptadores deterministas)",
    );
  });
});
