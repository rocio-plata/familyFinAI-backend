// tests/unit/contexts/ai-assistance/infrastructure/groq-llm-client.test.ts
import assert from "node:assert/strict";
import { beforeEach, describe, test } from "node:test";
import { AIProviderUnavailableError } from "../../../../../src/contexts/ai-assistance/domain/errors/ai-provider-unavailable.error.js";
import {
  GroqLlmClient,
  LlmRequestRejectedError,
} from "../../../../../src/contexts/ai-assistance/infrastructure/providers/llm/groq-llm-client.js";
import { ScriptedFetch } from "../doubles/scripted-fetch.js";

const request = {
  system: "Eres un asistente",
  user: "15 lucas en el súper",
  maxTokens: 256,
  temperature: 0,
};

function completion(content: string | null) {
  return {
    choices: [{ message: { role: "assistant", content }, finish_reason: "stop" }],
    usage: { prompt_tokens: 40, completion_tokens: 12 },
  };
}

describe("GroqLlmClient", () => {
  let fake: ScriptedFetch;
  let client: GroqLlmClient;

  beforeEach(() => {
    fake = new ScriptedFetch();
    client = new GroqLlmClient({
      apiKey: "test-key",
      model: "openai/gpt-oss-20b",
      timeoutMs: 50,
      fetchFn: fake.fetch,
    });
  });

  test("envía la petición de chat completions con el modelo, los mensajes y la key", async () => {
    fake.respondWith(200, completion("hola"));

    await client.complete(request);

    const sent = fake.requests[0];
    assert.equal(sent?.url, "https://api.groq.com/openai/v1/chat/completions");
    assert.equal(sent?.method, "POST");
    assert.equal(sent?.headers.authorization, "Bearer test-key");
    assert.equal(sent?.headers["content-type"], "application/json");
    assert(sent?.signal instanceof AbortSignal);
    assert.deepEqual(sent?.body, {
      model: "openai/gpt-oss-20b",
      messages: [
        { role: "system", content: "Eres un asistente" },
        { role: "user", content: "15 lucas en el súper" },
      ],
      max_completion_tokens: 256,
      temperature: 0,
    });
  });

  test("pide salida estructurada estricta cuando se entrega un esquema JSON", async () => {
    fake.respondWith(200, completion("{}"));
    const schema = { type: "object", properties: {}, additionalProperties: false };

    await client.complete({ ...request, jsonSchema: { name: "expense", schema } });

    const body = fake.requests[0]?.body as Record<string, unknown>;
    assert.deepEqual(body.response_format, {
      type: "json_schema",
      json_schema: { name: "expense", strict: true, schema },
    });
  });

  test("devuelve el texto y el uso de tokens de la respuesta", async () => {
    fake.respondWith(200, completion('{"amount":"15000"}'));

    const result = await client.complete(request);

    assert.equal(result.text, '{"amount":"15000"}');
    assert.deepEqual(result.usage, { inputTokens: 40, outputTokens: 12 });
  });

  test("trata un 429 como proveedor no disponible", async () => {
    fake.respondWith(429, { error: { message: "Rate limit reached" } });

    await assert.rejects(() => client.complete(request), AIProviderUnavailableError);
  });

  test("trata un error 5xx como proveedor no disponible", async () => {
    fake.respondWith(503, { error: { message: "over capacity" } });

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

  test("conserva el motivo de un fallo pasajero para poder registrarlo", async () => {
    fake.respondWith(429, { error: { message: "Rate limit reached" } });

    await assert.rejects(
      () => client.complete(request),
      (error: unknown) => {
        assert(error instanceof AIProviderUnavailableError);
        assert.match(String(error.cause), /429/);
        return true;
      },
    );
  });

  test("un JSON generado fuera del esquema es un fallo del modelo, no de configuración", async () => {
    fake.respondWith(400, {
      error: {
        message:
          "Generated JSON does not match the expected schema. Please adjust your prompt. " +
          "Error: jsonschema: '/confidence' does not validate with /properties/confidence/type",
        type: "invalid_request_error",
        code: "json_validate_failed",
        failed_generation: '{"amount":"15000","nota":"texto del usuario"}',
      },
    });

    await assert.rejects(
      () => client.complete(request),
      (error: unknown) => {
        assert(error instanceof AIProviderUnavailableError);
        assert.match(String(error.cause), /esquema/);
        assert.doesNotMatch(String(error.cause), /texto del usuario/);
        return true;
      },
    );
  });

  test("envía el esfuerzo de razonamiento cuando se configura", async () => {
    client = new GroqLlmClient({
      apiKey: "test-key",
      model: "openai/gpt-oss-20b",
      reasoningEffort: "low",
      fetchFn: fake.fetch,
    });
    fake.respondWith(200, completion("hola"));

    await client.complete(request);

    const body = fake.requests[0]?.body as Record<string, unknown>;
    assert.equal(body.reasoning_effort, "low");
  });

  test("un 401 es un error de configuración, no un fallo pasajero", async () => {
    fake.respondWith(401, { error: { message: "Invalid API Key" } });

    await assert.rejects(
      () => client.complete(request),
      (error: unknown) => {
        assert(error instanceof LlmRequestRejectedError);
        assert.equal(error.status, 401);
        assert.match(error.message, /Invalid API Key/);
        return true;
      },
    );
  });

  test("el mensaje de un rechazo nunca incluye la API key", async () => {
    fake.respondWith(400, { error: { message: "bad request for test-key" } });

    await assert.rejects(
      () => client.complete(request),
      (error: unknown) => {
        assert(error instanceof LlmRequestRejectedError);
        assert.doesNotMatch(error.message, /test-key/);
        return true;
      },
    );
  });

  test("una respuesta sin contenido de texto es un proveedor no disponible", async () => {
    fake.respondWith(200, completion(null));

    await assert.rejects(() => client.complete(request), AIProviderUnavailableError);
  });

  test("una respuesta que no es JSON es un proveedor no disponible", async () => {
    fake.respondWith(200, "<html>gateway</html>");

    await assert.rejects(() => client.complete(request), AIProviderUnavailableError);
  });

  test("rechaza construirse sin API key", () => {
    assert.throws(
      () => new GroqLlmClient({ apiKey: " ", model: "openai/gpt-oss-20b", fetchFn: fake.fetch }),
      /GROQ_API_KEY/,
    );
  });

  test("envía la imagen como data URL junto al texto", async () => {
    fake.respondWith(200, completion("{}"));

    await client.complete({ ...request, image: { mimeType: "image/png", data: "AAAA" } });

    const body = fake.requests[0]?.body as { messages: unknown[] };
    assert.deepEqual(body.messages[1], {
      role: "user",
      content: [
        { type: "text", text: "15 lucas en el súper" },
        { type: "image_url", image_url: { url: "data:image/png;base64,AAAA" } },
      ],
    });
  });
});
