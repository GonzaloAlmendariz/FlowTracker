/* Plan › Próximos: el sueldo de los ciclos que vienen contra lo que ya tiene
 * dueño (la casa, los fijos, las cuotas de tus préstamos y las de tus tarjetas).
 *
 * Vivía escrito dentro de `App.tsx`, sin pruebas, y contaba la misma suma en
 * los seis meses: un fijo que terminaba en enero seguía en mayo, uno anual o
 * semanal no aparecía nunca, y uno que sale de una cuenta en dólares se sumaba
 * como si fueran soles. Aquí cada ciclo se arma con las FECHAS de cada fijo. */
import { addDays, addMonths, compareISO, daysBetween, financialMonthKeyOf, financialMonthRange, isWithinRange, type FinancialMonthRange } from "./dates";
import { UNGROUPED_ID, type PlanGroup } from "./groupPlan";
import { formatMoney, type Minor } from "./money";
import { fixedCharges } from "./paymentCapacity";
import type { ProfileDocument, RecurringRule } from "./model";
import { recurringOccurrenceDates } from "./recurrenceSchedule";
import { cardAllocation, cardCharges, cardDueForClose, cardPaymentsAhead, categoryLimitOn, convertMinor, groupLimitOn, isLive, isUndatedRule, loanDueLabel, loanDuesInRange, movementCurrency, overdueInstallments, partialPayments, recurringRuleCurrency, recurrenceMatches, skippedBy } from "./selectors";

export interface UpcomingFixedItem {
  id: string;
  label: string;
  /** En la moneda de la pantalla. 0 si no hay tipo de cambio con qué convertir. */
  amountMinor: Minor;
  /** «US$ 20.00», «4 veces», «sin tipo de cambio». */
  note?: string;
  /** Sin tipo de cambio: el monto no entró en la suma. */
  unconverted?: true;
  categoryId?: string;
}

