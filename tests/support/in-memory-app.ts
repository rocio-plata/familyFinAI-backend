// tests/support/in-memory-app.ts

import assert from "node:assert/strict";
import { InMemoryBudgetRepository } from "../../src/contexts/budgeting/infrastructure/persistence/in-memory-budget.repository.js";
import { FamilyFinancialActivityAdapter } from "../../src/contexts/family-access/infrastructure/adapters/family-financial-activity.adapter.js";
import { IdentityUserDirectoryAdapter } from "../../src/contexts/family-access/infrastructure/adapters/identity-user-directory.adapter.js";
import { InMemoryFamilyRepository } from "../../src/contexts/family-access/infrastructure/persistence/in-memory-family.repository.js";
import { InMemoryInvitationRepository } from "../../src/contexts/family-access/infrastructure/persistence/in-memory-invitation.repository.js";
import { InMemoryNotificationRepository } from "../../src/contexts/family-access/infrastructure/persistence/in-memory-notification.repository.js";
import { GetCategoriesQuery } from "../../src/contexts/financial-tracking/application/queries/get-categories.query.js";
import { GetFinancialItemsQuery } from "../../src/contexts/financial-tracking/application/queries/get-financial-items.query.js";
import { GetPaymentMethodsQuery } from "../../src/contexts/financial-tracking/application/queries/get-payment-methods.query.js";
import { InMemoryCategoryRepository } from "../../src/contexts/financial-tracking/infrastructure/persistence/in-memory-category.repository.js";
import { InMemoryFinancialItemRepository } from "../../src/contexts/financial-tracking/infrastructure/persistence/in-memory-financial-item.repository.js";
import { InMemoryPaymentMethodRepository } from "../../src/contexts/financial-tracking/infrastructure/persistence/in-memory-payment-method.repository.js";
import { InMemoryUserPaymentMethodPreferenceRepository } from "../../src/contexts/financial-tracking/infrastructure/persistence/in-memory-user-payment-method-preference.repository.js";
import { GetUserIdByEmailQuery } from "../../src/contexts/identity/application/queries/get-user-id-by-email.query.js";
import {
  hashPassword,
  verifyPassword,
} from "../../src/contexts/identity/infrastructure/password-hasher.js";
import { InMemoryUserRepository } from "../../src/contexts/identity/infrastructure/persistence/in-memory-user.repository.js";
import { InMemoryCategoryPeriodAggregateRepository } from "../../src/contexts/reporting/infrastructure/persistence/in-memory-category-period-aggregate.repository.js";
import { InMemoryPaymentMethodPeriodAggregateRepository } from "../../src/contexts/reporting/infrastructure/persistence/in-memory-payment-method-period-aggregate.repository.js";
import { buildApp } from "../../src/platform/app.js";
import { JwtService } from "../../src/platform/auth/jwt.js";
import { InMemoryRefreshTokenRepository } from "../../src/platform/auth/persistence/in-memory-refresh-token.repository.js";
import { InMemorySessionVersionRepository } from "../../src/platform/auth/persistence/in-memory-session-version.repository.js";
import { TokenService } from "../../src/platform/auth/tokens.js";
import { DirectUnitOfWork } from "../../src/platform/db/unit-of-work.js";
import { InProcessEventBus } from "../../src/platform/events/in-process-event-bus.js";

type Method = "GET" | "POST" | "PATCH" | "DELETE";

