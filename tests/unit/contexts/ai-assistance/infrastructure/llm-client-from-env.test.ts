// tests/unit/contexts/ai-assistance/infrastructure/llm-client-from-env.test.ts
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { GroqLlmClient } from "../../../../../src/contexts/ai-assistance/infrastructure/providers/llm/groq-llm-client.js";
import { createLlmClientFromEnv } from "../../../../../src/contexts/ai-assistance/infrastructure/providers/llm/llm-client-from-env.js";

describe("createLlmClientFromEnv", () => {
  test("sin AI_PROVIDER usa el proveedor fake y no crea cliente", () => {
    assert.equal(createLlmClientFromEnv({}), undefined);
  });

  test("con AI_PROVIDER=fake no crea cliente aunque exista la key", () => {
    assert.equal(createLlmClientFromEnv({ AI_PROVIDER: "fake", GROQ_API_KEY: "k" }), undefined);
  });

  test("con AI_PROVIDER=groq crea el cliente de Groq", () => {
    const client = createLlmClientFromEnv({ AI_PROVIDER: "groq", GROQ_API_KEY: "k" });

    assert(client instanceof GroqLlmClient);
  });

  test("con AI_PROVIDER=groq y sin key falla al arrancar", () => {
    assert.throws(() => createLlmClientFromEnv({ AI_PROVIDER: "groq" }), /GROQ_API_KEY/);
  });

  test("rechaza un proveedor desconocido", () => {
    assert.throws(() => createLlmClientFromEnv({ AI_PROVIDER: "grok" }), /AI_PROVIDER/);
  });

  test("rechaza un timeout que no es un número positivo", () => {
    assert.throws(
      () =>
        createLlmClientFromEnv({ AI_PROVIDER: "groq", GROQ_API_KEY: "k", GROQ_TIMEOUT_MS: "abc" }),
      /GROQ_TIMEOUT_MS/,
    );
  });
});
