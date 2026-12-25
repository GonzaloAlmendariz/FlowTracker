/* Plan › Próximos: los ingresos de los ciclos que vienen contra lo que ya tiene
 * dueño (la casa, los fijos, las cuotas de tus préstamos y los pagos de tus
 * tarjetas, con lo comprado hasta hoy).
 *
 * Vivía escrito dentro de `App.tsx`, sin pruebas, y contaba la misma suma en
 * los seis meses: un fijo que terminaba en enero seguía en mayo, uno anual o
 * semanal no aparecía nunca, y uno que sale de una cuenta en dólares se sumaba
 * como si fueran soles. Aquí cada ciclo se arma con las FECHAS de cada fijo. */
import { addDays, addMonths, compareISO, daysBetween, financialMonthKeyOf, financialMonthRange, isWithinRange, type FinancialMonthRange } from "./dates";
import { dayMonthLabel } from "./format";
import { UNGROUPED_ID, type PlanGroup } from "./groupPlan";
import { juntaCuotaLabel, juntaDues } from "./juntas";
import { formatMoney, type Minor } from "./money";
import { cardRows, fixedCharges } from "./paymentCapacity";
import type { ProfileDocument, RecurringRule } from "./model";
import { recurringOccurrenceDates } from "./recurrenceSchedule";
import { cardAllocation, cardCharges, cardDueForClose, cardOpeningParts, cardPaymentsAhead, categoryLimitOn, convertMinor, groupLimitOn, isCompleteCycle, isLive, isUndatedRule, loanDueLabel, loanDuesInRange, loanSchedule, movementCurrency, overdueInstallments, overdueStatement, partialPayments, recurringRuleCurrency, recurrenceMatches, skippedBy, stillAwaited } from "./selectors";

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
  /** Tiene día en el ciclo, pero el monto está por definir. */
  open?: true;
}

export interface UpcomingCycleRow {
  cycle: string;
  /** El sueldo del ciclo: lo que llegó y, si aún no llega, lo previsto. */
  salaryMinor: Minor;
  /** El día en que llegó, si ya se registró. */
  salaryOn?: string;
  /** Los demás ingresos fijos del ciclo: la segunda quincena, un alquiler que
   *  cobras, la gratificación de julio. */
  fixedIncomeMinor?: Minor;
  incomeItems?: UpcomingFixedItem[];
  /** Sólo en el ciclo en curso: lo demás que ya entró (una gratificación). */
  otherIncomeMinor?: Minor;
  /** Tu parte de la casa, con sus cuotas dentro. En el ciclo en curso, lo que ya
   *  pusiste y lo que aún falta. */
  houseMinor: Minor;
  cuotasMinor: Minor;
  fixedMinor: Minor;
  /** Los fijos con nombre, para el detalle del mes. */
  fixedItems?: UpcomingFixedItem[];
  /** Lo que se paga de tus tarjetas en el ciclo: cada cuota con su nombre y las
   *  compras en un solo pago juntas. Sin lo de la casa (tu parte ya va en
   *  `houseMinor`) ni lo que confirma un fijo. */
  cardMinor?: Minor;
  cardItems?: UpcomingFixedItem[];
  /** Lo que tus grupos piden ADEMÁS de los fijos que ya están arriba. */
  groupsMinor?: Minor;
}

/** El mes que le da nombre a un ciclo: el de su último día. */
export const cycleMonthName = (cycle: string, startDay: number, style: "short" | "long" = "short"): string =>
  new Intl.DateTimeFormat("es-PE", { month: style }).format(new Date(`${financialMonthRange(cycle, startDay).endDate}T12:00:00`));

/** Los ingresos que cuentan en un ciclo. */
export const incomeOfRow = (row: Pick<UpcomingCycleRow, "salaryMinor" | "fixedIncomeMinor" | "otherIncomeMinor">): Minor => row.salaryMinor + (row.fixedIncomeMinor ?? 0) + (row.otherIncomeMinor ?? 0);

/** Todo lo que ya tiene destino en un ciclo. */
export const committedOfRow = (row: Pick<UpcomingCycleRow, "houseMinor" | "fixedMinor" | "cardMinor">): Minor => row.houseMinor + row.fixedMinor + (row.cardMinor ?? 0);

