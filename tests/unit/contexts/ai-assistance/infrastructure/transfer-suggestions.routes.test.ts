// tests/unit/contexts/ai-assistance/infrastructure/transfer-suggestions.routes.test.ts
import assert from "node:assert/strict";
import { beforeEach, describe, test } from "node:test";
import type { FastifyInstance } from "fastify";
import { Role } from "../../../../../src/contexts/family-access/domain/value-objects/role.js";
import { UserId } from "../../../../../src/contexts/family-access/domain/value-objects/user-id.js";
import { buildApp } from "../../../../../src/platform/app.js";
import { FakeJwtService } from "../../../platform/auth/doubles/fake-jwt-service.js";
import { buildTestFamilyAccessDependencies } from "../../family-access/build-test-family-access-dependencies.js";
import { buildTestFinancialTrackingDependencies } from "../../financial-tracking/build-test-financial-tracking-dependencies.js";
import {
  buildTransferScenario,
  type TransferScenario,
} from "../../financial-tracking/helpers/transfer-scenario.js";
import { buildTestIdentityDependencies } from "../../identity/build-test-identity-dependencies.js";
import { InMemoryMerchantCategoryHistoryRepository } from "../doubles/in-memory-merchant-category-history.repository.js";
import { InMemorySuggestionRepository } from "../doubles/in-memory-suggestion.repository.js";

describe("Rutas de sugerencias de transferencia", () => {
  let app: FastifyInstance;
  let scenario: TransferScenario;
  let url: string;
  let ownerAuth: { authorization: string };
  let otherAuth: { authorization: string };

  beforeEach(async () => {
    scenario = await buildTransferScenario();
    const jwtService = new FakeJwtService();
    const otherId = UserId.generate();
    scenario.home.family.addMemberFromInvitationData(otherId, Role.member());
    ownerAuth = { authorization: `Bearer ${await jwtService.sign(scenario.userId)}` };
    otherAuth = { authorization: `Bearer ${await jwtService.sign(otherId)}` };
    url = `/families/${scenario.home.id.toString()}/suggestions`;
    app = buildApp({
      jwtService,
      logLevel: "silent",
      identity: buildTestIdentityDependencies(),
      familyAccess: buildTestFamilyAccessDependencies({
        familyRepository: scenario.familyRepository,
      }),
      financialTracking: buildTestFinancialTrackingDependencies({
        categoryRepository: scenario.categoryRepository,
        financialItemRepository: scenario.itemRepository,
        paymentMethodRepository: scenario.paymentMethodRepository,
        transferRepository: scenario.transferRepository,
        eventBus: scenario.eventBus,
      }),
      aiAssistance: {
        suggestionRepository: new InMemorySuggestionRepository(),
        merchantCategoryHistoryRepository: new InMemoryMerchantCategoryHistoryRepository(),
        eventBus: scenario.eventBus,
      },
    });
  });

  const counterpartName = () => scenario.personal.family.name.toString();

  async function suggest(rawText: string, supportsTransfers?: boolean) {
    const response = await app.inject({
      method: "POST",
      url: `${url}/text`,
      headers: ownerAuth,
      payload: { rawText, ...(supportsTransfers === undefined ? {} : { supportsTransfers }) },
    });
    assert.equal(response.statusCode, 201, response.body);
    return response.json();
  }

  function confirmPayload() {
    const { home, personal } = scenario;
    return {
      categoryId: home.expense.id.toString(),
      title: "Arriendo",
      paymentMethodId: home.paymentMethod.id.toString(),
      transfer: {
        direction: "OUT",
        counterpartFamilyId: personal.id.toString(),
        counterpart: {
          categoryId: personal.income.id.toString(),
          tagId: null as string | null,
          paymentMethodId: personal.paymentMethod.id.toString(),
        },
      },
    };
  }

  function confirm(id: string, payload: object, headers = ownerAuth) {
    return app.inject({ method: "POST", url: `${url}/${id}/confirm`, headers, payload });
  }

  test("propone la transferencia solo a un cliente que las admite", async () => {
    const text = `Pasé 50.000 a ${counterpartName()}`;
    assert.equal((await suggest(text)).transfer, null);
    assert.equal((await suggest(text, false)).transfer, null);

    const suggestion = await suggest(text, true);
    assert.deepEqual(suggestion.transfer, {
      direction: "OUT",
      counterpartFamilyId: scenario.personal.id.toString(),
      issue: null,
    });
    const received = await suggest(`Recibí 50.000 de ${counterpartName()}`, true);
    assert.equal(received.transfer.direction, "IN");

    const pending = await app.inject({ method: "GET", url, headers: ownerAuth });
    assert.equal(pending.statusCode, 200, pending.body);
    const listed = pending.json().find((item: { id: string }) => item.id === suggestion.id);
    assert.deepEqual(listed.transfer, suggestion.transfer);
  });

  test("la confirma con las dos partes y un reintento responde lo mismo", async () => {
    const { id } = await suggest(`Pasé 50.000 a ${counterpartName()}`, true);

    const response = await confirm(id, confirmPayload());
    assert.equal(response.statusCode, 201, response.body);
    const transfer = response.json();
    assert.equal(transfer.id, id);
    assert.equal(transfer.own.type, "EXPENSE");
    assert.equal(transfer.counterpart.type, "INCOME");
    assert.equal(transfer.own.transfer.counterpartFamilyName, counterpartName());

    const retry = await confirm(id, confirmPayload());
    assert.equal(retry.statusCode, 201);
    assert.deepEqual(retry.json(), transfer);
  });

  test("valida el cuerpo: medio de pago propio, sentido y la otra parte", async () => {
    const { id } = await suggest("Gasté 50.000");
    const valid = confirmPayload();
    const { paymentMethodId: _omitted, ...withoutPaymentMethod } = valid;
    const { counterpart: _counterpart, ...withoutCounterpart } = valid.transfer;

    for (const payload of [
      withoutPaymentMethod,
      { ...valid, transfer: { ...valid.transfer, direction: "BOTH" } },
      { ...valid, transfer: withoutCounterpart },
    ]) {
      const response = await confirm(id, payload);
      assert.equal(response.statusCode, 400);
      assert.equal(response.json().error, "HTTP.INVALID_REQUEST_BODY");
    }
  });

  test("otra persona de la familia no la confirma ni la descarta", async () => {
    const { id } = await suggest("Gasté 50.000");

    const confirmed = await confirm(id, confirmPayload(), otherAuth);
    const discarded = await app.inject({
      method: "DELETE",
      url: `${url}/${id}`,
      headers: otherAuth,
    });
    for (const response of [confirmed, discarded]) {
      assert.equal(response.statusCode, 404);
      assert.equal(response.json().error, "AI_ASSISTANCE.SUGGESTION_NOT_FOUND");
    }
    assert.equal((await confirm(id, confirmPayload())).statusCode, 201);
  });
});
