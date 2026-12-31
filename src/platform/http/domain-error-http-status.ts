// /src/platform/http/domain-error-http-status.ts
import type { DomainError } from "../../shared-kernel/errors/domain-error.js";

const SUFFIX_RULES: Array<{ suffix: string; status: number }> = [
  { suffix: "_NOT_FOUND", status: 404 },
  { suffix: "ALREADY_MEMBER", status: 409 },
  { suffix: "INVITATION_ALREADY_PENDING", status: 409 },
  { suffix: "ALREADY_REGISTERED", status: 409 },
  { suffix: "HAS_ASSOCIATED_ITEMS", status: 409 },
  { suffix: "IS_SOMEONES_DEFAULT", status: 409 },
  { suffix: "DUPLICATE_", status: 409 },
  { suffix: "INSUFFICIENT_ROLE", status: 403 },
];

const PREFIX_RULES: Array<{ prefix: string; status: number }> = [
  { prefix: "HTTP.TOO_MANY_REQUESTS", status: 429 },
  { prefix: "AI_ASSISTANCE.USAGE_LIMIT_EXCEEDED", status: 429 },
  { prefix: "AI_ASSISTANCE.PROVIDER_UNAVAILABLE", status: 503 },
  { prefix: "AUTH.MISSING_TOKEN", status: 401 },
  { prefix: "AUTH.INVALID_TOKEN", status: 401 },
  { prefix: "AUTH.INVALID_REFRESH_TOKEN", status: 401 },
  { prefix: "AUTH.POSSIBLE_TOKEN_THEFT", status: 401 },
  { prefix: "AUTH.WEB_CLIENT_REQUIRED", status: 403 },
  { prefix: "FAMILY.NOT_A_MEMBER", status: 403 },
  { prefix: "FAMILY.INVITATION_NOT_FOR_USER", status: 403 },
  { prefix: "FAMILY.INSUFFICIENT_ROLE", status: 403 },
  { prefix: "FAMILY.CURRENCY_LOCKED", status: 409 },
  { prefix: "FAMILY_ACCESS.DELETION_NAME_MISMATCH", status: 409 },
  { prefix: "BUDGETING.BUDGET_PERIOD_NOT_EMPTY", status: 409 },
  { prefix: "AI_ASSISTANCE.CATEGORY_REQUIRED", status: 400 },
  { prefix: "AI_ASSISTANCE.INVALID_QUESTION", status: 400 },
  { prefix: "FINANCIAL_TRACKING.COUNTERPART_FAMILY_NOT_ACCESSIBLE", status: 403 },
  { prefix: "FINANCIAL_TRACKING.TRANSFER_NOT_MANAGEABLE", status: 403 },
  { prefix: "FINANCIAL_TRACKING.ITEM_BELONGS_TO_TRANSFER", status: 409 },
  { prefix: "FINANCIAL_TRACKING.TRANSFER_ALREADY_EXISTS", status: 409 },
  { prefix: "SHARED.CURRENCY_MISMATCH", status: 409 },
  { prefix: "IDENTITY.INVALID_CREDENTIALS", status: 401 },
];

const DEFAULT_STATUS = 400;

function resolveHttpStatus(error: Pick<DomainError, "code">): number {
  for (const rule of PREFIX_RULES) {
    if (error.code.startsWith(rule.prefix)) return rule.status;
  }

  for (const rule of SUFFIX_RULES) {
    if (error.code.includes(rule.suffix)) return rule.status;
  }

  return DEFAULT_STATUS;
}

export { resolveHttpStatus };
