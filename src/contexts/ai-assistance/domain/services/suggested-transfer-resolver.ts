// src/contexts/ai-assistance/domain/services/suggested-transfer-resolver.ts
import type { UserFamily } from "../ports/user-families.port.js";
import type { SuggestedTransfer } from "../value-objects/suggested-transfer.js";

const AMBIGUOUS: SuggestedTransfer = { counterpartFamilyId: null, issue: "AMBIGUOUS_FAMILY" };

/**
 * Los nombres que no son de una familia de la persona se ignoran; sin ninguno no hay transferencia.
 * Queda sin resolver si se proponen varias o si lo escrito encaja igual con otra.
 */
function resolveSuggestedTransfer(
  text: string,
  mentionedNames: string[],
  families: UserFamily[],
  currency: string,
): SuggestedTransfer | null {
  const mentioned = new Set(mentionedNames.map(normalizeName));
  const [family, ...others] = families.filter(({ name }) => mentioned.has(normalizeName(name)));
  if (!family) return null;
  if (others.length > 0 || matchesAnother(text, family, families)) return AMBIGUOUS;
  return toSuggestedTransfer(family, currency);
}

/**
 * Las palabras del nombre que aparecen en el texto también están en el de otra familia: «finanzas»
 * puede ser «Finanzas de la familia» o «Mis finanzas personales». El nombre completo no deja duda.
 */
function matchesAnother(text: string, family: UserFamily, families: UserFamily[]): boolean {
  const textWords = wordsOf(text);
  const nameWords = wordsOf(family.name);
  if (` ${textWords.join(" ")} `.includes(` ${nameWords.join(" ")} `)) return false;
  const written = nameWords.filter((word) => textWords.includes(word));
  if (written.length === 0) return false;
  return families.some(({ id, name }) => {
    const otherWords = wordsOf(name);
    return id !== family.id && written.every((word) => otherWords.includes(word));
  });
}

/** Palabras en minúsculas y sin acentos. */
function wordsOf(value: string): string[] {
  return value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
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
