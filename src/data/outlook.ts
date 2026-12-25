/* «Hasta tu próximo sueldo»: la proyección que responde la pregunta que de
 * verdad se hace uno a mitad de ciclo —¿llego?— y la siguiente —¿cuánto me
 * queda libre del sueldo que viene, después de lo que ya está comprometido?—.
 *
 * Se apoya entera en `knownCashForecast`: sólo plata con fecha y monto conocidos
 * (fijos, tarjetas, cuotas, el abono a la casa). El gasto del día a día NO se
 * inventa dentro de la cifra: se muestra aparte, como ritmo habitual medido en
 * tu propio libro, para compararlo con lo que queda libre por día. */
import { memoLibro } from "./memo";
import { addDays, addMonths, compareISO, daysBetween, financialMonthKeyOf, financialMonthRange } from "./dates";
import type { Minor } from "./money";
import type { ExpenseMovement, Movement, ProfileDocument, RecurringRule } from "./model";
import { cardCloseOf, cardRuleEvents, confirmedRecurrenceDates, isLive, isUndatedRule, knownCashForecast, movementCurrency, stillAwaited, type KnownCashEvent } from "./selectors";
import { recurringOccurrenceDates } from "./recurrenceSchedule";

/** Hasta dónde se busca el sueldo y su ciclo: dos meses y algo cubren un sueldo
 *  mensual que acaba de llegar más el ciclo entero que abre el siguiente. */
const MAX_HORIZON_DAYS = 75;
/** El último sueldo de un contrato terminado sigue esperándose unos días. */
const LATE_SALARY_DAYS = 7;
/** Ventana y mínimo de historia del ritmo habitual. Con menos de tres semanas
 *  un promedio diario es una anécdota. */
const PACE_WINDOW_DAYS = 90;
const PACE_MIN_DAYS = 21;

export interface OutlookSalary {
  ruleId: string;
  label: string;
  amountMinor: Minor;
  /** La fecha en que se espera (puede ser anterior a hoy si está atrasado). */
  dueOn: string;
  overdue: boolean;
}

export interface OutlookStage {
  startDate: string;
  endDate: string;
  days: number;
  events: KnownCashEvent[];
  incomeMinor: Minor;
  outflowMinor: Minor;
  /** Lo más bajo que queda en el tramo, contando sólo lo conocido. */
  lowestMinor: Minor;
  lowestDate: string;
  /** Lo que se puede gastar en el tramo sin que el saldo pase por debajo de cero. */
  freeMinor: Minor;
  freePerDayMinor: Minor;
  /** Lo que falta si lo comprometido ya no alcanza (0 si alcanza). */
  shortfallMinor: Minor;
}

export interface PaydayOutlook {
  currency: string;
  today: string;
  openingMinor: Minor;
  salary?: OutlookSalary;
  /** De hoy al día anterior al sueldo; sin sueldo declarado, hasta el fin del ciclo.
   *  Ausente cuando el sueldo llega (o debía llegar) hoy. */
  beforePayday?: OutlookStage;
  /** Del día del sueldo al día anterior al siguiente: el sueldo contra lo que ya
   *  está comprometido. Arranca en cero: lo que no gastes antes se suma aparte. */
  salaryCycle?: OutlookStage;
  /** Saldo proyectado día a día con lo conocido (sueldo incluido), para dibujarlo. */
  points: { date: string; balanceMinor: Minor }[];
  /** Tu gasto habitual del día a día (débito y efectivo, sin fijos), por día. */
  habitualPerDayMinor: Minor | null;
  habitualBasisDays: number;
  /** Lo que entró de otro libro o de otra moneda: la capacidad de pago de los
   *  meses que siguen (`paymentCapacity`) se lee con las mismas salidas. */
  extraEvents: KnownCashEvent[];
}

export const monthlyEquivalent = (rule: RecurringRule): number =>
  rule.cadence === "weekly" ? (rule.amountMinor * 52) / 12 : rule.cadence === "yearly" ? rule.amountMinor / 12 : rule.amountMinor;

/** El sueldo es el ingreso fijo más grande que se repite (mensual o semanal) y
 *  llega a una cuenta de esta moneda. Uno solo: es el que marca el ritmo.
 *
 *  Sólo uno VIGENTE: el sueldo del trabajo anterior, con su fecha de fin y un
 *  monto mayor, tapaba al de ahora y la app se quedaba sin próximo sueldo. Y
 *  sólo uno con día: «durante el mes» no dice cuándo llega, la proyección no lo
 *  suma, y tomarlo de sueldo abría un ciclo con S/ 0 de ingreso. */
