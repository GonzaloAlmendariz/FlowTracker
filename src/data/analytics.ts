/* Análisis › Resumen (Gonzalo, 2026-12-23): conclusiones que salen de los
 * registros y no sólo totales. Debe responder completo desde el primer ciclo de
 * uso, y ganar profundidad con los siguientes.
 *
 * Todo es puro. Tres reglas sostienen las cifras:
 *  1. Un ciclo sólo sirve de referencia si se registró entero: uno empezado a la
 *     mitad, o con tres semanas sin anotar nada, daría un promedio falso.
 *  2. Sin ciclos de referencia se compara lo que sí hay: la última semana con la
 *     anterior, y cada compra con las demás de su categoría.
 *  3. La proyección de cada categoría y la del total usan la misma cuenta, así
 *     que las partes suman el total. */
import { memoLibro } from "./memo";
import { addDays, addMonths, compareISO, daysBetween, financialMonthRange, monthKeyOf, todayISO } from "./dates";
import { HOUSE_SPEND_CATEGORY_ID, spreadAsQuotas } from "./houseSpending";
import type { ExpenseMovement, ProfileDocument } from "./model";
import { splitMinor, type Minor } from "./money";
import { categoryReading, houseBudgetsLeft, pendingFixedExpenses, pieces, type PendingFixed } from "./readings";
import { isCompleteCycle, isLive, movementCurrency, normalizeForMatch, PAUSE_DAYS, recordDates } from "./selectors";

/** Cuántos ciclos cerrados hacen falta para leer una tendencia por ciclo. */
export const TREND_CYCLES = 3;
/** Días de registro antes de proyectar sin ciclos de referencia. */
export const PROJECTION_DAYS = 3;
const MAX_CYCLES = 12;
const AVERAGE_CYCLES = 3;
const PREVIOUS_REACH = 3;
const WEEKS = 8;
const DAYS = 14;
/** El 80 % central de una distribución normal. */
const RANGE_Z = 1.28;

export interface SpendEntry {
  /** El movimiento de donde sale. */
  id: string;
  date: string;
  time?: string;
  categoryId: string;
  amountMinor: Minor;
  fixed: boolean;
  /** Una compra: ni gasto fijo ni devolución. */
  purchase: boolean;
  note?: string;
  /** Cuota de un gasto repartido: no es un cobro que se pueda comparar. */
  spread: boolean;
}

const sum = (entries: readonly { amountMinor: Minor }[]): Minor => entries.reduce((total, entry) => total + entry.amountMinor, 0);
const mean = (values: readonly number[]): number => values.length ? values.reduce((a, b) => a + b, 0) / values.length : 0;
const median = (values: readonly number[]): number => {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : Math.round((sorted[middle - 1] + sorted[middle]) / 2);
};
const between = (entries: readonly SpendEntry[], from: string, to: string) => entries.filter((entry) => compareISO(entry.date, from) >= 0 && compareISO(entry.date, to) <= 0);
const variable = (entries: readonly SpendEntry[]) => entries.filter((entry) => !entry.fixed);
const shift = (key: string, by: number) => monthKeyOf(addMonths(`${key}-01`, by));
const nameKey = (entry: SpendEntry) => entry.note ? normalizeForMatch(entry.note) : "";

/** El gasto propio, pieza por pieza y con la misma vara que `categoryReading`:
 *  las devoluciones restan y lo repartido pesa su cuota en cada ciclo. */
export const spendEntries = memoLibro((doc: ProfileDocument, currency: string): readonly SpendEntry[] => {
  const startDay = doc.preferences.startDayOfMonth ?? 1;
  return doc.movements.filter((m): m is ExpenseMovement => isLive(m) && m.kind === "expense" && movementCurrency(doc, m) === currency).flatMap((m) => {
    const note = m.note?.trim() || undefined;
    if (m.householdSpread && m.householdSpread.count >= 2) {
      return splitMinor(m.amountMinor, m.householdSpread.count).map((quota, index): SpendEntry => ({
        id: m.id, date: financialMonthRange(shift(m.householdSpread!.startCycle, index), startDay).startDate, categoryId: m.categoryId,
        amountMinor: quota * (m.refundOf ? -1 : 1), fixed: true, purchase: false, note, spread: true
      }));
    }
    return pieces(m, "expense").map((piece): SpendEntry => ({
      id: m.id, date: m.date, time: m.time, categoryId: piece.id, amountMinor: piece.amount, fixed: piece.fixed, purchase: !piece.fixed && piece.amount > 0, note, spread: false
    }));
  }).sort((a, b) => compareISO(a.date, b.date) || (a.time ?? "").localeCompare(b.time ?? ""));
});

export type ChangeBasis = "cycle" | "week";

export interface ChangeRow {
  /** La categoría, o `fixed` para los gastos fijos y `rest` para las demás. */
  id: string;
  nowMinor: Minor;
  beforeMinor: Minor;
  deltaMinor: Minor;
  countNow: number;
  countBefore: number;
  /** Del cambio, lo que explica comprar más o menos veces, y lo que explica el
   *  monto de cada compra. Suman `deltaMinor`. */
  quantityMinor: Minor;
  priceMinor: Minor;
  /** Sólo en `fixed`: el cobro que más pesa en el cambio y qué le pasó. */
  fixed?: { label?: string; what: "rise" | "drop" | "earlier" | "new" | "missing" };
}

