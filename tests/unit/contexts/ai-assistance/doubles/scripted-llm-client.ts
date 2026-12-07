// tests/unit/contexts/ai-assistance/doubles/scripted-llm-client.ts
import type {
  LlmClient,
  LlmCompletion,
  LlmCompletionRequest,
} from "../../../../../src/contexts/ai-assistance/infrastructure/providers/llm/llm-client.js";

/** Doble de `LlmClient` que devuelve textos programados y registra las peticiones. */
class ScriptedLlmClient implements LlmClient {
  readonly requests: LlmCompletionRequest[] = [];
  private readonly replies: Array<string | Error> = [];

  replyWith(text: string): this {
    this.replies.push(text);
    return this;
  }

  replyWithJson(value: unknown): this {
    return this.replyWith(JSON.stringify(value));
  }

  failWith(error: Error): this {
    this.replies.push(error);
    return this;
  }

  async complete(request: LlmCompletionRequest): Promise<LlmCompletion> {
    this.requests.push(request);
    const reply = this.replies.shift();
    if (reply === undefined) throw new Error("ScriptedLlmClient: no hay más respuestas");
    if (reply instanceof Error) throw reply;
    return { text: reply };
  }
}

export { ScriptedLlmClient };