export const salaryRulesOf = (doc: ProfileDocument, currency: string, today: string): RecurringRule[] =>
  doc.recurringRules
    .filter(isLive)
    .filter((rule) => rule.type === "income" && rule.cadence !== "yearly" && rule.amountMinor > 0 && !isUndatedRule(rule))
    .filter((rule) => rule.endDate == null || recurringOccurrenceDates(rule, rule.endDate).some((date) => compareISO(date, addDays(today, -LATE_SALARY_DAYS)) >= 0))
    .filter((rule) => doc.accounts.find((account) => account.id === rule.accountId)?.currency === currency)
    .sort((a, b) => monthlyEquivalent(b) - monthlyEquivalent(a));

/** Ritmo habitual: lo gastado con débito o efectivo que NO es fijo, por día, en
 *  los últimos 90 días (o desde el primer movimiento, si hay menos). */
export const habitualDailySpend = (doc: ProfileDocument, today: string, currency: string): { perDayMinor: Minor | null; basisDays: number } => {
  const from = addDays(today, -PACE_WINDOW_DAYS);
  const live = doc.movements.filter(isLive);
  const first = live.map((m) => m.date).sort(compareISO)[0];
  if (!first) return { perDayMinor: null, basisDays: 0 };
  const start = compareISO(first, from) > 0 ? first : from;
  const basisDays = daysBetween(start, today);
  if (basisDays < PACE_MIN_DAYS) return { perDayMinor: null, basisDays };
  let total = 0;
  for (const m of live) {
    if (m.kind !== "expense" || m.paymentMethod !== "debit") continue;
    const e = m as ExpenseMovement;
    if (e.behavior === "fixed" || e.recurringRuleId || e.advanceFor) continue;
    if (compareISO(e.date, start) < 0 || compareISO(e.date, today) >= 0) continue;
    if (movementCurrency(doc, e) !== currency) continue;
    total += e.refundOf ? -e.amountMinor : e.amountMinor;
  }
  return { perDayMinor: Math.max(0, Math.round(total / basisDays)), basisDays };
};

/** El fijo del que sale un pago o un cobro previsto. */
export const RULE_EVENT = /^(?:usd:)?rule:(.+):\d{4}-\d{2}-\d{2}$/;

/** Un ingreso fijo por confirmar. */
export interface IncomeToConfirm { ruleId: string; label: string; dueOn: string; amountMinor: Minor }

/** Los ingresos fijos de un tramo cuya fecha llegó sin registrarse. */
export const incomesToConfirm = (stage: OutlookStage | null | undefined, today: string): IncomeToConfirm[] => (stage?.events ?? []).flatMap((event) => {
  const ruleId = event.kind === "income" && compareISO(event.date, today) <= 0 ? RULE_EVENT.exec(event.id)?.[1] : undefined;
  return ruleId ? [{ ruleId, label: event.label, dueOn: event.dueOn ?? event.date, amountMinor: event.amountMinor }] : [];
});

const stageOf = (
  events: KnownCashEvent[],
  startDate: string,
  endDate: string,
  startingMinor: Minor
): OutlookStage => {
  const inStage = events.filter((event) => compareISO(event.date, startDate) >= 0 && compareISO(event.date, endDate) <= 0);
  const byDate = new Map<string, KnownCashEvent[]>();
  for (const event of inStage) byDate.set(event.date, [...(byDate.get(event.date) ?? []), event]);
  let balance = startingMinor;
  let lowestMinor = Number.POSITIVE_INFINITY;
  let lowestDate = startDate;
  for (let date = startDate; compareISO(date, endDate) <= 0; date = addDays(date, 1)) {
    for (const event of byDate.get(date) ?? []) balance += event.kind === "income" ? event.amountMinor : -event.amountMinor;
    if (balance < lowestMinor) { lowestMinor = balance; lowestDate = date; }
  }
  if (!Number.isFinite(lowestMinor)) lowestMinor = startingMinor;
  const days = daysBetween(startDate, endDate) + 1;
  const freeMinor = Math.max(0, lowestMinor);
  return {
    startDate,
    endDate,
    days,
    events: inStage,
    incomeMinor: inStage.filter((event) => event.kind === "income").reduce((sum, event) => sum + event.amountMinor, 0),
    outflowMinor: inStage.filter((event) => event.kind !== "income").reduce((sum, event) => sum + event.amountMinor, 0),
    lowestMinor,
    lowestDate,
    freeMinor,
    freePerDayMinor: days > 0 ? Math.floor(freeMinor / days) : freeMinor,
    shortfallMinor: Math.max(0, -lowestMinor)
  };
};