export interface SpendChange {
  basis: ChangeBasis;
  /** El ciclo de referencia; sólo si `basis` es «cycle». */
  previousKey?: string;
  now: { startDate: string; endDate: string };
  before: { startDate: string; endDate: string };
  nowMinor: Minor;
  beforeMinor: Minor;
  deltaMinor: Minor;
  rows: ChangeRow[];
}

export interface UnusualSpend {
  kind: "amount" | "rise" | "repeat";
  id: string;
  date: string;
  categoryId: string;
  note?: string;
  amountMinor: Minor;
  /** Con qué se compara: la mediana de su categoría, el cobro anterior o un solo cobro. */
  usualMinor: Minor;
  /** Cuántos cobros iguales, en «repeat». */
  times?: number;
  previousDate?: string;
}

export interface LargestSpend { id: string; date: string; categoryId: string; note?: string; amountMinor: Minor }

export interface CycleBalance {
  key: string; incomeMinor: Minor; expenseMinor: Minor; savedMinor: Minor; percent: number | null; projected: boolean;
  /** El ingreso aún no llega ni está previsto: es el promedio de los ciclos anteriores. */
  usualIncome?: boolean;
}

export interface TrendBucket { key: string; startDate: string; endDate: string; open: boolean }
export interface TrendSeries {
  id: string; values: Minor[]; totalMinor: Minor; reading: TrendReading;
  /** Lo esperado al cierre del ciclo en curso. Ausente con una o dos compras: no hay ritmo que medir. */
  projectedMinor?: Minor;
}
export type TrendReading =
  | { kind: "up" | "down"; run: number }
  | { kind: "above" | "below"; percent: number }
  | { kind: "stable" }
  | { kind: "short" };

export interface SpendProjection {
  spentMinor: Minor;
  fixedPendingMinor: Minor;
  /** Lo variable que se espera de aquí al cierre. */
  variableRestMinor: Minor;
  projectedMinor: Minor;
  lowMinor: Minor;
  highMinor: Minor;
  /** El acumulado previsto por día, de hoy al cierre: sube de golpe el día de cada
   *  gasto fijo y de forma pareja con lo variable. Vacío con el ciclo cerrado. */
  path: ProjectionDay[];
}

export interface ProjectionDay { date: string; projectedMinor: Minor; lowMinor: Minor; highMinor: Minor; fixed: { label: string; amountMinor: Minor }[] }

export interface AnalysisSummary {
  moment: "past" | "current" | "future";
  range: { startDate: string; endDate: string };
  /** Hasta qué día se lee: hoy, o el cierre de un ciclo pasado. */
  until: string;
  daysElapsed: number;
  daysInCycle: number;
  /** Los ciclos cerrados y completos que sirven de referencia, del más viejo al más nuevo. */
  reference: string[];
  /** Desde qué día hay registros sin pausas largas, si es dentro de este ciclo o antes. */
  recordedSince?: string;
  spentMinor: Minor;
  fixedMinor: Minor;
  /** Lo comprado en el ciclo, sin restar devoluciones ni contar lo fijo. */
  purchasesMinor: Minor;
  /** Ausente con muy pocos días y sin referencia: sería un número inventado. */
  projection?: SpendProjection;
  /** Lo que se gasta en promedio por ciclo, y con cuántos ciclos. */
  average?: { amountMinor: Minor; cycles: number };
  lastYear?: { key: string; amountMinor: Minor };
  /** El acumulado por día del ciclo, y el de los ciclos de referencia. */
  curve: Minor[];
  referenceCurve?: Minor[];
  change?: SpendChange;
  unusual: UnusualSpend[];
  largest: LargestSpend[];
  /** Lo variable de este ciclo por categoría, de mayor a menor. */
  composition: { id: string; minor: Minor }[];
  /** Todo el gasto del ciclo por categoría, fijo y variable. Suma `spentMinor`. */
  byCategory: { id: string; minor: Minor }[];
  balances: CycleBalance[];
  /** Por ciclo con historial suficiente; por semana mientras tanto, y por día en las primeras. */
  trendBasis: ChangeBasis | "day";
  buckets: TrendBucket[];
  /** Los gastos variables por categoría, de mayor a menor. */
  series: TrendSeries[];
  /** Los gastos fijos de cada tramo; sólo se leen por ciclo. */
  fixedByBucket: Minor[];
}

interface Base {
  entries: readonly SpendEntry[];
  range: { startDate: string; endDate: string };
  until: string;
  daysElapsed: number;
  daysInCycle: number;
  reference: string[];
  rangeOf: (key: string) => { startDate: string; endDate: string };
  /** Desde cuándo se registra sin pausas. */
  streakStart?: string;
  /** Compras que no se repiten: no entran al ritmo del ciclo. */
  oneOffs: Set<SpendEntry>;
}

