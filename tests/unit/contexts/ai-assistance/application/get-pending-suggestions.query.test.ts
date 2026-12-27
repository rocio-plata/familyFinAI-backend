// tests/unit/contexts/ai-assistance/application/get-pending-suggestions.query.test.ts
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { GetPendingSuggestionsQuery } from "../../../../../src/contexts/ai-assistance/application/queries/get-pending-suggestions.query.js";
import { ExpenseSuggestion } from "../../../../../src/contexts/ai-assistance/domain/entities/expense-suggestion.js";
import type { UserFamily } from "../../../../../src/contexts/ai-assistance/domain/ports/user-families.port.js";
import { ConfidenceScore } from "../../../../../src/contexts/ai-assistance/domain/value-objects/confidence-score.js";
import type { SuggestedTransfer } from "../../../../../src/contexts/ai-assistance/domain/value-objects/suggested-transfer.js";
import { SuggestionType } from "../../../../../src/contexts/ai-assistance/domain/value-objects/suggestion-type.js";
import { InMemorySuggestionRepository } from "../../../../../src/contexts/ai-assistance/infrastructure/persistence/in-memory-suggestion.repository.js";
import { FamilyId } from "../../../../../src/contexts/family-access/domain/value-objects/family-id.js";
import { UserId } from "../../../../../src/contexts/family-access/domain/value-objects/user-id.js";
import { TransactionDate } from "../../../../../src/contexts/financial-tracking/domain/value-objects/transaction-date.js";
import { Currency } from "../../../../../src/shared-kernel/domain/currency.js";
import { Money } from "../../../../../src/shared-kernel/domain/money.js";

const familyId = FamilyId.generate();
const requestedBy = UserId.generate();
const casa: UserFamily = { id: FamilyId.generate().toString(), name: "Casa", currency: "CLP" };

function suggest(transfer: SuggestedTransfer | null) {
  return ExpenseSuggestion.create({
    familyId: familyId.toString(),
    requestedBy: requestedBy.toString(),
    rawInput: "pasé 50 mil a Casa",
    suggestedType: SuggestionType.Expense,
    suggestedAmount: Money.of(50000, Currency.default()),
    suggestedCategoryId: null,
    suggestedTagId: null,
    suggestedDate: TransactionDate.of(new Date("2026-08-01T12:00:00.000Z")),
    confidence: ConfidenceScore.create(0.5),
    transfer,
  });
}

async function pendingTransfer(transfer: SuggestedTransfer | null, families: UserFamily[]) {
  const repository = new InMemorySuggestionRepository();
  await repository.save(suggest(transfer));
  let lookups = 0;
  const query = new GetPendingSuggestionsQuery(repository, {
    othersOf: async () => {
      lookups += 1;
      return families;
    },
  });
  const [pending] = await query.execute({ familyId, requestedBy });
  assert.ok(pending);
  return { transfer: pending.transfer, lookups };
}

describe("GetPendingSuggestionsQuery", () => {
  const toCasa: SuggestedTransfer = { counterpartFamilyId: casa.id, issue: null };

  test("conserva la otra familia mientras la persona pertenezca a ella", async () => {
    assert.deepEqual((await pendingTransfer(toCasa, [casa])).transfer, toCasa);
  });

  test("la deja sin elegir si perdió el acceso o cambió de moneda", async () => {
    assert.deepEqual((await pendingTransfer(toCasa, [])).transfer, {
      counterpartFamilyId: null,
      issue: "AMBIGUOUS_FAMILY",
    });
    const inDollars = [{ ...casa, currency: "USD" }];
    assert.deepEqual((await pendingTransfer(toCasa, inDollars)).transfer, {
      counterpartFamilyId: null,
      issue: "OTHER_CURRENCY",
    });
  });

  test("no consulta las familias si no hay ninguna que comprobar", async () => {
    const normal = await pendingTransfer(null, [casa]);
    assert.deepEqual(normal, { transfer: null, lookups: 0 });
    const unresolved: SuggestedTransfer = { counterpartFamilyId: null, issue: "OTHER_CURRENCY" };
    assert.deepEqual(await pendingTransfer(unresolved, [casa]), {
      transfer: unresolved,
      lookups: 0,
    });
  });
});
