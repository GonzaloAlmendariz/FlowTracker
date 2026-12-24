/* Mayores gastos y límites (Gonzalo, 2026-12-22: «identificar
 * qué jala tanto dinero» y «tengo que saber mi límite»).
 *
 * El límite es del GRUPO (Gonzalo, 2026-12-23: «los límites son sobre las
 * categorías, no sobre las subcategorías») y es el mismo monto que se asigna en
 * Plan: aquí sólo se lee desde otra parte. Cuenta por la fecha de la COMPRA y con
 * cualquier medio; pagar después la tarjeta no vuelve a contar. */
import { categoryProjections } from "./analytics";
import { addMonths, daysBetween, financialMonthKeyOf, financialMonthRange, isWithinRange, todayISO } from "./dates";
import { HOUSE_GROUP_ID } from "./groupPlan";
import type { Minor } from "./money";
import type { Category, ProfileDocument } from "./model";
import { categoryReading, pieces } from "./readings";
import { categoryLimitOn, groupLimitOn, isLive, movementCurrency } from "./selectors";

/** Desde qué parte del límite se avisa. */
export const LIMIT_ALERT_SHARE = 0.8;

const startDayOf = (doc: ProfileDocument) => doc.preferences.startDayOfMonth ?? 1;
export const currentCycleKey = (doc: ProfileDocument, today = todayISO()): string => financialMonthKeyOf(today, startDayOf(doc));
const shiftCycle = (key: string, by: number) => addMonths(`${key}-01`, by).slice(0, 7);
export const nextCycleKey = (doc: ProfileDocument, today = todayISO()): string => shiftCycle(currentCycleKey(doc, today), 1);

export interface SpendingRow {
  id: string;
  name: string;
  emoji?: string;
  /** Lo gastado en el ciclo sin lo fijo. */
  amountMinor: Minor;
  /** Lo mismo hasta hoy: es lo que se compara con el ciclo anterior. */
  toDateMinor: Minor;
  previousMinor: Minor;
  count: number;
  /** El límite del grupo al que pertenece. Ausente si no tiene. */
  limit?: GroupLimit;
}

export interface GroupLimit {
  groupId: string;
  name: string;
  limitMinor: Minor;
  /** Lo que cuenta contra el límite: con lo fijo, igual que en Plan. */
  usedMinor: Minor;
  /** Lo esperado al cierre del ciclo, con la misma cuenta que Análisis. */
  projectedMinor: Minor;
}

export interface TopSpending {
  rows: SpendingRow[];
  /** Lo de las categorías que no entran en `rows`. */
  restMinor: Minor;
  totalMinor: Minor;
  /** Hasta hoy, sin lo anotado con fecha futura. */
  toDateMinor: Minor;
  previousMinor: Minor;
  /** Hay un ciclo anterior contra el que comparar. */
  comparable: boolean;
  previousUntil: string;
  /** La categoría de un grupo sin límite que más subió frente al ciclo pasado. */
  rise?: SpendingRow;
}

/** Los grupos que pueden llevar límite: vivos y sin el aporte a la casa. */
const limitGroups = (doc: ProfileDocument) => doc.categoryGroups.filter((group) => isLive(group) && !group.archived && group.id !== HOUSE_GROUP_ID);

/** Lo que lleva un grupo, de lo gastado por categoría. Se suma con signo: lo
 *  devuelto en una categoría resta de las otras. */
export const groupUsedMinor = (doc: Pick<ProfileDocument, "categories">, groupId: string, spent: ReadonlyMap<string, Minor>): Minor =>
  Math.max(0, groupMembers(doc, groupId).reduce((total, id) => total + (spent.get(id) ?? 0), 0));

/** Los grupos con límite en el ciclo de `today`, con lo que llevan y lo esperado. */
export const groupLimits = (doc: ProfileDocument, currency = "PEN", today = todayISO()): Map<string, GroupLimit> => {
  const key = currentCycleKey(doc, today);
  const spent = new Map(categoryReading(doc, key, "expense", currency, today).rows.map((row) => [row.id, row.amountMinor]));
  const projections = categoryProjections(doc, key, currency, today);
  return new Map(limitGroups(doc).flatMap((group) => {
    const limitMinor = groupLimitOn(doc, group.id, key);
    if (limitMinor <= 0) return [];
    const usedMinor = groupUsedMinor(doc, group.id, spent);
    return [[group.id, { groupId: group.id, name: group.name, limitMinor, usedMinor, projectedMinor: Math.max(usedMinor, groupUsedMinor(doc, group.id, projections)) }] as const];
  }));
};