/** Compras muy por encima de las demás de su categoría. */
const unusualAmounts = (pool: readonly SpendEntry[], candidates: readonly SpendEntry[]): { entry: SpendEntry; usualMinor: Minor }[] => {
  const purchases = pool.filter((entry) => entry.purchase);
  if (!purchases.length) return [];
  const typical = median(purchases.map((entry) => entry.amountMinor));
  return candidates.filter((entry) => entry.purchase && entry.amountMinor >= typical).flatMap((entry) => {
    const others = purchases.filter((other) => other !== entry && other.categoryId === entry.categoryId).map((other) => other.amountMinor);
    if (others.length < 3) return [];
    const usualMinor = median(others);
    return entry.amountMinor >= usualMinor * 2 ? [{ entry, usualMinor }] : [];
  });
};

const baseOf = memoLibro((doc: ProfileDocument, monthKey: string, currency: string, today: string): Base => {
  const startDay = doc.preferences.startDayOfMonth ?? 1;
  const rangeOf = (key: string) => { const { startDate, endDate } = financialMonthRange(key, startDay); return { startDate, endDate }; };
  const range = rangeOf(monthKey);
  const until = compareISO(range.endDate, today) < 0 ? range.endDate : today;
  const daysInCycle = daysBetween(range.startDate, range.endDate) + 1;
  const daysElapsed = compareISO(range.startDate, until) > 0 ? 0 : daysBetween(range.startDate, until) + 1;
  const entries = spendEntries(doc, currency);
  const dates = recordDates(doc, until);
  const reference = Array.from({ length: MAX_CYCLES }, (_, index) => shift(monthKey, index - MAX_CYCLES)).filter((key) => {
    const cycle = rangeOf(key);
    return isCompleteCycle(doc, key) && sum(between(entries, cycle.startDate, cycle.endDate)) > 0;
  });
  let streakStart = dates.at(-1);
  for (let index = dates.length - 2; index >= 0 && daysBetween(dates[index], dates[index + 1]) < PAUSE_DAYS; index -= 1) streakStart = dates[index];
  const from = reference.length ? rangeOf(reference.slice(-6)[0]).startDate : streakStart ?? range.startDate;
  const current = between(entries, range.startDate, until);
  const pool = between(entries, compareISO(from, range.startDate) < 0 ? from : range.startDate, until);
  return { entries, range, until, daysElapsed, daysInCycle, reference, rangeOf, streakStart, oneOffs: new Set(unusualAmounts(pool, current).map(({ entry }) => entry)) };
});

/** Lo variable que se espera hasta el cierre: el promedio entre el ritmo de este
 *  ciclo y lo que se gastó en esos mismos días en cada ciclo de referencia. */
const restEstimates = (base: Base, keep: (entry: SpendEntry) => boolean = () => true): { values: number[]; daily: number[] } => {
  const left = base.daysInCycle - base.daysElapsed;
  if (left <= 0) return { values: [0], daily: [] };
  const observedFrom = base.streakStart && compareISO(base.streakStart, base.range.startDate) > 0 ? base.streakStart : base.range.startDate;
  const observed = Math.max(1, daysBetween(observedFrom, base.until) + 1);
  const daily = Array.from({ length: observed }, () => 0);
  for (const entry of variable(between(base.entries, observedFrom, base.until))) {
    if (keep(entry) && !base.oneOffs.has(entry)) daily[daysBetween(observedFrom, entry.date)] += entry.amountMinor;
  }
  const own = mean(daily) * left;
  const past = base.reference.slice(-AVERAGE_CYCLES).map((key) => {
    const cycle = base.rangeOf(key);
    return sum(variable(between(base.entries, addDays(cycle.endDate, 1 - left), cycle.endDate)).filter(keep));
  });
  return { values: [...(observed >= PROJECTION_DAYS || !past.length ? [own] : []), ...past], daily };
};

/** Lo que falta usar de cada presupuesto de compras de la casa. Si esa categoría
 *  tuvo compras en los ciclos de referencia, ellas ya dicen cuánto falta y el
 *  presupuesto no se suma. Si no, manda el presupuesto y su ritmo no cuenta: así
 *  una compra no cambia lo previsto mientras no lo supere. */
const budgetRests = (doc: ProfileDocument, base: Base, monthKey: string, currency: string): Map<string, Minor> => {
  const bought = new Set(base.reference.slice(-AVERAGE_CYCLES).flatMap((key) => {
    const cycle = base.rangeOf(key);
    return variable(between(base.entries, cycle.startDate, cycle.endDate)).map((entry) => entry.categoryId);
  }));
  return new Map([...houseBudgetsLeft(doc, monthKey, currency, base.until)].filter(([id]) => !bought.has(id)));
};

/** Lo ya registrado con una fecha de este ciclo que todavía no llega: no es
 *  gasto de hoy, pero se espera entero. Su fijo ya no figura como pendiente, y
 *  sin esto el alquiler anotado para el 30 bajaba lo previsto. */
const registeredAhead = (base: Base, budgets: ReadonlyMap<string, Minor>): SpendEntry[] =>
  base.daysElapsed > 0 ? between(base.entries, addDays(base.until, 1), base.range.endDate).filter((entry) => entry.fixed || !budgets.has(entry.categoryId)) : [];

