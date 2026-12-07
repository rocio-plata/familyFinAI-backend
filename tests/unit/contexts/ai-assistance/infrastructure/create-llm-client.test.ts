// tests/unit/contexts/ai-assistance/infrastructure/create-llm-client.test.ts
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { createLlmClient } from "../../../../../src/contexts/ai-assistance/infrastructure/providers/llm/create-llm-client.js";
import { GeminiLlmClient } from "../../../../../src/contexts/ai-assistance/infrastructure/providers/llm/gemini-llm-client.js";
import { GroqLlmClient } from "../../../../../src/contexts/ai-assistance/infrastructure/providers/llm/groq-llm-client.js";

describe("createLlmClient", () => {
  test("sin configuración de proveedor no crea cliente (fake)", () => {
    assert.equal(createLlmClient(undefined), undefined);
  });

  test("con el proveedor groq crea su cliente con el modelo y el razonamiento resueltos", () => {
    const client = createLlmClient({
      provider: "groq",
      apiKey: "k",
      model: "openai/gpt-oss-20b",
      reasoningEffort: "low",
      timeoutMs: undefined,
    });

    assert(client instanceof GroqLlmClient);
    assert.equal(client.reasoningEffort, "low");
  });

  test("con el proveedor gemini crea su cliente con el modelo y el razonamiento resueltos", () => {
    const client = createLlmClient({
      provider: "gemini",
      apiKey: "k",
      model: "gemini-3.6-flash",
      reasoningEffort: "low",
      timeoutMs: undefined,
    });

    assert(client instanceof GeminiLlmClient);
    assert.equal(client.reasoningEffort, "low");
  });
});
