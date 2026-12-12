// src/contexts/ai-assistance/domain/value-objects/assistant-question.ts
import { InvalidQuestionError } from "../errors/invalid-question.error.js";

const MAX_QUESTION_LENGTH = 500;
const MAX_HISTORY_TURNS = 10;
const MAX_HISTORY_CHARACTERS = 4000;

type AssistantTurnRole = "USER" | "ASSISTANT";

type AssistantTurn = {
  role: AssistantTurnRole;
  content: string;
};

type AssistantQuestionInput = {
  question?: unknown;
  today?: unknown;
  history?: unknown;
};

/**
 * Pregunta del Asistente con el contexto de la conversación. El historial es contenido del
 * cliente: solo da contexto al modelo, nunca se confía en sus cifras.
 */
class AssistantQuestion {
  private constructor(
    readonly question: string,
    /** Fecha local del dispositivo (`YYYY-MM-DD`). */
    readonly today: string,
    readonly history: AssistantTurn[],
  ) {}

  static create(input: AssistantQuestionInput): AssistantQuestion {
    if (typeof input.question !== "string") throw new InvalidQuestionError("falta la pregunta");
    const question = input.question.trim();
    if (question.length === 0) throw new InvalidQuestionError("la pregunta está vacía");
    if (question.length > MAX_QUESTION_LENGTH) {
      throw new InvalidQuestionError(`la pregunta supera los ${MAX_QUESTION_LENGTH} caracteres`);
    }
    if (typeof input.today !== "string" || !isCalendarDate(input.today)) {
      throw new InvalidQuestionError("today debe ser una fecha YYYY-MM-DD válida");
    }
    return new AssistantQuestion(question, input.today, parseHistory(input.history));
  }
}

function parseHistory(raw: unknown): AssistantTurn[] {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) throw new InvalidQuestionError("history debe ser una lista");
  if (raw.length > MAX_HISTORY_TURNS) {
    throw new InvalidQuestionError(`history admite hasta ${MAX_HISTORY_TURNS} turnos`);
  }
  let characters = 0;
  const turns = raw.map((entry): AssistantTurn => {
    if (typeof entry !== "object" || entry === null) {
      throw new InvalidQuestionError("history tiene un turno mal formado");
    }
    const { role, content } = entry as { role?: unknown; content?: unknown };
    if ((role !== "USER" && role !== "ASSISTANT") || typeof content !== "string") {
      throw new InvalidQuestionError("history tiene un turno mal formado");
    }
    const trimmed = content.trim();
    if (trimmed.length === 0) throw new InvalidQuestionError("history tiene un turno vacío");
    characters += trimmed.length;
    return { role, content: trimmed };
  });
  if (characters > MAX_HISTORY_CHARACTERS) {
    throw new InvalidQuestionError(`history supera los ${MAX_HISTORY_CHARACTERS} caracteres`);
  }
  return turns;
}

function isCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(value);
}

export type { AssistantTurn, AssistantTurnRole };
export { AssistantQuestion, MAX_HISTORY_CHARACTERS, MAX_HISTORY_TURNS, MAX_QUESTION_LENGTH };