/** Las categorías que más se llevaron en el ciclo de hoy, sin gastos fijos. */
export const topSpending = (doc: ProfileDocument, currency = "PEN", today = todayISO(), visible = 5): TopSpending => {
  const key = currentCycleKey(doc, today);
  const reading = categoryReading(doc, key, "expense", currency, today);
  const categories = new Map(doc.categories.map((category) => [category.id, category]));
  const limits = groupLimits(doc, currency, today);
  const grouped = (id: string) => categories.get(id)?.groupId;
  const all = reading.rows
    .filter((row) => row.flexibleMinor > 0)
    .map((row): SpendingRow => {
      const category = categories.get(row.id);
      return {
        id: row.id, name: category?.name ?? "Sin categoría", emoji: category?.emoji,
        amountMinor: row.flexibleMinor, toDateMinor: row.flexibleMinor - row.aheadFlexibleMinor, previousMinor: Math.max(0, row.previousFlexibleMinor), count: row.count,
        ...(category?.groupId && limits.has(category.groupId) ? { limit: limits.get(category.groupId) } : {})
      };
    })
    .sort((a, b) => b.amountMinor - a.amountMinor || a.name.localeCompare(b.name, "es"));
  const rows = all.slice(0, visible);
  const totalMinor = all.reduce((sum, row) => sum + row.amountMinor, 0);
  const known = new Set(limitGroups(doc).map((group) => group.id));
  const rise = reading.comparable
    ? all.filter((row) => !row.limit && known.has(grouped(row.id) ?? "") && row.toDateMinor > row.previousMinor)
      .sort((a, b) => (b.toDateMinor - b.previousMinor) - (a.toDateMinor - a.previousMinor))[0]
    : undefined;
  return {
    rows,
    restMinor: totalMinor - rows.reduce((sum, row) => sum + row.amountMinor, 0),
    totalMinor,
    toDateMinor: all.reduce((sum, row) => sum + row.toDateMinor, 0),
    previousMinor: reading.rows.reduce((sum, row) => sum + Math.max(0, row.previousFlexibleMinor), 0),
    comparable: reading.comparable,
    previousUntil: reading.previousWindow.endDate,
    ...(rise ? { rise } : {})
  };
};

export interface CategoryExpense { id: string; date: string; note?: string; amountMinor: Minor; fixed: boolean; refund: boolean }

/** Una categoría o varias: las de un grupo se leen juntas. */
export type CategoryIds = string | readonly string[];
const holds = (ids: CategoryIds) => { const set = new Set(typeof ids === "string" ? [ids] : ids); return (id: string) => set.has(id); };

/** Las categorías vivas de un grupo. */
export const groupMembers = (doc: Pick<ProfileDocument, "categories">, groupId: string): string[] =>
  doc.categories.filter((category) => isLive(category) && category.groupId === groupId).map((category) => category.id);

/** Los gastos del ciclo de hoy que suman lo que lleva una categoría, del más
 *  grande al más chico. De una compra repartida entra sólo su parte; una
 *  devolución resta. */
export const categoryExpenses = (doc: ProfileDocument, categoryId: CategoryIds, currency = "PEN", today = todayISO()): CategoryExpense[] => {
  const cycle = financialMonthRange(currentCycleKey(doc, today), startDayOf(doc));
  const mine = holds(categoryId);
  return doc.movements
    .filter((m) => isLive(m) && m.kind === "expense" && isWithinRange(m.date, cycle) && movementCurrency(doc, m) === currency)
    .flatMap((m) => {
      const own = pieces(m, "expense").filter((piece) => mine(piece.id));
      if (own.length === 0 || m.kind !== "expense") return [];
      return [{ id: m.id, date: m.date, note: m.note, amountMinor: own.reduce((sum, piece) => sum + piece.amount, 0), fixed: own[0].fixed, refund: Boolean(m.refundOf) }];
    })
    .sort((a, b) => b.amountMinor - a.amountMinor || b.date.localeCompare(a.date));
};

export interface CategoryHistory {
  /** Del más viejo al ciclo de hoy. */
  cycles: { key: string; amountMinor: Minor; count: number }[];
  /** Lo que cuesta en promedio una compra de esta categoría en esos ciclos. */
  averageMinor: Minor;
  usedMinor: Minor;
  /** El ciclo anterior completo; ausente si todavía no había registros. */
  previous?: { key: string; amountMinor: Minor };
  daysInCycle: number;
}

