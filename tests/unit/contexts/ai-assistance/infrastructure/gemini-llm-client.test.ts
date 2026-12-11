// tests/unit/contexts/ai-assistance/infrastructure/gemini-llm-client.test.ts
import assert from "node:assert/strict";
import { beforeEach, describe, test } from "node:test";
import { AIProviderUnavailableError } from "../../../../../src/contexts/ai-assistance/domain/errors/ai-provider-unavailable.error.js";
import { GeminiLlmClient } from "../../../../../src/contexts/ai-assistance/infrastructure/providers/llm/gemini-llm-client.js";
import { LlmRequestRejectedError } from "../../../../../src/contexts/ai-assistance/infrastructure/providers/llm/llm-request-rejected.error.js";
import { ScriptedFetch } from "../doubles/scripted-fetch.js";

const request = {
  system: "Eres un asistente",
  user: "15 lucas en el súper",
  maxTokens: 256,
  temperature: 0,
};

type Part = { text: string; thought?: boolean };

function generation(parts: Part[], finishReason = "STOP") {
  return {
    candidates: [{ content: { role: "model", parts }, finishReason }],
    usageMetadata: { promptTokenCount: 40, candidatesTokenCount: 12, thoughtsTokenCount: 8 },
  };
}

function googleError(code: number, status: string, message: string) {
  return { error: { code, status, message } };
}