const pointsOf = (forecast: ReturnType<typeof knownCashForecast>) =>
  forecast.points.map((point) => ({ date: point.date, balanceMinor: point.balanceMinor }));

/** Hasta dónde se piden las salidas de otros libros: lo que se compra hoy puede
 *  pagarse dentro de dos meses, y su sueldo cubre un mes más. */
export const OUTLOOK_EVENT_DAYS = 130;

/** Las salidas que no están en las cuentas de esta moneda: las de la casa, los
 *  fijos que se cobran a una tarjeta y lo que se paga en dólares, convertido
 *  con el tipo de cambio declarado. Sin tipo de cambio, los dólares no entran. */
export const outlookEvents = (doc: ProfileDocument, today: string, houseEvents: readonly KnownCashEvent[], currency = "PEN"): KnownCashEvent[] => {
  const rate = currency === "PEN" ? doc.preferences.manualFxRate?.rates.USD : undefined;
  const inDollars = !rate ? [] : [...knownCashForecast(doc, today, OUTLOOK_EVENT_DAYS, "USD").events, ...cardRuleEvents(doc, today, OUTLOOK_EVENT_DAYS, "USD")]
    .filter((event) => event.kind !== "income")
    .map((event) => ({
      ...event, id: `usd:${event.id}`, label: `${event.label} (US$)`, amountMinor: Math.round(event.amountMinor * rate),
      original: { amountMinor: event.amountMinor, currency: "USD", rate }
    }));
  return [...houseEvents, ...cardRuleEvents(doc, today, OUTLOOK_EVENT_DAYS, currency), ...inDollars];
};

export const paydayOutlook = memoLibro((
  doc: ProfileDocument,
  today: string,
  currency = "PEN",
  /** Salidas con fecha que viven en otro libro: el abono acordado a la casa. */
  extraEvents: KnownCashEvent[] = []
): PaydayOutlook => {
  const habitual = habitualDailySpend(doc, today, currency);
  const base = { currency, today, habitualPerDayMinor: habitual.perDayMinor, habitualBasisDays: habitual.basisDays, extraEvents };
  const horizonEnd = addDays(today, MAX_HORIZON_DAYS);

  /* Las fechas anteriores entran a la búsqueda para que cada cobro pasado se
     empareje con SU fecha y no con la que está pendiente. El primero al que le
     queda una fecha: si el último del contrato viejo ya llegó, manda el nuevo. */
  let rule: RecurringRule | undefined;
  let dates: string[] = [];
  let dueOn: string | undefined;
  for (const candidate of salaryRulesOf(doc, currency, today)) {
    const own = recurringOccurrenceDates(candidate, horizonEnd).filter((date) => compareISO(date, addDays(today, -LATE_SALARY_DAYS - 62)) >= 0);
    const confirmed = confirmedRecurrenceDates(doc, candidate, own);
    const next = own.find((date) => !confirmed.has(date) && stillAwaited(doc, candidate, date, own, confirmed, today));
    if (next) { rule = candidate; dates = own; dueOn = next; break; }
  }

  // Sin sueldo declarado (o sin próxima fecha): hasta el fin del ciclo.
  if (!rule || !dueOn) {
    const startDay = doc.preferences.startDayOfMonth ?? 1;
    const cycleEnd = financialMonthRange(financialMonthKeyOf(today, startDay), startDay).endDate;
    const forecast = knownCashForecast(doc, today, daysBetween(today, cycleEnd), currency, extraEvents);
    return { ...base, openingMinor: forecast.openingBalanceMinor, points: pointsOf(forecast), beforePayday: stageOf(forecast.events, today, cycleEnd, forecast.openingBalanceMinor) };
  }
  const payday = compareISO(dueOn, today) > 0 ? dueOn : today;
  const following = dates.find((date) => compareISO(date, dueOn) > 0);
  /* El último sueldo de un contrato no tiene siguiente: su ciclo dura lo que
     duraría, no los 75 días de la búsqueda. */
  const cycleEnd = addDays(following ?? (rule.cadence === "weekly" ? addDays(dueOn, 7) : addMonths(dueOn, 1)), -1);
  const forecast = knownCashForecast(doc, today, daysBetween(today, cycleEnd), currency, extraEvents);
  const salary: OutlookSalary = { ruleId: rule.id, label: rule.label, amountMinor: rule.amountMinor, dueOn, overdue: compareISO(dueOn, today) < 0 };

  const beforePayday = compareISO(payday, today) > 0
    ? stageOf(forecast.events, today, addDays(payday, -1), forecast.openingBalanceMinor)
    : undefined;
  const salaryCycle = stageOf(forecast.events, payday, cycleEnd, 0);
  return { ...base, openingMinor: forecast.openingBalanceMinor, points: pointsOf(forecast), salary, beforePayday, salaryCycle };
});

