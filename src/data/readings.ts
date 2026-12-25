/* Lecturas del revamp: lo que Inicio responde primero.
 *
 * Gonzalo, 2026-09-22, al abrir la app quiere saber, en este orden:
 *   1. cuánto se está gastando y ganando, POR CATEGORÍAS;
 *   2. qué le toca pagar pronto;
 *   3. cuánto debe en total.
 * Y ninguna cifra sola: cada una trae su referencia —el ciclo pasado A LA
 * MISMA ALTURA, el presupuesto, el ritmo—.
 *
 * Todo aquí es puro y se apoya en los selectores que ya existen; no inventa
 * una segunda aritmética. La suma de las filas de `categoryReading` es la de
 * `totals`, y eso lo sujeta `invariants.test.ts`. */

import { memoByDoc } from "./memo";
import { addDays, addMonths, compareISO, daysBetween, financialMonthRange, isWithinRange, sameDayWindows, todayISO } from "./dates";
import type { CreditCard, Movement, ProfileDocument, RecurringRule } from "./model";
import { juntaBalance, juntaCuotaLabel, juntaDues, juntasOf } from "./juntas";
import { formatMoney, splitMinor, type Minor } from "./money";
import { recurringOccurrenceDates } from "./recurrenceSchedule";
import {
  cardCurrencies,
  closedPaymentsAhead,
  currentStatementBalance,
  overdueStatement,
  recordDates,
  skippedBy,
  futureInstallmentBalance,
  isCompleteCycle,
  isHouseBudget,
  isLive,
  isOwnSpend,
  isEstimatedInstallment,
  loanReading,
  movementCurrency,
  dueAmountOf,
  monthsBetweenKeys,
  matchesInRange,
  nextStatementAccruing,
  plannedAmountOf,
  upcomingDues,
  type KnownCashEvent
} from "./selectors";

// ---- por categoría --------------------------------------------------------------

export type CategoryKind = "expense" | "income";

/** Una cuenta o una tarjeta: el visor de Inicio filtra todo lo de abajo por
 *  lo que tenga seleccionado (Gonzalo, 2026-09-22: «estaba súper interesante
 *  para filtrar la info del inicio por tipo de cuenta o tarjeta»). */
export type ReadingScope = { accountId: string } | { cardId: string };

/* Un movimiento pertenece a una cuenta si su plata salió o entró por ella
 * (gasto con débito, ingreso), y a una tarjeta si se cargó a ella. */
export const movementInScope = (m: Movement, scope?: ReadingScope): boolean => {
  if (!scope) return true;
  if ("cardId" in scope) return m.kind === "expense" && m.paymentMethod === "credit" && m.cardId === scope.cardId;
  if (m.kind === "income") return m.accountId === scope.accountId;
  if (m.kind === "expense") return m.paymentMethod === "debit" && m.accountId === scope.accountId;
  return false;
};

/** Cómo va una categoría contra su presupuesto. Sin presupuesto no hay juicio. */
export type CategoryPace = "sin-presupuesto" | "bien" | "se-pasara" | "pasado";

export interface CategoryReadingRow {
  /** Id de la categoría (gasto) o de la fuente (ingreso). */
  id: string;
  amountMinor: Minor;
  /** Lo del ciclo anterior hasta el mismo día del ciclo. */
  previousToDateMinor: Minor;
  /** El monto planeado, sólo en el presupuesto de la casa: el límite es del grupo. */
  budgetMinor: Minor | null;
  /** Lo que se espera al cierre: lo fijo no se extrapola, lo flexible sí,
   *  y lo previsto pendiente se suma entero. Sólo gasto. */
  projectedMinor: Minor | null;
  /** Lo que las reglas recurrentes anuncian en este ciclo y aún no llegó. */
  pendingMinor: Minor;
  pace: CategoryPace;
}

