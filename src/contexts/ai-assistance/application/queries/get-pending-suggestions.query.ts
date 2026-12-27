// src/contexts/ai-assistance/application/queries/get-pending-suggestions.query.ts
import type { FamilyId } from "../../../family-access/domain/value-objects/family-id.js";
import type { UserId } from "../../../family-access/domain/value-objects/user-id.js";
import type { UserFamiliesPort } from "../../domain/ports/user-families.port.js";
import type {
  Suggestion,
  SuggestionRepository,
} from "../../domain/repositories/suggestion.repository.js";
import { recheckSuggestedTransfer } from "../../domain/services/suggested-transfer-resolver.js";
import type { SuggestedTransfer } from "../../domain/value-objects/suggested-transfer.js";
import { SuggestionStatus } from "../../domain/value-objects/suggestion-status.js";

interface GetPendingSuggestionsInput {
  familyId: FamilyId;
  requestedBy: UserId;
}

type PendingSuggestion = {
  suggestion: Suggestion;
  /** La transferencia sugerida, comprobada otra vez contra las familias actuales de la persona. */
  transfer: SuggestedTransfer | null;
};

class GetPendingSuggestionsQuery {
  constructor(
    private readonly suggestionRepository: SuggestionRepository,
    private readonly userFamilies: UserFamiliesPort,
  ) {}

  async execute(input: GetPendingSuggestionsInput): Promise<PendingSuggestion[]> {
    const familyId = input.familyId.toString();
    const requestedBy = input.requestedBy.toString();
    const suggestions = await this.suggestionRepository.findByFamilyIdAndRequestedBy(
      familyId,
      requestedBy,
    );
    const pending = suggestions
      .filter((suggestion) => suggestion.status === SuggestionStatus.Pending)
      .map((suggestion) => ({ suggestion, transfer: transferOf(suggestion) }));
    if (!pending.some(({ transfer }) => transfer?.counterpartFamilyId)) return pending;

    const families = await this.userFamilies.othersOf(requestedBy, familyId);
    return pending.map(({ suggestion, transfer }) => ({
      suggestion,
      transfer: transfer?.counterpartFamilyId
        ? recheckSuggestedTransfer(
            transfer.counterpartFamilyId,
            families,
            suggestion.suggestedAmount.currency.toString(),
          )
        : transfer,
    }));
  }
}

function transferOf(suggestion: Suggestion): SuggestedTransfer | null {
  return "transfer" in suggestion ? suggestion.transfer : null;
}

export type { GetPendingSuggestionsInput, PendingSuggestion };
export { GetPendingSuggestionsQuery };