type CycleRange = Pick<FinancialMonthRange, "startDate" | "endDate">;

/** Una cuenta de CTS o de detracciones no paga el mes: «Disponible» tampoco la cuenta. */
const spendable = (doc: ProfileDocument, accountId: string | undefined): boolean => {
  const liquidity = doc.accounts.find((account) => account.id === accountId)?.liquidity;
  return liquidity !== "cts" && liquidity !== "detracciones";
};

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
export const ruleInCycle = (doc: ProfileDocument, rule: RecurringRule, range: CycleRange, today: string, awaited: (date: string, dates: readonly string[], confirmed: { has(date: string): boolean }) => boolean = () => true): RuleInCycle => {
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
    if (!paid && (omitted(date) || !awaited(date, around, matches))) continue;
    out.times += 1;
    const part = parts.get(date);
    // Pagada en partes y con lo que faltaba omitido, vale lo que se pagó.
    out.amountMinor += part ? (omitted(date) ? part.paidMinor : Math.max(rule.amountMinor, part.paidMinor)) : paid?.amountMinor ?? rule.amountMinor;
    out.movementIds.push(...(part?.movementIds ?? (paid ? [paid.id] : [])));
    if (paid) out.paidOn = paid.date;
  }
  return out;
};

interface CardLine { id: string; label: string; amountMinor: Minor; currency: string; detail?: string }

const lanesOf = (card: ProfileDocument["creditCards"][number]) => [...new Set([card.currency, ...(card.currencies ?? [])])];

/** Lo que cobran tus tarjetas en el ciclo en curso, pagado o no: el sueldo del
 *  ciclo también cuenta entero.
 *
 *  Una cuota que un punto de partida ya resumió también se paga: se toma de
 *  `cardCharges`, porque el reparto de la deuda no la trae. */
const cardLinesInCycle = (doc: ProfileDocument, range: CycleRange, today: string): CardLine[] => {
  const movements = new Map(doc.movements.map((movement) => [movement.id, movement]));
  return doc.creditCards.filter(isLive).flatMap((card) => {
    const house = new Set((card.openingInstallments ?? []).filter((plan) => plan.forHousehold).map((plan) => `apertura:${plan.id}`));
    return lanesOf(card).flatMap((lane) => {
      const lines: CardLine[] = [];
      const late = overdueStatement(doc, card.id, today, lane);
      // Lo que venció antes de este ciclo se paga en él, como la cuota atrasada de un préstamo.
      if (late && !late.aside && compareISO(late.lastDueOn ?? late.dueOn, range.startDate) < 0) lines.push({ id: `${card.id}:${lane}:vencido`, label: `${card.name}, pago vencido`, amountMinor: late.amountMinor, currency: lane });
      // Lo vencido en negociación va aparte, también si venció dentro de este ciclo.
      const inCycle = (billedOn: string) => { const due = cardDueForClose(card, billedOn); return isWithinRange(due, range) && !(late?.aside && compareISO(due, today) < 0); };
      const charges = [...cardAllocation(doc, card.id, lane, today).charges, ...cardCharges(doc, card.id, lane).filter((charge) => charge.absorbed && !charge.carried)].filter((charge) => inCycle(charge.billedOn));
      let purchasesMinor = 0;
      /* La deuda indicada al retomar trae adentro los consumos de antes: de ella
         sólo es «compras» lo que no tiene su propia línea. */
      let declaredMinor = cardOpeningParts(doc, card, lane).filter((part) => inCycle(part.billedOn)).reduce((sum, part) => sum + part.amountMinor, 0);
      for (const charge of charges) {
        const movement = movements.get(charge.movementId);
        const inside = Boolean(charge.absorbed && !charge.carried);
        const elsewhere = house.has(charge.movementId) || (movement?.kind === "expense" && Boolean(movement.advanceFor || movement.recurringRuleId))
          || fixedCharges(doc, card.id, cardDueForClose(card, charge.billedOn)).has(charge.movementId);
        const installment = charge.installment && charge.installment.count > 1 && charge.amountMinor > 0 ? charge.installment : undefined;
        if (inside && (elsewhere || installment)) declaredMinor -= charge.amountMinor;
        if (elsewhere) continue;
        if (installment) lines.push({ id: `${card.id}:${charge.movementId}:${installment.index}`, label: charge.label, amountMinor: charge.amountMinor, currency: lane, detail: `cuota ${installment.index} de ${installment.count}` });
        else if (!inside) purchasesMinor += charge.amountMinor;
      }
      purchasesMinor += Math.max(0, declaredMinor);
      if (purchasesMinor > 0) lines.push({ id: `${card.id}:${lane}:compras`, label: `Compras con ${card.name}`, amountMinor: purchasesMinor, currency: lane });
      return lines;
    });
  });
};