/** La fila tal como la da `categoryReading`, con lo no fijo aparte. */
export interface CategorySpendRow extends CategoryReadingRow {
  /** De lo gastado, lo que no es fijo, y lo mismo a esta altura del ciclo pasado. */
  flexibleMinor: Minor;
  /** De `flexibleMinor`, lo anotado con una fecha que todavía no llega. */
  aheadFlexibleMinor: Minor;
  previousFlexibleMinor: Minor;
  /** Cuántas compras no fijas hay en el ciclo (las devoluciones no cuentan). */
  count: number;
}

export interface CategoryReading {
  kind: CategoryKind;
  currency: string;
  rows: CategoryReadingRow[];
  totalMinor: Minor;
  /** De `totalMinor`, lo anotado con una fecha que todavía no llega. Frente al
   *  ciclo pasado A ESTA ALTURA no se cuenta. */
  aheadMinor: Minor;
  previousToDateMinor: Minor;
  pendingMinor: Minor;
  /** El ciclo pasado se registró entero. Sin eso, «vs. ciclo pasado S/ 0» diría
   *  «no gastaste nada» cuando la verdad es que no se anotó. */
  comparable: boolean;
  daysElapsed: number;
  daysInCycle: number;
  /** El tramo del ciclo pasado contra el que se compara. */
  previousWindow: { startDate: string; endDate: string };
}

const live = (doc: ProfileDocument): Movement[] => doc.movements.filter(isLive);
const inWindow = (date: string, w: { startDate: string; endDate: string }) =>
  compareISO(w.endDate, w.startDate) >= 0 && isWithinRange(date, w);

/* Las piezas de cada movimiento en su categoría, con la misma vara que
 * `byCategory`: gasto propio (lo adelantado por la casa no es tuyo),
 * devoluciones restando, repartos por su parte. Para el ingreso la
 * «categoría» es la fuente. */
export const pieces = (m: Movement, kind: CategoryKind): Array<{ id: string; amount: Minor; fixed: boolean }> => {
  if (kind === "income") return m.kind === "income" ? [{ id: m.sourceId, amount: m.amountMinor, fixed: false }] : [];
  if (m.kind !== "expense" || !isOwnSpend(m)) return [];
  const sign = m.refundOf ? -1 : 1;
  const fixed = m.behavior === "fixed";
  if (m.splits && m.splits.length) return m.splits.map((s) => ({ id: s.categoryId, amount: s.amountMinor * sign, fixed }));
  return [{ id: m.categoryId, amount: m.amountMinor * sign, fixed }];
};

export const ruleCurrency = (doc: ProfileDocument, rule: RecurringRule): string | undefined =>
  doc.accounts.find((a) => a.id === rule.accountId)?.currency
  ?? (rule.cardId ? (rule.cardCurrency ?? doc.creditCards.find((c) => c.id === rule.cardId)?.currency) : undefined);

/* En la casa, un fijo sin día es un presupuesto (la comida), no un cobro. Con
   alguna compra suya en el ciclo ya lo mide el ritmo de esas compras: sumarlo
   entero como «pendiente» contaba dos veces la comida (Gonzalo, 2026-12-23). */
const startedHouseBudget = (doc: ProfileDocument, rule: RecurringRule, cycle: { startDate: string; endDate: string }): boolean =>
  isHouseBudget(doc, rule)
  && live(doc).some((m) => m.kind === "expense" && m.recurringRuleId == null && m.refundOf == null && m.categoryId === rule.categoryId && isWithinRange(m.date, cycle));

/* Lo que una regla anuncia en el ciclo y todavía no se registró.
 *
 * X2: con la MISMA vara que los avisos y la proyección, `matchesInRange`
 * (fechas omitidas, ingresos confirmados con «Llegó», ±20 % en un recibo que
 * varía, la llegada unos días antes, y cada pago confirma una sola fecha).
 * Antes usaba `movementsMeetingRule` —monto exacto, ciclo exacto— y la luz de
 * S/ 90 contra S/ 100 salía pagada en Inicio y pendiente aquí. */