/* «¿Y si…?»: una compra que todavía no existe, puesta dentro del libro sólo
 * para esta pregunta. No se inventa aritmética aparte: la compra entra como un
 * movimiento más y la proyección se recalcula con las mismas reglas —el débito
 * baja el saldo ese día, la tarjeta se factura en su corte y las cuotas una por
 * estado, igual que `cardCharges`—. Lo que no cae dentro de la ventana se dice
 * aparte como «más adelante». */
export interface WhatIfPurchase {
  amountMinor: Minor;
  date: string;
  /** `account:<id>` o `card:<id>`. */
  source: string;
  installments?: number;
}

export interface WhatIfResult {
  outlook: PaydayOutlook;
  /** Lo que la compra mueve dentro de la ventana (saldo de hoy + pagos con fecha). */
  withinMinor: Minor;
  /** Lo que queda para después de la ventana: cuotas que se facturan más tarde. */
  laterMinor: Minor;
}

const outflowsOf = (outlook: PaydayOutlook): Minor =>
  (outlook.beforePayday?.outflowMinor ?? 0) + (outlook.salaryCycle?.outflowMinor ?? 0);

export const whatIfOutlook = (
  doc: ProfileDocument,
  today: string,
  currency: string,
  extraEvents: KnownCashEvent[],
  purchase: WhatIfPurchase,
  base: PaydayOutlook = paydayOutlook(doc, today, currency, extraEvents)
): WhatIfResult | null => {
  if (!Number.isInteger(purchase.amountMinor) || purchase.amountMinor <= 0) return null;
  const [kind, id] = purchase.source.split(":") as ["account" | "card", string];
  const t = Date.now();
  const stamp = { id: "what-if", date: purchase.date, amountMinor: purchase.amountMinor, note: "¿Y si…?", categoryId: "what-if", behavior: "flexible" as const, createdAt: t, updatedAt: t };
  let extra = extraEvents;
  let movements = doc.movements;
  if (kind === "account") {
    const account = doc.accounts.find((candidate) => candidate.id === id && isLive(candidate));
    if (!account || account.currency !== currency) return null;
    /* Un débito de hoy baja el saldo de hoy; uno futuro es una salida con fecha
       (la proyección no lee movimientos que todavía no ocurrieron). */
    if (compareISO(purchase.date, today) <= 0) movements = [{ ...stamp, kind: "expense", paymentMethod: "debit", accountId: id } as Movement, ...movements];
    else extra = [...extraEvents, { id: "what-if", date: purchase.date, label: "¿Y si…?", amountMinor: purchase.amountMinor, kind: "expense" }];
  } else {
    const card = doc.creditCards.find((candidate) => candidate.id === id && isLive(candidate));
    if (!card) return null;
    const count = Math.max(1, Math.trunc(purchase.installments ?? 1));
    movements = [{
      ...stamp,
      kind: "expense",
      paymentMethod: "credit",
      cardId: id,
      cardCurrency: currency,
      installments: count > 1 ? { count, startMonth: cardCloseOf(card, purchase.date).slice(0, 7) } : undefined
    } as Movement, ...movements];
  }
  const outlook = paydayOutlook({ ...doc, movements }, today, currency, extra);
  const withinMinor = Math.max(0, (base.openingMinor - outlook.openingMinor) + (outflowsOf(outlook) - outflowsOf(base)));
  return { outlook, withinMinor, laterMinor: Math.max(0, purchase.amountMinor - withinMinor) };
};
