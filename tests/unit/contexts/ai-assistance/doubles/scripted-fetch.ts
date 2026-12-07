// tests/unit/contexts/ai-assistance/doubles/scripted-fetch.ts

type RecordedRequest = {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: unknown;
  signal: AbortSignal | null;
};

type ScriptedStep =
  | { kind: "response"; status: number; body: unknown }
  | { kind: "error"; error: unknown }
  | { kind: "hang" };

/** Doble de `fetch` que devuelve respuestas programadas y registra cada petición. */
class ScriptedFetch {
  readonly requests: RecordedRequest[] = [];
  private readonly steps: ScriptedStep[] = [];

  respondWith(status: number, body: unknown): this {
    this.steps.push({ kind: "response", status, body });
    return this;
  }

  failWith(error: unknown): this {
    this.steps.push({ kind: "error", error });
    return this;
  }

  /** Nunca responde: solo termina cuando la señal de la petición se aborta. */
  hang(): this {
    this.steps.push({ kind: "hang" });
    return this;
  }

  readonly fetch = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const headers: Record<string, string> = {};
    new Headers(init?.headers).forEach((value, key) => {
      headers[key] = value;
    });
    const signal = init?.signal ?? null;
    this.requests.push({
      url: input.toString(),
      method: init?.method ?? "GET",
      headers,
      body: typeof init?.body === "string" ? JSON.parse(init.body) : init?.body,
      signal,
    });

    const step = this.steps.shift();
    if (!step) throw new Error("ScriptedFetch: no hay más respuestas programadas");
    if (step.kind === "error") throw step.error;
    if (step.kind === "hang") {
      return new Promise<Response>((_, reject) => {
        // AbortSignal.timeout no mantiene vivo el proceso: este intervalo sí, hasta el abort
        const keepAlive = setInterval(() => undefined, 1_000);
        signal?.addEventListener("abort", () => {
          clearInterval(keepAlive);
          reject(signal.reason);
        });
      });
    }
    const text = typeof step.body === "string" ? step.body : JSON.stringify(step.body);
    return new Response(text, {
      status: step.status,
      headers: { "content-type": "application/json" },
    });
  };
}

export type { RecordedRequest };
export { ScriptedFetch };