describe("GeminiLlmClient", () => {
  let fake: ScriptedFetch;
  let client: GeminiLlmClient;

  beforeEach(() => {
    fake = new ScriptedFetch();
    client = new GeminiLlmClient({
      apiKey: "test-key",
      model: "gemini-3.5-flash-lite",
      timeoutMs: 50,
      fetchFn: fake.fetch,
    });
  });

  test("envía la imagen como inlineData junto al texto", async () => {
    fake.respondWith(200, generation([{ text: "{}" }]));

    await client.complete({ ...request, image: { mimeType: "image/png", data: "AAAA" } });

    const body = fake.requests[0]?.body as { contents: unknown[] };
    assert.deepEqual(body.contents[0], {
      role: "user",
      parts: [
        { inlineData: { mimeType: "image/png", data: "AAAA" } },
        { text: "15 lucas en el súper" },
      ],
    });
  });

  test("envía generateContent del modelo con la key en una cabecera, nunca en la URL", async () => {
    fake.respondWith(200, generation([{ text: "hola" }]));

    await client.complete(request);

    const sent = fake.requests[0];
    assert.equal(
      sent?.url,
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent",
    );
    assert.equal(sent?.method, "POST");
    assert.equal(sent?.headers["x-goog-api-key"], "test-key");
    assert.equal(sent?.headers["content-type"], "application/json");
    assert.doesNotMatch(sent?.url ?? "", /test-key/);
    assert(sent?.signal instanceof AbortSignal);
  });

  test("separa la instrucción de sistema del texto del usuario", async () => {
    fake.respondWith(200, generation([{ text: "hola" }]));

    await client.complete(request);

    assert.deepEqual(fake.requests[0]?.body, {
      systemInstruction: { parts: [{ text: "Eres un asistente" }] },
      contents: [{ role: "user", parts: [{ text: "15 lucas en el súper" }] }],
      generationConfig: { maxOutputTokens: 256 },
    });
  });

  test("no envía temperature: los modelos nuevos la ignoran y anuncian que la rechazarán", async () => {
    fake.respondWith(200, generation([{ text: "hola" }]));

    await client.complete({ ...request, temperature: 0.7 });

    const body = fake.requests[0]?.body as { generationConfig: Record<string, unknown> };
    assert.equal(body.generationConfig.temperature, undefined);
  });

  test("pide JSON que cumpla el esquema cuando se entrega uno", async () => {
    fake.respondWith(200, generation([{ text: "{}" }]));
    const schema = { type: "object", properties: {}, additionalProperties: false };

    await client.complete({ ...request, jsonSchema: { name: "expense", schema } });

    const body = fake.requests[0]?.body as { generationConfig: Record<string, unknown> };
    assert.equal(body.generationConfig.responseMimeType, "application/json");
    assert.deepEqual(body.generationConfig.responseJsonSchema, schema);
  });

  test("envía el nivel de razonamiento configurado como thinkingLevel", async () => {
    client = new GeminiLlmClient({
      apiKey: "test-key",
      model: "gemini-3.6-flash",
      reasoningEffort: "low",
      fetchFn: fake.fetch,
    });
    fake.respondWith(200, generation([{ text: "hola" }]));

    await client.complete(request);

    const body = fake.requests[0]?.body as { generationConfig: Record<string, unknown> };
    assert.deepEqual(body.generationConfig.thinkingConfig, { thinkingLevel: "LOW" });
  });

  test("devuelve el texto y cuenta el razonamiento como tokens de salida", async () => {
    fake.respondWith(200, generation([{ text: '{"amount":' }, { text: '"15000"}' }]));

    const result = await client.complete(request);

    assert.equal(result.text, '{"amount":"15000"}');
    assert.deepEqual(result.usage, { inputTokens: 40, outputTokens: 20 });
  });

  test("descarta las partes de razonamiento del texto devuelto", async () => {
    fake.respondWith(
      200,
      generation([{ text: "pienso en el monto", thought: true }, { text: "{}" }]),
    );

    const result = await client.complete(request);

    assert.equal(result.text, "{}");
  });

  test("una respuesta cortada por límite de tokens es un proveedor no disponible", async () => {
    fake.respondWith(200, generation([{ text: '{"amount":' }], "MAX_TOKENS"));

    await assert.rejects(
      () => client.complete(request),
      (error: unknown) => {
        assert(error instanceof AIProviderUnavailableError);
        assert.match(String(error.cause), /MAX_TOKENS/);
        return true;
      },
    );
  });

  test("un texto bloqueado por los filtros es un proveedor no disponible sin repetir el texto", async () => {
    fake.respondWith(200, { promptFeedback: { blockReason: "SAFETY" } });

    await assert.rejects(
      () => client.complete(request),
      (error: unknown) => {
        assert(error instanceof AIProviderUnavailableError);
        assert.match(String(error.cause), /SAFETY/);
        assert.doesNotMatch(String(error.cause), /lucas/);
        return true;
      },
    );
  });

  test("una respuesta sin texto es un proveedor no disponible", async () => {
    fake.respondWith(200, { candidates: [{ content: { parts: [] }, finishReason: "STOP" }] });

    await assert.rejects(() => client.complete(request), AIProviderUnavailableError);
  });

  test("una respuesta que no es JSON es un proveedor no disponible", async () => {
    fake.respondWith(200, "<html>gateway</html>");

    await assert.rejects(() => client.complete(request), AIProviderUnavailableError);
  });

  test("trata un 429 como proveedor no disponible y conserva el motivo", async () => {
    fake.respondWith(429, googleError(429, "RESOURCE_EXHAUSTED", "Quota exceeded"));

    await assert.rejects(
      () => client.complete(request),
      (error: unknown) => {
        assert(error instanceof AIProviderUnavailableError);
        assert.match(String(error.cause), /429/);
        assert.match(String(error.cause), /Quota exceeded/);
        return true;
      },
    );
  });

  test("trata un error 5xx como proveedor no disponible", async () => {
    fake.respondWith(503, googleError(503, "UNAVAILABLE", "The model is overloaded"));

    await assert.rejects(() => client.complete(request), AIProviderUnavailableError);
  });

  test("trata un 408 como proveedor no disponible", async () => {
    fake.respondWith(408, googleError(408, "DEADLINE_EXCEEDED", "timeout"));

    await assert.rejects(() => client.complete(request), AIProviderUnavailableError);
  });

  test("trata un fallo de red como proveedor no disponible", async () => {
    fake.failWith(new TypeError("fetch failed"));

    await assert.rejects(() => client.complete(request), AIProviderUnavailableError);
  });

  test("corta la petición al superar el timeout y la trata como no disponible", async () => {
    fake.hang();

    await assert.rejects(() => client.complete(request), AIProviderUnavailableError);
    assert.equal(fake.requests[0]?.signal?.aborted, true);
  });

  test("una key inválida es un error de configuración, no un fallo pasajero", async () => {
    fake.respondWith(400, googleError(400, "INVALID_ARGUMENT", "API key not valid."));

    await assert.rejects(
      () => client.complete(request),
      (error: unknown) => {
        assert(error instanceof LlmRequestRejectedError);
        assert.equal(error.provider, "Gemini");
        assert.equal(error.status, 400);
        assert.match(error.message, /API key not valid/);
        return true;
      },
    );
  });

  test("el mensaje de un rechazo nunca incluye la API key", async () => {
    fake.respondWith(403, googleError(403, "PERMISSION_DENIED", "denied for test-key"));

    await assert.rejects(
      () => client.complete(request),
      (error: unknown) => {
        assert(error instanceof LlmRequestRejectedError);
        assert.doesNotMatch(error.message, /test-key/);
        return true;
      },
    );
  });

  test("rechaza construirse sin API key", () => {
    assert.throws(
      () =>
        new GeminiLlmClient({ apiKey: " ", model: "gemini-3.5-flash-lite", fetchFn: fake.fetch }),
      /GEMINI_API_KEY/,
    );
  });
});