/** Lo que falta pagar de cada tarjeta después de hoy, con la misma cuenta de
 *  Inicio: ya descuenta devoluciones y pagos adelantados. */
const cardLinesAhead = (doc: ProfileDocument, today: string): (CardLine & { dueOn: string })[] =>
  doc.creditCards.filter(isLive).flatMap((card) => lanesOf(card).flatMap((lane) => cardPaymentsAhead(doc, card, today, lane).flatMap(({ date, amountMinor, open }) =>
    cardRows(doc, { id: `card:${card.id}:${date}:${lane}`, date, label: card.name, amountMinor, kind: "cardDue" }, card.id, lane)
      .filter((row) => row.concept !== "house" && !row.fromRule)
      .map((row) => ({
        id: row.id, dueOn: date, amountMinor: -row.amountMinor, currency: lane,
        label: row.concept === "purchases" ? `Compras con ${card.name}` : row.label,
        // El estado sigue abierto: lo que se compre después también se pagará ese día.
        ...(row.installment ? { detail: `cuota ${row.installment.index} de ${row.installment.count}` } : open && row.concept === "purchases" ? { detail: "hasta hoy" } : {})
      })))));

/** El ciclo completo con menos ingresos, para quien cobra distinto cada mes. Es
 *  un hecho del registro, no una previsión: con menos de tres ciclos no dice nada. */
