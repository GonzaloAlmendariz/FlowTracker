/* Plan › Próximos: el sueldo de los ciclos que vienen contra lo que ya tiene
 * dueño (la casa, los fijos, las cuotas de tus préstamos y las de tus tarjetas).
 *
 * Vivía escrito dentro de `App.tsx`, sin pruebas, y contaba la misma suma en
 * los seis meses: un fijo que terminaba en enero seguía en mayo, uno anual o
 * semanal no aparecía nunca, y uno que sale de una cuenta en dólares se sumaba
 * como si fueran soles. Aquí cada ciclo se arma con las FECHAS de cada fijo. */
import { addDays, addMonths, compareISO, daysBetween, financialMonthKeyOf, financialMonthRange, isWithinRange, type FinancialMonthRange } from "./dates";
import { groupAmount, type PlanGroup } from "./groupPlan";
import { formatMoney, type Minor } from "./money";
import { fixedCharges } from "./paymentCapacity";
import type { ProfileDocument, RecurringRule } from "./model";
import { recurringOccurrenceDates } from "./recurrenceSchedule";
import { cardAllocation, cardCharges, cardDueForClose, convertMinor, isLive, isUndatedRule, loanDueLabel, loanDuesInRange, overdueInstallments, recurringRuleCurrency, skippedBy } from "./selectors";

export interface UpcomingFixedItem {
  id: string;
  label: string;
  /** En la moneda de la pantalla. 0 si no hay tipo de cambio con qué convertir. */
  amountMinor: Minor;
  /** «US$ 20.00», «4 veces», «falta tu tipo de cambio». */
  note?: string;
  /** Sin tipo de cambio: el monto no entró en la suma. */
  unconverted?: true;
  categoryId?: string;
}

export interface UpcomingCycleRow {
  cycle: string;
  salaryMinor: Minor;
  /** Tu parte de la casa, con sus cuotas dentro. */
  houseMinor: Minor;
  cuotasMinor: Minor;
  fixedMinor: Minor;
  /** Los fijos con nombre, para el detalle del mes. */
  fixedItems?: UpcomingFixedItem[];
  /** Las cuotas de compras con tarjeta que se pagan en el ciclo, sin las de la
   *  casa (tu parte ya va en `houseMinor`) ni las que confirman un fijo. */
  cardMinor?: Minor;
  cardItems?: UpcomingFixedItem[];
  /** Lo que tus grupos piden ADEMÁS de los fijos que ya están arriba. */
  groupsMinor?: Minor;
}

/** Cuántas veces cae una regla en un ciclo. Omitida a mano, no cuenta.
 *
 *  Una regla anotada a mitad de este ciclo ya se venía pagando desde antes: su
 *  «Desde» es el día en que se escribió, no el del primer pago. Por eso, si ya
 *  empezó, este ciclo se cuenta entero. */
export const ruleTimesInCycle = (rule: RecurringRule, range: Pick<FinancialMonthRange, "startDate" | "endDate">, today: string): number => {
  if (compareISO(rule.startDate, range.endDate) > 0) return 0;
  if (rule.endDate != null && compareISO(rule.endDate, range.startDate) < 0) return 0;
  if (isUndatedRule(rule)) return 1;
  let startDate = rule.startDate;
  if (compareISO(startDate, range.startDate) > 0 && compareISO(startDate, today) <= 0) {
    if (rule.cadence === "monthly") startDate = range.startDate;
    else if (rule.cadence === "weekly") startDate = addDays(startDate, -7 * Math.floor(daysBetween(range.startDate, startDate) / 7));
  }
  const omitted = skippedBy(rule);
  return recurringOccurrenceDates({ ...rule, startDate }, range.endDate).filter((date) => isWithinRange(date, range) && !omitted(date)).length;
};

interface CardInstallment { id: string; label: string; dueOn: string; amountMinor: Minor; currency: string; index: number; count: number }

/** Todas las cuotas tuyas de tus tarjetas, con el día en que se pagan.
 *
 *  Una cuota que un punto de partida ya resumió también se paga: se toma de
 *  `cardCharges`, porque el reparto de la deuda no la trae. */
const cardInstallments = (doc: ProfileDocument, today: string): CardInstallment[] => {
  const movements = new Map(doc.movements.map((movement) => [movement.id, movement]));
  return doc.creditCards.filter(isLive).flatMap((card) => {
    const house = new Set((card.openingInstallments ?? []).filter((plan) => plan.forHousehold).map((plan) => `apertura:${plan.id}`));
    const fixedByDue = new Map<string, Map<string, string>>();
    return [...new Set([card.currency, ...(card.currencies ?? [])])].flatMap((lane) =>
      [...cardAllocation(doc, card.id, lane, today).charges, ...cardCharges(doc, card.id, lane).filter((charge) => charge.absorbed && !charge.carried)].flatMap((charge) => {
        if (!charge.installment || charge.installment.count < 2 || charge.amountMinor <= 0) return [];
        const movement = movements.get(charge.movementId);
        if (house.has(charge.movementId) || (movement?.kind === "expense" && (movement.advanceFor || movement.recurringRuleId))) return [];
        const dueOn = cardDueForClose(card, charge.billedOn);
        const fixed = fixedByDue.get(dueOn) ?? fixedCharges(doc, card.id, dueOn);
        fixedByDue.set(dueOn, fixed);
        if (fixed.has(charge.movementId)) return [];
        return [{ id: `${card.id}:${charge.movementId}:${charge.installment.index}`, label: charge.label, dueOn, amountMinor: charge.amountMinor, currency: lane, ...charge.installment }];
      }));
  }).sort((a, b) => compareISO(a.dueOn, b.dueOn));
};

