// src/contexts/ai-assistance/application/services/assistant-dates.ts
// Aritmética de fechas de calendario (`YYYY-MM-DD`), sin zonas horarias: el día es el de la persona.

const MONTHS = [
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  "septiembre",
  "octubre",
  "noviembre",
  "diciembre",
];
const SHORT_MONTHS = [
  "ene",
  "feb",
  "mar",
  "abr",
  "may",
  "jun",
  "jul",
  "ago",
  "sep",
  "oct",
  "nov",
  "dic",
];

function isCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(value);
}

/** `YYYY-MM` de una fecha. */
function monthOf(date: string): string {
  return date.slice(0, 7);
}

function firstDayOf(month: string): string {
  return `${month}-01`;
}

function lastDayOf(month: string): string {
  const [year = 0, mon = 1] = month.split("-").map(Number);
  const last = new Date(Date.UTC(year, mon, 0)).getUTCDate();
  return `${month}-${String(last).padStart(2, "0")}`;
}

function addMonths(month: string, delta: number): string {
  const [year = 0, mon = 1] = month.split("-").map(Number);
  const shifted = new Date(Date.UTC(year, mon - 1 + delta, 1));
  return shifted.toISOString().slice(0, 7);
}

/** Meses `YYYY-MM` entre dos fechas, ambos inclusive. */
function monthsBetween(from: string, to: string): string[] {
  const months: string[] = [];
  for (let month = monthOf(from); month <= monthOf(to); month = addMonths(month, 1)) {
    months.push(month);
  }
  return months;
}

function monthLabel(month: string): string {
  const [year = 0, mon = 1] = month.split("-").map(Number);
  return `${MONTHS[mon - 1]} ${year}`;
}

/** «octubre 2026» si el rango es un mes completo; si no, «1 oct – 12 dic 2026». */
function rangeLabel(from: string, to: string): string {
  if (monthOf(from) === monthOf(to) && from === firstDayOf(monthOf(from))) {
    if (to === lastDayOf(monthOf(to))) return monthLabel(monthOf(from));
  }
  const part = (date: string, withYear: boolean) => {
    const [year = 0, mon = 1, day = 1] = date.split("-").map(Number);
    return `${day} ${SHORT_MONTHS[mon - 1]}${withYear ? ` ${year}` : ""}`;
  };
  if (from === to) return part(from, true);
  const sameYear = from.slice(0, 4) === to.slice(0, 4);
  return `${part(from, !sameYear)} – ${part(to, true)}`;
}

export {
  addMonths,
  firstDayOf,
  isCalendarDate,
  lastDayOf,
  monthLabel,
  monthOf,
  monthsBetween,
  rangeLabel,
};
