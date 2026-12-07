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

  test("resuelve gemini desde sus propias variables", () => {
    const config = resolveAiProviderConfig({
      AI_PROVIDER: "gemini",
      GEMINI_API_KEY: "k",
      GEMINI_MODEL: "gemini-3.6-flash",
      GEMINI_REASONING_EFFORT: "medium",
      GEMINI_TIMEOUT_MS: "9000",
      GROQ_MODEL: "openai/gpt-oss-20b",
    });

    assert.deepEqual(config, {
      provider: "gemini",
      apiKey: "k",
      model: "gemini-3.6-flash",
      reasoningEffort: "medium",
      timeoutMs: 9000,
    });
  });

  test("gemini usa flash-lite por defecto con su razonamiento propio", () => {
    const config = resolveAiProviderConfig({ AI_PROVIDER: "gemini", GEMINI_API_KEY: "k" });

    assert.equal(config?.model, "gemini-3.5-flash-lite");
    assert.equal(config?.reasoningEffort, undefined);
  });

  test("gemini pone razonamiento bajo por defecto en los modelos 3 o posteriores no lite", () => {
    const resolve = (model: string) =>
      resolveAiProviderConfig({ AI_PROVIDER: "gemini", GEMINI_API_KEY: "k", GEMINI_MODEL: model })
        ?.reasoningEffort;

    assert.equal(resolve("gemini-3.6-flash"), "low");
    assert.equal(resolve("gemini-4-hydrogen"), "low");
    assert.equal(resolve("gemini-3.1-flash-lite"), undefined);
    // los modelos 2.x responden error a thinkingLevel
    assert.equal(resolve("gemini-2.5-flash-lite"), undefined);
  });

  test("falla al arrancar si falta GEMINI_API_KEY con AI_PROVIDER=gemini", () => {
    assert.throws(
      () => resolveAiProviderConfig({ AI_PROVIDER: "gemini", GROQ_API_KEY: "k" }),
      /GEMINI_API_KEY/,
    );
  });

  test("el error de un proveedor desconocido enumera los válidos", () => {
    assert.throws(() => resolveAiProviderConfig({ AI_PROVIDER: "openai" }), /"gemini"/);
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
