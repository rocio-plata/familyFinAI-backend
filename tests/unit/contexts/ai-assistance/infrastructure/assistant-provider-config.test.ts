// tests/unit/contexts/ai-assistance/infrastructure/assistant-provider-config.test.ts
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import {
  describeAiProviderConfig,
  resolveAiProviderConfig,
} from "../../../../../src/contexts/ai-assistance/infrastructure/providers/llm/ai-provider-config.js";

const resolve = (env: Record<string, string>) => resolveAiProviderConfig(env, "assistant");

describe("resolveAiProviderConfig (asistente)", () => {
  test("sin AI_ASSISTANT_PROVIDER usa el modelo determinista, aunque el texto use un proveedor", () => {
    assert.equal(resolve({}), undefined);
    assert.equal(resolve({ AI_PROVIDER: "groq", GROQ_API_KEY: "k" }), undefined);
  });

  test("usa un modelo y un timeout propios, independientes del texto", () => {
    const config = resolve({
      AI_ASSISTANT_PROVIDER: "groq",
      GROQ_API_KEY: "k",
      GROQ_MODEL: "otro/modelo",
    });

    assert.equal(config?.model, "openai/gpt-oss-120b");
    assert.equal(config?.timeoutMs, 15_000);
  });

  test("lee GROQ_ASSISTANT_MODEL y GROQ_ASSISTANT_TIMEOUT_MS", () => {
    const config = resolve({
      AI_ASSISTANT_PROVIDER: "groq",
      GROQ_API_KEY: "k",
      GROQ_ASSISTANT_MODEL: "m",
      GROQ_ASSISTANT_TIMEOUT_MS: "9000",
    });

    assert.equal(config?.model, "m");
    assert.equal(config?.timeoutMs, 9000);
  });

  test("rechaza AI_ASSISTANT_MODEL escrito a mano y describe el arranque sin la key", () => {
    assert.throws(
      () =>
        resolve({ AI_ASSISTANT_PROVIDER: "gemini", GEMINI_API_KEY: "k", AI_ASSISTANT_MODEL: "x" }),
      /GEMINI_ASSISTANT_MODEL/,
    );
    assert.match(describeAiProviderConfig(undefined, "assistant"), /AI_ASSISTANT_PROVIDER=fake/);
  });
});
