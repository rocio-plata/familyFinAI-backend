// tests/unit/contexts/ai-assistance/domain/assistant-question.test.ts
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { InvalidQuestionError } from "../../../../../src/contexts/ai-assistance/domain/errors/invalid-question.error.js";
import { AssistantQuestion } from "../../../../../src/contexts/ai-assistance/domain/value-objects/assistant-question.js";

const valid = { question: " ¿Cuánto gastamos? ", today: "2026-12-12" };

describe("AssistantQuestion", () => {
  test("recorta la pregunta y acepta un historial vacío", () => {
    const question = AssistantQuestion.create(valid);

    assert.equal(question.question, "¿Cuánto gastamos?");
    assert.deepEqual(question.history, []);
  });

  test("rechaza una pregunta vacía o de más de 500 caracteres", () => {
    assert.throws(
      () => AssistantQuestion.create({ ...valid, question: "   " }),
      InvalidQuestionError,
    );
    assert.throws(
      () => AssistantQuestion.create({ ...valid, question: "a".repeat(501) }),
      InvalidQuestionError,
    );
    assert.doesNotThrow(() => AssistantQuestion.create({ ...valid, question: "a".repeat(500) }));
  });

  test("rechaza una fecha de hoy mal formada o inexistente", () => {
    for (const today of [undefined, "12-12-2026", "2026-02-30", 5]) {
      assert.throws(() => AssistantQuestion.create({ ...valid, today }), InvalidQuestionError);
    }
  });

  test("rechaza un historial mal formado, con más de 10 turnos o de más de 4.000 caracteres", () => {
    const turn = { role: "USER", content: "hola" };
    for (const history of [
      "x",
      [{ role: "BOT", content: "hola" }],
      [{ role: "USER", content: 5 }],
      [{ role: "USER", content: "  " }],
      Array.from({ length: 11 }, () => turn),
      [
        { role: "USER", content: "a".repeat(2001) },
        { role: "ASSISTANT", content: "b".repeat(2000) },
      ],
    ]) {
      assert.throws(() => AssistantQuestion.create({ ...valid, history }), InvalidQuestionError);
    }
    const ok = AssistantQuestion.create({
      ...valid,
      history: Array.from({ length: 10 }, () => turn),
    });
    assert.equal(ok.history.length, 10);
  });
});
