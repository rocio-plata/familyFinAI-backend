// tests/unit/contexts/ai-assistance/domain/ai-assistance-error-codes.test.ts
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { AIProviderUnavailableError } from "../../../../../src/contexts/ai-assistance/domain/errors/ai-provider-unavailable.error.js";
import { AiUsageLimitExceededError } from "../../../../../src/contexts/ai-assistance/domain/errors/ai-usage-limit-exceeded.error.js";
import { CategoryRequiredError } from "../../../../../src/contexts/ai-assistance/domain/errors/category-required.error.js";
import { SuggestionExpiredError } from "../../../../../src/contexts/ai-assistance/domain/errors/suggestion-expired.error.js";
import { SuggestionNotFoundError } from "../../../../../src/contexts/ai-assistance/domain/errors/suggestion-not-found.error.js";
import { SuggestionNotPendingError } from "../../../../../src/contexts/ai-assistance/domain/errors/suggestion-not-pending.error.js";
import { UnparseableTextError } from "../../../../../src/contexts/ai-assistance/domain/errors/unparseable-text.error.js";
import { UnreadableReceiptError } from "../../../../../src/contexts/ai-assistance/domain/errors/unreadable-receipt.error.js";

describe("códigos de error de AI Assistance", () => {
  test("todos los errores del contexto usan el prefijo AI_ASSISTANCE", () => {
    const codes = [
      new AIProviderUnavailableError("caído").code,
      new AiUsageLimitExceededError(30, 30, new Date()).code,
      new CategoryRequiredError().code,
      new SuggestionExpiredError().code,
      new SuggestionNotFoundError("id").code,
      new SuggestionNotPendingError().code,
      new UnparseableTextError().code,
      new UnreadableReceiptError().code,
    ];

    for (const code of codes) assert.match(code, /^AI_ASSISTANCE\./);
  });

  test("conserva el nombre de cada error tras unificar el prefijo", () => {
    assert.equal(
      new AiUsageLimitExceededError(30, 30, new Date()).code,
      "AI_ASSISTANCE.USAGE_LIMIT_EXCEEDED",
    );
    assert.equal(new CategoryRequiredError().code, "AI_ASSISTANCE.CATEGORY_REQUIRED");
    assert.equal(new SuggestionExpiredError().code, "AI_ASSISTANCE.SUGGESTION_EXPIRED");
  });
});
