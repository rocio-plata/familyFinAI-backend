// src/contexts/ai-assistance/domain/services/suggested-transfer-resolver.ts
import type { UserFamily } from "../ports/user-families.port.js";
import type { SuggestedTransfer } from "../value-objects/suggested-transfer.js";

const AMBIGUOUS: SuggestedTransfer = { counterpartFamilyId: null, issue: "AMBIGUOUS_FAMILY" };

/** Los nombres que no son de una familia de la persona se ignoran; sin ninguno no hay transferencia. */
function resolveSuggestedTransfer(
  mentionedNames: string[],
  families: UserFamily[],
  currency: string,
): SuggestedTransfer | null {
  const mentioned = new Set(mentionedNames.map(normalizeName));
  const [family, ...others] = families.filter(({ name }) => mentioned.has(normalizeName(name)));
  if (!family) return null;
  return others.length > 0 ? AMBIGUOUS : toSuggestedTransfer(family, currency);
}

/** Vuelve a comprobar una transferencia sugerida antes: la persona pudo dejar la otra familia. */
function recheckSuggestedTransfer(
  counterpartFamilyId: string,
  families: UserFamily[],
  currency: string,
): SuggestedTransfer {
  const family = families.find(({ id }) => id === counterpartFamilyId);
  return family ? toSuggestedTransfer(family, currency) : AMBIGUOUS;
}

function toSuggestedTransfer(family: UserFamily, currency: string): SuggestedTransfer {
  return family.currency === currency
    ? { counterpartFamilyId: family.id, issue: null }
    : { counterpartFamilyId: null, issue: "OTHER_CURRENCY" };
}

function normalizeName(name: string): string {
  return name.trim().toLocaleLowerCase("es");
}

export { recheckSuggestedTransfer, resolveSuggestedTransfer };