const projectionOf = (doc: ProfileDocument, base: Base, monthKey: string, currency: string, extra: readonly PendingFixed[]): SpendProjection | undefined => {
  const spentMinor = sum(between(base.entries, base.range.startDate, base.until));
  const left = base.daysInCycle - base.daysElapsed;
  if (left <= 0) return { spentMinor, fixedPendingMinor: 0, variableRestMinor: 0, projectedMinor: spentMinor, lowMinor: spentMinor, highMinor: spentMinor, path: [] };
  const budgets = budgetRests(doc, base, monthKey, currency);
  const { values, daily } = restEstimates(base, (entry) => !budgets.has(entry.categoryId));
  if (!base.reference.length && daily.length < PROJECTION_DAYS) return undefined;
  const outside = extra.filter((due) => due.amountMinor > 0 && compareISO(due.date, base.range.endDate) <= 0);
  const nameOf = (id: string) => doc.categories.find((category) => category.id === id)?.name ?? "Gasto";
  const ahead = registeredAhead(base, budgets).map(({ date, note, categoryId, amountMinor }) => ({ date, label: note ?? nameOf(categoryId), categoryId, amountMinor }));
  const pending = [...pendingFixedExpenses(doc, monthKey, currency).filter((due) => !due.budget), ...outside, ...ahead];
  const fixedPendingMinor = sum(pending);
  const budgeted = [...budgets.values()].reduce((total, minor) => total + minor, 0);
  const rest = Math.max(0, mean(values));
  /* Con dos ciclos o más el rango es lo que de verdad pasó en esos días; con
     menos, lo que varían los días de este ciclo. */
  const spreadOut = RANGE_Z * Math.sqrt(mean(daily.map((value) => (value - mean(daily)) ** 2)) * left);
  const [low, high] = values.length >= 3 ? [Math.min(...values), Math.max(...values)] : [rest - spreadOut, rest + spreadOut];
  const known = spentMinor + fixedPendingMinor;
  const variableRestMinor = Math.round(rest) + budgeted;
  const [lowRest, highRest] = [Math.round(Math.max(0, low)) + budgeted, Math.round(Math.max(0, high)) + budgeted];
  /* Lo atrasado entra el primer día que viene, como en «Tu ciclo». */
  let fixedSoFar = 0;
  const path = Array.from({ length: left + 1 }, (_, day): ProjectionDay => {
    const date = addDays(base.until, day);
    const fixed = day === 0 ? [] : pending.filter((due) => due.date === date || (day === 1 && compareISO(due.date, date) < 0));
    fixedSoFar += sum(fixed);
    const at = (total: number) => spentMinor + fixedSoFar + Math.round((total * day) / left);
    return { date, projectedMinor: at(variableRestMinor), lowMinor: at(lowRest), highMinor: at(highRest), fixed: fixed.map(({ label, amountMinor }) => ({ label, amountMinor })) };
  });
  return {
    spentMinor, fixedPendingMinor, variableRestMinor,
    projectedMinor: known + variableRestMinor,
    lowMinor: known + lowRest,
    highMinor: known + highRest,
    path
  };
};

const cumulative = (entries: readonly SpendEntry[], startDate: string, days: number): Minor[] => {
  const byDay = Array.from({ length: days }, () => 0);
  for (const entry of entries) {
    const index = daysBetween(startDate, entry.date);
    if (index >= 0 && index < days) byDay[index] += entry.amountMinor;
  }
  let total = 0;
  return byDay.map((value) => (total += value));
};

/** Separa un cambio en cantidad de compras y monto por compra. */
export const splitChange = (now: { minor: Minor; count: number }, before: { minor: Minor; count: number }): { quantityMinor: Minor; priceMinor: Minor } => {
  const delta = now.minor - before.minor;
  if (now.count === 0 || before.count === 0) return { quantityMinor: delta, priceMinor: 0 };
  const quantityMinor = Math.round((now.count - before.count) * (before.minor / before.count));
  return { quantityMinor, priceMinor: delta - quantityMinor };
};

const changeRow = (id: string, now: readonly SpendEntry[], before: readonly SpendEntry[]): ChangeRow => {
  const count = (entries: readonly SpendEntry[]) => entries.filter((entry) => entry.purchase).length;
  const [nowMinor, beforeMinor, countNow, countBefore] = [sum(now), sum(before), count(now), count(before)];
  return { id, nowMinor, beforeMinor, deltaMinor: nowMinor - beforeMinor, countNow, countBefore, ...splitChange({ minor: nowMinor, count: countNow }, { minor: beforeMinor, count: countBefore }) };
};

