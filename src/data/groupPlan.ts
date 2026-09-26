/* El plan del ciclo por GRUPO (Gonzalo, 2026-09-26).
 *
 * La app ya guardaba dos niveles —grupos y categorías— pero sólo los usaba al
 * elegir categoría. Ahora el grupo es la unidad del plan, igual que en Casita
 * (la bolsa de Alimentación cuenta Mercado y Despensa): se asigna por grupo y,
 * si se quiere, dentro de él por categoría. El grupo manda; lo que sus
 * categorías no se reparten queda libre dentro del grupo.
 *
 * El grupo «Casa» (lo que se pone para la casa) no entra: ya tiene su propio
 * compromiso con fecha. Una categoría sin grupo cae en «Sin grupo». */
import { addDays, financialMonthKeyOf, financialMonthRange, todayISO } from "./dates";
import type { Minor } from "./money";
import type { ProfileDocument } from "./model";
import { categoryReading } from "./readings";

export const HOUSE_GROUP_ID = "pg-casa";
export const UNGROUPED_ID = "__sin-grupo__";

export interface PlanCategory { id: string; name: string; emoji?: string; budgetMinor: Minor | null; spentMinor: Minor; previousMinor: Minor }
export interface PlanGroup {
  id: string;
  name: string;
  emoji?: string;
  colorRole?: string;
  /** Lo asignado al grupo (0 si nada). */
  amountMinor: Minor;
  spentMinor: Minor;
  previousMinor: Minor;
  /** Lo que el grupo reparte entre sus categorías (la suma de sus montos). */
  categoriesAssignedMinor: Minor;
  categories: PlanCategory[];
}

const live = <T extends { deletedAt?: number; archived?: boolean }>(item: T) => item.deletedAt == null && !item.archived;

export const groupPlan = (doc: ProfileDocument, monthKey: string, currency = "PEN", today = todayISO()): PlanGroup[] => {
  const startDay = doc.preferences.startDayOfMonth ?? 1;
  const previousKey = financialMonthKeyOf(addDays(financialMonthRange(monthKey, startDay).startDate, -1), startDay);
  const spent = new Map(categoryReading(doc, monthKey, "expense", currency, today).rows.map((row) => [row.id, row.amountMinor]));
  const previous = new Map(categoryReading(doc, previousKey, "expense", currency, today).rows.map((row) => [row.id, row.amountMinor]));
  const groups = doc.categoryGroups.filter(live).filter((group) => group.id !== HOUSE_GROUP_ID)
    .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
  const known = new Set(groups.map((group) => group.id));
  const categories = doc.categories.filter(live).filter((category) => category.groupId !== HOUSE_GROUP_ID)
    .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
  const toPlan = (category: typeof categories[number]): PlanCategory => ({
    id: category.id, name: category.name, emoji: category.emoji,
    budgetMinor: category.budgetMinor ?? null,
    spentMinor: spent.get(category.id) ?? 0,
    previousMinor: previous.get(category.id) ?? 0
  });
  const build = (id: string, name: string, emoji: string | undefined, colorRole: string | undefined, amountMinor: Minor, members: PlanCategory[]): PlanGroup => ({
    id, name, emoji, colorRole, amountMinor,
    spentMinor: members.reduce((total, category) => total + category.spentMinor, 0),
    previousMinor: members.reduce((total, category) => total + category.previousMinor, 0),
    categoriesAssignedMinor: members.reduce((total, category) => total + (category.budgetMinor ?? 0), 0),
    categories: members
  });
  const out = groups.map((group) => build(group.id, group.name, group.emoji, group.colorRole, group.budgetMinor ?? 0,
    categories.filter((category) => category.groupId === group.id).map(toPlan)));
  const orphans = categories.filter((category) => !category.groupId || !known.has(category.groupId)).map(toPlan);
  if (orphans.length) out.push(build(UNGROUPED_ID, "Sin grupo", "•", "other", 0, orphans));
  return out;
};

/** Lo que cuenta como monto de un grupo: el suyo si lo tiene; si no, la suma
 *  de lo asignado a sus categorías. El grupo manda cuando existe. */
export const groupAmount = (group: PlanGroup): Minor => group.amountMinor > 0 ? group.amountMinor : group.categoriesAssignedMinor;
export const assignedTotal = (groups: PlanGroup[]): Minor => groups.reduce((total, group) => total + groupAmount(group), 0);