/** Cuánto se fue en una categoría en los últimos ciclos. */
export const categoryHistory = (doc: ProfileDocument, categoryId: CategoryIds, currency = "PEN", today = todayISO(), months = 4): CategoryHistory => {
  const current = currentCycleKey(doc, today);
  const first = doc.movements.filter(isLive).map((movement) => movement.date).sort()[0] ?? today;
  const firstKey = financialMonthKeyOf(first, startDayOf(doc));
  const keys = Array.from({ length: months }, (_, index) => shiftCycle(current, index - months + 1)).filter((key) => key >= firstKey || key === current);
  const mine = holds(categoryId);
  let flexible = 0;
  let count = 0;
  const cycles = keys.map((key) => {
    const rows = categoryReading(doc, key, "expense", currency, today).rows.filter((candidate) => mine(candidate.id));
    const sum = (pick: (row: typeof rows[number]) => number) => rows.reduce((total, row) => total + pick(row), 0);
    const bought = sum((row) => row.count);
    flexible += Math.max(0, sum((row) => row.flexibleMinor));
    count += bought;
    return { key, amountMinor: Math.max(0, sum((row) => row.amountMinor)), count: bought };
  });
  const range = financialMonthRange(current, startDayOf(doc));
  const previous = cycles.at(-2);
  return {
    cycles,
    averageMinor: count > 0 ? Math.round(flexible / count) : 0,
    usedMinor: cycles.at(-1)?.amountMinor ?? 0,
    ...(previous ? { previous: { key: previous.key, amountMinor: previous.amountMinor } } : {}),
    daysInCycle: daysBetween(range.startDate, range.endDate) + 1
  };
};

export interface LimitUse { id: string; name: string; emoji?: string; colorRole: string; limitMinor: Minor; usedMinor: Minor; alert: boolean }

/** Los grupos con límite en el ciclo de hoy y cuánto llevan. Un aviso puesto en
 *  una categoría, de cuando el límite era suyo, vale para su grupo. */
export const limitUses = (doc: ProfileDocument, currency = "PEN", today = todayISO()): LimitUse[] => {
  const limits = groupLimits(doc, currency, today);
  return limitGroups(doc).flatMap((group) => {
    const limit = limits.get(group.id);
    return limit ? [{ id: group.id, name: group.name, emoji: group.emoji, colorRole: group.colorRole, limitMinor: limit.limitMinor, usedMinor: limit.usedMinor, alert: groupAlert(doc, group.id) }] : [];
  });
};

/** ¿Avisa este grupo al 80 %? */
export const groupAlert = (doc: ProfileDocument, groupId: string): boolean =>
  doc.categoryGroups.find((group) => group.id === groupId)?.budgetAlert
  ?? doc.categories.some((category) => isLive(category) && category.groupId === groupId && category.budgetAlert === true);

/** En qué parte del límite va: nada, cerca (80 %) o pasado. */
export const limitLevel = (use: Pick<LimitUse, "limitMinor" | "usedMinor">): "ok" | "near" | "over" =>
  use.usedMinor > use.limitMinor ? "over" : use.usedMinor >= use.limitMinor * LIMIT_ALERT_SHARE ? "near" : "ok";

/** Los avisos que un gasto recién guardado hizo cruzar. */
export const limitsCrossed = (before: readonly LimitUse[], after: readonly LimitUse[]): LimitUse[] => {
  const previous = new Map(before.map((use) => [use.id, use]));
  const rank = { ok: 0, near: 1, over: 2 } as const;
  return after.filter((use) => {
    const old = previous.get(use.id);
    return use.alert && old != null && rank[limitLevel(use)] > rank[limitLevel(old)];
  });
};

/** El cambio que guarda un límite. Para el ciclo que viene, el que corre sigue
 *  con el suyo hasta que termine; para el que corre, el programado se conserva. */
export const limitPatch = (
  category: Pick<Category, "budgetMinor" | "budgetNext">,
  input: { amountMinor: Minor; from: "current" | "next"; alert: boolean },
  doc: ProfileDocument,
  today = todayISO()
): Pick<Category, "budgetMinor" | "budgetNext" | "budgetAlert"> => input.from === "current"
  ? { budgetMinor: input.amountMinor || undefined, budgetNext: category.budgetNext && category.budgetNext.fromCycle > currentCycleKey(doc, today) ? category.budgetNext : undefined, budgetAlert: input.alert || undefined }
  : {
      budgetMinor: categoryLimitOn(category, currentCycleKey(doc, today)) || undefined,
      budgetNext: { fromCycle: nextCycleKey(doc, today), amountMinor: input.amountMinor },
      budgetAlert: input.alert || undefined
    };