export interface UpcomingCycleRow {
  cycle: string;
  /** El sueldo del ciclo: lo que llegó y, si aún no llega, lo previsto. */
  salaryMinor: Minor;
  /** El día en que llegó, si ya se registró. */
  salaryOn?: string;
  /** Sólo en el ciclo en curso: lo demás que ya entró (una gratificación). */
  otherIncomeMinor?: Minor;
  /** Tu parte de la casa, con sus cuotas dentro. En el ciclo en curso, lo que ya
   *  pusiste y lo que aún falta. */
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

/** Los ingresos que cuentan en un ciclo. */
export const incomeOfRow = (row: Pick<UpcomingCycleRow, "salaryMinor" | "otherIncomeMinor">): Minor => row.salaryMinor + (row.otherIncomeMinor ?? 0);

type CycleRange = Pick<FinancialMonthRange, "startDate" | "endDate">;

/* Una regla anotada a mitad de este ciclo ya se venía pagando desde antes: su
   «Desde» es el día en que se escribió, no el del primer pago. Por eso, si ya
   empezó, este ciclo se cuenta entero. */
const ruleDatesInCycle = (rule: RecurringRule, range: CycleRange, today: string): string[] => {
  if (compareISO(rule.startDate, range.endDate) > 0) return [];
  if (rule.endDate != null && compareISO(rule.endDate, range.startDate) < 0) return [];
  let startDate = rule.startDate;
  if (compareISO(startDate, range.startDate) > 0 && compareISO(startDate, today) <= 0) {
    if (rule.cadence === "monthly") startDate = range.startDate;
    else if (rule.cadence === "weekly") startDate = addDays(startDate, -7 * Math.floor(daysBetween(range.startDate, startDate) / 7));
  }
  return recurringOccurrenceDates({ ...rule, startDate }, range.endDate).filter((date) => isWithinRange(date, range));
};

interface RuleInCycle { times: number; amountMinor: Minor; movementIds: string[]; paidOn?: string }

/** Cuántas veces cae una regla en un ciclo y cuánto suma. Lo registrado cuenta
 *  con su monto real; lo que falta, con el previsto. Una fecha omitida a mano no
 *  cuenta, salvo que después se haya registrado su pago. */
export const ruleInCycle = (doc: ProfileDocument, rule: RecurringRule, range: CycleRange, today: string): RuleInCycle => {
  if (isUndatedRule(rule)) {
    const live = compareISO(rule.startDate, range.endDate) <= 0 && (rule.endDate == null || compareISO(rule.endDate, range.startDate) >= 0);
    return { times: live ? 1 : 0, amountMinor: live ? rule.amountMinor : 0, movementIds: [] };
  }
  const dates = ruleDatesInCycle(rule, range, today);
  if (dates.length === 0) return { times: 0, amountMinor: 0, movementIds: [] };
  /* Se empareja junto con las fechas vecinas: por separado, un sueldo adelantado
     confirmaba a la vez el ciclo en que llegó y el siguiente. */
  const near = { startDate: addDays(range.startDate, -31), endDate: addDays(range.endDate, 31) };
  const around = recurringOccurrenceDates(rule, near.endDate).filter((date) => isWithinRange(date, near));
  const matches = recurrenceMatches(doc, rule, [...new Set([...dates, ...around])]);
  const omitted = skippedBy(rule);
  const parts = partialPayments(doc, rule);
  const out: RuleInCycle = { times: 0, amountMinor: 0, movementIds: [] };
  for (const date of dates) {
    const match = matches.get(date);
    const paid = match && "movementId" in match ? doc.movements.find((movement) => movement.id === match.movementId) : undefined;
    if (!paid && omitted(date)) continue;
    out.times += 1;
    const part = parts.get(date);
    // Pagada en partes y con lo que faltaba omitido, vale lo que se pagó.
    out.amountMinor += part ? (omitted(date) ? part.paidMinor : Math.max(rule.amountMinor, part.paidMinor)) : paid?.amountMinor ?? rule.amountMinor;
    out.movementIds.push(...(part?.movementIds ?? (paid ? [paid.id] : [])));
    if (paid) out.paidOn = paid.date;
  }
  return out;
};

interface CardInstallment { id: string; /** Su estado todavía no cierra. */ open: boolean; label: string; dueOn: string; amountMinor: Minor; currency: string; index: number; count: number }

/** Todas las cuotas tuyas de tus tarjetas, con el día en que se pagan.
 *
 *  Una cuota que un punto de partida ya resumió también se paga: se toma de
 *  `cardCharges`, porque el reparto de la deuda no la trae. */
const cardInstallments = (doc: ProfileDocument, today: string): CardInstallment[] => {
  const movements = new Map(doc.movements.map((movement) => [movement.id, movement]));
  const paid = doc.movements.filter((movement) => movement.kind !== "transfer" || movement.to.kind !== "card" || compareISO(movement.date, today) <= 0);
  const settled = paid.length < doc.movements.length ? { ...doc, movements: paid } : doc;
  return doc.creditCards.filter(isLive).flatMap((card) => {
    const house = new Set((card.openingInstallments ?? []).filter((plan) => plan.forHousehold).map((plan) => `apertura:${plan.id}`));
    const fixedByDue = new Map<string, Map<string, string>>();
    return [...new Set([card.currency, ...(card.currencies ?? [])])].flatMap((lane) => {
      const items = [...cardAllocation(doc, card.id, lane, today).charges, ...cardCharges(doc, card.id, lane).filter((charge) => charge.absorbed && !charge.carried)].flatMap((charge) => {
        if (!charge.installment || charge.installment.count < 2 || charge.amountMinor <= 0) return [];
        const movement = movements.get(charge.movementId);
        if (house.has(charge.movementId) || (movement?.kind === "expense" && (movement.advanceFor || movement.recurringRuleId))) return [];
        const dueOn = cardDueForClose(card, charge.billedOn);
        const fixed = fixedByDue.get(dueOn) ?? fixedCharges(doc, card.id, dueOn);
        fixedByDue.set(dueOn, fixed);
        if (fixed.has(charge.movementId)) return [];
        return [{ id: `${card.id}:${charge.movementId}:${charge.installment.index}`, open: compareISO(charge.billedOn, today) > 0, label: charge.label, dueOn, amountMinor: charge.amountMinor, currency: lane, ...charge.installment }];
      });
      /* Un saldo a favor cubre primero lo más próximo: esa parte no la paga ningún
         sueldo, igual que en «Pagos por mes» de la tarjeta. */
      const due = new Map(cardPaymentsAhead(settled, card, today, lane).map((payment) => [payment.date, payment.amountMinor]));
      return items.flatMap((item) => {
        if (!item.open) return [item];
        const amountMinor = Math.min(item.amountMinor, due.get(item.dueOn) ?? 0);
        due.set(item.dueOn, (due.get(item.dueOn) ?? 0) - amountMinor);
        return amountMinor > 0 ? [{ ...item, amountMinor }] : [];
      });
    });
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
  /** Tu parte de la casa por ciclo; sin casa, vacío. `expectedMinor` es lo que ya
   *  pusiste en ese ciclo más lo que falta depositar. `carriedMinor`, la porción que
   *  ya cubren compras de ciclos anteriores: ese dinero ya salió. */
  shares?: readonly { cycle: string; shareMinor: Minor; cuotasMinor: Minor; expectedMinor?: Minor; carriedMinor?: Minor }[];
  /** Los grupos del plan, para no contar dos veces un fijo que vive en uno. */
  groups?: readonly PlanGroup[];
}

export const upcomingCycles = (doc: ProfileDocument, input: UpcomingCyclesInput): UpcomingCycleRow[] => {
  const { salaryRules, from, count = 6, currency = "PEN", today, shares = [], groups = [] } = input;
  if (salaryRules.length === 0) return [];
  const startDay = doc.preferences.startDayOfMonth ?? 1;
  const first = financialMonthKeyOf(from, startDay);
  const cycles: NonNullable<UpcomingCyclesInput["shares"]> = shares.length > 0
    ? shares
    : Array.from({ length: count }, (_, index) => ({ cycle: addMonths(`${first}-01`, index).slice(0, 7), shareMinor: 0, cuotasMinor: 0 }));
  const expenses = doc.recurringRules.filter((rule) => isLive(rule) && rule.type === "expense" && rule.amountMinor > 0);
  const installments = cardInstallments(doc, today);
  const groupOf = new Map(groups.flatMap((group) => group.categories.map((category) => [category.id, group.id] as const)));

  /* Cada mes lleva SU monto: el de enero puede no ser el de diciembre. */
  const amountIn = (group: PlanGroup, cycle: string): Minor => group.id === UNGROUPED_ID
    ? group.categories.reduce((total, { id }) => total + categoryLimitOn(doc.categories.find((category) => category.id === id) ?? {}, cycle), 0)
    : groupLimitOn(doc, group.id, cycle);

  /* Dice el monto en la moneda de la pantalla y, si no era ésa, cuánto es en la
     suya. Sin tipo de cambio no se inventa: suma 0 y la línea lo dice. */
  const stated = (minor: Minor, own: string, times: number, detail?: string): Pick<UpcomingFixedItem, "amountMinor" | "note" | "unconverted"> => {
    const converted = convertMinor(minor, own, currency, doc.preferences);
    const notes = [
      detail,
      own !== currency ? formatMoney(minor, own) : undefined,
      times > 1 ? `${times} veces` : undefined,
      converted == null ? "sin tipo de cambio" : undefined
    ].filter(Boolean);
    return { amountMinor: converted ?? 0, ...(notes.length ? { note: notes.join(", ") } : {}), ...(converted == null ? { unconverted: true as const } : {}) };
  };

  const salaryOfNeighbours = (range: FinancialMonthRange) => [addDays(range.startDate, -1), addDays(range.endDate, 1)]
    .map((date) => financialMonthRange(financialMonthKeyOf(date, startDay), startDay))
    .flatMap((cycle) => salaryRules.flatMap((rule) => ruleInCycle(doc, rule, cycle, today).movementIds));
  const receivedIncome = (range: FinancialMonthRange, except: ReadonlySet<string>): Minor => doc.movements.reduce((total, movement) =>
    movement.kind !== "income" || !isLive(movement) || except.has(movement.id) || !isWithinRange(movement.date, range) || compareISO(movement.date, today) > 0 ? total
      : total + (convertMinor(movement.amountMinor, movementCurrency(doc, movement) ?? currency, currency, doc.preferences) ?? 0), 0);

  return cycles.map((entry) => {
    const range = financialMonthRange(entry.cycle, startDay);
    const fixedItems: UpcomingFixedItem[] = [];
    for (const rule of expenses) {
      const { times, amountMinor } = ruleInCycle(doc, rule, range, today);
      if (times === 0) continue;
      fixedItems.push({ id: rule.id, label: rule.label, categoryId: rule.categoryId, ...stated(amountMinor, recurringRuleCurrency(doc, rule) ?? currency, times) });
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
    let salary: RuleInCycle | undefined;
    for (const rule of salaryRules) {
      const inCycle = ruleInCycle(doc, rule, range, today);
      if (inCycle.times > 0) { salary = inCycle; break; }
    }
    /* En el ciclo en curso cuenta también lo que ya entró. Sin esto, un ciclo con
       el sueldo omitido y una gratificación registrada salía como si no hubiera
       entrado nada (Gonzalo, 2026-12-23). El sueldo que llegó antes o después
       es del ciclo de su fecha: ahí se suma. */
    const current = isWithinRange(today, range);
    const otherIncomeMinor = current ? receivedIncome(range, new Set([...(salary?.movementIds ?? []), ...salaryOfNeighbours(range)])) : 0;
    const houseMinor = current ? entry.expectedMinor ?? entry.shareMinor : entry.shareMinor - (entry.carriedMinor ?? 0);
    /* El alquiler ya está en los fijos: lo que «Vivienda» pide de más es su
       monto menos el alquiler. Sumarlo entero lo contaba dos veces. */
    const fixedByGroup = new Map<string, Minor>();
    for (const item of fixedItems) {
      const group = item.categoryId ? groupOf.get(item.categoryId) : undefined;
      if (group) fixedByGroup.set(group, (fixedByGroup.get(group) ?? 0) + item.amountMinor);
    }
    return {
      cycle: entry.cycle,
      salaryMinor: salary?.amountMinor ?? 0,
      ...(salary?.times === 1 && salary.paidOn ? { salaryOn: salary.paidOn } : {}),
      ...(otherIncomeMinor > 0 ? { otherIncomeMinor } : {}),
      houseMinor,
      cuotasMinor: Math.min(entry.cuotasMinor, houseMinor),
      fixedMinor: fixedItems.reduce((total, item) => total + item.amountMinor, 0),
      fixedItems,
      cardMinor: cardItems.reduce((total, item) => total + item.amountMinor, 0),
      cardItems,
      groupsMinor: groups.reduce((total, group) => total + Math.max(0, amountIn(group, entry.cycle) - (fixedByGroup.get(group.id) ?? 0)), 0)
    };
  });
};