export const lowestIncomeCycle = (doc: ProfileDocument, currency: string, today: string): { cycle: string; amountMinor: Minor } | undefined => {
  const startDay = doc.preferences.startDayOfMonth ?? 1;
  const current = financialMonthKeyOf(today, startDay);
  const cycles = Array.from({ length: 12 }, (_, index) => addMonths(`${current}-01`, -index - 1).slice(0, 7)).filter((cycle) => isCompleteCycle(doc, cycle)).map((cycle) => {
    const range = financialMonthRange(cycle, startDay);
    return { cycle, amountMinor: doc.movements.reduce((sum, m) => m.kind !== "income" || !isLive(m) || !isWithinRange(m.date, range) || !spendable(doc, m.accountId) ? sum
      : sum + (convertMinor(m.amountMinor, movementCurrency(doc, m) ?? currency, currency, doc.preferences) ?? 0), 0) };
  }).filter((entry) => entry.amountMinor > 0);
  return cycles.length < 3 ? undefined : cycles.reduce((low, entry) => (entry.amountMinor < low.amountMinor ? entry : low));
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
  const startDay = doc.preferences.startDayOfMonth ?? 1;
  const first = financialMonthKeyOf(from, startDay);
  const cycles: NonNullable<UpcomingCyclesInput["shares"]> = shares.length > 0
    ? shares
    : Array.from({ length: count }, (_, index) => ({ cycle: addMonths(`${first}-01`, index).slice(0, 7), shareMinor: 0, cuotasMinor: 0 }));
  const expenses = doc.recurringRules.filter((rule) => isLive(rule) && rule.type === "expense" && rule.amountMinor > 0);
  const incomes = doc.recurringRules.filter((rule) => isLive(rule) && rule.type === "income" && rule.amountMinor > 0 && spendable(doc, rule.accountId));
  const aheadLines = cardLinesAhead(doc, today);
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

  const fixedOfNeighbours = (range: FinancialMonthRange) => [addDays(range.startDate, -1), addDays(range.endDate, 1)]
    .map((date) => financialMonthRange(financialMonthKeyOf(date, startDay), startDay))
    .flatMap((cycle) => incomes.flatMap((rule) => ruleInCycle(doc, rule, cycle, today).movementIds));
  const receivedIncome = (range: FinancialMonthRange, except: ReadonlySet<string>): Minor => doc.movements.reduce((total, movement) =>
    movement.kind !== "income" || !isLive(movement) || except.has(movement.id) || !spendable(doc, movement.accountId) || !isWithinRange(movement.date, range) || compareISO(movement.date, today) > 0 ? total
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
      const open = loan.schedule && loanSchedule(doc, loan, today).some((due) => due.open && compareISO(due.date, today) >= 0 && isWithinRange(due.date, range));
      if (open) fixedItems.push({ id: `loan:${loan.id}:por-definir`, label: loanDueLabel(loan), amountMinor: 0, open: true });
      if (dueMinor > 0) fixedItems.push({ id: `loan:${loan.id}`, label: loanDueLabel(loan), ...stated(dueMinor, loan.currency, 1) });
    }
    const current = isWithinRange(today, range);
    // Las cuotas de junta por pagar. Las pendientes de antes, en el ciclo en curso.
    for (const { junta, cuota } of juntaDues(doc, today, range.endDate)) {
      const due = compareISO(cuota.date, today) < 0 ? today : cuota.date;
      if (isWithinRange(due, range)) fixedItems.push({ id: `junta:${junta.id}:${cuota.date}`, label: juntaCuotaLabel(junta, cuota), ...stated(cuota.pendingMinor, junta.currency, 1) });
    }
    const cardItems = (current ? cardLinesInCycle(doc, range, today) : aheadLines.filter((line) => isWithinRange(line.dueOn, range)))
      .map((line): UpcomingFixedItem => ({ id: line.id, label: line.label, ...stated(line.amountMinor, line.currency, 1, line.detail) }));
    /* El sueldo del ciclo: el que manda entre los que de verdad caen en él. Al
       cambiar de trabajo, cada mes lleva el suyo. */
    let salary: RuleInCycle | undefined;
    let salaryId: string | undefined;
    for (const rule of salaryRules) {
      const inCycle = ruleInCycle(doc, rule, range, today);
      if (inCycle.times > 0) { salary = inCycle; salaryId = rule.id; break; }
    }
    /* Los demás ingresos fijos, cada uno con su nombre. El que no dice su día
       sólo se prevé en los ciclos que vienen: en éste cuenta cuando se registra. */
    const others = incomes.filter((rule) => rule.id !== salaryId && !(current && isUndatedRule(rule)))
      .map((rule) => ({ rule, inCycle: ruleInCycle(doc, rule, range, today, (date, dates, confirmed) => compareISO(date, today) >= 0 || stillAwaited(doc, rule, date, dates, confirmed, today)) }))
      .filter(({ inCycle }) => inCycle.times > 0);
    const incomeItems = others.map(({ rule, inCycle }): UpcomingFixedItem => ({ id: rule.id, label: rule.label, ...stated(inCycle.amountMinor, recurringRuleCurrency(doc, rule) ?? currency, inCycle.times, inCycle.times === 1 && inCycle.paidOn ? `recibido el ${dayMonthLabel(inCycle.paidOn).replace(/\.$/, "")}` : undefined) }));
    /* En el ciclo en curso cuenta también lo que ya entró. Sin esto, un ciclo con
       el sueldo omitido y una gratificación registrada salía como si no hubiera
       entrado nada (Gonzalo, 2026-12-23). El sueldo que llegó antes o después
       es del ciclo de su fecha: ahí se suma. */
    const otherIncomeMinor = current ? receivedIncome(range, new Set([...(salary?.movementIds ?? []), ...others.flatMap(({ inCycle }) => inCycle.movementIds), ...fixedOfNeighbours(range)])) : 0;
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
      ...(incomeItems.length > 0 ? { fixedIncomeMinor: incomeItems.reduce((total, item) => total + item.amountMinor, 0), incomeItems } : {}),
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