const pendingDatesOfRule = (doc: ProfileDocument, rule: RecurringRule, cycle: { startDate: string; endDate: string }): { date: string; amountMinor: Minor }[] => {
  const dates = recurringOccurrenceDates(rule, cycle.endDate).filter((d) => isWithinRange(d, cycle));
  if (!dates.length || startedHouseBudget(doc, rule, cycle)) return [];
  const confirmadas = matchesInRange(doc, rule, dates);
  const falta = dueAmountOf(doc, rule);
  return dates.filter((d) => !confirmadas.has(d)).map((date) => ({ date, amountMinor: falta(date) }));
};

export interface PendingFixed { date: string; label: string; categoryId: string; amountMinor: Minor;
  /** Un presupuesto de la casa, no un cobro con fecha. */
  budget?: boolean }

/** Los gastos fijos que faltan en el ciclo, cada uno en su fecha. Suman lo mismo
 *  que `pendingMinor` de `categoryReading`. */
export const pendingFixedExpenses = (doc: ProfileDocument, monthKey: string, currency = "PEN"): PendingFixed[] => {
  const cycle = financialMonthRange(monthKey, doc.preferences.startDayOfMonth ?? 1);
  return (doc.recurringRules ?? []).filter(isLive).flatMap((rule) => rule.type !== "expense" || rule.amountMinor <= 0 || !rule.categoryId || ruleCurrency(doc, rule) !== currency ? []
    : pendingDatesOfRule(doc, rule, cycle).filter((due) => due.amountMinor > 0).map((due) => ({ ...due, label: rule.label, categoryId: rule.categoryId!, ...(isHouseBudget(doc, rule) ? { budget: true } : {}) })))
    .sort((a, b) => compareISO(a.date, b.date));
};

/** Lo que falta usar, hasta `until`, del presupuesto de compras de la casa en cada categoría. */
export const houseBudgetsLeft = (doc: ProfileDocument, monthKey: string, currency = "PEN", until = todayISO()): Map<string, Minor> => {
  const cycle = financialMonthRange(monthKey, doc.preferences.startDayOfMonth ?? 1);
  const rules = (doc.recurringRules ?? []).filter((rule) => isLive(rule) && isHouseBudget(doc, rule) && rule.categoryId && rule.amountMinor > 0 && ruleCurrency(doc, rule) === currency
    && recurringOccurrenceDates(rule, cycle.endDate).some((date) => isWithinRange(date, cycle) && !skippedBy(rule)(date)));
  const left = new Map<string, Minor>();
  for (const rule of rules) left.set(rule.categoryId!, (left.get(rule.categoryId!) ?? 0) + plannedAmountOf(doc, rule, monthKey));
  if (!left.size) return left;
  const ids = new Set(rules.map((rule) => rule.id));
  for (const m of live(doc)) {
    if (m.kind !== "expense" || (m.householdSpread?.count ?? 0) >= 2 || compareISO(m.date, until) > 0 || !isWithinRange(m.date, cycle) || movementCurrency(doc, m) !== currency) continue;
    for (const piece of pieces(m, "expense")) if (left.has(piece.id) && (!piece.fixed || ids.has(m.recurringRuleId ?? ""))) left.set(piece.id, left.get(piece.id)! - piece.amount);
  }
  return new Map([...left].map(([id, minor]) => [id, Math.max(0, minor)]));
};

