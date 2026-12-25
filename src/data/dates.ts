// Dates are ISO `YYYY-MM-DD` strings everywhere. Date objects are built at LOCAL
// NOON so a date never slips a day under a negative UTC offset (es-PE is UTC-5):
// `new Date('2026-07-18')` parses as UTC midnight → renders 2026-07-17 locally.
// Always go through `localNoon`, never `new Date(iso)` directly (ADR-0003 §5).

const ISO_RE = /^\d{4}-\d{2}-\d{2}$/;

export const localNoon = (iso: string): Date => new Date(`${iso}T12:00:00`);

export const toISODate = (d: Date): string => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
};

// Format-valid AND calendar-valid: rejects 2026-02-31 via a round-trip (JS would
// roll it to March, so the round-tripped string won't match the input).
export const isValidISODate = (iso: unknown): iso is string => {
  if (typeof iso !== "string" || !ISO_RE.test(iso)) return false;
  const d = localNoon(iso);
  return !Number.isNaN(d.getTime()) && toISODate(d) === iso;
};

// FlowTracker reasons in Peru wall-clock time (America/Lima, UTC-5) regardless of the
// device timezone, so "today", statement cycles, and due dates match the user's day.
export const APP_TIME_ZONE = "America/Lima";
const peruDateFmt = new Intl.DateTimeFormat("en-CA", { timeZone: APP_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" });
export const todayISO = (): string => peruDateFmt.format(new Date()); // en-CA → YYYY-MM-DD
/** La fecha en Lima de un instante (ms). `toISOString()` da la de UTC: después
 *  de las 19:00 en Perú ya es el día siguiente. */
export const peruDateOf = (ms: number): string => peruDateFmt.format(new Date(ms));

/** La hora en Lima de un instante, «HH:MM» en 24 h. Va con `peruDateOf`: con la
 *  hora del aparato, un gasto hecho en otro país juntaba el día de Lima con la
 *  hora del lugar. */
const peruTimeFmt = new Intl.DateTimeFormat("es-PE", { timeZone: APP_TIME_ZONE, hour: "2-digit", minute: "2-digit", hour12: false });
export const peruTimeOf = (ms: number): string => peruTimeFmt.format(new Date(ms)).replace(/\./g, "").padStart(5, "0");
export const nowTimeHM = (): string => peruTimeOf(Date.now());
/** La de ahora en pasos de 5 minutos, como la ofrece el selector. */
export const nowTimeStep = (): string => {
  const [hh, mm] = nowTimeHM().split(":");
  return `${hh}:${String(Math.floor(Number(mm) / 5) * 5).padStart(2, "0")}`;
};

export const monthKeyOf = (iso: string): string => iso.slice(0, 7); // YYYY-MM

export const dayOfMonth = (iso: string): number => Number(iso.slice(8, 10));

export const addDays = (iso: string, days: number): string => {
  const d = localNoon(iso);
  d.setDate(d.getDate() + days);
  return toISODate(d);
};

// Add months, clamping the day to the target month's length (Jan 31 + 1mo → Feb 28/29).
export const addMonths = (iso: string, months: number): string => {
  const d = localNoon(iso);
  const targetDay = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + months);
  const lastDay = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(targetDay, lastDay));
  return toISODate(d);
};

// The dated occurrence of a billing/pay day in the month of `iso`, clamped to month length.
export const dayInMonthOf = (iso: string, day: number): string => {
  const d = localNoon(iso);
  const lastDay = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(Math.max(day, 1), lastDay));
  return toISODate(d);
};

/** De lo más antiguo a lo más reciente: fecha, hora y, si empatan, el id. Lo
 *  que se muestra antes de fusionar y lo que se guarda salen del mismo orden. */
export const porMomento = (a: { id: string; date: string; time?: string }, b: { id: string; date: string; time?: string }): number =>
  `${a.date} ${a.time ?? ""}`.localeCompare(`${b.date} ${b.time ?? ""}`) || a.id.localeCompare(b.id);

export const compareISO = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** El mes del ESTADO DE CUENTA que se paga en una fecha dada.
 *
 *  La gente sabe cuándo paga («la primera cuota el 1 de noviembre»), no en
 *  qué mes cierra el estado que la cobra. El estado que se paga en una fecha
 *  es el último que cerró ANTES de ella. */
export const statementMonthForDue = (dueISO: string, closingDay: number): string => {
  const mismoMes = dayInMonthOf(dueISO, closingDay);
  const cierre = compareISO(mismoMes, dueISO) < 0 ? mismoMes : dayInMonthOf(addMonths(dueISO, -1), closingDay);
  return cierre.slice(0, 7);
};

/** Días entre dos fechas ISO, negativo si la segunda ya pasó.
 *
 *  Va por mediodía local, como todo lo demás en este archivo: restar
 *  medianoches UTC se equivoca por un día en los cambios de horario, y aquí un
 *  día de diferencia es la diferencia entre «paga mañana» y «venció ayer». */
export const daysBetween = (fromISO: string, toISO: string): number =>
  Math.round((localNoon(toISO).getTime() - localNoon(fromISO).getTime()) / 86_400_000);

export interface FinancialMonthRange {
  /** Month shown in the selector. A July cycle can begin in June. */
  monthKey: string;
  startDate: string;
  endDate: string;
}

const normalizedStartDay = (day: number): number => Math.min(31, Math.max(1, Math.trunc(day) || 1));

/**
 * Calendar bounds represented by a financial-month label.
 *
 * Day 1 keeps the familiar calendar month. For every other start day, the
 * labelled month is the month in which the cycle ends: "July" with day 25 is
 * June 25 through July 24. Boundaries clamp to the last real day of short
 * months, so choosing 31 still produces consecutive, non-overlapping cycles.
 */
