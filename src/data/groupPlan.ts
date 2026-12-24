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
import type { PersonalCycleView } from "./personalCycle";
import { categoryLimitOn, earmarkedForAccount, isLive } from "./selectors";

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
  /* Una archivada entra mientras tenga gasto en el ciclo o en el anterior: Inicio y
     Límites la cuentan, y sin ella el grupo decía haber gastado menos que allí. */
  const categories = doc.categories.filter((category) => isLive(category) && (!category.archived || Boolean(spent.get(category.id)) || Boolean(previous.get(category.id))))
    .filter((category) => category.groupId !== HOUSE_GROUP_ID)
    .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
  const toPlan = (category: typeof categories[number]): PlanCategory => ({
    id: category.id, name: category.name, emoji: category.emoji,
    budgetMinor: (!category.archived && categoryLimitOn(category, monthKey)) || null,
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
  const out = groups.map((group) => build(group.id, group.name, group.emoji, group.colorRole, categoryLimitOn(group, monthKey),
    categories.filter((category) => category.groupId === group.id).map(toPlan)));
  const orphans = categories.filter((category) => !category.groupId || !known.has(category.groupId)).map(toPlan);
  if (orphans.length) out.push(build(UNGROUPED_ID, "Sin categoría", "•", "other", 0, orphans));
  return out;
};

/** Lo que cuenta como monto de un grupo: el suyo si lo tiene; si no, la suma
 *  de lo asignado a sus categorías. El grupo manda cuando existe. */
export const groupAmount = (group: PlanGroup): Minor => group.amountMinor > 0 ? group.amountMinor : group.categoriesAssignedMinor;
export const assignedTotal = (groups: PlanGroup[]): Minor => groups.reduce((total, group) => total + groupAmount(group), 0);

/** El monto de un grupo mientras se reparte. */
export interface CyclePlanGroup extends PlanGroup {
  /** Fijos de sus categorías que vencen antes del sueldo y aún no se pagan. */
  pendingFixedMinor: Minor;
  /** Los nombres de esos fijos, para decir a qué corresponde. */
  pendingFixedLabels: string[];
  /** Lo que el grupo ocupa del ciclo: su monto, o lo ya gastado y por pagar si lo pasó. */
  committedMinor: Minor;
  /** Lo que todavía se puede gastar en él. Negativo si se pasó. */
  leftMinor: Minor;
}

export interface CyclePlan {
  /** Sólo el ciclo de hoy tiene plata que repartir. */
  moment: "past" | "current" | "future";
  /** Lo disponible hasta el sueldo, sin lo apartado en metas. */
  availableMinor: Minor;
  /** Lo apartado en metas: está en la cuenta pero ya tiene destino. */
  savedMinor: Minor;
  spentMinor: Minor;
  pendingFixedMinor: Minor;
  /** Fijos que vencen antes del sueldo pero ya en el ciclo siguiente: están
   *  descontados de lo disponible y no ocupan el monto de ningún grupo. */
  laterFixedMinor: Minor;
  /** Lo que hay para repartir en el ciclo: disponible + gastado + fijos por pagar. */
  baseMinor: Minor;
  /** La suma de los montos que puso él. */
  assignedMinor: Minor;
  committedMinor: Minor;
  /** Lo que queda sin destino. Nunca pasa de lo disponible. */
  freeMinor: Minor;
  groups: CyclePlanGroup[];
}

/* El reparto del ciclo, en una cuenta.
 *
 * «Por asignar» era disponible + gastado − asignado, y fallaba en tres casos:
 *  · un grupo sin monto (o que se pasó) sumaba lo gastado y no lo restaba, así
 *    que ofrecía repartir plata que ya no estaba: con S/ 1,000 disponibles y
 *    S/ 300 gastados sin asignar decía «S/ 1,300»;
 *  · un fijo por pagar ya venía restado de lo disponible y su grupo lo volvía a
 *    restar, hasta el día en que se registraba;
 *  · lo apartado en metas se ofrecía otra vez.
 * Aquí un grupo ocupa lo mayor entre su monto y lo que ya se llevó, y la cuenta
 * cierra con una identidad: por asignar = disponible − lo que queda en cada
 * grupo. */
export const cyclePlan = (doc: ProfileDocument, monthKey: string, view: PersonalCycleView | null, currency = "PEN", today = todayISO()): CyclePlan => {
  const startDay = doc.preferences.startDayOfMonth ?? 1;
  const currentKey = financialMonthKeyOf(today, startDay);
  const moment = monthKey === currentKey ? "current" : monthKey < currentKey ? "past" : "future";
  const ruleOf = new Map(doc.recurringRules.map((rule) => [rule.id, rule]));
  const waiting = moment === "current" ? view?.pendingFixed ?? [] : [];
  /* El dinero alcanza hasta el sueldo, pero los montos son del ciclo: con el
     sueldo el 15 y el ciclo del 1 al 31, el alquiler del 5 de noviembre se
     cobraba al presupuesto de octubre, que ya tenía el suyo pagado. Lo que
     vence después del ciclo queda separado y no toca a ningún grupo. */
  const { endDate } = financialMonthRange(monthKey, startDay);
  const pending = waiting.filter((item) => item.date <= endDate);
  const laterFixedMinor = waiting.reduce((total, item) => total + (item.date > endDate ? item.amountMinor : 0), 0);

  const groups = groupPlan(doc, monthKey, currency, today).map((group): CyclePlanGroup => {
    const ids = new Set(group.categories.map((category) => category.id));
    const own = pending.filter((item) => ids.has(ruleOf.get(item.ruleId)?.categoryId ?? ""));
    const pendingFixedMinor = own.reduce((total, item) => total + item.amountMinor, 0);
    const amount = groupAmount(group);
    /* Una devolución que supera lo gastado ya está en la cuenta: no agranda el
       grupo ni reserva de más. */
    const taken = Math.max(0, group.spentMinor) + pendingFixedMinor;
    return {
      ...group,
      pendingFixedMinor,
      pendingFixedLabels: [...new Set(own.map((item) => ruleOf.get(item.ruleId)?.label ?? ""))].filter(Boolean),
      committedMinor: Math.max(amount, taken),
      leftMinor: amount - group.spentMinor - pendingFixedMinor
    };
  });
  const sum = (read: (group: CyclePlanGroup) => Minor) => groups.reduce((total, group) => total + read(group), 0);
  const spentMinor = sum((group) => Math.max(0, group.spentMinor));
  const pendingFixedMinor = sum((group) => group.pendingFixedMinor);
  const committedMinor = sum((group) => group.committedMinor);

  const cash = moment === "current" ? view?.availableMinor ?? 0 : 0;
  const reserved = moment === "current"
    ? doc.accounts.filter((account) => isLive(account) && account.currency === currency && account.liquidity !== "cts" && account.liquidity !== "detracciones")
      .reduce((total, account) => total + Math.max(0, earmarkedForAccount(doc, account.id)), 0)
    : 0;
  const savedMinor = Math.min(reserved, cash);
  const availableMinor = cash - savedMinor;
  const baseMinor = availableMinor + spentMinor + pendingFixedMinor;
  return { moment, availableMinor, savedMinor, spentMinor, pendingFixedMinor, laterFixedMinor, baseMinor, assignedMinor: assignedTotal(groups), committedMinor, freeMinor: baseMinor - committedMinor, groups };
};