const fixedCause = (now: readonly SpendEntry[], before: readonly SpendEntry[], beforeAll: readonly SpendEntry[]): ChangeRow["fixed"] => {
  const key = (entry: SpendEntry) => nameKey(entry) || entry.categoryId;
  const totalOf = (entries: readonly SpendEntry[], id: string) => sum(entries.filter((entry) => key(entry) === id));
  const main = [...new Set([...now, ...before].map(key))].map((id) => ({ id, now: totalOf(now, id), before: totalOf(before, id) }))
    .sort((a, b) => Math.abs(b.now - b.before) - Math.abs(a.now - a.before))[0];
  if (!main || main.now === main.before) return undefined;
  const label = [...now, ...before].find((entry) => key(entry) === main.id)?.note;
  if (main.now === 0) return { label, what: "missing" };
  if (main.before === 0) return { label, what: totalOf(beforeAll, main.id) > 0 ? "earlier" : "new" };
  return { label, what: main.now > main.before ? "rise" : "drop" };
};

const changeOf = (base: Base, monthKey: string, visible: number): SpendChange | undefined => {
  if (base.daysElapsed === 0) return undefined;
  const previousKey = [...base.reference].reverse().find((key) => key >= shift(monthKey, -PREVIOUS_REACH));
  const closed = base.daysElapsed >= base.daysInCycle;
  let now = { startDate: base.range.startDate, endDate: base.until };
  let before: { startDate: string; endDate: string };
  let fixed: ChangeRow | undefined;
  const basis: ChangeBasis = previousKey ? "cycle" : "week";
  if (previousKey) {
    const cycle = base.rangeOf(previousKey);
    const sameDay = addDays(cycle.startDate, base.daysElapsed - 1);
    before = { startDate: cycle.startDate, endDate: closed || compareISO(sameDay, cycle.endDate) > 0 ? cycle.endDate : sameDay };
    const only = (from: string, to: string) => between(base.entries, from, to).filter((entry) => entry.fixed);
    const [fixedNow, fixedBefore] = [only(now.startDate, now.endDate), only(before.startDate, before.endDate)];
    fixed = { ...changeRow("fixed", fixedNow, fixedBefore), fixed: fixedCause(fixedNow, fixedBefore, only(cycle.startDate, cycle.endDate)) };
  } else {
    now = { startDate: addDays(base.until, -6), endDate: base.until };
    before = { startDate: addDays(base.until, -13), endDate: addDays(base.until, -7) };
    if (!base.streakStart || compareISO(base.streakStart, before.startDate) > 0) return undefined;
  }
  /* Entre dos semanas, lo que la casa devolvió no es gastar menos: la semana
     siguiente salía con un alza de «0 compras» por ese monto. */
  const compared = (from: string, to: string) => variable(between(base.entries, from, to)).filter((entry) => basis === "cycle" || entry.categoryId !== HOUSE_SPEND_CATEGORY_ID || entry.amountMinor > 0);
  const [flexNow, flexBefore] = [compared(now.startDate, now.endDate), compared(before.startDate, before.endDate)];
  const ids = [...new Set([...flexNow, ...flexBefore].map((entry) => entry.categoryId))];
  const of = (entries: readonly SpendEntry[], keep: (id: string) => boolean) => entries.filter((entry) => keep(entry.categoryId));
  const byWeight = (a: ChangeRow, b: ChangeRow) => Math.abs(b.deltaMinor) - Math.abs(a.deltaMinor) || a.id.localeCompare(b.id);
  const all = ids.map((id) => changeRow(id, of(flexNow, (other) => other === id), of(flexBefore, (other) => other === id))).filter((row) => row.deltaMinor !== 0).sort(byWeight);
  if (all.length === 0 && !fixed?.deltaMinor) return undefined;
  const room = visible - (fixed?.deltaMinor ? 1 : 0);
  /* «Otros» con una sola categoría escondería su nombre. */
  const shown = all.length <= room ? all : all.slice(0, room - 1);
  const hidden = new Set(all.slice(shown.length).map((row) => row.id));
  const rows = [...shown, ...(fixed?.deltaMinor ? [fixed] : [])].sort(byWeight);
  if (hidden.size) rows.push(changeRow("rest", of(flexNow, (id) => hidden.has(id)), of(flexBefore, (id) => hidden.has(id))));
  const nowMinor = sum(flexNow) + (fixed?.nowMinor ?? 0);
  const beforeMinor = sum(flexBefore) + (fixed?.beforeMinor ?? 0);
  return { basis, ...(previousKey ? { previousKey } : {}), now, before, nowMinor, beforeMinor, deltaMinor: nowMinor - beforeMinor, rows };
};

const minutesOf = (time?: string): number | null => time ? Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5)) : null;