export const categoryReading = (
  doc: ProfileDocument,
  monthKey: string,
  kind: CategoryKind,
  currency = "PEN",
  today = todayISO(),
  scope?: ReadingScope
): Omit<CategoryReading, "rows"> & { rows: CategorySpendRow[] } => {
  const startDay = doc.preferences.startDayOfMonth ?? 1;
  const windows = sameDayWindows(monthKey, startDay, today);
  const cycle = financialMonthRange(monthKey, startDay);
  const rows = new Map<string, { amount: Minor; fixed: Minor; previous: Minor; previousFixed: Minor; pending: Minor; aheadFlexible: Minor; count: number }>();
  const row = (id: string) => {
    const existing = rows.get(id);
    if (existing) return existing;
    const created = { amount: 0, fixed: 0, previous: 0, previousFixed: 0, pending: 0, aheadFlexible: 0, count: 0 };
    rows.set(id, created);
    return created;
  };

  let aheadMinor = 0;
  for (const m of live(doc)) {
    if (movementCurrency(doc, m) !== currency || !movementInScope(m, scope)) continue;
    /* Un gasto repartido de la casa (la lavadora en tres) pesa SU CUOTA en cada
       ciclo que dura, igual que en el plan de la casa: sin esto, «En qué se
       gastó» sumaba la lavadora entera en el ciclo de la compra y el plan,
       justo al lado, sólo su cuota. */
    if (kind === "expense" && m.kind === "expense" && m.householdSpread && m.householdSpread.count >= 2) {
      const index = monthsBetweenKeys(m.householdSpread.startCycle, monthKey);
      if (index >= 0 && index < m.householdSpread.count) {
        const r = row(m.categoryId);
        const quota = splitMinor(m.amountMinor, m.householdSpread.count)[index] * (m.refundOf ? -1 : 1);
        r.amount += quota;
        r.fixed += quota;
      }
      /* La cuota del ciclo pasado también cuenta en la comparación: sin ella,
         cada ciclo con cuota parecía gastar más que el anterior. */
      if (index >= 1 && index <= m.householdSpread.count && windows.daysElapsed > 0) {
        const r = row(m.categoryId);
        const quota = splitMinor(m.amountMinor, m.householdSpread.count)[index - 1] * (m.refundOf ? -1 : 1);
        r.previous += quota;
        r.previousFixed += quota;
      }
      continue;
    }
    const current = isWithinRange(m.date, cycle);
    const previous = inWindow(m.date, windows.previous);
    if (!current && !previous) continue;
    for (const piece of pieces(m, kind)) {
      const r = row(piece.id);
      if (current) {
        r.amount += piece.amount;
        if (windows.daysElapsed > 0 && compareISO(m.date, windows.current.endDate) > 0) {
          aheadMinor += piece.amount;
          if (!piece.fixed) r.aheadFlexible += piece.amount;
        }
        if (piece.fixed) r.fixed += piece.amount;
        else if (piece.amount > 0) r.count += 1;
      }
      if (previous) {
        r.previous += piece.amount;
        if (piece.fixed) r.previousFixed += piece.amount;
      }
    }
  }

  for (const rule of (doc.recurringRules ?? []).filter(isLive)) {
    if (rule.type !== kind || rule.amountMinor <= 0) continue;
    const id = kind === "expense" ? rule.categoryId : rule.sourceId;
    if (!id || ruleCurrency(doc, rule) !== currency) continue;
    if (scope && ("cardId" in scope ? rule.cardId !== scope.cardId : rule.accountId !== scope.accountId || rule.paymentMethod === "credit")) continue;
    const pending = pendingDatesOfRule(doc, rule, cycle).reduce((sum, due) => sum + due.amountMinor, 0);
    if (pending > 0) row(id).pending += pending;
  }

  const remainingDays = Math.max(0, windows.daysInCycle - windows.daysElapsed);
  const out: CategorySpendRow[] = [...rows.entries()].map(([id, r]) => {
    const flexible = r.amount - r.fixed;
    const projected = kind === "expense"
      ? r.amount + r.pending + (windows.daysElapsed > 0 ? Math.round((flexible / windows.daysElapsed) * remainingDays) : 0)
      : null;
    return {
      id,
      amountMinor: r.amount,
      previousToDateMinor: r.previous,
      budgetMinor: null,
      projectedMinor: projected,
      pendingMinor: r.pending,
      flexibleMinor: flexible,
      aheadFlexibleMinor: r.aheadFlexible,
      previousFlexibleMinor: r.previous - r.previousFixed,
      count: r.count,
      pace: "sin-presupuesto" as const
    };
  }).filter((r) => r.amountMinor !== 0 || r.previousToDateMinor !== 0 || r.pendingMinor !== 0)
    .sort((a, b) => b.amountMinor - a.amountMinor || b.pendingMinor - a.pendingMinor || a.id.localeCompare(b.id));

  return {
    kind,
    currency,
    rows: out,
    totalMinor: out.reduce((s, r) => s + r.amountMinor, 0),
    aheadMinor,
    previousToDateMinor: out.reduce((s, r) => s + r.previousToDateMinor, 0),
    pendingMinor: out.reduce((s, r) => s + r.pendingMinor, 0),
    comparable: isCompleteCycle(doc, addMonths(`${monthKey}-01`, -1).slice(0, 7)) && live(doc).some((m) => compareISO(m.date, cycle.startDate) < 0 && movementInScope(m, scope)),
    daysElapsed: windows.daysElapsed,
    daysInCycle: windows.daysInCycle,
    previousWindow: { startDate: windows.previous.startDate, endDate: windows.previous.endDate }
  };
};