export const financialMonthRange = (monthKey: string, startDay: number): FinancialMonthRange => {
  const safeDay = normalizedStartDay(startDay);
  const anchor = `${monthKey}-01`;
  if (safeDay === 1) {
    return {
      monthKey,
      startDate: anchor,
      endDate: addDays(addMonths(anchor, 1), -1)
    };
  }
  const startDate = dayInMonthOf(addMonths(anchor, -1), safeDay);
  return {
    monthKey,
    startDate,
    endDate: addDays(dayInMonthOf(anchor, safeDay), -1)
  };
};

/** Financial-month label containing an ISO date. */
export const financialMonthKeyOf = (iso: string, startDay: number): string => {
  const safeDay = normalizedStartDay(startDay);
  if (safeDay === 1) return monthKeyOf(iso);
  const boundary = dayInMonthOf(iso, safeDay);
  return monthKeyOf(compareISO(iso, boundary) >= 0 ? addMonths(iso, 1) : iso);
};

/** Los ciclos hasta la fecha, contados entre ciclos y no entre meses del
 *  calendario: con el ciclo del 25, pasar de diciembre a enero a mitad de ciclo
 *  subía el aporte y volvía a dejar pendiente uno ya cumplido. */
export const cyclesUntil = (target: string, today: string, startDay: number) => {
  const [ty, tm] = financialMonthKeyOf(today, startDay).split("-").map(Number);
  const [gy, gm] = financialMonthKeyOf(target, startDay).split("-").map(Number);
  return Math.max(1, (gy - ty) * 12 + gm - tm);
};

export const isWithinRange = (iso: string, range: Pick<FinancialMonthRange, "startDate" | "endDate">): boolean =>
  compareISO(iso, range.startDate) >= 0 && compareISO(iso, range.endDate) <= 0;

/** Inclusive ISO dates. Returns an empty list for a range that has not started. */
export const datesInRange = (startDate: string, endDate: string): string[] => {
  if (compareISO(endDate, startDate) < 0) return [];
  const dates: string[] = [];
  for (let date = startDate; compareISO(date, endDate) <= 0; date = addDays(date, 1)) dates.push(date);
  return dates;
};

/** Full historical cycles, current cycle through today, future cycles empty. */
export const financialMonthToDate = (monthKey: string, startDay: number, today = todayISO()) => {
  const range = financialMonthRange(monthKey, startDay);
  const hasStarted = compareISO(today, range.startDate) >= 0;
  return {
    ...range,
    hasStarted,
    visibleEndDate: !hasStarted ? addDays(range.startDate, -1) : compareISO(today, range.endDate) < 0 ? today : range.endDate
  };
};

/** El ciclo anterior a `monthKey`. */
export const previousFinancialMonthKey = (monthKey: string, startDay: number): string =>
  financialMonthKeyOf(addDays(financialMonthRange(monthKey, startDay).startDate, -1), startDay);

export interface SameDayWindows {
  /** Del inicio del ciclo hasta hoy (o hasta su cierre, si ya terminó). */
  current: { startDate: string; endDate: string };
  /** El mismo tramo del ciclo anterior: los mismos días contados desde su inicio. */
  previous: { monthKey: string; startDate: string; endDate: string };
  /** Días del ciclo que ya corrieron; 0 si todavía no empieza. */
  daysElapsed: number;
  daysInCycle: number;
}

/* «Lo que llevas» contra «lo que llevabas el ciclo pasado A ESTA ALTURA».
 *
 * Comparar el día 15 contra el ciclo pasado COMPLETO siempre hace ver bien el
 * ciclo en curso —le faltan quince días de gasto— y es la trampa que el brief
 * de Gonzalo pidió evitar. El tramo se mide en días desde el inicio de cada
 * ciclo y no por fecha del calendario, porque con el ciclo del 25 el «día 3»
 * de este ciclo es el 27 y el del anterior también, pero con ciclos de largo
 * distinto (28 a 31 días) sólo el conteo desde el inicio es el mismo punto.
 * El tramo anterior no pasa de su propio cierre. */
export const sameDayWindows = (monthKey: string, startDay: number, today = todayISO()): SameDayWindows => {
  const cycle = financialMonthToDate(monthKey, startDay, today);
  const daysInCycle = datesInRange(cycle.startDate, cycle.endDate).length;
  const daysElapsed = cycle.hasStarted ? datesInRange(cycle.startDate, cycle.visibleEndDate).length : 0;
  const previousKey = previousFinancialMonthKey(monthKey, startDay);
  const previous = financialMonthRange(previousKey, startDay);
  const previousEnd = daysElapsed === 0
    ? addDays(previous.startDate, -1)
    : daysElapsed >= daysInCycle
      ? previous.endDate
      : [addDays(previous.startDate, daysElapsed - 1), previous.endDate].sort(compareISO)[0];
  return {
    current: { startDate: cycle.startDate, endDate: cycle.visibleEndDate },
    previous: { monthKey: previousKey, startDate: previous.startDate, endDate: previousEnd },
    daysElapsed,
    daysInCycle
  };
};

// 6×7 grid of ISO dates covering the month of `iso` (Monday-first, incl. spill days).
export const monthGrid = (iso: string): string[] => {
  const d = localNoon(iso);
  d.setDate(1);
  const firstWeekday = (d.getDay() + 6) % 7; // Mon = 0
  const start = new Date(d);
  start.setDate(1 - firstWeekday);
  const grid: string[] = [];
  for (let i = 0; i < 42; i++) {
    const c = new Date(start);
    c.setDate(start.getDate() + i);
    grid.push(toISODate(c));
  }
  return grid;
};