const unusualOf = (base: Base, limit: number): UnusualSpend[] => {
  const current = between(base.entries, base.range.startDate, base.until).filter((entry) => !entry.spread);
  const from = base.reference.length ? base.rangeOf(base.reference.slice(-6)[0]).startDate : base.streakStart ?? base.range.startDate;
  const pool = between(base.entries, compareISO(from, base.range.startDate) < 0 ? from : base.range.startDate, base.until);
  const amounts = unusualAmounts(pool, current).map(({ entry, usualMinor }): UnusualSpend => ({ kind: "amount", id: entry.id, date: entry.date, categoryId: entry.categoryId, note: entry.note, amountMinor: entry.amountMinor, usualMinor }));

  const rises = current.filter((entry) => entry.fixed && entry.amountMinor > 0 && nameKey(entry)).flatMap((entry): UnusualSpend[] => {
    const last = base.entries.filter((other) => other.fixed && !other.spread && other.amountMinor > 0 && compareISO(other.date, base.range.startDate) < 0 && nameKey(other) === nameKey(entry) && other.categoryId === entry.categoryId).at(-1);
    return last && entry.amountMinor > last.amountMinor * 1.02
      ? [{ kind: "rise", id: entry.id, date: entry.date, categoryId: entry.categoryId, note: entry.note, amountMinor: entry.amountMinor, usualMinor: last.amountMinor, previousDate: last.date }] : [];
  });

  const typical = median(pool.filter((entry) => entry.purchase).map((entry) => entry.amountMinor));
  const repeatedOn = new Map<string, SpendEntry[]>();
  for (const entry of pool.filter((candidate) => candidate.purchase && nameKey(candidate) && candidate.amountMinor >= typical)) {
    const key = `${nameKey(entry)}|${entry.amountMinor}`;
    repeatedOn.set(`${key}|${entry.date}`, [...(repeatedOn.get(`${key}|${entry.date}`) ?? []), entry]);
  }
  const groups = [...repeatedOn.entries()].filter(([, list]) => new Set(list.map((entry) => entry.id)).size > 1);
  const repeated = new Set<string>();
  const repeats = groups.flatMap(([key, list]): UnusualSpend[] => {
    const sameCharge = key.slice(0, key.lastIndexOf("|"));
    /* Si pasa en más de un día es costumbre (el pasaje de ida y vuelta), no un error. */
    if (groups.filter(([other]) => other.startsWith(`${sameCharge}|`)).length > 1 || compareISO(list[0].date, base.range.startDate) < 0) return [];
    const times = list.map((entry) => minutesOf(entry.time)).filter((value): value is number => value != null).sort((a, b) => a - b);
    if (times.length === list.length && times.at(-1)! - times[0] > 60) return [];
    list.forEach((entry) => repeated.add(entry.id));
    return [{ kind: "repeat", id: list[0].id, date: list[0].date, categoryId: list[0].categoryId, note: list[0].note, amountMinor: sum(list), usualMinor: list[0].amountMinor, times: list.length }];
  });

  const seen = new Set<string>();
  return [...amounts.filter((row) => !repeated.has(row.id)), ...rises, ...repeats]
    .sort((a, b) => (b.amountMinor - b.usualMinor) - (a.amountMinor - a.usualMinor) || a.id.localeCompare(b.id))
    .filter((row) => !seen.has(row.id) && seen.add(row.id))
    .slice(0, limit);
};

/** Qué dice una serie de tramos cerrados, sin forzar una tendencia que no hay. */
export const readTrend = (values: readonly Minor[]): TrendReading => {
  if (values.length < 3) return { kind: "short" };
  for (const [kind, sign] of [["up", 1], ["down", -1]] as const) {
    let run = 0;
    for (let index = values.length - 1; index > 0 && (values[index] - values[index - 1]) * sign > 0; index -= 1) run += 1;
    if (run >= 3 || (run === 2 && values.length === 3)) return { kind, run };
  }
  const usual = mean(values.slice(0, -1));
  if (usual <= 0) return { kind: "short" };
  const percent = Math.round(((values.at(-1)! - usual) / usual) * 100);
  return Math.abs(percent) < 15 ? { kind: "stable" } : { kind: percent > 0 ? "above" : "below", percent: Math.abs(percent) };
};

const bucketsOf = (base: Base, monthKey: string): { basis: AnalysisSummary["trendBasis"]; buckets: TrendBucket[] } => {
  if (base.reference.length >= TREND_CYCLES) {
    const keys = [...base.reference, monthKey];
    return { basis: "cycle", buckets: keys.map((key) => ({ key, ...base.rangeOf(key), open: key === monthKey && base.daysElapsed < base.daysInCycle })) };
  }
  const weeks = Array.from({ length: WEEKS }, (_, index) => {
    const endDate = addDays(base.until, (index - WEEKS + 1) * 7);
    return { key: endDate, startDate: addDays(endDate, -6), endDate, open: false };
  }).filter((week) => base.streakStart && compareISO(week.startDate, base.streakStart) >= 0);
  if (weeks.length >= 3 || !base.streakStart) return { basis: "week", buckets: weeks };
  const from = compareISO(base.streakStart, addDays(base.until, 1 - DAYS)) > 0 ? base.streakStart : addDays(base.until, 1 - DAYS);
  return { basis: "day", buckets: Array.from({ length: daysBetween(from, base.until) + 1 }, (_, index) => { const date = addDays(from, index); return { key: date, startDate: date, endDate: date, open: false }; }) };
};