/** Desde qué día del ciclo se compara con el anterior: antes, una sola compra
 *  mueve el porcentaje y acierta apenas más que el azar. */
const COMPARE_FROM_DAY = 10;
/** Sin registros en una semana, «100% menos» solo dice que falta anotar. */
const FRESH_DAYS = 7;

/** ¿Un porcentaje frente al ciclo anterior ya dice algo? Vale para Inicio y Análisis. */
export const comparisonHolds = (doc: ProfileDocument, monthKey: string, today = todayISO()): boolean => {
  const range = financialMonthRange(monthKey, doc.preferences.startDayOfMonth ?? 1);
  if (compareISO(range.endDate, today) < 0) return true;
  const last = recordDates(doc, today).at(-1);
  return daysBetween(range.startDate, today) + 1 >= COMPARE_FROM_DAY && last != null && daysBetween(last, today) <= FRESH_DAYS;
};

// ---- qué toca pagar pronto --------------------------------------------------------

export type UpcomingPaymentKind = "tarjeta" | "prestamo" | "recurrente" | "casa" | "junta";

export interface UpcomingPayment {
  id: string;
  kind: UpcomingPaymentKind;
  /** La tarjeta, el préstamo o la regla de donde sale. */
  sourceId: string;
  label: string;
  date: string;
  amountMinor: Minor;
  currency: string;
  /** Negativo cuando la fecha ya pasó y no se registró nada. */
  daysAway: number;
  overdue: boolean;
  /** Vencido en negociación con el banco: no espera un pago hoy. */
  aside?: boolean;
  /** Tiene día, pero el monto está por definir: `amountMinor` va en cero. */
  open?: true;
  /** La cuota cambia cada mes y esta todavía es una estimación. */
  estimated?: true;
  /** Estados o cuotas vencidos que junta esta fila. */
  count?: number;
  /** Un acuerdo con el banco: no todos sus pagos son cuotas. */
  agreement?: boolean;
  /** Los montos en otras monedas del MISMO estado de cuenta (misma tarjeta, mismo
   *  día), cuando la lista se junta con `juntarMonedasDeTarjeta`. */
  otrasMonedas?: Array<{ amountMinor: Minor; currency: string }>;
}

/** Una tarjeta con deuda en soles y en dólares se paga el MISMO día: es un pago,
 *  no dos filas (Gonzalo, 2026-12-12: «ambas pueden ir en una sola tarjeta, con
 *  el monto en soles y el monto en dólares uno al lado del otro»). Junta los
 *  estados de una tarjeta con la misma fecha en una fila; el primer monto es el
 *  de la moneda que aparece primero y el resto va en `otrasMonedas`. Las sumas
 *  por moneda se hacen ANTES de juntar, sobre la lista original. */
export const juntarMonedasDeTarjeta = (payments: readonly UpcomingPayment[]): UpcomingPayment[] => {
  const out: UpcomingPayment[] = [];
  const porClave = new Map<string, UpcomingPayment>();
  for (const payment of payments) {
    if (payment.kind !== "tarjeta") { out.push(payment); continue; }
    // Lo vencido se junta aunque cada moneda se atrasara en otra fecha: manda la más antigua.
    const clave = `${payment.sourceId}:${payment.overdue ? "vencido" : payment.date}`;
    const previo = porClave.get(clave);
    if (!previo) {
      const copia = { ...payment, otrasMonedas: [] as Array<{ amountMinor: Minor; currency: string }> };
      porClave.set(clave, copia);
      out.push(copia);
      continue;
    }
    previo.otrasMonedas!.push({ amountMinor: payment.amountMinor, currency: payment.currency });
    if (compareISO(payment.date, previo.date) < 0) { previo.date = payment.date; previo.daysAway = payment.daysAway; }
    if (payment.count != null) previo.count = Math.max(previo.count ?? 1, payment.count);
    previo.id = `${previo.id}+${payment.currency}`;
  }
  return out.map((payment) => (payment.otrasMonedas?.length === 0 ? { ...payment, otrasMonedas: undefined } : payment));
};