/** Lo que guarda el límite de un grupo. El que venía de sumar sus categorías
 *  queda escrito como suyo si el nuevo empieza el ciclo que viene. */
export const groupLimitPatch = (doc: ProfileDocument, groupId: string, input: { amountMinor: Minor; from: "current" | "next"; alert: boolean }, today = todayISO()) => ({
  ...limitPatch({ budgetMinor: groupLimitOn(doc, groupId, currentCycleKey(doc, today)), budgetNext: scheduledLimit(doc, groupId, today) }, input, doc, today),
  // El «no» queda escrito: sin él volvería a valer el aviso de una categoría.
  budgetAlert: input.alert
});

/** El monto que un grupo ya lleva programado para un ciclo futuro, suyo o de la
 *  suma de sus categorías. */
export const scheduledLimit = (doc: ProfileDocument, groupId: string, today = todayISO()): { fromCycle: string; amountMinor: Minor } | undefined => {
  const current = currentCycleKey(doc, today);
  const group = doc.categoryGroups.find((candidate) => candidate.id === groupId);
  if (group?.budgetNext && group.budgetNext.fromCycle > current) return group.budgetNext;
  if (!group || categoryLimitOn(group, current) > 0) return undefined;
  const fromCycle = groupMembers(doc, groupId).flatMap((id) => doc.categories.find((category) => category.id === id)?.budgetNext?.fromCycle ?? []).filter((key) => key > current).sort()[0];
  return fromCycle ? { fromCycle, amountMinor: groupLimitOn(doc, groupId, fromCycle) } : undefined;
};

/** Un monto que empieza en un ciclo futuro: el de hoy no cambia. Cero lo quita
 *  desde entonces, y lo que sus categorías guardaban pasa al grupo: si quedara,
 *  su suma volvería a ser el límite. */
export const scheduleGroupLimit = (doc: ProfileDocument, groupId: string, next: { fromCycle: string; amountMinor: Minor }, today: string, updatedAt: number): ProfileDocument => {
  const budgetMinor = groupLimitOn(doc, groupId, currentCycleKey(doc, today)) || undefined;
  const absorb = !budgetMinor || next.amountMinor === 0;
  return {
    ...doc,
    categoryGroups: doc.categoryGroups.map((group) => (group.id === groupId ? { ...group, budgetMinor, budgetNext: next, updatedAt } : group)),
    categories: !absorb ? doc.categories : doc.categories.map((category) => (category.groupId === groupId && category.deletedAt == null && (category.budgetMinor != null || category.budgetNext != null)
      ? { ...category, budgetMinor: undefined, budgetNext: undefined, updatedAt } : category))
  };
};

/** El monto del ciclo que corre. Lo programado para uno futuro se conserva, y lo
 *  que sus categorías guardaban se quita: sin monto propio, su suma volvería a
 *  ser el límite. */
export const setCurrentGroupLimit = (doc: ProfileDocument, groupId: string, amountMinor: Minor, today: string, updatedAt: number): ProfileDocument => {
  const change = { budgetMinor: amountMinor || undefined, budgetNext: scheduledLimit(doc, groupId, today), updatedAt };
  return {
    ...doc,
    categoryGroups: doc.categoryGroups.map((group) => (group.id === groupId ? { ...group, ...change } : group)),
    categories: amountMinor > 0 ? doc.categories : doc.categories.map((category) => (category.groupId === groupId && category.deletedAt == null && (category.budgetMinor != null || category.budgetNext != null)
      ? { ...category, budgetMinor: undefined, budgetNext: undefined, updatedAt } : category))
  };
};

/** ¿Una compra con esta fecha cuenta en el ciclo de hoy? */
export const inCurrentCycle = (doc: ProfileDocument, date: string, today = todayISO()): boolean =>
  isWithinRange(date, financialMonthRange(currentCycleKey(doc, today), startDayOf(doc)));

/** «Delivery: S/ 165.00 de S/ 200.00, 82 % del límite.» */
export const limitMessage = (use: LimitUse, money: (minor: Minor) => string): string => limitLevel(use) === "over"
  ? `${use.name} superó su límite por ${money(use.usedMinor - use.limitMinor)}.`
  : `${use.name}: ${money(use.usedMinor)} de ${money(use.limitMinor)}, ${Math.round((use.usedMinor / use.limitMinor) * 100)}% del límite.`;