const balancesOf = (doc: ProfileDocument, base: Base, monthKey: string, currency: string, today: string, projection?: SpendProjection): CycleBalance[] => {
  // Lo que alguien puso por una compra en cuotas de la casa entra por cuotas, como su gasto.
  const byQuota = spreadAsQuotas(doc);
  const make = (key: string, incomeMinor: Minor, expenseMinor: Minor, projected: boolean): CycleBalance => ({
    key, incomeMinor, expenseMinor, savedMinor: incomeMinor - expenseMinor, percent: incomeMinor > 0 ? Math.round(((incomeMinor - expenseMinor) / incomeMinor) * 100) : null, projected
  });
  const closed = base.reference.map((key) => {
    const cycle = base.rangeOf(key);
    return make(key, categoryReading(byQuota, key, "income", currency, today).totalMinor, sum(between(base.entries, cycle.startDate, cycle.endDate)), false);
  });
  if (!projection) return closed;
  const income = categoryReading(byQuota, monthKey, "income", currency, today);
  const open = base.daysElapsed < base.daysInCycle;
  const known = income.totalMinor + (open ? income.pendingMinor : 0);
  /* Quien cobra a fin de ciclo no tiene un déficit por no haber cobrado todavía. */
  const usual = open && known === 0 ? Math.round(mean(closed.filter((row) => row.incomeMinor > 0).slice(-AVERAGE_CYCLES).map((row) => row.incomeMinor))) : 0;
  return [...closed, { ...make(monthKey, known || usual, projection.projectedMinor, open), ...(usual > 0 ? { usualIncome: true } : {}) }];
};

/** `outside`: pagos previstos que no salen de los fijos de este libro, como el
 *  aporte a la casa que aún no se deposita. */
export const analysisSummary = (doc: ProfileDocument, monthKey: string, currency = "PEN", today = todayISO(), outside: readonly PendingFixed[] = []): AnalysisSummary => {
  const base = baseOf(doc, monthKey, currency, today);
  const { entries, range, until, daysElapsed, daysInCycle, reference, rangeOf } = base;
  const current = between(entries, range.startDate, until);
  const projection = daysElapsed > 0 ? projectionOf(doc, base, monthKey, currency, outside) : undefined;
  const totalOf = (key: string) => { const cycle = rangeOf(key); return sum(between(entries, cycle.startDate, cycle.endDate)); };
  const recent = reference.slice(-AVERAGE_CYCLES);
  const lastYearKey = shift(monthKey, -12);
  const curves = recent.map((key) => { const cycle = rangeOf(key); return cumulative(between(entries, cycle.startDate, cycle.endDate), cycle.startDate, daysBetween(cycle.startDate, cycle.endDate) + 1); });
  const { basis, buckets } = daysElapsed > 0 ? bucketsOf(base, monthKey) : { basis: "week" as const, buckets: [] };
  const inBucket = buckets.map((bucket) => between(entries, bucket.startDate, compareISO(bucket.endDate, until) > 0 ? until : bucket.endDate));
  const flexible = inBucket.map(variable);
  const budgets = budgetRests(doc, base, monthKey, currency);
  const projectedOf = (id: string, spent: Minor): { projectedMinor?: Minor } => {
    if (basis !== "cycle" || !buckets.at(-1)?.open || flexible.at(-1)!.filter((entry) => entry.categoryId === id && entry.purchase).length < PACE_PURCHASES) return {};
    return { projectedMinor: spent + (budgets.get(id) ?? Math.max(0, Math.round(mean(restEstimates(base, (entry) => entry.categoryId === id).values)))) };
  };
  const series = [...new Set(flexible.flat().map((entry) => entry.categoryId))].map((id): TrendSeries => {
    const values = flexible.map((list) => Math.max(0, sum(list.filter((entry) => entry.categoryId === id))));
    return { id, values, totalMinor: values.reduce((a, b) => a + b, 0), reading: readTrend(values.filter((_, index) => !buckets[index].open)), ...projectedOf(id, values.at(-1) ?? 0) };
  }).filter((row) => row.totalMinor > 0).sort((a, b) => b.totalMinor - a.totalMinor || a.id.localeCompare(b.id));
  return {
    moment: daysElapsed === 0 ? "future" : daysElapsed >= daysInCycle && compareISO(range.endDate, today) < 0 ? "past" : "current",
    range, until, daysElapsed, daysInCycle, reference,
    ...(base.streakStart ? { recordedSince: base.streakStart } : {}),
    spentMinor: sum(current),
    fixedMinor: sum(current.filter((entry) => entry.fixed)),
    purchasesMinor: sum(current.filter((entry) => entry.purchase)),
    ...(projection ? { projection } : {}),
    ...(recent.length ? { average: { amountMinor: Math.round(mean(recent.map(totalOf))), cycles: recent.length } } : {}),
    ...(reference.includes(lastYearKey) ? { lastYear: { key: lastYearKey, amountMinor: totalOf(lastYearKey) } } : {}),
    curve: cumulative(current, range.startDate, daysElapsed),
    ...(curves.length ? { referenceCurve: Array.from({ length: daysInCycle }, (_, day) => Math.round(mean(curves.map((curve) => curve[Math.min(day, curve.length - 1)])))) } : {}),
    ...(() => { const change = changeOf(base, monthKey, 6); return change ? { change } : {}; })(),
    unusual: unusualOf(base, 4),
    largest: current.filter((entry) => entry.purchase).sort((a, b) => b.amountMinor - a.amountMinor || b.date.localeCompare(a.date)).slice(0, 4)
      .map(({ id, date, categoryId, note, amountMinor }) => ({ id, date, categoryId, note, amountMinor })),
    composition: [...new Set(variable(current).map((entry) => entry.categoryId))].map((id) => ({ id, minor: sum(variable(current).filter((entry) => entry.categoryId === id)) }))
      .filter((row) => row.minor > 0).sort((a, b) => b.minor - a.minor || a.id.localeCompare(b.id)),
    byCategory: [...new Set(current.map((entry) => entry.categoryId))].map((id) => ({ id, minor: sum(current.filter((entry) => entry.categoryId === id)) })),
    balances: balancesOf(doc, base, monthKey, currency, today, projection),
    trendBasis: basis, buckets, series,
    fixedByBucket: inBucket.map((list) => Math.max(0, sum(list.filter((entry) => entry.fixed))))
  };
};