/** «S/ 218.45 · USD 106.30»: todos los montos de un pago, uno al lado del otro. */
export const montosDelPago = (payment: UpcomingPayment): string =>
  payment.open ? "Por definir" : [{ amountMinor: payment.amountMinor, currency: payment.currency }, ...(payment.otrasMonedas ?? [])]
    .map((monto) => formatMoney(monto.amountMinor, monto.currency)).join(" · ");

/* Todo lo que sale en los próximos `days` días con fecha y monto conocidos:
 * el estado cerrado de cada tarjeta en cada moneda, la cuota de cada
 * préstamo y las reglas de gasto que se pagan desde una cuenta.
 *
 * Una regla pagada CON TARJETA no entra: su plata sale por el estado de
 * cuenta, que ya está en la lista, y contarla dos veces cobraría el mismo sol
 * dos veces — la misma razón por la que `knownCashForecast` la salta. Las
 * cuotas de una compra tampoco: viajan dentro del estado de su tarjeta. */
const computeUpcomingPayments = (doc: ProfileDocument, today = todayISO(), days = 30): UpcomingPayment[] => {
  const horizon = addDays(today, days);
  const inHorizon = (date: string) => compareISO(date, today) >= 0 && compareISO(date, horizon) <= 0;
  const out: UpcomingPayment[] = [];

  for (const card of doc.creditCards.filter(isLive)) {
    for (const currency of cardCurrencies(card)) {
      /* El estado vencido e impago se queda en su fecha, que ya pasó, y lo
         dice. Antes viajaba al próximo vencimiento con `overdue: false`: la
         deuda del 1 oct. se leía «para el 1 nov.». */
      const vencido = overdueStatement(doc, card.id, today, currency);
      if (vencido) {
        out.push({
          id: `tarjeta:${card.id}:${currency}:${vencido.dueOn}`, kind: "tarjeta", sourceId: card.id,
          label: card.name, date: vencido.dueOn, amountMinor: vencido.amountMinor, count: vencido.statements, currency, daysAway: daysBetween(today, vencido.dueOn), overdue: true, ...(vencido.aside ? { aside: true } : {})
        });
      }
      // Lo cerrado que todavía no vence; lo vencido ya va en su fila.
      for (const { date, amountMinor } of closedPaymentsAhead(doc, card, today, currency)) {
        if (!inHorizon(date)) continue;
        out.push({
          id: `tarjeta:${card.id}:${currency}:${date}`, kind: "tarjeta", sourceId: card.id,
          label: card.name, date, amountMinor, currency, daysAway: daysBetween(today, date), overdue: false
        });
      }
    }
  }

  for (const loan of (doc.loans ?? []).filter(isLive)) {
    const reading = loanReading(doc, loan.id, today);
    if (reading?.overdue) {
      out.push({
        id: `prestamo:${loan.id}:${reading.overdue.dueOn}`, kind: "prestamo", sourceId: loan.id,
        label: loan.name, date: reading.overdue.dueOn, amountMinor: reading.overdue.amountMinor, count: reading.overdue.installments,
        currency: loan.currency, daysAway: daysBetween(today, reading.overdue.dueOn), overdue: true, ...(loan.agreement ? { agreement: true } : {})
      });
    }
    for (const due of reading?.schedule ?? []) {
      if (due.open && inHorizon(due.date)) out.push({ id: `prestamo:${loan.id}:${due.date}`, kind: "prestamo", sourceId: loan.id, label: loan.name, date: due.date, amountMinor: 0, currency: loan.currency, daysAway: daysBetween(today, due.date), overdue: false, open: true });
    }
    const pendingMinor = reading ? reading.nextDueMinor ?? Math.min(reading.installmentMinor, reading.balanceMinor - (reading.overdue?.amountMinor ?? 0)) : 0;
    if (!reading?.nextDueDate || pendingMinor <= 0 || !inHorizon(reading.nextDueDate)) continue;
    out.push({
      id: `prestamo:${loan.id}:${reading.nextDueDate}`, kind: "prestamo", sourceId: loan.id,
      label: loan.name, date: reading.nextDueDate, amountMinor: pendingMinor,
      currency: loan.currency, daysAway: daysBetween(today, reading.nextDueDate), overdue: false, ...(isEstimatedInstallment(loan, reading.nextDueDate) ? { estimated: true as const } : {})
    });
  }

  // Una cuota de junta sin pagar está pendiente, no vencida: conserva su fecha.
  for (const { junta, cuota } of juntaDues(doc, today, horizon)) {
    out.push({
      id: `junta:${junta.id}:${cuota.date}`, kind: "junta", sourceId: junta.id, label: juntaCuotaLabel(junta, cuota), date: cuota.date,
      amountMinor: cuota.pendingMinor, currency: junta.currency, daysAway: daysBetween(today, cuota.date), overdue: false
    });
  }

  const rules = new Map((doc.recurringRules ?? []).map((r) => [r.id, r]));
  for (const due of upcomingDues(doc, today, days, 3, "expense", true)) {
    const rule = rules.get(due.ruleId);
    if (!rule || rule.paymentMethod === "credit") continue;
    const currency = ruleCurrency(doc, rule);
    if (!currency) continue;
    out.push({
      id: `recurrente:${rule.id}:${due.dueOn}`, kind: "recurrente", sourceId: rule.id,
      label: due.label, date: due.dueOn, amountMinor: due.amountMinor, currency,
      daysAway: due.daysAway, overdue: due.overdue
    });
  }

  return out.sort((a, b) => Number(b.overdue) - Number(a.overdue) || compareISO(a.date, b.date) || a.label.localeCompare(b.label, "es"));
};

