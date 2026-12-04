// tests/unit/contexts/reporting/item-date-change.flow.test.ts
import assert from "node:assert/strict";
import { beforeEach, describe, test } from "node:test";
import { Period } from "../../../../src/shared-kernel/domain/period.js";
import { buildInMemoryApp, type TestFamily } from "../../../support/in-memory-app.js";

const current = Period.current();
const previous = current.previous();
const inPreviousMonth = `${previous.toString()}-15T12:00:00.000Z`;

describe("Reportes al cambiar la fecha de un movimiento", () => {
  let family: TestFamily;
  let food: string;
  let transport: string;

  beforeEach(async () => {
    family = await buildInMemoryApp();
    food = await family.category("Comida de prueba");
    transport = await family.category("Viajes de prueba");
  });

  const summary = async (period: Period) => {
    const response = await family.call("GET", `/dashboard?period=${period.toString()}`);
    assert.equal(response.statusCode, 200, response.body);
    const body = response.json();
    const byCategory = (categoryId: string) =>
      body.expenseByCategory.find(
        (entry: { categoryId: string }) => entry.categoryId === categoryId,
      ).amount.amount as number;
    return {
      total: body.totalExpenses.amount as number,
      food: byCategory(food),
      transport: byCategory(transport),
    };
  };
  const byPaymentMethod = async (period: Period) => {
    const response = await family.call(
      "GET",
      `/reports/by-payment-method?period=${period.toString()}`,
    );
    assert.equal(response.statusCode, 200, response.body);
    return response.json().map((entry: { amount: { amount: number } }) => entry.amount.amount);
  };
  const remove = async (itemId: string) => {
    const response = await family.call("DELETE", `/items/${itemId}`);
    assert.equal(response.statusCode, 204, response.body);
  };
  const edit = async (itemId: string, changes: object) => {
    const response = await family.call("PATCH", `/items/${itemId}`, changes);
    assert.equal(response.statusCode, 200, response.body);
  };

  test("mueve los acumulados al mes de la nueva fecha", async () => {
    const moved = await family.item(food, 1000);
    await family.item(food, 300);

    await edit(moved, { occurredOn: inPreviousMonth });

    assert.deepEqual(await summary(current), { total: 300, food: 300, transport: 0 });
    assert.deepEqual(await summary(previous), { total: 1000, food: 1000, transport: 0 });
    assert.deepEqual(await byPaymentMethod(current), [300]);
    assert.deepEqual(await byPaymentMethod(previous), [1000]);
  });

  test("mueve el monto nuevo si cambia a la vez que la fecha", async () => {
    const moved = await family.item(food, 1000);

    await edit(moved, { amount: 700, currency: "CLP", occurredOn: inPreviousMonth });

    assert.equal((await summary(current)).total, 0);
    assert.equal((await summary(previous)).total, 700);
    assert.deepEqual(await byPaymentMethod(current), []);
    assert.deepEqual(await byPaymentMethod(previous), [700]);
  });

  test("permite borrar todo tras editar, reclasificar y mover de mes (BG-10)", async () => {
    const created = await family.call("POST", "/items", {
      amount: 2000,
      categoryId: transport,
      title: "Gasto anterior",
      occurredOn: inPreviousMonth,
    });
    assert.equal(created.statusCode, 201, created.body);
    const moved = await family.item(food, 1000);

    await edit(moved, { amount: 1500, currency: "CLP" });
    const reclassified = await family.call("PATCH", `/items/${moved}/category`, {
      newCategoryId: transport,
    });
    assert.equal(reclassified.statusCode, 200, reclassified.body);
    await edit(moved, { occurredOn: inPreviousMonth });
    await remove(moved);
    await remove(created.json().id);

    assert.deepEqual(await summary(current), { total: 0, food: 0, transport: 0 });
    assert.deepEqual(await summary(previous), { total: 0, food: 0, transport: 0 });
  });

  test("no cambia los acumulados si la nueva fecha es del mismo mes", async () => {
    const itemId = await family.item(food, 1000);

    await edit(itemId, { occurredOn: new Date(Date.now() - 30_000).toISOString() });

    assert.equal((await summary(current)).total, 1000);
    assert.deepEqual(await byPaymentMethod(current), [1000]);
    await remove(itemId);
    assert.equal((await summary(current)).total, 0);
  });
});
