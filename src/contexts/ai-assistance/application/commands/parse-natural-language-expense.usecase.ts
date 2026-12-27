// src/contexts/ai-assistance/application/commands/parse-natural-language-expense.usecase.ts
import type { EventBus } from "../../../../platform/events/event-bus.js";
import type { FamilyId } from "../../../family-access/domain/value-objects/family-id.js";
import type { UserId } from "../../../family-access/domain/value-objects/user-id.js";
import type { ExpenseSuggestion } from "../../domain/entities/expense-suggestion.js";
import type { NaturalLanguageParserPort } from "../../domain/ports/natural-language-parser.port.js";
import type { UserFamiliesPort } from "../../domain/ports/user-families.port.js";
import type { SuggestionRepository } from "../../domain/repositories/suggestion.repository.js";
import type { AiUsagePolicy } from "../services/ai-usage-policy.js";

type ParseNaturalLanguageExpenseInput = {
  familyId: FamilyId;
  requestedBy: UserId;
  rawText: string;
  /** El cliente sabe revisar transferencias; si no, solo recibe gastos e ingresos. */
  supportsTransfers?: boolean;
};

class ParseNaturalLanguageExpenseUseCase {
  constructor(
    private readonly parser: NaturalLanguageParserPort,
    private readonly suggestionRepository: SuggestionRepository,
    private readonly eventBus: EventBus,
    private readonly usagePolicy?: AiUsagePolicy,
    private readonly userFamilies?: UserFamiliesPort,
  ) {}

  async execute(input: ParseNaturalLanguageExpenseInput): Promise<ExpenseSuggestion> {
    const familyId = input.familyId.toString();
    const requestedBy = input.requestedBy.toString();
    await this.usagePolicy?.assertAvailable(requestedBy);
    const otherFamilies = input.supportsTransfers
      ? await this.userFamilies?.othersOf(requestedBy, familyId)
      : undefined;
    const suggestion = await this.parser.parse(input.rawText, {
      familyId,
      requestedBy,
      ...(otherFamilies ? { otherFamilies } : {}),
    });

    await this.suggestionRepository.save(suggestion);
    await this.usagePolicy?.consume(requestedBy);

    for (const event of suggestion.pullDomainEvents()) {
      await this.eventBus.publish(event);
    }

    return suggestion;
  }
}

export type { ParseNaturalLanguageExpenseInput };
export { ParseNaturalLanguageExpenseUseCase };