// ---- cuánto debes ---------------------------------------------------------------

export interface DebtByCurrency {
  currency: string;
  /** Estado cerrado sin pagar: lo que pagas en la próxima fecha. */
  thisMonthMinor: Minor;
  /** El estado que se está armando: lo que pagas el mes siguiente. */
  nextMonthMinor: Minor;
  /** Cuotas que se facturan después. */
  laterMinor: Minor;
  cardsMinor: Minor;
  loansMinor: Minor;
  /** Lo que falta pagar de las juntas cuyo pozo ya se recibió. */
  juntasMinor: Minor;
  totalMinor: Minor;
}

export interface DebtReading {
  byCurrency: DebtByCurrency[];
  cards: number;
  loans: number;
  juntas: number;
}

/* La deuda en las tres partes que ya usa Crédito —este mes, el próximo, más
 * adelante; su suma es la deuda de la tarjeta, lo sujeta `invariants`— más
 * los préstamos, que restan del patrimonio igual (ADR-0008). */
const computeDebtReading = (doc: ProfileDocument, today = todayISO(), cardId?: string): DebtReading => {
  const byCurrency = new Map<string, DebtByCurrency>();
  const slot = (currency: string) => {
    const existing = byCurrency.get(currency);
    if (existing) return existing;
    const created: DebtByCurrency = { currency, thisMonthMinor: 0, nextMonthMinor: 0, laterMinor: 0, cardsMinor: 0, loansMinor: 0, juntasMinor: 0, totalMinor: 0 };
    byCurrency.set(currency, created);
    return created;
  };
  const cards: CreditCard[] = doc.creditCards.filter(isLive).filter((card) => !cardId || card.id === cardId);
  /* Sólo las que deben algo: una tarjeta en cero no es una deuda. */
  const owing = { cards: new Set<string>(), loans: 0 };
  for (const card of cards) {
    for (const currency of cardCurrencies(card)) {
      const current = currentStatementBalance(doc, card.id, today, currency);
      const next = nextStatementAccruing(doc, card.id, today, currency);
      const later = futureInstallmentBalance(doc, card.id, today, currency);
      if (current + next + later === 0) continue;
      if (current + next + later > 0) owing.cards.add(card.id);
      const s = slot(currency);
      s.thisMonthMinor += current;
      s.nextMonthMinor += next;
      s.laterMinor += later;
      s.cardsMinor += current + next + later;
      s.totalMinor += current + next + later;
    }
  }
  // Una tarjeta elegida no incluye préstamos: el visor la mira sola.
  const loans = cardId ? [] : (doc.loans ?? []).filter(isLive);
  for (const loan of loans) {
    const reading = loanReading(doc, loan.id, today);
    if (!reading || reading.balanceMinor <= 0) continue;
    owing.loans += 1;
    const s = slot(reading.currency);
    s.loansMinor += reading.balanceMinor;
    s.totalMinor += reading.balanceMinor;
  }
  const juntas = cardId ? [] : juntasOf(doc).filter((junta) => juntaBalance(doc, junta.id, today) < 0);
  for (const junta of juntas) {
    const s = slot(junta.currency);
    const owedMinor = -juntaBalance(doc, junta.id, today);
    s.juntasMinor += owedMinor;
    s.totalMinor += owedMinor;
  }
  return {
    byCurrency: [...byCurrency.values()].sort((a, b) => b.totalMinor - a.totalMinor),
    cards: owing.cards.size,
    loans: owing.loans,
    juntas: juntas.length
  };
};