export interface CategoryInsight {
  spentMinor: Minor;
  /** Lo esperado al cierre, con la misma cuenta que el total. */
  projectedMinor?: Minor;
  change?: { basis: ChangeBasis; previousKey?: string; row: ChangeRow };
  /** Compras por día, de lunes a domingo. */
  weekdays: number[];
  places: { label: string; count: number; totalMinor: Minor }[];
}

/** El detalle de una categoría en el ciclo. */
export const categoryInsight = (doc: ProfileDocument, categoryId: string, monthKey: string, currency = "PEN", today = todayISO()): CategoryInsight => {
  const base = baseOf(doc, monthKey, currency, today);
  const current = between(base.entries, base.range.startDate, base.until).filter((entry) => entry.categoryId === categoryId);
  const purchases = current.filter((entry) => entry.purchase);
  const spentMinor = sum(current);
  const { values, daily } = restEstimates(base, (entry) => entry.categoryId === categoryId);
  const pending = sum(pendingFixedExpenses(doc, monthKey, currency).filter((due) => !due.budget && due.categoryId === categoryId));
  const budgets = budgetRests(doc, base, monthKey, currency);
  const budget = budgets.get(categoryId);
  const ahead = sum(registeredAhead(base, budgets).filter((entry) => entry.categoryId === categoryId));
  const open = base.daysElapsed > 0 && base.daysElapsed < base.daysInCycle;
  const change = changeOf(base, monthKey, Number.POSITIVE_INFINITY);
  const row = change?.rows.find((candidate) => candidate.id === categoryId);
  const weekdays = Array.from({ length: 7 }, () => 0);
  for (const entry of purchases) weekdays[(new Date(`${entry.date}T12:00:00`).getDay() + 6) % 7] += 1;
  const places = new Map<string, { label: string; count: number; totalMinor: Minor }>();
  for (const entry of purchases) {
    const key = nameKey(entry);
    if (!key) continue;
    const place = places.get(key) ?? { label: entry.note!, count: 0, totalMinor: 0 };
    place.count += 1;
    place.totalMinor += entry.amountMinor;
    places.set(key, place);
  }
  return {
    spentMinor,
    ...(open && (base.reference.length || daily.length >= PROJECTION_DAYS) ? { projectedMinor: spentMinor + pending + ahead + (budget ?? Math.max(0, Math.round(mean(values)))) } : {}),
    ...(change && row ? { change: { basis: change.basis, previousKey: change.previousKey, row } } : {}),
    weekdays,
    places: [...places.values()].sort((a, b) => b.totalMinor - a.totalMinor || a.label.localeCompare(b.label, "es"))
  };
};

/** Compras de una categoría a partir de las cuales su ritmo se proyecta: con una
 *  o dos, repetirlas todos los días que faltan sería inventar un gasto. */
const PACE_PURCHASES = 3;

/** Lo esperado al cierre en cada categoría con gasto o con fijos pendientes. */
export const categoryProjections = memoLibro((doc: ProfileDocument, monthKey: string, currency = "PEN", today = todayISO()): Map<string, Minor> => {
  const base = baseOf(doc, monthKey, currency, today);
  const current = between(base.entries, base.range.startDate, base.until);
  // Terminado el ciclo ya no se espera nada: un fijo sin confirmar no es un gasto previsto.
  const open = base.daysElapsed < base.daysInCycle;
  const budgets = open ? budgetRests(doc, base, monthKey, currency) : new Map<string, Minor>();
  const pending = open ? [...pendingFixedExpenses(doc, monthKey, currency).filter((due) => !due.budget), ...registeredAhead(base, budgets)] : [];
  const ids = new Set([...[...current, ...pending].map((entry) => entry.categoryId), ...budgets.keys()]);
  return new Map([...ids].map((id) => {
    const own = current.filter((entry) => entry.categoryId === id);
    const known = sum(own) + sum(pending.filter((due) => due.categoryId === id));
    const { values, daily } = restEstimates(base, (entry) => entry.categoryId === id);
    const paced = own.filter((entry) => entry.purchase).length >= PACE_PURCHASES && (base.reference.length > 0 || daily.length >= PROJECTION_DAYS);
    return [id, known + (budgets.get(id) ?? (paced ? Math.max(0, Math.round(mean(values))) : 0))];
  }));
});