export interface UpcomingCyclesInput {
  /** Las reglas de sueldo, de la que manda a la que menos (`salaryRulesOf`). */
  salaryRules: readonly RecurringRule[];
  /** Cualquier día del primer ciclo. */
  from: string;
  count?: number;
  currency?: string;
  today: string;
  /** Tu parte de la casa por ciclo; sin casa, vacío. */
  shares?: readonly { cycle: string; shareMinor: Minor; cuotasMinor: Minor }[];
  /** Los grupos del plan, para no contar dos veces un fijo que vive en uno. */
  groups?: readonly PlanGroup[];
}

export const upcomingCycles = (doc: ProfileDocument, input: UpcomingCyclesInput): UpcomingCycleRow[] => {
  const { salaryRules, from, count = 6, currency = "PEN", today, shares = [], groups = [] } = input;
  if (salaryRules.length === 0) return [];
  const startDay = doc.preferences.startDayOfMonth ?? 1;
  const first = financialMonthKeyOf(from, startDay);
  const cycles = shares.length > 0
    ? shares
    : Array.from({ length: count }, (_, index) => ({ cycle: addMonths(`${first}-01`, index).slice(0, 7), shareMinor: 0, cuotasMinor: 0 }));
  const expenses = doc.recurringRules.filter((rule) => isLive(rule) && rule.type === "expense" && rule.amountMinor > 0);
  const installments = cardInstallments(doc, today);
  const groupOf = new Map(groups.flatMap((group) => group.categories.map((category) => [category.id, group.id] as const)));

  /* Dice el monto en la moneda de la pantalla y, si no era ésa, cuánto es en la
     suya. Sin tipo de cambio no se inventa: suma 0 y la línea lo dice. */
  const stated = (minor: Minor, own: string, times: number, detail?: string): Pick<UpcomingFixedItem, "amountMinor" | "note" | "unconverted"> => {
    const converted = convertMinor(minor, own, currency, doc.preferences);
    const notes = [
      detail,
      own !== currency ? formatMoney(minor, own) : undefined,
      times > 1 ? `${times} veces` : undefined,
      converted == null ? "falta tu tipo de cambio" : undefined
    ].filter(Boolean);
    return { amountMinor: converted ?? 0, ...(notes.length ? { note: notes.join(", ") } : {}), ...(converted == null ? { unconverted: true as const } : {}) };
  };

  return cycles.map((entry) => {
    const range = financialMonthRange(entry.cycle, startDay);
    const fixedItems: UpcomingFixedItem[] = [];
    for (const rule of expenses) {
      const times = ruleTimesInCycle(rule, range, today);
      if (times === 0) continue;
      fixedItems.push({ id: rule.id, label: rule.label, categoryId: rule.categoryId, ...stated(rule.amountMinor * times, recurringRuleCurrency(doc, rule) ?? currency, times) });
    }
    for (const loan of (doc.loans ?? []).filter(isLive)) {
      // Lo vencido se paga en el ciclo en curso.
      const lateMinor = isWithinRange(today, range) ? overdueInstallments(doc, loan.id, today)?.amountMinor ?? 0 : 0;
      const dueMinor = loanDuesInRange(doc, loan.id, range, today) + lateMinor;
      if (dueMinor > 0) fixedItems.push({ id: `loan:${loan.id}`, label: loanDueLabel(loan), ...stated(dueMinor, loan.currency, 1) });
    }
    const cardItems = installments.filter((item) => isWithinRange(item.dueOn, range))
      .map((item): UpcomingFixedItem => ({ id: item.id, label: item.label, ...stated(item.amountMinor, item.currency, 1, `cuota ${item.index} de ${item.count}`) }));
    /* El sueldo del ciclo: el que manda entre los que de verdad caen en él. Al
       cambiar de trabajo, cada mes lleva el suyo. */
    let salaryMinor = 0;
    for (const rule of salaryRules) {
      const times = ruleTimesInCycle(rule, range, today);
      if (times > 0) { salaryMinor = rule.amountMinor * times; break; }
    }
    /* El alquiler ya está en los fijos: lo que «Vivienda» pide de más es su
       monto menos el alquiler. Sumarlo entero lo contaba dos veces. */
    const fixedByGroup = new Map<string, Minor>();
    for (const item of fixedItems) {
      const group = item.categoryId ? groupOf.get(item.categoryId) : undefined;
      if (group) fixedByGroup.set(group, (fixedByGroup.get(group) ?? 0) + item.amountMinor);
    }
    return {
      cycle: entry.cycle,
      salaryMinor,
      houseMinor: entry.shareMinor,
      cuotasMinor: Math.min(entry.cuotasMinor, entry.shareMinor),
      fixedMinor: fixedItems.reduce((total, item) => total + item.amountMinor, 0),
      fixedItems,
      cardMinor: cardItems.reduce((total, item) => total + item.amountMinor, 0),
      cardItems,
      groupsMinor: groups.reduce((total, group) => total + Math.max(0, groupAmount(group) - (fixedByGroup.get(group.id) ?? 0)), 0)
    };
  });
};