// App completa con repositorios en memoria: permite probar flujos entre contextos
// (eventos incluidos) sin base de datos.
async function buildInMemoryApp() {
  const eventBus = new InProcessEventBus();
  const userRepository = new InMemoryUserRepository();
  const familyRepository = new InMemoryFamilyRepository();
  const categoryRepository = new InMemoryCategoryRepository();
  const financialItemRepository = new InMemoryFinancialItemRepository();
  const budgetRepository = new InMemoryBudgetRepository();
  const paymentMethodRepository = new InMemoryPaymentMethodRepository();
  const jwtService = new JwtService(new TextEncoder().encode("in-memory-test-secret"));
  const app = buildApp({
    jwtService,
    logLevel: "silent",
    familyAccess: {
      familyRepository,
      invitationRepository: new InMemoryInvitationRepository(),
      notificationRepository: new InMemoryNotificationRepository(),
      userDirectory: new IdentityUserDirectoryAdapter(
        new GetUserIdByEmailQuery(userRepository),
        userRepository,
      ),
      eventBus,
      unitOfWork: new DirectUnitOfWork(),
      financialActivity: new FamilyFinancialActivityAdapter(
        financialItemRepository,
        budgetRepository,
      ),
    },
    identity: {
      userRepository,
      tokenService: new TokenService(
        jwtService,
        new InMemoryRefreshTokenRepository(),
        new InMemorySessionVersionRepository(),
      ),
      eventBus,
      hashPassword,
      verifyPassword,
    },
    financialTracking: {
      categoryRepository,
      financialItemRepository,
      paymentMethodRepository,
      preferenceRepository: new InMemoryUserPaymentMethodPreferenceRepository(),
      eventBus,
    },
    reporting: {
      aggregateRepository: new InMemoryCategoryPeriodAggregateRepository(),
      paymentMethodAggregateRepository: new InMemoryPaymentMethodPeriodAggregateRepository(),
      getPaymentMethodsQuery: new GetPaymentMethodsQuery(paymentMethodRepository),
      getCategoriesQuery: new GetCategoriesQuery(categoryRepository),
      getFinancialItemsQuery: new GetFinancialItemsQuery(financialItemRepository),
      eventBus,
    },
    budgeting: {
      familyRepository,
      budgetRepository,
      getCategoriesQuery: new GetCategoriesQuery(categoryRepository),
      eventBus,
    },
  });

  async function register(email: string) {
    const response = await app.inject({
      method: "POST",
      url: "/auth/register",
      payload: { email, password: "Sup3rSecreta!", displayName: "Persona" },
    });
    assert.equal(response.statusCode, 201, response.body);
    const { accessToken, defaultFamilyId } = response.json();
    return {
      headers: { authorization: `Bearer ${accessToken}` },
      familyId: defaultFamilyId as string,
    };
  }

  function client(familyId: string, headers: Record<string, string>) {
    return (method: Method, url: string, payload?: object) =>
      app.inject({ method, url: `/families/${familyId}${url}`, headers, payload });
  }

  const owner = await register("owner@example.com");
  const call = client(owner.familyId, owner.headers);

  return {
    call,
    anonymous: client(owner.familyId, {}),

    async category(name: string, type: "EXPENSE" | "INCOME" = "EXPENSE") {
      const response = await call("POST", "/categories", { type, name });
      assert.equal(response.statusCode, 201, response.body);
      return response.json().id as string;
    },

    async archive(categoryId: string) {
      const response = await call("POST", `/categories/${categoryId}/deprecate`);
      assert.ok(response.statusCode < 300, response.body);
    },

    async item(categoryId: string, amount: number) {
      const response = await call("POST", "/items", {
        amount,
        categoryId,
        title: "Gasto",
        occurredOn: new Date(Date.now() - 60_000).toISOString(),
      });
      assert.equal(response.statusCode, 201, response.body);
      return response.json().id as string;
    },

    changeCurrency(newCurrency: string) {
      return call("PATCH", "/settings/currency", { newCurrency });
    },

    async member() {
      const email = "member@example.com";
      const member = await register(email);
      const invitation = await call("POST", "/invitations", { email, role: "MEMBER" });
      assert.equal(invitation.statusCode, 201, invitation.body);
      const accepted = await app.inject({
        method: "POST",
        url: `/invitations/${invitation.json().id}/accept`,
        headers: member.headers,
      });
      assert.ok(accepted.statusCode < 300, accepted.body);
      return { call: client(owner.familyId, member.headers) };
    },

    async otherFamily() {
      const other = await register("other@example.com");
      return { call: client(other.familyId, other.headers) };
    },
  };
}

type TestFamily = Awaited<ReturnType<typeof buildInMemoryApp>>;

export type { TestFamily };
export { buildInMemoryApp };
