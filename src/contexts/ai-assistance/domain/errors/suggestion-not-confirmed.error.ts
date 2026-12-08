// src/contexts/ai-assistance/domain/errors/suggestion-not-confirmed.error.ts
import { DomainError } from "../../../../shared-kernel/errors/domain-error.js";

class SuggestionNotConfirmedError extends DomainError {
  readonly code = "AI_ASSISTANCE.SUGGESTION_NOT_CONFIRMED";

  constructor() {
    super("La sugerencia no esta confirmada");
  }
}

export { SuggestionNotConfirmedError };
