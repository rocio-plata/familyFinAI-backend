// tests/unit/contexts/financial-tracking/http/transfers.route.test.ts
import assert from "node:assert/strict";
import { beforeEach, describe, test } from "node:test";
import type { FastifyInstance } from "fastify";
import { Role } from "../../../../../src/contexts/family-access/domain/value-objects/role.js";
import { UserId } from "../../../../../src/contexts/family-access/domain/value-objects/user-id.js";
import { TransferId } from "../../../../../src/contexts/financial-tracking/domain/value-objects/transfer-id.js";
import { buildApp } from "../../../../../src/platform/app.js";
import { FakeJwtService } from "../../../platform/auth/doubles/fake-jwt-service.js";
import { buildTestFamilyAccessDependencies } from "../../family-access/build-test-family-access-dependencies.js";
import { buildTestIdentityDependencies } from "../../identity/build-test-identity-dependencies.js";
import { buildTestFinancialTrackingDependencies } from "../build-test-financial-tracking-dependencies.js";
import { buildTransferScenario, type TransferScenario } from "../helpers/transfer-scenario.js";

describe("Rutas de transferencias", () => {
  let app: FastifyInstance;
  let scenario: TransferScenario;
  let homeUrl: string;
  let personalUrl: string;
  let ownerAuth: { authorization: string };
  let homeMemberAuth: { authorization: string };

  beforeEach(async () => {
    scenario = await buildTransferScenario();
    const jwtService = new FakeJwtService();
    const homeMemberId = UserId.generate();
    scenario.home.family.addMemberFromInvitationData(homeMemberId, Role.member());
    ownerAuth = { authorization: `Bearer ${await jwtService.sign(scenario.userId)}` };
    homeMemberAuth = { authorization: `Bearer ${await jwtService.sign(homeMemberId)}` };
    homeUrl = `/families/${scenario.home.id.toString()}`;
    personalUrl = `/families/${scenario.personal.id.toString()}`;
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
    });
  });

  function payload(overrides: Record<string, unknown> = {}) {
    const { home, personal } = scenario;
    return {
      id: TransferId.generate().toString(),
      direction: "OUT",
      counterpartFamilyId: personal.id.toString(),
      amount: 50000,
      currency: "CLP",
      title: "Arriendo",
      note: "Agosto",
      occurredOn: "2026-08-01T12:00:00.000Z",
      own: {
        categoryId: home.expense.id.toString(),
        tagId: home.expense.tags[0]?.id.toString(),
        paymentMethodId: home.paymentMethod.id.toString(),
      },
      counterpart: {
        categoryId: personal.income.id.toString(),
        tagId: null,
        paymentMethodId: personal.paymentMethod.id.toString(),
      },
      ...overrides,
    };
  }

  function post(body: Record<string, unknown>, headers: Record<string, string> = ownerAuth) {
    return app.inject({ method: "POST", url: `${homeUrl}/transfers`, headers, payload: body });
  }

  describe("POST /families/:familyId/transfers", () => {
    test("registra las dos partes y las devuelve vinculadas", async () => {
      const body = payload();
      const response = await post(body);

      assert.equal(response.statusCode, 201);
      const { id, own, counterpart } = response.json();
      assert.equal(id, body.id);
      assert.equal(own.type, "EXPENSE");
      assert.equal(own.familyId, scenario.home.id.toString());
      assert.deepEqual(own.amount, { amount: 50000, currency: "CLP" });
      assert.equal(own.categoryId, body.own.categoryId);
      assert.equal(own.tagId, body.own.tagId);
      assert.equal(own.title, "Arriendo");
      assert.equal(own.note, "Agosto");
      assert.equal(own.occurredOn, body.occurredOn);
      assert.equal(own.recordedBy, scenario.userId.toString());
      assert.deepEqual(own.transfer, {
        id: body.id,
        direction: "OUT",
        counterpartFamilyName: "Personal",
        counterpartFamilyDeleted: false,
        counterpartFamilyId: scenario.personal.id.toString(),
        linked: true,
        canManage: true,
      });
      assert.equal(counterpart.type, "INCOME");
      assert.equal(counterpart.tagId, null);
      assert.equal(counterpart.transfer.direction, "IN");
      assert.equal(counterpart.transfer.counterpartFamilyName, "Casa");
    });

    test("repetir el envío devuelve lo mismo, y con otros datos responde 409", async () => {
      const body = payload();
      const first = await post(body);
      const second = await post(body);
      assert.equal(second.statusCode, 201);
      assert.deepEqual(second.json(), first.json());

      const changed = await post({ ...body, amount: 60000 });
      assert.equal(changed.statusCode, 409);
      assert.equal(changed.json().error, "FINANCIAL_TRACKING.TRANSFER_ALREADY_EXISTS");
    });

    test("indica el lado de una categoría que no sirve", async () => {
      const body = payload();
      const response = await post({
        ...body,
        counterpart: { ...body.counterpart, categoryId: body.own.categoryId },
      });

      assert.equal(response.statusCode, 404);
      assert.equal(response.json().error, "FINANCIAL_TRACKING.CATEGORY_NOT_FOUND");
      assert.deepEqual(response.json().details, { side: "COUNTERPART" });
    });

    test("responde igual si no perteneces a la otra familia o si no existe", async () => {
      const foreign = await scenario.addFamily("Ajena", UserId.generate());
      for (const counterpartFamilyId of [foreign.id.toString(), UserId.generate().toString()]) {
        const response = await post(payload({ counterpartFamilyId }));
        assert.equal(response.statusCode, 403);
        assert.deepEqual(response.json(), {
          error: "FINANCIAL_TRACKING.COUNTERPART_FAMILY_NOT_ACCESSIBLE",
          message: "No perteneces a la otra familia de la transferencia",
        });
      }
    });

    test("exige sesión y pertenecer a la familia de la ruta", async () => {
      assert.equal((await post(payload(), {})).statusCode, 401);
      const stranger = await new FakeJwtService().sign(UserId.generate());
      const response = await post(payload(), { authorization: `Bearer ${stranger}` });
      assert.equal(response.statusCode, 403);
      assert.equal(response.json().error, "FAMILY.NOT_A_MEMBER");
    });

    test("rechaza cuerpos inválidos sin registrar nada", async () => {
      const { own, ...withoutOwn } = payload();
      const { categoryId: _categoryId, ...ownWithoutCategory } = own;
      const invalid = [
        withoutOwn,
        payload({ own: ownWithoutCategory }),
        payload({ direction: "SIDEWAYS" }),
        payload({ amount: 0 }),
        payload({ amount: 10.5 }),
        payload({ title: "" }),
        payload({ occurredOn: "ayer" }),
      ];
      for (const body of invalid) {
        const response = await post(body);
        assert.equal(response.statusCode, 400);
        assert.equal(response.json().error, "HTTP.INVALID_REQUEST_BODY");
      }

      const invalidId = await post(payload({ id: "no-es-uuid" }));
      assert.equal(invalidId.statusCode, 400);
      assert.equal(invalidId.json().error, "FINANCIAL_TRACKING.INVALID_TRANSFER_ID");
      assert.equal(scenario.eventBus.publishedEvents.length, 0);
    });
  });

  describe("GET /families/:familyId/transfers/latest", () => {
    function latest(
      direction: string,
      counterpartFamilyId = scenario.personal.id.toString(),
      headers: Record<string, string> = ownerAuth,
    ) {
      const query = new URLSearchParams({ direction, counterpartFamilyId });
      return app.inject({ method: "GET", url: `${homeUrl}/transfers/latest?${query}`, headers });
    }

    test("devuelve la de fecha más reciente y, el mismo día, la última registrada", async () => {
      const older = payload({ occurredOn: "2026-07-01T12:00:00.000Z", title: "Julio" });
      const newer = payload({ title: "Agosto" });
      await post(newer);
      await post(older);
      assert.equal((await latest("OUT")).json().id, newer.id);

      const sameDate = payload({ title: "Agosto otra vez" });
      await new Promise((resolve) => setTimeout(resolve, 2));
      const created = (await post(sameDate)).json();
      const response = await latest("OUT");
      assert.equal(response.statusCode, 200);
      assert.deepEqual(response.json(), created);
    });

    test("solo cuenta las del mismo sentido, también vistas desde la otra familia", async () => {
      const body = payload();
      await post(body);

      const opposite = await latest("IN");
      assert.equal(opposite.statusCode, 204);
      assert.equal(opposite.body, "");
      const query = new URLSearchParams({
        direction: "IN",
        counterpartFamilyId: scenario.home.id.toString(),
      });
      const fromPersonal = await app.inject({
        method: "GET",
        url: `${personalUrl}/transfers/latest?${query}`,
        headers: ownerAuth,
      });
      assert.equal(fromPersonal.json().id, body.id);
      assert.equal(fromPersonal.json().own.type, "INCOME");
    });

    test("no cuenta las de otra persona ni las ya separadas", async () => {
      const partnerId = UserId.generate();
      for (const { family } of [scenario.home, scenario.personal]) {
        family.addMemberFromInvitationData(partnerId, Role.member());
      }
      const partnerAuth = { authorization: `Bearer ${await new FakeJwtService().sign(partnerId)}` };
      const body = payload();
      await post(body);
      const partner = await latest("OUT", undefined, partnerAuth);
      assert.equal(partner.statusCode, 204);

      const transfer = await scenario.transferRepository.findById(TransferId.of(body.id));
      transfer?.separate(new Date());
      assert.equal((await latest("OUT")).statusCode, 204);
    });

    test("exige pertenecer a la otra familia y parámetros válidos", async () => {
      const foreign = await latest("OUT", undefined, homeMemberAuth);
      assert.equal(foreign.statusCode, 403);
      assert.equal(foreign.json().error, "FINANCIAL_TRACKING.COUNTERPART_FAMILY_NOT_ACCESSIBLE");
      const invalid = await latest("SIDEWAYS");
      assert.equal(invalid.statusCode, 400);
      assert.equal(invalid.json().error, "HTTP.INVALID_REQUEST_BODY");
    });
  });

  describe("PATCH y DELETE /families/:familyId/transfers/:transferId", () => {
    function patch(url: string, body: unknown, headers: Record<string, string> = ownerAuth) {
      return app.inject({ method: "PATCH", url, headers, payload: body as object });
    }

    test("edita datos comunes y cada lado en una sola llamada", async () => {
      const body = payload();
      await post(body);
      const { personal } = scenario;
      const tagId = personal.income.tags[0]?.id.toString();

      const response = await patch(`${homeUrl}/transfers/${body.id}`, {
        amount: 70000,
        currency: "CLP",
        note: null,
        own: { categoryId: body.own.categoryId, tagId: null },
        counterpart: { categoryId: body.counterpart.categoryId, tagId },
      });

      assert.equal(response.statusCode, 200);
      const { own, counterpart } = response.json();
      assert.deepEqual(own.amount, { amount: 70000, currency: "CLP" });
      assert.deepEqual(counterpart.amount, own.amount);
      assert.equal(own.note, null);
      assert.equal(own.title, "Arriendo");
      assert.equal(own.tagId, null);
      assert.equal(counterpart.tagId, tagId);
      assert.equal(own.transfer.linked, true);
    });

    test("rechaza cuerpos vacíos o incompletos", async () => {
      const body = payload();
      await post(body);
      const invalid = [
        {},
        { amount: 100 },
        { currency: "CLP" },
        { title: "" },
        { own: {} },
        { own: { categoryId: body.own.categoryId } },
        { own: { tagId: null } },
      ];
      for (const change of invalid) {
        const response = await patch(`${homeUrl}/transfers/${body.id}`, change);
        assert.equal(response.statusCode, 400, JSON.stringify(change));
        assert.equal(response.json().error, "HTTP.INVALID_REQUEST_BODY");
      }
    });

    test("elimina las dos partes", async () => {
      const body = payload();
      await post(body);
      const url = `${personalUrl}/transfers/${body.id}`;

      const response = await app.inject({ method: "DELETE", url, headers: ownerAuth });
      assert.equal(response.statusCode, 204);
      for (const family of [homeUrl, personalUrl]) {
        const items = await app.inject({
          method: "GET",
          url: `${family}/items`,
          headers: ownerAuth,
        });
        assert.deepEqual(items.json(), []);
      }
      const again = await app.inject({ method: "DELETE", url, headers: ownerAuth });
      assert.equal(again.statusCode, 404);
    });

    test("quien está en una sola familia no puede editarla ni eliminarla", async () => {
      const body = payload();
      await post(body);
      const url = `${homeUrl}/transfers/${body.id}`;

      const responses = [
        await patch(url, { title: "Otro" }, homeMemberAuth),
        await app.inject({ method: "DELETE", url, headers: homeMemberAuth }),
      ];
      for (const response of responses) {
        assert.equal(response.statusCode, 403);
        assert.equal(response.json().error, "FINANCIAL_TRACKING.TRANSFER_NOT_MANAGEABLE");
      }
    });

    test("las rutas de movimientos no cambian una sola parte", async () => {
      const { own } = (await post(payload())).json();
      const url = `${homeUrl}/items/${own.id}`;

      const responses = [
        await patch(url, { title: "Otro" }),
        await patch(`${url}/category`, { newCategoryId: own.categoryId }),
        await app.inject({ method: "DELETE", url, headers: ownerAuth }),
      ];
      for (const response of responses) {
        assert.equal(response.statusCode, 409);
        assert.equal(response.json().error, "FINANCIAL_TRACKING.ITEM_BELONGS_TO_TRANSFER");
      }
    });
  });

  describe("GET /families/:familyId/items", () => {
    test("quien está en una sola familia no recibe el id ni datos de la otra", async () => {
      await post(payload());

      const response = await app.inject({
        method: "GET",
        url: `${homeUrl}/items`,
        headers: homeMemberAuth,
      });

      assert.equal(response.statusCode, 200);
      const [item, ...rest] = response.json();
      assert.equal(rest.length, 0);
      assert.equal(item.recordedBy, scenario.userId.toString());
      assert.equal(item.transfer.direction, "OUT");
      assert.equal(item.transfer.counterpartFamilyName, "Personal");
      assert.equal(item.transfer.counterpartFamilyId, null);
      assert.equal(item.transfer.canManage, false);

      const { personal } = scenario;
      for (const secret of [personal.id, personal.income.id, personal.paymentMethod.id]) {
        assert.equal(response.body.includes(secret.toString()), false);
      }
    });

    test("un movimiento normal lleva transfer nulo", async () => {
      const { own } = await scenario.createTransfer.execute(scenario.outInput());
      Object.defineProperty(own, "transferId", { value: null });

      const response = await app.inject({
        method: "GET",
        url: `${homeUrl}/items`,
        headers: ownerAuth,
      });
      assert.equal(response.json()[0].transfer, null);
    });
  });

  describe("GET /families/:familyId/transfers/:transferId", () => {
    function get(url: string, transferId: string, headers: Record<string, string>) {
      return app.inject({ method: "GET", url: `${url}/transfers/${transferId}`, headers });
    }

    test("devuelve las dos partes vistas desde la familia de la ruta", async () => {
      const body = payload();
      const created = (await post(body)).json();

      const fromHome = await get(homeUrl, body.id, ownerAuth);
      assert.equal(fromHome.statusCode, 200);
      assert.deepEqual(fromHome.json(), created);

      const fromPersonal = (await get(personalUrl, body.id, ownerAuth)).json();
      assert.deepEqual(fromPersonal.own, created.counterpart);
      assert.deepEqual(fromPersonal.counterpart, created.own);
    });

    test("no la muestra a quien está en una sola familia", async () => {
      const body = payload();
      await post(body);

      const response = await get(homeUrl, body.id, homeMemberAuth);
      assert.equal(response.statusCode, 403);
      assert.equal(response.json().error, "FINANCIAL_TRACKING.TRANSFER_NOT_MANAGEABLE");
    });

    test("responde 404 si no existe o es de otras familias", async () => {
      const body = payload();
      await post(body);
      const third = await scenario.addFamily("Tercera");

      for (const [url, id] of [
        [homeUrl, TransferId.generate().toString()],
        [`/families/${third.id.toString()}`, body.id],
      ] as const) {
        const response = await get(url, id, ownerAuth);
        assert.equal(response.statusCode, 404);
        assert.equal(response.json().error, "FINANCIAL_TRACKING.TRANSFER_NOT_FOUND");
      }
    });
  });
});
