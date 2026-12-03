// tests/unit/contexts/budgeting/budgets.http.test.ts
import assert from "node:assert/strict";
import { beforeEach, describe, test } from "node:test";
import { Period } from "../../../../src/shared-kernel/domain/period.js";
import { buildInMemoryApp, type TestFamily } from "../../../support/in-memory-app.js";

const current = Period.current();
const next = current.next();
const previous = current.previous();

describe("API de presupuestos por mes", () => {
  let family: TestFamily;

  beforeEach(async () => {
    family = await buildInMemoryApp();
  });

  const create = (categoryId: string, period: Period, amount = 1000) =>
    family.call("POST", "/budgets", { categoryId, period: period.toString(), amount });
  const list = async (period: Period) =>
    (await family.call("GET", `/budgets?period=${period.toString()}`)).json();
  const copy = (period: Period) =>
    family.call("POST", "/budgets/copy-previous", { period: period.toString() });
  const lockReasons = async () =>
    (await family.call("GET", "/settings")).json().currencyLockReasons as string[];

  describe("BG-07: un presupuesto por categoría y mes", () => {
    test("crea el presupuesto solo en el mes indicado", async () => {
      const categoryId = await family.category("Comida");

      const response = await create(categoryId, current);

      assert.equal(response.statusCode, 201);
      const expected = {
        id: response.json().id,
        categoryId,
        period: current.toString(),
        limitAmount: { amount: 1000, currency: "CLP" },
      };
      assert.deepEqual(response.json(), expected);
      assert.deepEqual(await list(current), [expected]);
      assert.deepEqual(await list(next), []);
      assert.deepEqual(await list(previous), []);
    });

    test("lista el mes en curso si no se indica el mes", async () => {
      await create(await family.category("Comida"), current);

      const response = await family.call("GET", "/budgets");

      assert.equal(response.json().length, 1);
    });

    test("rechaza un segundo presupuesto de la misma categoría y mes", async () => {
      const categoryId = await family.category("Comida");
      await create(categoryId, current);

      const response = await create(categoryId, current, 2000);

      assert.equal(response.statusCode, 409);
      assert.equal(response.json().error, "BUDGETING.DUPLICATE_BUDGET");
    });

    test("cambiar el monto afecta solo a ese mes", async () => {
      const categoryId = await family.category("Comida");
      const id = (await create(categoryId, current)).json().id;
      await create(categoryId, next);

      const response = await family.call("PATCH", `/budgets/${id}`, { amount: 5000 });

      assert.equal(response.statusCode, 200);
      assert.equal(response.json().limitAmount.amount, 5000);
      assert.equal((await list(current))[0].limitAmount.amount, 5000);
      assert.equal((await list(next))[0].limitAmount.amount, 1000);
    });

    test("quitar afecta solo a ese mes y permite volver a crear", async () => {
      const categoryId = await family.category("Comida");
      const id = (await create(categoryId, current)).json().id;
      await create(categoryId, next);

      const response = await family.call("DELETE", `/budgets/${id}`);

      assert.equal(response.statusCode, 204);
      assert.deepEqual(await list(current), []);
      assert.equal((await list(next)).length, 1);
      assert.equal((await create(categoryId, current)).statusCode, 201);
    });

    test("responde 404 al cambiar o quitar un presupuesto inexistente", async () => {
      const id = "00000000-0000-4000-8000-000000000000";

      for (const response of [
        await family.call("PATCH", `/budgets/${id}`, { amount: 10 }),
        await family.call("DELETE", `/budgets/${id}`),
      ]) {
        assert.equal(response.statusCode, 404);
        assert.equal(response.json().error, "BUDGETING.BUDGET_NOT_FOUND");
      }
    });

    test("no permite tocar presupuestos de otra familia", async () => {
      const id = (await create(await family.category("Comida"), current)).json().id;
      const outsider = await family.otherFamily();

      assert.equal((await outsider.call("DELETE", `/budgets/${id}`)).statusCode, 404);
      assert.equal((await outsider.call("PATCH", `/budgets/${id}`, { amount: 1 })).statusCode, 404);
      assert.equal((await list(current)).length, 1);
    });

    test("permite gestionar presupuestos a un miembro que no es propietario", async () => {
      const categoryId = await family.category("Comida");
      const member = await family.member();

      const created = await member.call("POST", "/budgets", {
        categoryId,
        period: current.toString(),
        amount: 100,
      });
      const id = created.json().id;

      assert.equal(created.statusCode, 201);
      assert.equal((await member.call("PATCH", `/budgets/${id}`, { amount: 2 })).statusCode, 200);
      assert.equal((await member.call("DELETE", `/budgets/${id}`)).statusCode, 204);
      assert.equal(
        (await member.call("POST", "/budgets/copy-previous", { period: next.toString() }))
          .statusCode,
        400,
      );
    });

    test("rechaza categorías de ingreso, archivadas o inexistentes", async () => {
      const income = await family.category("Sueldo", "INCOME");
      const archived = await family.category("Vieja");
      await family.archive(archived);

      assert.equal((await create(income, current)).json().error, "BUDGETING.CATEGORY_NOT_EXPENSE");
      assert.equal(
        (await create(archived, current)).json().error,
        "FINANCIAL_TRACKING.CATEGORY_NOT_ACTIVE",
      );
      assert.equal((await create("00000000-0000-4000-8000-000000000000", current)).statusCode, 404);
    });

    test("rechaza una moneda distinta a la de la familia", async () => {
      const response = await family.call("POST", "/budgets", {
        categoryId: await family.category("Comida"),
        period: current.toString(),
        amount: 10,
        currency: "USD",
      });

      assert.equal(response.statusCode, 409);
      assert.equal(response.json().error, "SHARED.CURRENCY_MISMATCH");
    });

    test("rechaza entradas inválidas con HTTP.INVALID_REQUEST_BODY", async () => {
      const categoryId = await family.category("Comida");
      const period = current.toString();
      for (const body of [
        { categoryId, period, amount: 0 },
        { categoryId, period, amount: 10.5 },
        { categoryId, period: "2026-13", amount: 10 },
        { categoryId, amount: 10 },
      ]) {
        const response = await family.call("POST", "/budgets", body);
        assert.equal(response.statusCode, 400, JSON.stringify(body));
        assert.equal(response.json().error, "HTTP.INVALID_REQUEST_BODY");
      }
      assert.equal((await family.call("DELETE", "/budgets/no-es-uuid")).statusCode, 400);
    });

    test("acepta un monto numérico enviado como texto", async () => {
      const response = await family.call("POST", "/budgets", {
        categoryId: await family.category("Comida"),
        period: current.toString(),
        amount: "150",
      });

      assert.equal(response.json().limitAmount.amount, 150);
    });

    test("exige autenticación", async () => {
      const response = await family.anonymous("GET", "/budgets");

      assert.equal(response.statusCode, 401);
    });
  });

  describe("BG-08: copiar el mes anterior", () => {
    test("copia categorías y montos al mes vacío", async () => {
      const food = await family.category("Comida");
      const home = await family.category("Hogar");
      await create(food, current, 100);
      await create(home, current, 200);

      const response = await copy(next);

      assert.equal(response.statusCode, 201);
      assert.equal(response.json().period, next.toString());
      assert.equal(response.json().omittedArchivedCount, 0);
      assert.deepEqual(response.json().budgets, await list(next));
      const amounts = Object.fromEntries(
        (await list(next)).map(
          (budget: { categoryId: string; limitAmount: { amount: number } }) => [
            budget.categoryId,
            budget.limitAmount.amount,
          ],
        ),
      );
      assert.deepEqual(amounts, { [food]: 100, [home]: 200 });
      assert.equal((await list(current)).length, 2);
    });

    test("no sobrescribe ni duplica al repetir", async () => {
      await create(await family.category("Comida"), current);
      await copy(next);
      const before = await list(next);

      const response = await copy(next);

      assert.equal(response.statusCode, 409);
      assert.equal(response.json().error, "BUDGETING.BUDGET_PERIOD_NOT_EMPTY");
      assert.deepEqual(await list(next), before);
    });

    test("omite las categorías archivadas e informa cuántas", async () => {
      const food = await family.category("Comida");
      const old = await family.category("Vieja");
      await create(food, current);
      await create(old, current);
      await family.archive(old);

      const response = await copy(next);

      assert.equal(response.json().omittedArchivedCount, 1);
      assert.deepEqual(
        response.json().budgets.map((budget: { categoryId: string }) => budget.categoryId),
        [food],
      );
      assert.equal((await list(current)).length, 2, "la archivada conserva su presupuesto");
    });

    test("solo mira el mes inmediatamente anterior", async () => {
      await create(await family.category("Comida"), previous);

      const response = await copy(next);

      assert.equal(response.statusCode, 400);
      assert.equal(response.json().error, "BUDGETING.NO_BUDGETS_TO_COPY");
    });

    test("no copia nada si la moneda del mes anterior ya no es la de la familia", async () => {
      await create(await family.category("Comida"), previous);
      await family.changeCurrency("USD");

      const response = await copy(current);

      assert.equal(response.statusCode, 409);
      assert.equal(response.json().error, "SHARED.CURRENCY_MISMATCH");
      assert.deepEqual(await list(current), []);
    });
  });

  describe("BG-02: los presupuestos no hacen fallar los movimientos", () => {
    test("edita, reclasifica y elimina gastos anteriores al presupuesto", async () => {
      const food = await family.category("Comida");
      const home = await family.category("Hogar");
      const first = await family.item(food, 500);
      const second = await family.item(food, 500);
      await create(food, current, 100);
      await create(home, current, 100);
      await family.item(food, 10);

      const lowered = await family.call("PATCH", `/items/${first}`, {
        amount: 1,
        currency: "CLP",
      });
      const moved = await family.call("PATCH", `/items/${second}/category`, {
        newCategoryId: home,
      });
      const removed = await family.call("DELETE", `/items/${second}`);

      assert.equal(lowered.statusCode, 200, lowered.body);
      assert.equal(moved.statusCode, 200, moved.body);
      assert.equal(removed.statusCode, 204, removed.body);
    });
  });

  describe("BG-06: eliminar una categoría", () => {
    test("elimina sus presupuestos de todos los meses y desbloquea la moneda", async () => {
      const categoryId = await family.category("Comida");
      const kept = await family.category("Hogar");
      await create(categoryId, current);
      await create(categoryId, next);
      await create(kept, previous);

      const response = await family.call("DELETE", `/categories/${categoryId}`);

      assert.equal(response.statusCode, 204);
      assert.deepEqual(await list(current), []);
      assert.deepEqual(await list(next), []);
      assert.equal((await list(previous)).length, 1);
      assert.deepEqual(await lockReasons(), []);
    });
  });

  describe("BG-09: bloqueo de moneda", () => {
    test("los presupuestos de meses pasados no la bloquean y conservan su moneda", async () => {
      await create(await family.category("Comida"), previous);

      assert.deepEqual(await lockReasons(), []);
      assert.equal((await family.changeCurrency("USD")).statusCode, 204);
      assert.equal((await list(previous))[0].limitAmount.currency, "CLP");
    });

    for (const [label, period] of [
      ["del mes en curso", current],
      ["de un mes futuro", next],
    ] as const) {
      test(`un presupuesto ${label} la bloquea hasta quitarlo`, async () => {
        const id = (await create(await family.category("Comida"), period)).json().id;

        assert.deepEqual(await lockReasons(), ["ACTIVE_BUDGETS_EXIST"]);
        const locked = await family.changeCurrency("USD");
        assert.equal(locked.statusCode, 409);
        assert.equal(locked.json().error, "FAMILY.CURRENCY_LOCKED");

        await family.call("DELETE", `/budgets/${id}`);
        assert.deepEqual(await lockReasons(), []);
      });
    }
  });
});