/** Una vez por versión del documento (ver `data/memo`). */
export const debtReading = memoByDoc(computeDebtReading);
export const upcomingPayments = memoByDoc(computeUpcomingPayments);

/** Cuántos días mira «Próximos pagos» en Inicio, cruce o no el cierre del ciclo:
 *  hasta el cierre, el 22 decía «Ninguno» con una tarjeta por pagar el 5. */
export const PAYMENT_DAYS = 14;

/** Los pagos de ese plazo, con el aporte a la casa, que vive en otro libro. Lo
 *  vencido va primero y con su fecha original. */
export const paymentsAhead = (doc: ProfileDocument, today: string, houseEvents: readonly KnownCashEvent[] = []): UpcomingPayment[] => {
  const until = addDays(today, PAYMENT_DAYS);
  const house = houseEvents.filter((event) => event.kind === "houseContribution" && compareISO(event.date, until) <= 0).map((event): UpcomingPayment => {
    const date = event.overdue ? event.dueOn ?? event.date : event.date;
    return { id: event.id, kind: "casa", sourceId: event.id, label: event.label, date, amountMinor: event.amountMinor, currency: "PEN", daysAway: daysBetween(today, date), overdue: event.overdue ?? false };
  });
  return [...upcomingPayments(doc, today, PAYMENT_DAYS), ...house].sort((a, b) => Number(b.overdue) - Number(a.overdue) || compareISO(a.date, b.date));
};

/** Con todas las cuentas a la vista, lo vencido vive en Por resolver; el aporte
 *  a la casa y la cuota de una junta no pasan por ahí y se quedan en la lista. */
export const notInPending = (payment: UpcomingPayment): boolean => payment.kind === "casa" || payment.kind === "junta" || !(payment.overdue || payment.daysAway < 0);

/* X2: la composición del gasto de un ciclo, con la MISMA respuesta que la
   lectura por categoría: sin lo adelantado para la casa (no es consumo propio)
   y con cada gasto dividido repartido entre sus categorías. La composición de
   Movimientos › Gastos sumaba filas de pantalla y contaba ambas cosas mal. */
export const composicionDelGasto = (doc: ProfileDocument, monthKey: string, currency: string, today: string): { id: string; amountMinor: Minor }[] =>
  categoryReading(doc, monthKey, "expense", currency, today).rows
    .filter((row) => row.amountMinor > 0)
    .map((row) => ({ id: row.id, amountMinor: row.amountMinor }));
