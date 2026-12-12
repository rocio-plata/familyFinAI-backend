// src/contexts/ai-assistance/domain/errors/invalid-question.error.ts
import { DomainError } from "../../../../shared-kernel/errors/domain-error.js";

class InvalidQuestionError extends DomainError {
  readonly code = "AI_ASSISTANCE.INVALID_QUESTION";

  constructor(reason: string) {
    super(`Pregunta inválida: ${reason}`);
  }
}

export { InvalidQuestionError };
