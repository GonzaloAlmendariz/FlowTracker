// Pure financial selectors (ADR-0003) — the single source of truth for balances,
// composition, structure, trends, and forecasts. No React, fully unit-testable.
// Invariants: tombstoned records (deletedAt set) are excluded everywhere; every
// money aggregate is PER CURRENCY (never sums PEN+USD); TRANSFERS are never counted
// as income or expense (they move money, they don't create or destroy it). Balances
// are always derived here, never stored.

import { memoByDoc, memoLibro, memoPorTexto } from "./memo";
import type {
  Split,
  Account,
  CreditCard,
  HouseholdPlanLine,
  ExpenseMovement,
  IncomeMovement,
  LedgerRef,
  AgreementDue,
  AgreementStage,
  Loan,
  LoanCheckpoint,
  OpeningOverdue,
  Movement,
  PaidWith,
  PaymentInstrument,
  Preferences,
  CardStatementRecord,
  ProfileDocument,
  RecurringRule,
  SavingsGoal,
  Category,
  CategoryRule,
  Asset,
  TransferMovement
} from "./model";
import { addToTotals, splitMinor, type CurrencyTotals, type Minor } from "./money";
import type { FinancialMonthRange } from "./dates";
import { addDays, addMonths, compareISO, cyclesUntil, datesInRange, dayInMonthOf, dayOfMonth, daysBetween, financialMonthKeyOf, financialMonthRange, financialMonthToDate, isWithinRange, localNoon, monthKeyOf, todayISO } from "./dates";
import { recurringOccurrenceDates } from "./recurrenceSchedule";
import { enFrase } from "./format";
import { spreadQuotas } from "./houseSpending";
import { juntaBalance, juntaCuotaLabel, juntaDues, juntaPayments, juntaReceipts, juntasOf, juntaTotals } from "./juntas";

export const isLive = <T extends { deletedAt?: number }>(r: T): boolean => r.deletedAt == null;

const upTo = (asOf?: string) => (date: string) => (asOf ? compareISO(date, asOf) <= 0 : true);

/* Una vez por versión del documento: casi todas las lecturas empiezan filtrando
   los vivos, y cada llamada creaba un arreglo nuevo del tamaño del libro. Nadie lo
   muta (se comparte). */
const liveCache = new WeakMap<ProfileDocument, Movement[]>();
export const liveMovements = (doc: ProfileDocument): Movement[] => {
  let live = liveCache.get(doc);
  if (!live) { live = doc.movements.filter(isLive); liveCache.set(doc, live); }
  return live;
};
/* Los movimientos vivos por tipo, una vez por versión del documento (es
   inmutable: ver `data/memo`). Para las lecturas que preguntan lo mismo por
   cada regla o cada tarjeta. */
const byKindCache = new WeakMap<ProfileDocument, { expenses: ExpenseMovement[]; incomes: IncomeMovement[] }>();
const byKind = (doc: ProfileDocument) => {
  let entry = byKindCache.get(doc);
  if (!entry) {
    const live = liveMovements(doc);
    entry = {
      expenses: live.filter((m): m is ExpenseMovement => m.kind === "expense"),
      incomes: live.filter((m): m is IncomeMovement => m.kind === "income")
    };
    byKindCache.set(doc, entry);
  }
  return entry;
};
const liveExpenses = (doc: ProfileDocument): ExpenseMovement[] => byKind(doc).expenses;
const liveIncomes = (doc: ProfileDocument): IncomeMovement[] => byKind(doc).incomes;
/* Los de unas fechas, en el orden del libro. Cada fijo pregunta por unos cuatro meses:
   con la lista apartada por mes no se recorren los años enteros por cada uno. */
const mesesDe = new WeakMap<readonly Movement[], Map<string, number[]>>();
const entreFechas = <M extends Movement>(list: readonly M[], from: string, to: string): M[] => {
  let meses = mesesDe.get(list);
  if (!meses) {
    meses = new Map();
    for (let i = 0; i < list.length; i += 1) {
      const mes = list[i]!.date.slice(0, 7);
      const suyos = meses.get(mes);
      if (suyos) suyos.push(i); else meses.set(mes, [i]);
    }
    mesesDe.set(list, meses);
  }
  const [desde, hasta] = [from.slice(0, 7), to.slice(0, 7)];
  return [...meses].filter(([mes]) => mes >= desde && mes <= hasta).flatMap(([, suyos]) => suyos).sort((a, b) => a - b)
    .map((i) => list[i]!).filter((m) => compareISO(m.date, from) >= 0 && compareISO(m.date, to) <= 0);
};
const accountById = (doc: ProfileDocument, id: string): Account | undefined => doc.accounts.find((a) => a.id === id);
const cardById = (doc: ProfileDocument, id: string): CreditCard | undefined => doc.creditCards.find((c) => c.id === id);
const goalById = (doc: ProfileDocument, id: string): SavingsGoal | undefined => doc.savingsGoals.find((g) => g.id === id);

export const cardCurrencies = (card: CreditCard): string[] => {
  const declared = card.currencies?.filter(Boolean) ?? [];
  return [...new Set([card.currency, ...declared])];
};

export const cardLineCurrency = (card: CreditCard): string => card.creditLineCurrency ?? card.currency;

// Convert a current amount through the user's dated manual FX table. This is used only
// for an estimated shared-line view; ledger debt and payments always stay in their real
// transaction currency.
export const convertMinor = (minor: Minor, from: string, to: string, preferences: Preferences): Minor | null => {
  if (minor === 0 || from === to) return minor;
  const fx = preferences.manualFxRate;
  if (!fx) return null;
  const fromRate = from === fx.base ? 1 : fx.rates[from];
  const toRate = to === fx.base ? 1 : fx.rates[to];
  if (!Number.isFinite(fromRate) || !Number.isFinite(toRate) || fromRate <= 0 || toRate <= 0) return null;
  return Math.round((minor * fromRate) / toRate);
};

/** Lo que suman las cuotas pendientes declaradas al abrir la tarjeta. */
export const openingInstallmentsTotal = (card: CreditCard, currency: string): Minor =>
  (card.openingInstallments ?? [])
    .filter((plan) => plan.currency === currency && !plan.checkpointId)
    .reduce((sum, plan) => sum + plan.amountMinor * plan.count, 0);

export const cardOpeningDebtForCurrency = (card: CreditCard, currency: string): Minor =>
  card.openingDebtMinorByCurrency?.[currency] ?? (currency === card.currency ? card.openingDebtMinor : 0);

/** Desde cuándo se debe la deuda inicial de una moneda. */
export const cardOpeningDate = (card: Pick<CreditCard, "openingAsOf" | "openingDebtSince">, currency: string): string =>
  card.openingDebtSince?.[currency] ?? card.openingAsOf;

// A refund expense returns money: it inverts sign everywhere (balance, debt, composition).
const expenseSign = (m: ExpenseMovement): 1 | -1 => (m.refundOf ? -1 : 1);

// An expense advanced for a shared profile is YOUR outflow but not YOUR consumption:
// the house owes it back, and its own book already counts it. So it stays out of your
// spending analysis, while remaining fully present where it is real — your card's debt,
// your account's balance, your cash out. Anything that answers "what did I spend on"
// has to ask this; anything that answers "what do I owe or hold" must not.
export const isOwnSpend = (m: ExpenseMovement): boolean => m.advanceFor == null;

// A transfer leg belongs to this profile when it has no explicit foreign profileId.
const legIs = (ref: LedgerRef, kind: LedgerRef["kind"], id: string, doc: ProfileDocument): boolean =>
  ref.kind === kind && ref.id === id && (ref.profileId == null || ref.profileId === doc.profileId);

// The currency a movement is denominated in — inherited from the account/card it touches.
export const movementCurrency = (doc: ProfileDocument, m: Movement): string | undefined => {
  if (m.kind === "income") return accountById(doc, m.accountId)?.currency;
  if (m.kind === "expense") return m.paymentMethod === "debit" ? accountById(doc, m.accountId ?? "")?.currency : m.cardCurrency ?? cardById(doc, m.cardId ?? "")?.currency;
  // transfer: denominated in the `from` leg's currency
  return ledgerCurrency(doc, m.from);
};

export const ledgerCurrency = (doc: ProfileDocument, ref: LedgerRef): string | undefined => {
  if (ref.kind === "account") return accountById(doc, ref.id)?.currency;
  if (ref.kind === "card") return ref.currency ?? cardById(doc, ref.id)?.currency;
  if (ref.kind === "loan") return doc.loans?.find((l) => l.id === ref.id)?.currency;
  if (ref.kind === "junta") return doc.juntas?.find((junta) => junta.id === ref.id)?.currency;
  return goalById(doc, ref.id)?.currency;
};

// ---- accounts (ledger) ---------------------------------------------------------

// ---- puntos de partida (retomar desde hoy) -------------------------------------

export type Checkpoint = { date: string; at: number };

/** Lo que un punto de partida ya resume: todo lo fechado antes, y lo del mismo
 *  día que se registró antes de declararlo o que la persona dijo que ya estaba
 *  descontado (`inBalance`). */
export const absorbedBy = (m: Pick<Movement, "date" | "createdAt" | "inBalance" | "inBalanceFrom">, cp: Checkpoint): boolean =>
  compareISO(m.date, cp.date) < 0 || (m.date === cp.date && ((m.createdAt ?? 0) <= cp.at || (m.inBalance === true && cp.at >= (m.inBalanceFrom ?? 0))));

export const sortedCheckpoints = <T extends Checkpoint>(list: readonly T[] | undefined): T[] =>
  [...(list ?? [])].sort((a, b) => compareISO(a.date, b.date) || a.at - b.at);

/** El último punto de partida vigente en `asOf` (sin fecha: el último de todos). */
export const checkpointAt = <T extends Checkpoint>(list: readonly T[] | undefined, asOf?: string): T | undefined => {
  const sorted = sortedCheckpoints(list);
  for (let i = sorted.length - 1; i >= 0; i -= 1) {
    if (!asOf || compareISO(sorted[i]!.date, asOf) <= 0) return sorted[i];
  }
  return undefined;
};

/** Cuánto mueve un movimiento el saldo de una cuenta. */
export const accountDelta = (doc: ProfileDocument, m: Movement, accountId: string): Minor => {
  if (m.kind === "income") return m.accountId === accountId ? m.amountMinor : 0;
  if (m.kind === "expense") return m.paymentMethod === "debit" && m.accountId === accountId ? -m.amountMinor * expenseSign(m) : 0;
  let delta = 0;
  if (legIs(m.from, "account", accountId, doc)) delta -= m.amountMinor;
  if (legIs(m.to, "account", accountId, doc)) delta += m.amountToMinor ?? m.amountMinor;
  return delta;
};

/** Cada punto de partida de una cuenta con lo que la app calculaba en ese
 *  momento y la diferencia: lo que no se registró. Derivado, nunca guardado. */
export interface AccountCheckpointView {
  id: string;
  date: string;
  at: number;
  balanceMinor: Minor;
  computedMinor: Minor;
  gapMinor: Minor;
}
export const accountCheckpointViews = (doc: ProfileDocument, accountId: string): AccountCheckpointView[] => {
  const acc = accountById(doc, accountId);
  if (!acc) return [];
  const sorted = sortedCheckpoints(acc.checkpoints);
  const live = liveMovements(doc);
  return sorted.map((cp, index) => {
    const previous = sorted[index - 1];
    let computedMinor = previous ? previous.balanceMinor : acc.openingBalanceMinor;
    for (const m of live) {
      if (!absorbedBy(m, cp) || (previous && absorbedBy(m, previous))) continue;
      computedMinor += accountDelta(doc, m, accountId);
    }
    return { id: cp.id, date: cp.date, at: cp.at, balanceMinor: cp.balanceMinor, computedMinor, gapMinor: cp.balanceMinor - computedMinor };
  });
};

/* Lo que mueve cada cuenta, sumado día por día, una vez por versión del libro y por
   punto de partida. Un saldo a una fecha se busca aquí en vez de recorrer otra vez
   todos los movimientos: un gráfico pide cientos de fechas del mismo libro. */
interface RunningBalance { dates: string[]; totals: Minor[] }
const runningCache = new WeakMap<ProfileDocument, Map<string, RunningBalance>>();
const runningBalance = (doc: ProfileDocument, accountId: string, cp: Checkpoint | undefined): RunningBalance => {
  let byAccount = runningCache.get(doc);
  if (!byAccount) { byAccount = new Map(); runningCache.set(doc, byAccount); }
  const key = cp ? `${accountId}|${cp.date}|${cp.at}` : accountId;
  let running = byAccount.get(key);
  if (!running) {
    const byDate = new Map<string, Minor>();
    for (const m of liveMovements(doc)) {
      if (cp && absorbedBy(m, cp)) continue;
      const delta = accountDelta(doc, m, accountId);
      if (delta !== 0) byDate.set(m.date, (byDate.get(m.date) ?? 0) + delta);
    }
    const dates = [...byDate.keys()].sort(compareISO);
    let total = 0;
    running = { dates, totals: dates.map((date) => (total += byDate.get(date)!)) };
    byAccount.set(key, running);
  }
  return running;
};

// Derived current balance of one account at `asOf` (default: all time). Single currency.
// Desde un punto de partida, el saldo arranca en lo declarado y sólo suma lo
// que vino después (ver `AccountCheckpoint`).
export const accountBalance = memoLibro((doc: ProfileDocument, accountId: string, asOf?: string): Minor => {
  const acc = accountById(doc, accountId);
  if (!acc) return 0;
  if (asOf && compareISO(asOf, acc.openingAsOf) < 0) return 0;
  const cp = checkpointAt(acc.checkpoints, asOf);
  const { dates, totals } = runningBalance(doc, accountId, cp);
  let low = 0, high = dates.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (!asOf || compareISO(dates[middle]!, asOf) <= 0) low = middle + 1; else high = middle;
  }
  return (cp ? cp.balanceMinor : acc.openingBalanceMinor) + (low > 0 ? totals[low - 1]! : 0);
});

/* Movimientos fechados ANTES de que la cuenta declare que empieza.
 *
 * `accountBalance` devuelve 0 para cualquier fecha anterior al ancla, y es
 * correcto: el saldo inicial ya resume todo lo de antes. Pero entonces un
 * movimiento anterior al ancla no aparece en NINGÚN saldo fechado hasta que
 * llega esa fecha, y la pantalla lo imprime igual en su columna de ingresos.
 * En el libro de prueba de la demo, sus tres cuentas están ancladas al 20 de
 * setiembre y tiene un ingreso de S/ 500.00 del día 10: la tabla del día a
 * día decía «10 sep · Ingresos S/ 500.00 · Saldo S/ 0.00», y el saldo
 * aparecía de la nada el día 20 sin ningún movimiento que lo explicara.
 *
 * La aritmética no cambia. Lo que faltaba era que la cuenta lo dijera, en la
 * pantalla donde se puede corregir: o el ancla se mueve hacia atrás, o el
 * movimiento se refecha. */
export const movementsBeforeOpening = (doc: ProfileDocument, accountId: string): number => {
  const account = accountById(doc, accountId);
  // Con un punto de partida ese mismo día, lo anterior ya está en el saldo declarado.
  if (!account || account.checkpoints?.some((cp) => cp.date === account.openingAsOf)) return 0;
  return liveMovements(doc).filter((m) => {
    if (compareISO(m.date, account.openingAsOf) >= 0) return false;
    if (m.kind === "income") return m.accountId === accountId;
    if (m.kind === "expense") return m.paymentMethod === "debit" && m.accountId === accountId;
    return legIs(m.from, "account", accountId, doc) || legIs(m.to, "account", accountId, doc);
  }).length;
};

/* «A hoy» por defecto (D17, Gonzalo 2026-09-27): sin fecha, los saldos, el
 * patrimonio y «Disponible» cuentan lo que YA pasó. Un ingreso fechado el 30 y
 * registrado el 27 es proyección, no plata en la cuenta; antes se sumaba y el
 * patrimonio de hoy salía inflado. Quien quiera el futuro pasa la fecha. */
export const balancesByCurrency = (doc: ProfileDocument, asOf: string = todayISO()): CurrencyTotals => {
  const totals: CurrencyTotals = {};
  for (const acc of doc.accounts.filter(isLive)) addToTotals(totals, acc.currency, accountBalance(doc, acc.id, asOf));
  return totals;
};

// Spendable account lanes only. CTS and detracciones remain part of net worth, but
// they are not honest "cash on hand" because the user cannot freely use them.
export const isLiquid = (account: Account): boolean => account.liquidity !== "cts" && account.liquidity !== "detracciones";

export const liquidBalancesByCurrency = memoLibro((doc: ProfileDocument, asOf: string = todayISO()): CurrencyTotals => {
  const totals: CurrencyTotals = {};
  for (const acc of doc.accounts.filter((account) => isLive(account) && isLiquid(account))) {
    addToTotals(totals, acc.currency, accountBalance(doc, acc.id, asOf));
  }
  return totals;
});

// Sum of earmark reservations sitting in a given account (integrity: must not exceed balance).
export const earmarkedForAccount = (doc: ProfileDocument, accountId: string): Minor => {
  let sum = 0;
  for (const g of doc.savingsGoals.filter(isLive)) {
    if (g.funding !== "earmark") continue;
    for (const allocation of doc.savingsAllocations.filter(isLive)) {
      if (allocation.goalId !== g.id) continue;
      const sourceAccountId = allocation.accountId ?? g.backingAccountId;
      if (sourceAccountId === accountId) sum += allocation.amountMinor;
    }
  }
  return sum;
};

// The most useful number: what you can actually spend from this account right now.
export const availableReal = (doc: ProfileDocument, accountId: string, today = todayISO()): Minor => {
  const account = accountById(doc, accountId);
  if (!account) return 0;
  if (account.liquidity === "cts" || account.liquidity === "detracciones") return 0;
  // A `today`: un ingreso con fecha futura todavía no se puede gastar (D6).
  return accountBalance(doc, accountId, today) - earmarkedForAccount(doc, accountId);
};

// Accounts whose earmark reservations exceed their real balance (integrity breach).
export interface Overcommit {
  accountId: string;
  earmarkedMinor: Minor;
  realBalanceMinor: Minor;
}
export const overcommittedSavings = (doc: ProfileDocument): Overcommit[] => {
  const out: Overcommit[] = [];
  for (const acc of doc.accounts.filter(isLive)) {
    const earmarked = earmarkedForAccount(doc, acc.id);
    const real = accountBalance(doc, acc.id);
    if (earmarked > 0 && earmarked > real) out.push({ accountId: acc.id, earmarkedMinor: earmarked, realBalanceMinor: real });
  }
  return out;
};

// ---- credit cards --------------------------------------------------------------

// The statement a charge falls into: the first close day >= the charge date. A charge
// AFTER the cut rolls to next month's statement (the real-world subtlety). Returns the
// ISO close date, which doubles as a stable cycle id.
export const statementCloseOf = (dateISO: string, closingDay: number): string => {
  const day = dayOfMonth(dateISO);
  return day <= closingDay ? dayInMonthOf(dateISO, closingDay) : dayInMonthOf(addMonths(dateISO, 1), closingDay);
};

// The dated close that bills the statement of a given financial month (YYYY-MM).
const statementCloseOfMonth = (monthKey: string, closingDay: number): string => dayInMonthOf(`${monthKey}-01`, closingDay);

/* Los días de la tarjeta, en el mes del estado que se pregunta. Una tarjeta que
 * nunca cambió de días responde siempre lo mismo que `closingDay` y `dueDay`. */
type CardCycle = Pick<CreditCard, "closingDay" | "dueDay" | "pastCycles" | "statements">;
/** El estado del banco que anotó la persona para un cierre, si lo anotó. */
export const cardStatementOf = (card: Pick<CreditCard, "statements">, closeISO: string): CardStatementRecord | undefined =>
  card.statements?.find((statement) => monthKeyOf(statement.closeOn) === monthKeyOf(closeISO));
export const cardDaysIn = (card: CardCycle, monthKey: string): { closingDay: number; dueDay: number } =>
  [...(card.pastCycles ?? [])].sort((a, b) => compareISO(a.until, b.until)).find((past) => compareISO(monthKey, past.until) <= 0) ?? card;
/** El cierre del estado de un mes (YYYY-MM). */
export const cardCloseOfMonth = (card: CardCycle, monthKey: string): string => statementCloseOfMonth(monthKey, cardDaysIn(card, monthKey).closingDay);
/** El cierre que factura lo de una fecha: el primero en esa fecha o después. */
export const cardCloseOf = (card: CardCycle, dateISO: string): string => {
  const own = cardCloseOfMonth(card, monthKeyOf(dateISO));
  return compareISO(dateISO, own) <= 0 ? own : cardCloseOfMonth(card, shiftMonthKey(monthKeyOf(dateISO), 1));
};
/** El último cierre que ya ocurrió; si hoy es día de cierre, ese ya cuenta. */
export const cardLastClose = (card: CardCycle, today: string): string => {
  const own = cardCloseOfMonth(card, monthKeyOf(today));
  return compareISO(own, today) <= 0 ? own : cardCloseOfMonth(card, shiftMonthKey(monthKeyOf(today), -1));
};
/** Cuándo se paga el estado que cerró en una fecha. */
export const cardDueForClose = (card: CardCycle, closeISO: string): string =>
  cardStatementOf(card, closeISO)?.dueOn ?? dueDateForClose(closeISO, cardDaysIn(card, monthKeyOf(closeISO)).dueDay);

const shiftMonthKey = (monthKey: string, months: number): string => monthKeyOf(addMonths(`${monthKey}-01`, months));
/** Cuántos meses hay de una clave AAAA-MM a otra. Negativo si la segunda es
 *  anterior. */
export const monthsBetweenKeys = (from: string, to: string): number => {
  const [y1, m1] = from.split("-").map(Number);
  const [y2, m2] = to.split("-").map(Number);
  if (!Number.isFinite(y1) || !Number.isFinite(y2)) return Number.NaN;
  return (y2 - y1) * 12 + (m2 - m1);
};

// What the card is actually owed for a purchase: the amount plus any agreed
// installment interest. The interest is part of the debt from the moment the plan is
// agreed — it is not a future event.
const financedAmountOf = (m: ExpenseMovement): Minor => m.amountMinor + (m.installments?.interestMinor ?? 0);

// One billable line on a card statement. A plain purchase bills ONCE, at the close of
// its own cycle. An installment purchase bills once per quota, at the close of each
// quota's month — which is what the bank actually charges, even though the whole
// purchase consumed the credit line on day one. That distinction is the reason
// "pago de este mes" and "deuda total" are different numbers.
export interface CardCharge {
  movementId: string;
  label: string;
  purchaseDate: string;
  billedOn: string; // ISO date of the statement close that bills this line
  amountMinor: Minor; // signed: refunds are negative
  currency: string;
  installment?: { index: number; count: number };
  /** La categoría del gasto; las cuotas que venían con la tarjeta no tienen. */
  categoryId?: string;
  /** Anterior al último punto de partida: la deuda declarada ya lo resume.
   *  Se conserva para el calendario de cuotas (Compromisos), pero no entra en
   *  el reparto de la deuda salvo que sea `carried`. */
  absorbed?: boolean;
  /** Cuota anterior a un punto de partida que todavía no se factura: ya está
   *  dentro de la deuda declarada, y aquí sólo dice CUÁNDO se cobra. */
  carried?: boolean;
}

/* Quita `minor` de las cuotas empezando por la ÚLTIMA. Así reduce el plazo, que
 * es lo que hace un pago anticipado (Reglamento de Tarjetas de la SBS, art. 5,
 * num. 9.3): la cuota del próximo mes sigue siendo la misma y el plan termina
 * antes. Devuelve lo que no cupo. */
const cutFromEnd = (amounts: Minor[], minor: Minor, allowed: (index: number) => boolean): Minor => {
  let left = minor;
  for (let i = amounts.length - 1; i >= 0 && left > 0; i -= 1) {
    if (!allowed(i) || amounts[i]! <= 0) continue;
    const cut = Math.min(amounts[i]!, left);
    amounts[i]! -= cut;
    left -= cut;
  }
  return left;
};

/** Devoluciones a la tarjeta de cada compra en cuotas, de la más antigua a la más nueva. */
const refundsByPlan = (doc: ProfileDocument, cardId: string): Map<string, ExpenseMovement[]> => {
  const plans = new Set(liveExpenses(doc)
    .filter((m) => m.paymentMethod === "credit" && m.cardId === cardId && !m.refundOf && (m.installments?.count ?? 1) > 1)
    .map((m) => m.id));
  const out = new Map<string, ExpenseMovement[]>();
  if (plans.size === 0) return out;
  for (const m of liveExpenses(doc)) {
    if (!m.refundOf || !plans.has(m.refundOf) || m.paymentMethod !== "credit" || m.cardId !== cardId || (m.installments?.count ?? 1) > 1) continue;
    out.set(m.refundOf, [...(out.get(m.refundOf) ?? []), m]);
  }
  for (const list of out.values()) list.sort((a, b) => compareISO(a.date, b.date) || a.createdAt - b.createdAt);
  return out;
};

/* Una compra en cuotas devuelta: lo devuelto sale de las cuotas que todavía no
 * se facturan, de la última hacia atrás. Cada banco lo reparte a su manera y no
 * hay regla pública, así que se elige lo prudente: la próxima cuota se sigue
 * mostrando como por pagar. Si se devolvió TODA la compra, el interés de las
 * cuotas que no llegaron a facturarse tampoco se cobra. */
interface PlanRefund {
  shares: Minor[];
  waivedInterestMinor: Minor;
  waivedOn?: string;
}
const applyPlanRefunds = (m: ExpenseMovement, closes: string[], refunds: ExpenseMovement[], card: CreditCard): PlanRefund => {
  const shares = splitMinor(financedAmountOf(m), m.installments!.count);
  const cp = checkpointAt(card.checkpoints);
  const planAbsorbed = cp != null && absorbedBy(m, cp);
  const carryAfter = cp ? checkpointOpenClose(card, cp.date) : undefined;
  for (const refund of refunds) {
    /* Compra resumida por un punto de partida y devolución posterior: de esa
       compra sólo siguen vivas las cuotas que el punto de partida arrastra. */
    const from = planAbsorbed && !absorbedBy(refund, cp!) && carryAfter && compareISO(carryAfter, refund.date) > 0 ? carryAfter : refund.date;
    cutFromEnd(shares, refund.amountMinor, (i) => compareISO(closes[i]!, from) > 0);
  }
  const last = refunds.at(-1)!;
  const refunded = refunds.reduce((sum, refund) => sum + refund.amountMinor, 0);
  let waivedInterestMinor = 0;
  if (refunded >= m.amountMinor && !(planAbsorbed && !absorbedBy(last, cp!))) {
    shares.forEach((share, i) => {
      if (compareISO(closes[i]!, last.date) <= 0) return;
      waivedInterestMinor += share;
      shares[i] = 0;
    });
  }
  return { shares, waivedInterestMinor, waivedOn: waivedInterestMinor > 0 ? last.date : undefined };
};

const planCloses = (m: ExpenseMovement, card: CreditCard): string[] =>
  Array.from({ length: m.installments!.count }, (_, index) => cardCloseOfMonth(card, shiftMonthKey(m.installments!.startMonth, index)));

const planRefundsCache = new WeakMap<ProfileDocument, Map<string, Map<string, PlanRefund>>>();
/** Por tarjeta: cómo quedó cada compra en cuotas que tuvo devoluciones. */
const planRefundsOf = (doc: ProfileDocument, card: CreditCard): Map<string, PlanRefund> => {
  let byCard = planRefundsCache.get(doc);
  if (!byCard) { byCard = new Map(); planRefundsCache.set(doc, byCard); }
  let plans = byCard.get(card.id);
  if (!plans) {
    plans = new Map();
    const refunds = refundsByPlan(doc, card.id);
    if (refunds.size > 0) for (const m of liveExpenses(doc)) {
      const list = refunds.get(m.id);
      if (list) plans.set(m.id, applyPlanRefunds(m, planCloses(m, card), list, card));
    }
    byCard.set(card.id, plans);
  }
  return plans;
};

const chargeLabelOf = (_doc: ProfileDocument, m: ExpenseMovement, catName: Map<string, string>): string =>
  m.note?.trim() || catName.get(m.categoryId) || "Consumo";

// Every billable line of a card, in billing order. The single source of truth for the
// statement split (current / next / future) and for the installment schedule.
const computeCardCharges = (doc: ProfileDocument, cardId: string, currency?: string): CardCharge[] => {
  const card = cardById(doc, cardId);
  if (!card) return [];
  const catName = new Map(doc.categories.map((c) => [c.id, c.name]));
  const out: CardCharge[] = [];
  /* Con un punto de partida, lo de antes ya está en la deuda declarada. Se
     marca `absorbed` (el plan de cuotas sigue entero para Compromisos), y de
     ello sólo cuenta para la deuda lo que se factura DESPUÉS del estado
     abierto de ese día —`carried`—, para que cada cuota caiga en su mes. */
  const cp = checkpointAt(card.checkpoints);
  const carryAfter = cp ? checkpointOpenClose(card, cp.date) : undefined;
  const keep = (charge: CardCharge, absorbed: boolean) => {
    if (!absorbed) { out.push(charge); return; }
    out.push({ ...charge, absorbed: true, carried: carryAfter != null && compareISO(charge.billedOn, carryAfter) > 0 });
  };
  /* Las cuotas que ya venían con la tarjeta se facturan con la MISMA regla
     que las de una compra registrada aquí: una por estado de cuenta, desde el
     mes que el plan declara. Entran como líneas normales para que el reparto
     current/next/future no tenga que saber de dónde salieron. */
  for (const plan of card.openingInstallments ?? []) {
    if (currency != null && plan.currency !== currency) continue;
    // Las de un punto de partida que se quitó se van con él.
    if (plan.checkpointId && !card.checkpoints?.some((one) => one.id === plan.checkpointId)) continue;
    for (let index = 0; index < plan.count; index += 1) {
      keep({
        movementId: `apertura:${plan.id}`,
        label: plan.label,
        purchaseDate: card.openingAsOf,
        billedOn: cardCloseOfMonth(card, shiftMonthKey(plan.startMonth, index)),
        amountMinor: plan.amountMinor,
        currency: plan.currency,
        installment: { index: index + 1, count: plan.count }
      }, cp != null);
    }
  }
  /* Las cuotas salen enteras: lo que les quitan las devoluciones y los pagos
     anticipados tiene fecha, y lo aplica `cardAllocation` en orden. */
  const planRefunds = new Set([...refundsByPlan(doc, cardId).values()].flat().map((refund) => refund.id));
  for (const m of liveMovements(doc)) {
    if (m.kind !== "expense" || m.paymentMethod !== "credit" || m.cardId !== cardId || planRefunds.has(m.id)) continue;
    const absorbed = cp != null && absorbedBy(m, cp);
    const lane = movementCurrency(doc, m) ?? card.currency;
    if (currency != null && lane !== currency) continue;
    const label = chargeLabelOf(doc, m, catName);
    const sign = expenseSign(m);
    const plan = m.installments;
    if (plan && plan.count > 1) {
      splitMinor(financedAmountOf(m), plan.count).forEach((share, index) => {
        keep({
          movementId: m.id,
          label,
          purchaseDate: m.date,
          billedOn: cardCloseOfMonth(card, shiftMonthKey(plan.startMonth, index)),
          amountMinor: share * sign,
          currency: lane,
          installment: { index: index + 1, count: plan.count },
          categoryId: m.categoryId
        }, absorbed);
      });
    } else {
      keep({
        movementId: m.id,
        label,
        purchaseDate: m.date,
        billedOn: cardCloseOf(card, m.date),
        amountMinor: financedAmountOf(m) * sign,
        currency: lane,
        categoryId: m.categoryId
      }, absorbed);
    }
  }
  return out.sort((a, b) => compareISO(a.billedOn, b.billedOn) || compareISO(a.purchaseDate, b.purchaseDate));
};

/* El reparto de cargos por estado se pide varias veces por tarjeta en cada
   lectura (deuda, estado cerrado, abierto, cuotas futuras, libro de la tarjeta):
   una vez por versión del documento basta. */
const chargesCache = new WeakMap<ProfileDocument, Map<string, CardCharge[]>>();
/** Los cargos que forman la deuda de hoy: sin lo que ya resume un punto de
 *  partida, salvo las cuotas que todavía no se facturan. */
export const billableCharges = (doc: ProfileDocument, cardId: string, currency?: string): CardCharge[] =>
  cardCharges(doc, cardId, currency).filter((charge) => (!charge.absorbed || charge.carried) && charge.amountMinor !== 0);

export const cardCharges = (doc: ProfileDocument, cardId: string, currency?: string): CardCharge[] => {
  let byKey = chargesCache.get(doc);
  if (!byKey) { byKey = new Map(); chargesCache.set(doc, byKey); }
  const key = `${cardId}|${currency ?? ""}`;
  let charges = byKey.get(key);
  if (!charges) { charges = computeCardCharges(doc, cardId, currency); byKey.set(key, charges); }
  return charges;
};

/** El cierre del estado que queda ABIERTO el día de un punto de partida. */
const checkpointOpenClose = (card: CreditCard, dateISO: string): string =>
  cardCloseOf(card, addDays(cardLastClose(card, dateISO), 1));

/** Cómo estaban las cuotas de una tarjeta el día de su último punto de partida. */
interface QuotasAtCheckpoint {
  /** Lo que ya les habían quitado los pagos anticipados, por `movementId:índice`. */
  cuts: Map<string, Minor>;
  /** Lo que ya les habían quitado las devoluciones, con la misma clave. */
  refundCuts: Map<string, Minor>;
  refundedToQuotas: Map<string, Minor>;
  /** Lo declarado para el estado abierto. Negativo si había saldo a favor. */
  looseMinor: Minor;
}
const quotasAtCheckpointCache = new WeakMap<ProfileDocument, Map<string, QuotasAtCheckpoint | null>>();
/** Un punto de partida declara cuánto se debe, no cómo quedaron las cuotas: eso
 *  se lee del libro tal como estaba ESE día. Sin esto, las cuotas que un pago
 *  anticipado ya había quitado volvían al ajustar la deuda y, como no cabían en
 *  lo declarado, el próximo pago salía en cero. `null` si no arrastra cuotas. */
const quotasAtCheckpoint = (doc: ProfileDocument, card: CreditCard, lane: string): QuotasAtCheckpoint | null => {
  const cp = checkpointAt(card.checkpoints);
  if (!cp) return null;
  let byKey = quotasAtCheckpointCache.get(doc);
  if (!byKey) { byKey = new Map(); quotasAtCheckpointCache.set(doc, byKey); }
  const key = `${card.id}|${lane}`;
  const known = byKey.get(key);
  if (known !== undefined) return known;
  const read = (): QuotasAtCheckpoint | null => {
    const charges = cardCharges(doc, card.id, lane);
    if (!charges.some((charge) => charge.carried)) return null;
    const before: ProfileDocument = {
      ...doc,
      creditCards: doc.creditCards.map((item) => (item.id === card.id ? { ...item, checkpoints: item.checkpoints?.filter((one) => one.id !== cp.id) } : item)),
      movements: doc.movements.filter((m) => absorbedBy(m, cp))
    };
    const past = cardAllocation(before, card.id, lane, cp.date);
    const cuts = new Map(past.cuts);
    const openClose = checkpointOpenClose(card, cp.date);
    const lastClose = cardLastClose(card, cp.date);
    const quotas = charges.filter((charge) => charge.absorbed && charge.installment).map((charge) => {
      const id = `${charge.movementId}:${charge.installment!.index}`;
      return { id, carried: charge.carried === true, open: compareISO(charge.billedOn, lastClose) > 0 && compareISO(charge.billedOn, openClose) <= 0, amountMinor: charge.amountMinor - (cuts.get(id) ?? 0) - (past.refundCuts.get(id) ?? 0) };
    });
    const sum = (pick: (quota: typeof quotas[number]) => boolean) => quotas.reduce((total, quota) => total + (pick(quota) ? quota.amountMinor : 0), 0);
    const carriedMinor = sum((quota) => quota.carried);
    const total = cp.debtMinorByCurrency[lane] ?? 0;
    const statement = Math.max(0, Math.min(total, cp.statementMinorByCurrency?.[lane] ?? 0));
    const rest = total - statement;
    const openMinor = cardDebt(before, card.id, cp.date, lane) - currentStatementBalance(before, card.id, cp.date, lane) - past.charges.reduce((sum, charge) => sum + (compareISO(charge.billedOn, openClose) > 0 ? charge.amountMinor : 0), 0);
    let looseMinor = rest - carriedMinor;
    if (looseMinor < Math.min(0, openMinor)) {
      /* Lo declarado no alcanza para las cuotas que faltaban: se adelantaron sin
         registrarlo. Salen del final y la de este estado sigue por pagar. */
      looseMinor = Math.max(0, Math.min(rest, openMinor, sum((quota) => quota.open)));
      let excess = carriedMinor - (rest - looseMinor);
      const carried = quotas.filter((quota) => quota.carried);
      const amounts = carried.map((quota) => quota.amountMinor);
      excess = cutFromEnd(amounts, excess, () => true);
      carried.forEach((quota, i) => { if (amounts[i] !== quota.amountMinor) cuts.set(quota.id, (cuts.get(quota.id) ?? 0) + quota.amountMinor - amounts[i]!); });
      looseMinor -= excess;
    }
    return { cuts, refundCuts: past.refundCuts, refundedToQuotas: past.refundedToQuotas, looseMinor };
  };
  const value = read();
  byKey.set(key, value);
  return value;
};

/** La deuda «suelta» con la que arranca la tarjeta: la de apertura, o la del
 *  último punto de partida repartida entre el estado ya cerrado y el abierto.
 *  Las cuotas pactadas van aparte, por `cardCharges`. */
export interface CardOpeningPart { amountMinor: Minor; billedOn: string; date: string; label: string; overdueSince?: string }
/** El cierre cuyo pago ya había vencido en esa fecha. */
const closeOverdueOn = (card: CreditCard, dueOn: string): string => {
  let close = cardLastClose(card, dueOn);
  for (let guard = 0; guard < 4 && compareISO(cardDueForClose(card, close), dueOn) > 0; guard += 1) close = cardLastClose(card, addDays(close, -1));
  return close;
};
/** Aparta lo que ya estaba vencido al registrar: lo cobró un estado anterior,
 *  no el que estaba abierto ese día. El total no cambia. */
const splitOverdue = (card: CreditCard, parts: CardOpeningPart[], overdue: OpeningOverdue | undefined, lane: string): CardOpeningPart[] => {
  let left = Math.min(overdue?.minorByCurrency[lane] ?? 0, parts.reduce((sum, part) => sum + Math.max(0, part.amountMinor), 0));
  if (!overdue || left <= 0) return parts;
  const late: CardOpeningPart = { amountMinor: left, billedOn: closeOverdueOn(card, overdue.dueOn), date: overdue.dueOn, label: "Deuda vencida al registrar", overdueSince: overdue.dueOn };
  const rest = parts.map((part) => {
    const taken = Math.min(left, Math.max(0, part.amountMinor));
    left -= taken;
    return { ...part, amountMinor: part.amountMinor - taken };
  }).filter((part) => part.amountMinor !== 0);
  return [late, ...rest];
};
export const cardOpeningParts = (doc: ProfileDocument, card: CreditCard, lane: string): CardOpeningPart[] => {
  const cp = checkpointAt(card.checkpoints);
  const since = cardOpeningDate(card, lane);
  if (!cp) {
    return splitOverdue(card, [{ amountMinor: cardOpeningDebtForCurrency(card, lane), billedOn: cardCloseOf(card, since), date: since, label: "Deuda anterior al registro" }], card.openingOverdue, lane);
  }
  const total = cp.debtMinorByCurrency[lane] ?? 0;
  // Una moneda habilitada después de ese punto de partida se debe desde ese día.
  const from = compareISO(since, cp.date) > 0 ? since : cp.date;
  const statement = Math.max(0, Math.min(total, cp.statementMinorByCurrency?.[lane] ?? 0));
  const quotas = quotasAtCheckpoint(doc, card, lane);
  const loose = quotas ? quotas.looseMinor : Math.max(0, total - statement);
  return splitOverdue(card, [
    { amountMinor: statement, billedOn: cardLastClose(card, cp.date), date: cp.date, label: "Estado cerrado al retomar" },
    { amountMinor: loose, billedOn: checkpointOpenClose(card, from), date: from, label: "Deuda al retomar" }
  ].filter((part) => part.amountMinor !== 0), cp.overdue, lane);
};

/** Un pago a la tarjeta cuenta si no lo resume ya el último punto de partida. */
const cardPaymentCounts = (card: CreditCard, m: Movement): boolean => {
  const cp = checkpointAt(card.checkpoints);
  return !cp || !absorbedBy(m, cp);
};

export interface CardCheckpointView {
  id: string;
  date: string;
  at: number;
  currency: string;
  debtMinor: Minor;
  computedMinor: Minor;
  gapMinor: Minor;
}
/** Cada punto de partida de la tarjeta, por moneda, con la deuda que la app
 *  calculaba en ese momento y la diferencia. */
export const cardCheckpointViews = (doc: ProfileDocument, cardId: string): CardCheckpointView[] => {
  const card = cardById(doc, cardId);
  if (!card) return [];
  const sorted = sortedCheckpoints(card.checkpoints);
  const live = liveMovements(doc);
  const out: CardCheckpointView[] = [];
  sorted.forEach((cp, index) => {
    const previous = sorted[index - 1];
    for (const lane of Object.keys(cp.debtMinorByCurrency)) {
      let computedMinor = previous ? previous.debtMinorByCurrency[lane] ?? 0 : cardOpeningDebtForCurrency(card, lane) + openingInstallmentsTotal(card, lane);
      for (const m of live) {
        if (!absorbedBy(m, cp) || (previous && absorbedBy(m, previous))) continue;
        if (m.kind === "expense" && m.paymentMethod === "credit" && m.cardId === cardId && movementCurrency(doc, m) === lane) computedMinor += financedAmountOf(m) * expenseSign(m);
        else if (m.kind === "transfer" && legIs(m.to, "card", cardId, doc) && ledgerCurrency(doc, m.to) === lane) computedMinor -= m.amountToMinor ?? m.amountMinor;
      }
      /* Con la compra en cuotas devuelta entera, `cardDebt` ya no cobraba el
         interés que faltaba: contarlo aquí inventaba una diferencia. */
      for (const [planId, refund] of planRefundsOf(doc, card)) {
        const plan = live.find((m) => m.id === planId)!;
        const last = refundsByPlan(doc, cardId).get(planId)!.at(-1)!;
        if (refund.waivedInterestMinor <= 0 || movementCurrency(doc, plan) !== lane || !absorbedBy(last, cp) || (previous && (absorbedBy(plan, previous) || absorbedBy(last, previous)))) continue;
        computedMinor -= refund.waivedInterestMinor;
      }
      const debtMinor = cp.debtMinorByCurrency[lane] ?? 0;
      out.push({ id: cp.id, date: cp.date, at: cp.at, currency: lane, debtMinor, computedMinor, gapMinor: debtMinor - computedMinor });
    }
  });
  return out;
};

// Accumulated debt: opening + financed credit charges − payments (transfers to the
// card), at `asOf`. An installment purchase consumes the whole line on its purchase
// date (that is how the issuer reserves it), so debt is NOT amortized here — only the
// statement split below is.
export const cardDebt = memoLibro((doc: ProfileDocument, cardId: string, asOf?: string, currency?: string): Minor => {
  const card = cardById(doc, cardId);
  if (!card) return 0;
  if (asOf && compareISO(asOf, card.openingAsOf) < 0) return 0;
  const lane = currency ?? card.currency;
  const within = upTo(asOf);
  const cp = checkpointAt(card.checkpoints, asOf);
  // Antes de habilitar una moneda, su deuda inicial todavía no estaba.
  const owed = !asOf || compareISO(asOf, cardOpeningDate(card, lane)) >= 0;
  let debt = cp ? (owed ? cp.debtMinorByCurrency[lane] ?? 0 : 0) : (owed ? cardOpeningDebtForCurrency(card, lane) : 0) + openingInstallmentsTotal(card, lane);
  for (const [planId, refund] of planRefundsOf(doc, card)) {
    if (!refund.waivedOn || !within(refund.waivedOn)) continue;
    const plan = doc.movements.find((m) => m.id === planId)!;
    if ((cp && absorbedBy(plan, cp)) || movementCurrency(doc, plan) !== lane) continue;
    debt -= refund.waivedInterestMinor;
  }
  for (const m of liveMovements(doc)) {
    if (!within(m.date)) continue;
    if (cp && absorbedBy(m, cp)) continue;
    if (m.kind === "expense" && m.paymentMethod === "credit" && m.cardId === cardId && movementCurrency(doc, m) === lane) debt += financedAmountOf(m) * expenseSign(m);
    else if (m.kind === "transfer" && legIs(m.to, "card", cardId, doc) && ledgerCurrency(doc, m.to) === lane) debt -= m.amountToMinor ?? m.amountMinor;
  }
  return debt;
});

export const cardDebtByCurrency = (doc: ProfileDocument, cardId: string, asOf?: string): CurrencyTotals => {
  const card = cardById(doc, cardId);
  if (!card) return {};
  return Object.fromEntries(cardCurrencies(card).map((currency) => [currency, cardDebt(doc, cardId, asOf, currency)]));
};

export const cardDebtInLineCurrency = (doc: ProfileDocument, cardId: string, asOf?: string): Minor | null => {
  const card = cardById(doc, cardId);
  if (!card) return null;
  const lineCurrency = cardLineCurrency(card);
  let total = 0;
  for (const currency of cardCurrencies(card)) {
    const converted = convertMinor(cardDebt(doc, cardId, asOf, currency), currency, lineCurrency, doc.preferences);
    if (converted == null) return null;
    total += converted;
  }
  return total;
};

export const utilization = (doc: ProfileDocument, cardId: string): number | null => {
  const card = cardById(doc, cardId);
  if (!card) return null;
  const limit = card.creditLimitMinor;
  if (limit <= 0) return null;
  const debt = cardDebtInLineCurrency(doc, cardId);
  return debt == null ? null : debt / limit;
};

export const availableCredit = (doc: ProfileDocument, cardId: string): Minor | null => {
  const card = cardById(doc, cardId);
  if (!card) return null;
  const debt = cardDebtInLineCurrency(doc, cardId);
  return debt == null ? null : Math.max(0, card.creditLimitMinor - debt);
};

/* Qué hace un pago que pasa de lo que se debe hoy (dic. 2026).
 *
 * Pagar S/ 600 cuando el estado cobra S/ 100 no borra las cuotas de los
 * próximos cinco meses: la regla de la SBS (Reglamento de Tarjetas, art. 5,
 * num. 9.3) manda el exceso primero a los consumos sin cuotas y, si lo que
 * sobra pasa de DOS cuotas, lo toma como pago anticipado y quita cuotas del
 * final, empezando por la compra de tasa más alta y, a igual tasa, la más
 * antigua. Con dos cuotas o menos queda a favor para lo que se facture después.
 *
 * La app restaba siempre de lo más próximo: decía «el mes que viene no pagas
 * nada» y la hoja de Cuotas seguía contando las once. Aquí el pago recorta las
 * cuotas una sola vez y todas las lecturas parten de ese mismo calendario.
 * Quien le pidió otra cosa a su banco lo dice al pagar (`excessTo`). */
export interface PrepaidPlan { movementId: string; label: string; cutMinor: Minor; removedCount: number }
export interface CardAllocation {
  /** Los cargos que cuentan para la deuda, con las cuotas ya recortadas. */
  charges: CardCharge[];
  /** Cuánto de los pagos se fue en quitar cuotas: ya no descuenta estados. */
  prepaidMinor: Minor;
  /** Lo recortado por pago, `movementId:índice` → céntimos. */
  cuts: Map<string, Minor>;
  /** Lo que las devoluciones le quitaron a cada cuota, con la misma clave. */
  refundCuts: Map<string, Minor>;
  /** Por devolución, cuánto se fue en quitar cuotas. */
  refundedToQuotas: Map<string, Minor>;
}
type CardPayment = Pick<TransferMovement, "date" | "createdAt" | "excessTo"> & { minor: Minor };

const allocatePayments = (doc: ProfileDocument, card: CreditCard, lane: string, payments: CardPayment[], today: string): CardAllocation => {
  const all = cardCharges(doc, card.id, lane);
  const counts = (charge: CardCharge) => !charge.absorbed || charge.carried === true;
  const refunds = [...refundsByPlan(doc, card.id)].flatMap(([planId, list]) => {
    const plan = doc.movements.find((m): m is ExpenseMovement => m.id === planId && m.kind === "expense")!;
    return movementCurrency(doc, plan) === lane ? list.filter((refund) => compareISO(refund.date, today) <= 0).map((refund) => ({ plan, refund, list, last: refund === list.at(-1) })) : [];
  });
  const none: CardAllocation = { charges: all.filter((charge) => counts(charge) && charge.amountMinor !== 0), prepaidMinor: 0, cuts: new Map(), refundCuts: new Map(), refundedToQuotas: new Map() };
  const canPrepay = payments.length > 0 && all.some((charge) => charge.installment && charge.amountMinor > 0 && compareISO(charge.billedOn, payments[0]!.date) > 0);
  // Lo que ya les había pasado a las cuotas el día del último punto de partida.
  const past = quotasAtCheckpoint(doc, card, lane);
  if (refunds.length === 0 && !canPrepay && !past) return none;

  const pastCut = (cuts: ReadonlyMap<string, Minor> | undefined, charge: CardCharge) => (charge.absorbed && charge.installment ? cuts?.get(`${charge.movementId}:${charge.installment.index}`) ?? 0 : 0);
  const byRefund = all.map((charge) => pastCut(past?.refundCuts, charge));
  const amounts = all.map((charge, i) => charge.amountMinor - byRefund[i]! - pastCut(past?.cuts, charge));
  /** Lo devuelto que no cupo en las cuotas: un abono suelto en su estado. */
  const loose: CardCharge[] = [];
  const refundedToQuotas = new Map<string, Minor>(past?.refundedToQuotas);
  const cp = checkpointAt(card.checkpoints);
  const carryAfter = cp ? checkpointOpenClose(card, cp.date) : undefined;
  const parts = cardOpeningParts(doc, card, lane);
  const interestRate = new Map<string, number>();
  for (const m of liveExpenses(doc)) if (m.installments?.interestMinor) interestRate.set(m.id, m.installments.interestMinor / m.amountMinor / m.installments.count);
  let paidMinor = 0;
  let prepaidMinor = 0;

  const applyRefund = ({ plan, refund, list, last }: (typeof refunds)[number]) => {
    const planAbsorbed = cp != null && absorbedBy(plan, cp);
    const refundAbsorbed = cp != null && absorbedBy(refund, cp);
    const from = planAbsorbed && !refundAbsorbed && carryAfter && compareISO(carryAfter, refund.date) > 0 ? carryAfter : refund.date;
    const open = (i: number) => all[i]!.movementId === plan.id && compareISO(all[i]!.billedOn, from) > 0;
    const before = [...amounts];
    let left = cutFromEnd(amounts, refund.amountMinor, open);
    refundedToQuotas.set(refund.id, refund.amountMinor - left);
    const complete = last && list.reduce((sum, one) => sum + one.amountMinor, 0) >= plan.amountMinor;
    if (complete && !(planAbsorbed && !refundAbsorbed)) {
      let waived = 0;
      amounts.forEach((amount, i) => { if (open(i)) { waived += amount; amounts[i] = 0; } });
      /* El interés que ya no corre es el mismo se haya adelantado o no: lo que un
         adelanto previo ya había cubierto de él vuelve como abono. */
      if (!planAbsorbed) left += (planRefundsOf(doc, card).get(plan.id)?.waivedInterestMinor ?? 0) - waived;
    }
    amounts.forEach((amount, i) => { byRefund[i]! += before[i]! - amount; });
    if (left > 0 && !refundAbsorbed) loose.push({
      movementId: refund.id, label: refund.note?.trim() || doc.categories.find((category) => category.id === refund.categoryId)?.name || "Consumo",
      purchaseDate: refund.date, billedOn: cardCloseOf(card, refund.date), amountMinor: -left, currency: lane, categoryId: refund.categoryId
    });
  };

  const applyPayment = (payment: CardPayment) => {
    /* Lo que se debía ese día sin contar cuotas por venir: los estados ya
       cerrados y los consumos sueltos del estado abierto. */
    let owed = parts.filter((part) => compareISO(part.date, payment.date) <= 0).reduce((sum, part) => sum + part.amountMinor, 0);
    /* Lo abierto va aparte: una devolución más grande que los consumos de ese
       estado es saldo a favor del próximo y no paga lo que ya cerró. Restada
       aquí, el pago de la cuota de hoy parecía un exceso y quitaba cuotas (DEU-42). */
    let open = 0;
    all.forEach((charge, i) => {
      if (!counts(charge)) return;
      if (compareISO(charge.billedOn, payment.date) <= 0) owed += amounts[i]!;
      else if (!charge.installment && compareISO(charge.purchaseDate, payment.date) <= 0) open += amounts[i]!;
    });
    for (const charge of loose) {
      if (compareISO(charge.billedOn, payment.date) <= 0) owed += charge.amountMinor;
      else open += charge.amountMinor;
    }
    owed += Math.max(0, open);
    const pending = owed - (paidMinor - prepaidMinor);
    paidMinor += payment.minor;
    let excess = Math.min(payment.minor, payment.minor - pending);
    if (excess < 0 || payment.excessTo === "next") return;
    const plans = new Map<string, number[]>();
    all.forEach((charge, i) => {
      if (!counts(charge) || !charge.installment || amounts[i]! <= 0 || compareISO(charge.purchaseDate, payment.date) > 0 || compareISO(charge.billedOn, payment.date) <= 0) return;
      plans.set(charge.movementId, [...(plans.get(charge.movementId) ?? []), i]);
    });
    const order = [...plans].sort(([a, ai], [b, bi]) => (interestRate.get(b) ?? 0) - (interestRate.get(a) ?? 0)
      || compareISO(all[ai[0]!]!.purchaseDate, all[bi[0]!]!.purchaseDate) || a.localeCompare(b));
    // Si con el saldo a favor de antes alcanza para todas, la deuda quedó en cero: no hay cuota que esperar.
    const unbilled = order.reduce((sum, [, indexes]) => sum + indexes.reduce((own, i) => own + amounts[i]!, 0), 0);
    const paidInFull = payment.minor - pending >= unbilled;
    if (paidInFull) {
      excess = unbilled;
      // La del estado abierto que un punto de partida ya resume también quedó pagada.
      all.forEach((charge, i) => { if (!counts(charge) && charge.installment && amounts[i]! > 0 && compareISO(charge.billedOn, payment.date) > 0) amounts[i] = 0; });
    }
    for (const [, indexes] of order) {
      if (!paidInFull && excess <= 2 * amounts[indexes[0]!]!) break;
      const own = new Set(indexes);
      const left = cutFromEnd(amounts, excess, (i) => own.has(i));
      prepaidMinor += excess - left;
      excess = left;
    }
  };

  // En el orden en que pasaron: una devolución no cambia lo que un pago anterior ya hizo.
  [
    ...refunds.filter((entry) => !past || !absorbedBy(entry.refund, cp!)).map((entry) => ({ date: entry.refund.date, at: entry.refund.createdAt, apply: () => applyRefund(entry) })),
    ...payments.map((payment) => ({ date: payment.date, at: payment.createdAt, apply: () => applyPayment(payment) }))
  ].sort((a, b) => compareISO(a.date, b.date) || a.at - b.at).forEach((event) => event.apply());

  const cuts = new Map<string, Minor>();
  const refundCuts = new Map<string, Minor>();
  all.forEach((charge, i) => {
    if (!charge.installment) return;
    const key = `${charge.movementId}:${charge.installment.index}`;
    if (byRefund[i] !== 0) refundCuts.set(key, byRefund[i]!);
    const prepaid = charge.amountMinor - amounts[i]! - byRefund[i]!;
    if (prepaid !== 0) cuts.set(key, prepaid);
  });
  const charges = all.flatMap((charge, i) => !counts(charge) || amounts[i] === 0 ? [] : [amounts[i] === charge.amountMinor ? charge : { ...charge, amountMinor: amounts[i]! }]);
  return {
    charges: loose.length ? [...charges, ...loose].sort((a, b) => compareISO(a.billedOn, b.billedOn) || compareISO(a.purchaseDate, b.purchaseDate)) : charges,
    prepaidMinor, cuts, refundCuts, refundedToQuotas
  };
};

const paymentsToCard = (doc: ProfileDocument, card: CreditCard, lane: string, today: string): CardPayment[] =>
  liveMovements(doc)
    .filter((m): m is TransferMovement => m.kind === "transfer" && legIs(m.to, "card", card.id, doc) && ledgerCurrency(doc, m.to) === lane && compareISO(m.date, today) <= 0 && cardPaymentCounts(card, m))
    .map((m) => ({ date: m.date, createdAt: m.createdAt, excessTo: m.excessTo, minor: m.amountToMinor ?? m.amountMinor }))
    .sort((a, b) => compareISO(a.date, b.date) || a.createdAt - b.createdAt);

const allocationCache = new WeakMap<ProfileDocument, Map<string, CardAllocation & { paidMinor: Minor }>>();
/** Cargos y pagos de una moneda de la tarjeta, a una fecha, con los pagos
 *  anticipados ya aplicados. Todas las lecturas de la deuda parten de aquí. */
export const cardAllocation = (doc: ProfileDocument, cardId: string, lane: string, today = todayISO()): CardAllocation & { paidMinor: Minor } => {
  const card = cardById(doc, cardId);
  if (!card) return { charges: [], prepaidMinor: 0, cuts: new Map(), refundCuts: new Map(), refundedToQuotas: new Map(), paidMinor: 0 };
  let byKey = allocationCache.get(doc);
  if (!byKey) { byKey = new Map(); allocationCache.set(doc, byKey); }
  const key = `${cardId}|${lane}|${today}`;
  let entry = byKey.get(key);
  if (!entry) {
    const payments = paymentsToCard(doc, card, lane, today);
    const allocation = allocatePayments(doc, card, lane, payments, today);
    entry = { ...allocation, paidMinor: payments.reduce((sum, payment) => sum + payment.minor, 0) - allocation.prepaidMinor };
    byKey.set(key, entry);
  }
  return entry;
};

/** Qué cuotas quitaría un pago antes de registrarlo. Vacío si no quita ninguna. */
export const previewPrepaidPlans = (doc: ProfileDocument, cardId: string, lane: string, minor: Minor, date = todayISO()): PrepaidPlan[] => {
  const card = cardById(doc, cardId);
  if (!card || minor <= 0) return [];
  const cp = checkpointAt(card.checkpoints);
  if (cp && absorbedBy({ date, createdAt: Date.now() }, cp)) return [];
  const before = paymentsToCard(doc, card, lane, date);
  const base = allocatePayments(doc, card, lane, before, date);
  const after = allocatePayments(doc, card, lane, [...before, { date, createdAt: Date.now(), minor }], date);
  const out = new Map<string, PrepaidPlan>();
  for (const [key, cut] of after.cuts) {
    const extra = cut - (base.cuts.get(key) ?? 0);
    if (extra <= 0) continue;
    const at = key.lastIndexOf(":");
    const movementId = key.slice(0, at);
    // La cuota que ya resume un ajuste de deuda no es una que este pago quite.
    if (!base.charges.some((charge) => charge.movementId === movementId && String(charge.installment?.index) === key.slice(at + 1))) continue;
    const row = out.get(movementId) ?? { movementId, label: base.charges.find((charge) => charge.movementId === movementId)!.label, cutMinor: 0, removedCount: 0 };
    row.cutMinor += extra;
    if (!after.charges.some((charge) => charge.movementId === movementId && String(charge.installment?.index) === key.slice(at + 1))) row.removedCount += 1;
    out.set(movementId, row);
  }
  return [...out.values()];
};

/** Lo pagado DESPUÉS de un cierre: es lo que el banco cuenta para ese estado.
 *  Cuenta los pagos reales aunque un punto de partida posterior ya los resuma:
 *  ajustar la deuda no deshace haber pagado el mínimo. */
export const paidSinceClose = (doc: ProfileDocument, card: CreditCard, lane: string, closeISO: string, today: string): Minor =>
  liveMovements(doc).reduce((sum, m) => m.kind === "transfer" && legIs(m.to, "card", card.id, doc) && ledgerCurrency(doc, m.to) === lane && compareISO(m.date, closeISO) > 0 && compareISO(m.date, today) <= 0
    ? sum + (m.amountToMinor ?? m.amountMinor) : sum, 0);

/** Lo que falta para completar el pago mínimo que dice el banco en un cierre.
 *  Sin estado anotado no se sabe, y se responde `undefined`: no se supone. */
export const bankMinimumLeft = (doc: ProfileDocument, cardId: string, closeISO: string, today = todayISO(), currency?: string): Minor | undefined => {
  const card = cardById(doc, cardId);
  const lane = currency ?? card?.currency;
  const minimum = card && lane ? cardStatementOf(card, closeISO)?.minimumMinorByCurrency?.[lane] : undefined;
  return card && lane && minimum != null ? Math.max(0, minimum - paidSinceClose(doc, card, lane, closeISO, today)) : undefined;
};

/** Lo que la app calcula que cobró un estado el día de su cierre: lo facturado
 *  hasta entonces menos lo pagado hasta entonces; negativo si quedó saldo a tu
 *  favor. `undefined` si un punto de
 *  partida posterior ya resumió ese cierre: ahí no hay contra qué comparar. */
export const statementTotalAt = (doc: ProfileDocument, cardId: string, closeISO: string, currency?: string): Minor | undefined => {
  const card = cardById(doc, cardId);
  if (!card) return undefined;
  const lane = currency ?? card.currency;
  const cp = checkpointAt(card.checkpoints);
  if (cp && compareISO(cp.date, closeISO) >= 0) return undefined;
  return statementBalanceAt(doc, card, lane, closeISO);
};
const statementBalanceAt = (doc: ProfileDocument, card: CreditCard, lane: string, closeISO: string): Minor => {
  const { charges, paidMinor } = cardAllocation(doc, card.id, lane, closeISO);
  const billed = [...cardOpeningParts(doc, card, lane), ...charges].filter((part) => compareISO(part.billedOn, closeISO) <= 0).reduce((sum, part) => sum + part.amountMinor, 0);
  return billed - paidMinor;
};
/** Cuánto más (o menos) cobra el banco que lo que calcula la app. Con saldo a
 *  favor el papel dice cero: eso cuadra, no es una diferencia. */
export const statementGap = (bankMinor: Minor, computedMinor: Minor): Minor => bankMinor === 0 && computedMinor < 0 ? 0 : bankMinor - computedMinor;

/* El pago mínimo cuando el banco no lo ha dicho (dic. 2026).
 *
 * La SBS fija de qué se compone (Circular B-2206-2012): una parte de la deuda
 * suelta, más las cuotas del mes ENTERAS, más intereses y lo atrasado. La parte
 * la pone cada banco: 1/36 en los que la publican (Scotiabank, BBVA, Interbank,
 * io) y 1/24 en alguna tarjeta de tienda. Esa parte —no el pago entero— nunca
 * baja de S/ 30 o US$ 10. Es una estimación y se dice; el dato es el del
 * estado de cuenta. */
export type MinimumSource = "banco" | "porcentaje" | "estimado";
export const MINIMUM_DIVISOR = 36;
/** La parte de la deuda suelta que exige el mínimo, con su piso. */
const minimumCapital = (looseMinor: Minor, currency: string, divisor = MINIMUM_DIVISOR): Minor =>
  Math.min(looseMinor, Math.max(currency === "USD" ? 1_000 : currency === "PEN" ? 3_000 : 0, Math.ceil(looseMinor / divisor)));

/** Las cuotas que factura un cierre, ya sin lo adelantado ni lo devuelto. */
const quotasBilledBy = (doc: ProfileDocument, card: CreditCard, lane: string, closeISO: string, today = closeISO): Minor =>
  cardAllocation(doc, card.id, lane, today).charges.filter((charge) => charge.installment && charge.billedOn === closeISO).reduce((sum, charge) => sum + charge.amountMinor, 0);
/** Lo pagado desde un cierre que todavía baja la deuda calculada: sin lo que ya
 *  resume un punto de partida, que descontarlo otra vez dejaría el mínimo corto. */
const countedSince = (doc: ProfileDocument, card: CreditCard, lane: string, closeISO: string, today: string): Minor =>
  paymentsToCard(doc, card, lane, today).filter((payment) => compareISO(payment.date, closeISO) > 0).reduce((sum, payment) => sum + payment.minor, 0);

/** De qué se compone un mínimo estimado. Las partes suman el mínimo exacto. */
export interface MinimumParts { capitalMinor: Minor; quotasMinor: Minor; arrearsMinor: Minor; interestMinor: Minor }
const NO_MINIMUM: MinimumParts = { capitalMinor: 0, quotasMinor: 0, arrearsMinor: 0, interestMinor: 0 };
const minimumPartsTotal = (parts: MinimumParts): Minor => parts.capitalMinor + parts.quotasMinor + parts.arrearsMinor + parts.interestMinor;

const estimateMinimumAt = (doc: ProfileDocument, card: CreditCard, lane: string, closeISO: string, monthsBack = 24): Minor =>
  minimumPartsTotal(estimateMinimumPartsAt(doc, card, lane, closeISO, monthsBack));

const estimateMinimumPartsAt = (doc: ProfileDocument, card: CreditCard, lane: string, closeISO: string, monthsBack = 24): MinimumParts => {
  const totalMinor = statementBalanceAt(doc, card, lane, closeISO);
  if (totalMinor <= 0) return NO_MINIMUM;
  const previousClose = cardLastClose(card, addDays(closeISO, -1));
  const quotas = Math.min(totalMinor, quotasBilledBy(doc, card, lane, closeISO));
  const counted = countedSince(doc, card, lane, previousClose, closeISO);
  /* Lo que venía de antes: el mínimo anterior que no se pagó se exige entero, y
     arrastra a su vez el de los meses de atrás. Con la TEA se suma el interés
     de un mes de lo que quedó financiado. Si ya
     anotaste el estado del banco, sus intereses están en la deuda. */
  const carried = Math.max(0, Math.min(totalMinor - quotas, statementBalanceAt(doc, card, lane, previousClose) - counted));
  const previousMinimum = cardStatementOf(card, previousClose)?.minimumMinorByCurrency?.[lane] ?? (monthsBack > 0 && carried > 0 ? estimateMinimumAt(doc, card, lane, previousClose, monthsBack - 1) : 0);
  const arrears = Math.min(carried, Math.max(0, previousMinimum - paidSinceClose(doc, card, lane, previousClose, closeISO)));
  const interest = card.annualRatePercent && !cardStatementOf(card, closeISO) ? Math.round(carried * monthlyRateFromAnnual(card.annualRatePercent)) : 0;
  const loose = totalMinor - quotas - arrears;
  const capital = minimumCapital(loose, lane, card.minimumPaymentDivisor);
  /* Nunca se exige más que el estado: lo que no cabe se recorta del interés,
     porque capital, cuotas y atraso ya son pedazos de esa misma deuda. */
  return { capitalMinor: capital, quotasMinor: quotas, arrearsMinor: arrears, interestMinor: Math.min(interest, totalMinor - capital - quotas - arrears) };
};

/** Las partes del mínimo del estado cerrado, sólo cuando la app lo estima: con
 *  el dato del banco o un porcentaje declarado no hay composición que mostrar. */
export const statementMinimumParts = (doc: ProfileDocument, cardId: string, today = todayISO(), currency?: string): MinimumParts | null => {
  const card = cardById(doc, cardId);
  if (!card || statementMinimum(doc, cardId, today, currency)?.source !== "estimado") return null;
  return estimateMinimumPartsAt(doc, card, currency ?? card.currency, cardLastClose(card, today));
};

/** El pago mínimo del estado ya cerrado y lo que falta de él. `null` cuando no
 *  hay nada cerrado por pagar: entonces tampoco hay mínimo. */
export const statementMinimum = (doc: ProfileDocument, cardId: string, today = todayISO(), currency?: string): { minimumMinor: Minor; leftMinor: Minor; source: MinimumSource } | null => {
  const card = cardById(doc, cardId);
  if (!card) return null;
  const lane = currency ?? card.currency;
  const currentMinor = currentStatementBalance(doc, cardId, today, lane);
  if (currentMinor <= 0) return null;
  const close = cardLastClose(card, today);
  const bank = cardStatementOf(card, close)?.minimumMinorByCurrency?.[lane];
  const percent = card.minimumPaymentPercent;
  const minimumMinor = bank ?? (percent ? Math.round(statementBalanceAt(doc, card, lane, close) * (percent / 100)) : estimateMinimumAt(doc, card, lane, close));
  const paid = bank != null ? paidSinceClose(doc, card, lane, close, today) : countedSince(doc, card, lane, close, today);
  const leftMinor = Math.min(currentMinor, Math.max(0, minimumMinor - paid));
  return { minimumMinor, leftMinor, source: bank != null ? "banco" : percent ? "porcentaje" : "estimado" };
};

/** Cuánto se tarda en terminar una deuda pagando sólo el mínimo: una parte de lo
 *  que queda más el interés del mes, nunca menos que el piso. Siempre termina. */
export const simulateMinimumRoute = (balanceMinor: Minor, monthlyRate: number, currency: string, divisor = MINIMUM_DIVISOR): CreditPayoff => {
  let balance = Math.max(0, balanceMinor);
  let totalInterestMinor = 0;
  let months = 0;
  while (balance > 0 && months < PAYOFF_MONTH_CAP) {
    const interest = Math.round(balance * monthlyRate);
    const payment = minimumCapital(balance, currency, divisor) + interest;
    totalInterestMinor += interest;
    balance += interest - payment;
    months += 1;
  }
  return { months, totalInterestMinor, totalPaidMinor: Math.max(0, balanceMinor) + totalInterestMinor - balance, amortizes: balance === 0 };
};

/** Ya pasó el último día de pago del estado cerrado y se pagó el mínimo del
 *  banco: lo que quedó no está vencido, lo financia el banco y viene en el
 *  próximo estado. */
const restIsFinanced = (doc: ProfileDocument, card: CreditCard, lane: string, closeISO: string, today: string): boolean =>
  compareISO(cardDueForClose(card, closeISO), today) < 0 && bankMinimumLeft(doc, card.id, closeISO, today, lane) === 0;

/** Lo más que puede faltar de un estado cuyo día de pago ya pasó. Una devolución
 *  abonada en un estado posterior baja la deuda sin contar como pago: si ese día
 *  no se debía nada, el estado quedó cubierto y una compra de después no lo
 *  vuelve a abrir. Los pagos de después van primero a lo más viejo. */
const unpaidCapSince = (doc: ProfileDocument, card: CreditCard, lane: string, dueOn: string, today: string): Minor => {
  const cp = checkpointAt(card.checkpoints);
  const from = [dueOn, cardOpeningDate(card, lane), ...(cp ? [cp.date] : [])].sort(compareISO).at(-1)!;
  if (compareISO(from, today) >= 0) return Infinity;
  const refundDates = liveExpenses(doc).filter((m) => m.refundOf && m.paymentMethod === "credit" && m.cardId === card.id && compareISO(m.date, from) > 0 && compareISO(m.date, today) <= 0).map((m) => m.date);
  const payments = paymentsToCard(doc, card, lane, today);
  return Math.min(...[from, ...new Set(refundDates)].map((date) =>
    Math.max(0, cardDebt(doc, card.id, date, lane) - payments.reduce((sum, payment) => compareISO(payment.date, date) > 0 ? sum + payment.minor : sum, 0))));
};

// "Pago de este mes": debt from statements that have already closed and remain unpaid.
export const currentStatementBalance = (doc: ProfileDocument, cardId: string, today = todayISO(), currency?: string): Minor => {
  const card = cardById(doc, cardId);
  if (!card) return 0;
  const lane = currency ?? card.currency;
  if (restIsFinanced(doc, card, lane, cardLastClose(card, today), today)) return 0;
  /* La deuda de apertura se factura en SU cierre, igual que cualquier
     consumo. Antes bastaba con que su fecha no fuera futura para darla por
     facturada, y eso es una regla distinta de la del resto de la tarjeta:
     con cierre el 4, una deuda anotada el 20 de setiembre no la cobra el
     estado de cuenta que cerró el 4 —ya cerrado— sino el del 4 de octubre,
     que vence el 1 de noviembre. Lo reportó Gonzalo con su Visa Oro: la app
     ponía todo en «pago de este mes» y cero en el próximo, justo al revés
     de lo que el banco le va a cobrar. */
  /* Sólo la parte SUELTA de la apertura: las cuotas declaradas ya entran por
     `cardCharges`, cada una con su cierre, y contarlas aquí las duplicaría. */
  let closedCharges = cardOpeningParts(doc, card, lane)
    .filter((part) => compareISO(part.billedOn, today) <= 0)
    .reduce((sum, part) => sum + part.amountMinor, 0);
  const { charges, paidMinor } = cardAllocation(doc, cardId, lane, today);
  for (const charge of charges) {
    if (compareISO(charge.billedOn, today) <= 0) closedCharges += charge.amountMinor;
  }
  const debt = cardDebt(doc, cardId, undefined, lane);
  const pending = Math.max(0, Math.min(closedCharges - paidMinor, debt));
  const dueOn = cardDueForClose(card, cardLastClose(card, today));
  return pending > 0 && compareISO(dueOn, today) < 0 ? Math.min(pending, unpaidCapSince(doc, card, lane, dueOn, today)) : pending;
};

// "Cuotas futuras": already-agreed installments that bill AFTER the next close — the
// part of the debt that no statement has claimed yet. This is what makes the card's
// arithmetic complete: debt = this month + next statement + future installments.
export const futureInstallmentBalance = (doc: ProfileDocument, cardId: string, today = todayISO(), currency?: string): Minor => {
  const card = cardById(doc, cardId);
  if (!card) return 0;
  const lane = currency ?? card.currency;
  const nextClose = cardCloseOf(card, today);
  let future = 0;
  for (const charge of cardAllocation(doc, cardId, lane, today).charges) {
    if (compareISO(charge.billedOn, nextClose) > 0) future += charge.amountMinor;
  }
  /* La parte SUELTA de la apertura también puede caer después del siguiente
     cierre, y no es un cargo de `cardCharges`. Sin esto se quedaba en el
     residuo de «pago del próximo» y una deuda que se paga dentro de dos
     meses aparecía junto a la que se paga el mes que viene. Medido con su
     Visa Clásica (cierra 21, paga 15): una deuda del 22 de setiembre la
     cobra el cierre del 21 de OCTUBRE y se paga el 15 de noviembre. */
  for (const part of cardOpeningParts(doc, card, lane)) {
    if (compareISO(part.billedOn, nextClose) > 0) future += part.amountMinor;
  }
  const headroom = cardDebt(doc, cardId, undefined, lane) - currentStatementBalance(doc, cardId, today, lane);
  return Math.max(0, Math.min(future, headroom));
};

// "Pago del próximo": debt billing at the next close — the open statement. Derived by
// difference so the three parts always reconcile exactly to the total debt.
export const nextStatementAccruing = (doc: ProfileDocument, cardId: string, today = todayISO(), currency?: string): Minor => {
  const card = cardById(doc, cardId);
  const lane = currency ?? card?.currency;
  if (!lane) return 0;
  const debt = cardDebt(doc, cardId, undefined, lane);
  const current = currentStatementBalance(doc, cardId, today, lane);
  const future = futureInstallmentBalance(doc, cardId, today, lane);
  return Math.max(0, debt - current - future);
};

/** Cuándo se paga el estado de cuenta que cerró en una fecha dada.
 *
 *  Es el primer día de pago ESTRICTAMENTE posterior al cierre. Hacía falta
 *  como función propia porque cada casilla de la tarjeta se paga en una
 *  fecha distinta y hasta ahora ninguna la decía: «pago de este mes» y «pago
 *  del próximo» se leían como si fueran el mismo mes corrido, cuando pueden
 *  estar separadas por uno entero. */
export const dueDateForClose = (closeISO: string, dueDay: number): string => {
  const mismoMes = dayInMonthOf(closeISO, dueDay);
  return compareISO(mismoMes, closeISO) > 0 ? mismoMes : dayInMonthOf(addMonths(closeISO, 1), dueDay);
};

/** El último cierre que YA ocurrió: el que facturó lo que está por pagarse.
 *
 *  Cuando hoy ES el día de cierre, ese cierre ya cuenta. Restar un mes sin
 *  mirarlo daba una fecha de pago PASADA —«se paga el 15-set.» un 21 de
 *  setiembre— justo en las tarjetas que cierran hoy. */
export const lastStatementClose = (today: string, closingDay: number): string => {
  const proximo = statementCloseOf(today, closingDay);
  if (compareISO(proximo, today) <= 0) return proximo;
  /* Desde el primer día del mes, y recortado al final: restar un mes a un
     cierre ya recortado daba el 30 de marzo para un cierre del 31. */
  return dayInMonthOf(addMonths(`${proximo.slice(0, 7)}-01`, -1), closingDay);
};

/* De qué estado de cuenta es cada parte de la deuda (Gonzalo, 2026-09-25).
 *
 * El 25 abrió su ciclo y la tarjeta seguía diciendo que debía, sin un solo
 * consumo a la vista: eran del estado que ya había cerrado. La banda daba las
 * tres cifras —este mes, el próximo, más adelante— pero no qué las formaba.
 * Aquí cada parte trae su cierre, su fecha de pago y los consumos que factura.
 * Las cifras son las MISMAS funciones de la banda; lo que las líneas no
 * alcanzan a explicar (estados anteriores, pagos) va como una línea de saldo
 * con su signo, de modo que cada parte cuadra al céntimo con lo que muestra. */
export interface CardDebtLine {
  id: string;
  kind: "charge" | "opening" | "carry";
  label: string;
  date?: string;
  amountMinor: Minor;
  installment?: { index: number; count: number };
  billedOn?: string;
  categoryId?: string;
}
export interface CardDebtPart {
  key: "current" | "next" | "later";
  amountMinor: Minor;
  closeOn?: string;
  dueOn?: string;
  /** De `amountMinor`, lo que ya venció sin pagarse, y desde cuándo. */
  overdue?: { dueOn: string; amountMinor: Minor; aside?: true };
  lines: CardDebtLine[];
}
export interface CardDebtBreakdown {
  currency: string;
  totalMinor: Minor;
  parts: CardDebtPart[];
}

export const cardDebtBreakdown = (doc: ProfileDocument, cardId: string, today = todayISO(), currency?: string): CardDebtBreakdown | null => {
  const card = cardById(doc, cardId);
  if (!card) return null;
  const lane = currency ?? card.currency;
  const lastClose = cardLastClose(card, today);
  const previousClose = cardCloseOfMonth(card, shiftMonthKey(monthKeyOf(lastClose), -1));
  const nextClose = cardCloseOf(card, today);
  const { charges } = cardAllocation(doc, cardId, lane, today);
  const openingParts = cardOpeningParts(doc, card, lane);

  const build = (key: CardDebtPart["key"], amountMinor: Minor, inPart: (billedOn: string) => boolean, carryLabels: [owed: string, paid: string], closeOn?: string): CardDebtPart => {
    const lines: CardDebtLine[] = charges.filter((charge) => inPart(charge.billedOn)).map((charge) => ({
      id: charge.installment ? `${charge.movementId}:${charge.installment.index}` : charge.movementId,
      kind: "charge",
      label: charge.label,
      date: charge.purchaseDate,
      amountMinor: charge.amountMinor,
      installment: charge.installment,
      billedOn: charge.billedOn,
      categoryId: charge.categoryId
    }));
    openingParts.forEach((part, index) => {
      if (part.amountMinor !== 0 && inPart(part.billedOn)) {
        lines.push({ id: `apertura:${lane}:${index}`, kind: "opening", label: part.label, date: part.date, amountMinor: part.amountMinor, billedOn: part.billedOn });
      }
    });
    const carry = amountMinor - lines.reduce((sum, line) => sum + line.amountMinor, 0);
    if (carry !== 0) lines.push({ id: `saldo:${key}`, kind: "carry", label: carry > 0 ? carryLabels[0] : carryLabels[1], amountMinor: carry });
    return { key, amountMinor, closeOn, dueOn: closeOn ? cardDueForClose(card, closeOn) : undefined, lines };
  };

  const late = overdueStatement(doc, cardId, today, lane);
  const parts = [
    { ...build("current", currentStatementBalance(doc, cardId, today, lane),
      (billedOn) => compareISO(billedOn, previousClose) > 0 && compareISO(billedOn, lastClose) <= 0,
      ["Saldo pendiente de estados anteriores", "Pagos de este estado"], lastClose), ...(late ? { overdue: { dueOn: late.dueOn, amountMinor: late.amountMinor, ...(late.aside ? { aside: true as const } : {}) } } : {}) },
    build("next", nextStatementAccruing(doc, cardId, today, lane),
      (billedOn) => compareISO(billedOn, today) > 0 && compareISO(billedOn, nextClose) <= 0,
      [restIsFinanced(doc, card, lane, lastClose, today) ? "Saldo que financia el banco" : "Ajuste del estado abierto", "Pagos adelantados a este estado"], compareISO(nextClose, today) > 0 ? nextClose : undefined),
    build("later", futureInstallmentBalance(doc, cardId, today, lane),
      (billedOn) => compareISO(billedOn, nextClose) > 0,
      ["Ajuste de cuotas por facturar", "Pagos adelantados a estas cuotas"])
  ].filter((part) => part.amountMinor !== 0 || part.lines.length > 0);

  return { currency: lane, totalMinor: cardDebt(doc, cardId, undefined, lane), parts };
};

export const nextDueDate = (doc: ProfileDocument, cardId: string, today = todayISO()): string | undefined => {
  const card = cardById(doc, cardId);
  if (!card) return undefined;
  if (card.pastCycles?.length || card.statements?.length) {
    /* Con días que cambiaron, el estado nuevo puede pagarse ANTES que el
       anterior: se miran varios y se toma la fecha más próxima. */
    const month = monthKeyOf(today);
    return [-2, -1, 0, 1, 2].map((offset) => cardDueForClose(card, cardCloseOfMonth(card, shiftMonthKey(month, offset))))
      .filter((due) => compareISO(due, today) >= 0).sort(compareISO)[0];
  }
  const thisMonth = dayInMonthOf(today, card.dueDay);
  return compareISO(thisMonth, today) >= 0 ? thisMonth : dayInMonthOf(addMonths(today, 1), card.dueDay);
};

/** El estado YA CERRADO cuya fecha de pago pasó sin pagarse (D11, 2026-10-03).
 *
 *  Se debe hoy. Hasta ahora sólo la proyección lo sabía: Inicio lo pasaba al
 *  mes siguiente como si nada, Tarjetas lo borraba de «A pagar hasta…» y los
 *  avisos lo saltaban. Gonzalo tenía la Visa Oro y la Mastercard vencidas el
 *  1 oct. y ninguna pantalla lo decía. Una sola vara para todas. */
export interface OverdueStatement {
  /** La primera fecha de pago que se incumplió: desde ahí se cuenta el atraso. */
  dueOn: string;
  /** La del último estado vencido. Es `dueOn` cuando sólo hay uno. */
  lastDueOn: string;
  /** Estados vencidos sin pagar, seguidos. */
  statements: number;
  amountMinor: Minor;
  partlyPaid?: true;
  /** En negociación: de `amountMinor`, lo que facturó el último estado vencido. */
  lastMinor?: Minor;
  /** En negociación con el banco: se muestra aparte y no se resta de lo disponible (ADR-0016). */
  aside?: true;
}

/** Desde qué cierre viene el atraso (2026-12-22). Cada estado nuevo reemplazaba
 *  la fecha del anterior: una tarjeta impaga desde agosto se leía «venció el
 *  15 dic.». Se retrocede mes a mes mientras quede algo impago de antes y en
 *  ese mes no haya ningún pago. Con un pago no se sigue: pudo ser el mínimo, y
 *  sin el estado del banco la app no puede afirmar que ese mes quedó vencido. */
const arrearsStart = (doc: ProfileDocument, card: CreditCard, lane: string, lastClose: string, unpaidMinor: Minor, billed: readonly { billedOn: string; amountMinor: Minor }[]): { close: string; statements: number } => {
  let close = lastClose;
  let statements = 1;
  for (; statements < 240; statements += 1) {
    const previous = cardLastClose(card, addDays(close, -1));
    // Los pagos van a lo más viejo, así que lo impago es lo último facturado.
    const recent = billed.reduce((sum, part) => compareISO(part.billedOn, previous) > 0 ? sum + part.amountMinor : sum, 0);
    if (unpaidMinor <= recent || paidSinceClose(doc, card, lane, previous, close) > 0 || restIsFinanced(doc, card, lane, previous, close)) break;
    close = previous;
  }
  return { close, statements };
};

/** La marca «En negociación» vale mientras quede algo de lo que ya estaba vencido
 *  al activarla. Pagado eso, un atraso nuevo se vuelve a restar sin que nadie
 *  tenga que acordarse de quitarla. */
const inNegotiation = (card: CreditCard, parts: readonly { billedOn: string; amountMinor: Minor }[], paidMinor: Minor, today: string): boolean => {
  const since = card.negotiatingSince;
  if (!since || compareISO(since, today) > 0) return false;
  return parts.reduce((sum, part) => compareISO(cardDueForClose(card, part.billedOn), since) < 0 ? sum + part.amountMinor : sum, 0) > paidMinor;
};

export const overdueStatement = (doc: ProfileDocument, cardId: string, today = todayISO(), currency?: string): OverdueStatement | null => {
  const card = cardById(doc, cardId);
  if (!card) return null;
  const lane = currency ?? card.currency;
  /* El último estado cuya fecha de pago YA PASÓ. No siempre es el último
     cerrado: cerrado y por pagar, el que manda es el anterior (hueco 3,
     2026-10-03). Mirar sólo el último cerrado hacía que, al cerrar el
     siguiente, lo impago se fundiera con «Pago de este mes» y dejara de
     leerse vencido. */
  let close = cardLastClose(card, today);
  let dueOn = cardDueForClose(card, close);
  for (let guard = 0; compareISO(dueOn, today) >= 0 && guard < 3; guard += 1) {
    close = cardLastClose(card, addDays(close, -1));
    dueOn = cardDueForClose(card, close);
  }
  if (compareISO(dueOn, today) >= 0 || restIsFinanced(doc, card, lane, close, today)) return null;
  // Lo cobrado hasta ese cierre, menos TODO lo pagado hasta hoy: los pagos van primero a lo más viejo.
  /* Con días que cambiaron, un estado anterior puede vencer DESPUÉS del último
     vencido: ése todavía no cuenta. */
  const late = (billedOn: string) => compareISO(billedOn, close) <= 0 && (!(card.pastCycles?.length || card.statements?.length) || compareISO(cardDueForClose(card, billedOn), today) < 0);
  const { charges, paidMinor } = cardAllocation(doc, cardId, lane, today);
  const lateParts: { amountMinor: Minor; billedOn: string; overdueSince?: string }[] = [...cardOpeningParts(doc, card, lane), ...charges].filter((part) => late(part.billedOn));
  const billed = lateParts.reduce((sum, part) => sum + part.amountMinor, 0);
  /* Nunca más que lo que falta de los estados cerrados: una devolución abonada
     en un estado posterior ya bajó la deuda, y lo vencido con ella. */
  const unpaidMinor = Math.max(0, Math.min(billed - paidMinor, currentStatementBalance(doc, cardId, today, lane)));
  const amountMinor = unpaidMinor > 0 ? Math.min(unpaidMinor, unpaidCapSince(doc, card, lane, dueOn, today)) : 0;
  if (amountMinor <= 0) return null;
  const start = arrearsStart(doc, card, lane, close, amountMinor, lateParts);
  // La fecha declarada al registrar manda sobre la que saldría de los días de la tarjeta.
  const declared = lateParts.find((part) => part.overdueSince && part.billedOn === start.close)?.overdueSince;
  // Los pagos van a lo más viejo: lo último facturado es lo último en pagarse.
  const lastMinor = Math.min(amountMinor, lateParts.reduce((sum, part) => part.billedOn === close ? sum + part.amountMinor : sum, 0));
  return { dueOn: declared ?? cardDueForClose(card, start.close), lastDueOn: compareISO(declared ?? dueOn, dueOn) > 0 ? declared! : dueOn, statements: start.statements, amountMinor, ...(paidSinceClose(doc, card, lane, close, today) > 0 ? { partlyPaid: true as const } : {}), ...(inNegotiation(card, lateParts, paidMinor, today) ? { aside: true as const, lastMinor } : {}) };
};

export interface DebtAside { cardId: string; name: string; currency: string; amountMinor: Minor; dueOn: string; /** Un pago que venció ya en negociación: desde ese día dejó de restarse. */ recent?: { amountMinor: Minor; dueOn: string } }
/** Por cuántos días se explica que un pago pasó a la negociación. */
const RECENT_ASIDE_DAYS = 30;
/** Las deudas vencidas en negociación, que no se restan de lo disponible. */
export const debtsAside = (doc: ProfileDocument, today = todayISO()): DebtAside[] =>
  doc.creditCards.filter(isLive).flatMap((card) => cardCurrencies(card).flatMap((currency) => {
    const late = overdueStatement(doc, card.id, today, currency);
    if (!late?.aside) return [];
    const lastMinor = late.lastMinor ?? 0;
    const recent = lastMinor > 0 && lastMinor < late.amountMinor && compareISO(late.lastDueOn, card.negotiatingSince!) >= 0 && daysBetween(late.lastDueOn, today) <= RECENT_ASIDE_DAYS;
    return [{ cardId: card.id, name: card.name, currency, amountMinor: late.amountMinor, dueOn: late.dueOn, ...(recent ? { recent: { amountMinor: lastMinor, dueOn: late.lastDueOn } } : {}) }];
  }));

/** Lo vencido que un pago devuelve a lo disponible: cubrió lo que se negociaba y queda un
 *  atraso posterior. Cero si la negociación sigue o si ya no queda nada vencido. */
export const negotiationEndedMinor = (before: ProfileDocument, after: ProfileDocument, cardId: string, currency: string, today = todayISO()): Minor => {
  const late = overdueStatement(after, cardId, today, currency);
  return late && !late.aside && overdueStatement(before, cardId, today, currency)?.aside ? late.amountMinor : 0;
};

/** La cuenta que «Pagar tarjeta» propone (2026-10-03). No supone: lee.
 *
 *  Primero, la cuenta del último pago registrado a ESA tarjeta. Si nunca se
 *  pagó, la cuenta donde llega el ingreso fijo (de ahí paga Gonzalo todas sus
 *  tarjetas). Si tampoco, ninguna, y la pantalla toma la primera como antes.
 *  Sólo entre las cuentas vivas de esa moneda: proponer una ajena o archivada
 *  sería peor que no proponer. */
export const suggestedPaymentAccount = (doc: ProfileDocument, cardId: string, currency: string): string | undefined => {
  const usable = new Set(doc.accounts.filter((a) => a.deletedAt == null && !a.archived && a.currency === currency && a.liquidity !== "caja").map((a) => a.id));
  const last = doc.movements
    .filter((m) => m.deletedAt == null && m.kind === "transfer" && m.to.kind === "card" && m.to.id === cardId && !m.from.profileId && usable.has(m.from.id))
    .sort((a, b) => `${b.date}${b.createdAt}`.localeCompare(`${a.date}${a.createdAt}`))[0];
  if (last?.kind === "transfer") return last.from.id;
  const salary = doc.recurringRules.find((r) => r.deletedAt == null && r.type === "income" && r.accountId && usable.has(r.accountId));
  return salary?.accountId;
};

// A card's own ledger: its charges (credit expenses from Gastos, tagged to the
// current or next statement) and its payments/advances (transfers to the card from
// Cuentas). This is what makes the Crédito section visibly talk to Gastos + Cuentas.
export interface CardEntry {
  id: string;
  date: string;
  label: string;
  amountMinor: Minor;
  currency: string;
  type: "charge" | "payment";
  statement: "current" | "next" | "future";
  installments?: number;
  installmentIndex?: number;
}
export const cardLedger = (doc: ProfileDocument, cardId: string, today = todayISO()): CardEntry[] => {
  const card = cardById(doc, cardId);
  if (!card) return [];
  const nextClose = cardCloseOf(card, today);
  const out: CardEntry[] = cardCurrencies(card).flatMap((lane) => cardAllocation(doc, cardId, lane, today).charges).map((charge) => ({
    id: charge.installment ? `${charge.movementId}:${charge.installment.index}` : charge.movementId,
    date: charge.purchaseDate,
    label: charge.label,
    amountMinor: charge.amountMinor,
    currency: charge.currency,
    type: "charge",
    statement: compareISO(charge.billedOn, today) <= 0 ? "current" : compareISO(charge.billedOn, nextClose) <= 0 ? "next" : "future",
    installments: charge.installment?.count,
    installmentIndex: charge.installment?.index
  }));
  /* Lo que una devolución quitó de las cuotas no es un cargo negativo —la cuota
     ya salió más chica—, pero es un abono del banco y tiene que verse. */
  for (const lane of cardCurrencies(card)) for (const [refundId, toQuotas] of cardAllocation(doc, cardId, lane, today).refundedToQuotas) {
    const m = doc.movements.find((candidate) => candidate.id === refundId);
    if (m?.kind !== "expense" || toQuotas === 0) continue;
    const plan = doc.movements.find((candidate) => candidate.id === m.refundOf);
    out.push({ id: `${m.id}:cuotas`, date: m.date, label: `Devolución de ${plan?.note?.trim() || "una compra en cuotas"}`, amountMinor: toQuotas, currency: movementCurrency(doc, m) ?? card.currency, type: "payment", statement: "current" });
  }
  for (const m of liveMovements(doc)) {
    if (m.kind === "transfer" && legIs(m.to, "card", cardId, doc)) {
      out.push({ id: m.id, date: m.date, label: isDebtMove(m) ? m.note?.trim() || "Pasó a un acuerdo" : "Pago o adelanto", amountMinor: m.amountToMinor ?? m.amountMinor, currency: ledgerCurrency(doc, m.to) ?? card.currency, type: "payment", statement: "current" });
    }
  }
  return out.sort((a, b) => compareISO(b.date, a.date));
};

/** Todo lo que pasó por la tarjeta, una fila por hecho: cada compra una sola
 *  vez (aunque se facture en cuotas, con cuántas), cada devolución y cada pago.
 *  `cardLedger` reparte las compras en cuotas por estado; esto es el historial
 *  que pide un estado de cuenta: «todos los movimientos que hice». */
export interface CardHistoryEntry {
  id: string;
  date: string;
  label: string;
  amountMinor: Minor; // siempre positivo; `type` dice el sentido
  currency: string;
  type: "purchase" | "refund" | "payment";
  installments?: number;
}
export const cardHistory = (doc: ProfileDocument, cardId: string): CardHistoryEntry[] => {
  const card = cardById(doc, cardId);
  if (!card) return [];
  const catName = new Map(doc.categories.map((c) => [c.id, c.name]));
  const out: CardHistoryEntry[] = [];
  for (const m of liveMovements(doc)) {
    if (m.kind === "expense" && m.paymentMethod === "credit" && m.cardId === cardId) {
      const refund = expenseSign(m) < 0;
      out.push({
        id: m.id,
        date: m.date,
        label: chargeLabelOf(doc, m, catName),
        amountMinor: financedAmountOf(m),
        currency: movementCurrency(doc, m) ?? card.currency,
        type: refund ? "refund" : "purchase",
        installments: m.installments && m.installments.count > 1 ? m.installments.count : undefined
      });
    } else if (m.kind === "transfer" && legIs(m.to, "card", cardId, doc)) {
      out.push({ id: m.id, date: m.date, label: m.note?.trim() || "Pago o adelanto", amountMinor: m.amountToMinor ?? m.amountMinor, currency: ledgerCurrency(doc, m.to) ?? card.currency, type: "payment" });
    }
  }
  return out.sort((a, b) => compareISO(b.date, a.date));
};

// ---- installment commitments ---------------------------------------------------

/** Una cuota ya facturada que todavía no se cubre. */
export interface BilledQuota {
  index: number;
  billedOn: string;
  paidOn: string;
  /** Lo que falta. Cero si el resto del estado se financió con el pago mínimo. */
  pendingMinor: Minor;
  /** El estado se pagó en parte: no se sabe si alcanzó para esta cuota. */
  partial: boolean;
}

/* Qué falta de cada estado ya cerrado. El banco cobra un solo monto por el mes,
   no cuota por cuota, y lo pagado cubre primero lo más antiguo: lo que falta es
   de los últimos estados. Una cuota está pagada solo si su estado se cubrió
   completo (DEU-06). */
const pendingByClose = (doc: ProfileDocument, card: CreditCard, lane: string, today: string): Map<string, { pendingMinor: Minor; partial: boolean }> => {
  const { charges, paidMinor } = cardAllocation(doc, card.id, lane, today);
  const byClose = new Map<string, Minor>();
  for (const { billedOn, amountMinor } of [...cardOpeningParts(doc, card, lane), ...charges]) {
    if (compareISO(billedOn, today) <= 0) byClose.set(billedOn, (byClose.get(billedOn) ?? 0) + amountMinor);
  }
  const closed = [...byClose.values()].reduce((sum, minor) => sum + minor, 0);
  let left = Math.min(closed - paidMinor, cardDebt(doc, card.id, today, lane));
  const financed = left > 0 && currentStatementBalance(doc, card.id, today, lane) === 0;
  const out = new Map<string, { pendingMinor: Minor; partial: boolean }>();
  for (const [close, minor] of [...byClose].sort(([a], [b]) => compareISO(b, a))) {
    const pending = Math.min(left, minor);
    if (pending <= 0) continue;
    out.set(close, { pendingMinor: financed ? 0 : pending, partial: financed || pending < minor });
    left -= pending;
  }
  return out;
};

// One agreed installment plan, with how much of it is already behind you.
export interface InstallmentPlan {
  movementId: string;
  cardId: string;
  cardName: string;
  label: string;
  currency: string;
  purchaseDate: string;
  count: number;
  paidCount: number; // quotas whose statement has already closed
  /** De esas, las que su estado todavía no cubre: por pagar o pagadas en parte. */
  billedQuotas: BilledQuota[];
  /** Lo que falta de las ya facturadas. */
  billedMinor: Minor;
  /** Cuotas que ya no se van a facturar porque se adelantaron. */
  prepaidCount: number;
  /** Cuotas que ya no se van a facturar porque se devolvió la compra. */
  refundedCount: number;
  perInstallmentMinor: Minor; // the recurring quota (the last one may differ by cents)
  financedMinor: Minor; // principal + agreed interest
  interestMinor: Minor;
  remainingMinor: Minor; // still to be billed
  nextDueMonth?: string; // YYYY-MM of the next quota to be billed, if any
  /* Cuándo se PAGA esa cuota, que es otra fecha. `nextDueMonth` es el mes en
     que se FACTURA, y con un cierre y un pago en meses distintos —Mastercard
     Platinum cierra el 4 y paga el 1— la cuota del estado de octubre se paga
     el 1 de noviembre. La fila decía «Próxima: oct. 26» a secas, que es justo
     la ambigüedad que se cerró en el resto de Crédito: allí cada cifra dice
     su fecha de pago y ésta se había quedado sin ella. Con una cuota
     facturada sin pagar es la de ésa, no la del mes siguiente. */
  nextPaidOn?: string; // YYYY-MM-DD
}

// What already-agreed installments will bill, month by month.
export interface InstallmentMonth {
  month: string; // YYYY-MM
  currency: string;
  amountMinor: Minor;
  planCount: number;
}

/** Una cuota de una compra, por el mes en que se paga. */
export interface InstallmentQuota { movementId: string; month: string; currency: string; amountMinor: Minor }

export interface InstallmentOutlook {
  plans: InstallmentPlan[];
  /** Cuota por cuota: la suma de cada mes es la de `byPaymentMonth`. */
  schedule: InstallmentQuota[];
  byMonth: InstallmentMonth[]; // por el mes en que se FACTURA
  /** Lo mismo por el mes en que se PAGA: es lo que una pantalla fecha. */
  byPaymentMonth: InstallmentMonth[];
  committedMinorByCurrency: CurrencyTotals; // everything not yet billed
  billedMinorByCurrency: CurrencyTotals; // ya facturado y sin pagar
  interestMinorByCurrency: CurrencyTotals; // agreed interest still to be billed
}

// The forward view of credit that the card summary cannot give: for every purchase
// split into quotas, what remains and when it lands. Horizon-bounded for the chart,
// but the committed totals count EVERY pending quota, however far out.
const byMonthThenCurrency = (a: InstallmentMonth, b: InstallmentMonth) => compareISO(a.month, b.month) || a.currency.localeCompare(b.currency);

export const installmentOutlook = (
  doc: ProfileDocument,
  fromMonth: string,
  months = 12,
  today = todayISO()
): InstallmentOutlook => {
  const plans: InstallmentPlan[] = [];
  const monthTotals = new Map<string, InstallmentMonth>();
  const paymentTotals = new Map<string, InstallmentMonth>();
  const schedule: InstallmentQuota[] = [];
  const committedMinorByCurrency: CurrencyTotals = {};
  const billedMinorByCurrency: CurrencyTotals = {};
  const interestMinorByCurrency: CurrencyTotals = {};
  const horizonEnd = shiftMonthKey(fromMonth, months - 1);

  for (const card of doc.creditCards.filter(isLive)) {
    const chargesByMovement = new Map<string, CardCharge[]>();
    const allocations = cardCurrencies(card).map((lane) => cardAllocation(doc, card.id, lane, today));
    const cuts = new Map(allocations.flatMap((allocation) => [...allocation.cuts]));
    const refundCuts = new Map(allocations.flatMap((allocation) => [...allocation.refundCuts]));
    const pendingClose = new Map(cardCurrencies(card).map((lane) => [lane, pendingByClose(doc, card, lane, today)]));
    for (const charge of cardCharges(doc, card.id)) {
      if (!charge.installment) continue;
      chargesByMovement.set(charge.movementId, [...(chargesByMovement.get(charge.movementId) ?? []), charge]);
    }
    for (const [movementId, charges] of chargesByMovement) {
      /* Una compra en cuotas puede venir de un movimiento registrado aquí o
         de un plan declarado al abrir la tarjeta (`openingInstallments`).
         Antes esto exigía un movimiento y descartaba los segundos en
         silencio: la lavadora de Gonzalo existía en el resumen de la tarjeta
         y Compromisos decía «sin cuotas pendientes». */
      const movement = doc.movements.find((m) => m.id === movementId);
      const apertura = movementId.startsWith("apertura:")
        ? (card.openingInstallments ?? []).find((plan) => `apertura:${plan.id}` === movementId)
        : undefined;
      const declarado = movement?.kind === "expense" && movement.installments
        ? { date: movement.date, count: movement.installments.count, interestMinor: movement.installments.interestMinor ?? 0 }
        : apertura
          ? { date: card.openingAsOf, count: apertura.count, interestMinor: 0 }
          : undefined;
      if (!declarado) continue;
      const currency = charges[0]!.currency;
      const keyOf = (charge: CardCharge) => `${charge.movementId}:${charge.installment!.index}`;
      const afterRefunds = (charge: CardCharge) => charge.amountMinor - (refundCuts.get(keyOf(charge)) ?? 0);
      const unbilled = charges.filter((charge) => compareISO(charge.billedOn, today) > 0);
      const pending = unbilled.map((charge) => ({ ...charge, amountMinor: afterRefunds(charge) - (cuts.get(keyOf(charge)) ?? 0) })).filter((charge) => charge.amountMinor !== 0);
      const refundedCount = unbilled.filter((charge) => afterRefunds(charge) === 0).length;
      const remainingMinor = pending.reduce((sum, charge) => sum + charge.amountMinor, 0);
      const interestMinor = declarado.interestMinor;
      const billedQuotas = charges.filter((charge) => compareISO(charge.billedOn, today) <= 0).flatMap((charge): BilledQuota[] => {
        const close = pendingClose.get(currency)?.get(charge.billedOn);
        const quotaMinor = afterRefunds(charge) - (cuts.get(keyOf(charge)) ?? 0);
        if (!close || quotaMinor <= 0) return [];
        const pendingMinor = Math.min(quotaMinor, close.pendingMinor);
        close.pendingMinor -= pendingMinor;
        return [{ index: charge.installment!.index, billedOn: charge.billedOn, paidOn: cardDueForClose(card, charge.billedOn), pendingMinor, partial: close.partial || pendingMinor < quotaMinor }];
      });
      const billedMinor = billedQuotas.reduce((sum, quota) => sum + quota.pendingMinor, 0);
      const firstBilled = billedQuotas.find((quota) => quota.pendingMinor > 0);
      plans.push({
        movementId,
        cardId: card.id,
        cardName: card.name,
        label: charges[0]!.label,
        currency,
        purchaseDate: declarado.date,
        count: declarado.count,
        paidCount: charges.length - unbilled.length,
        billedQuotas,
        billedMinor,
        prepaidCount: unbilled.length - pending.length - refundedCount,
        refundedCount,
        perInstallmentMinor: charges[0]!.amountMinor,
        financedMinor: charges.reduce((sum, charge) => sum + charge.amountMinor, 0),
        interestMinor,
        remainingMinor,
        nextDueMonth: pending[0] ? monthKeyOf(pending[0].billedOn) : undefined,
        nextPaidOn: firstBilled ? firstBilled.paidOn : pending[0] ? cardDueForClose(card, pending[0].billedOn) : undefined
      });
      if (remainingMinor !== 0) addToTotals(committedMinorByCurrency, currency, remainingMinor);
      if (billedMinor > 0) addToTotals(billedMinorByCurrency, currency, billedMinor);
      const owedCount = pending.length + billedQuotas.filter((quota) => quota.pendingMinor > 0).length;
      if (owedCount) addToTotals(interestMinorByCurrency, currency, Math.round((interestMinor * owedCount) / charges.length));

      const addPayment = (paidOn: string, amountMinor: Minor) => {
        const key = `${paidOn}|${currency}`;
        const entry = paymentTotals.get(key) ?? { month: paidOn, currency, amountMinor: 0, planCount: 0 };
        entry.amountMinor += amountMinor;
        entry.planCount += 1;
        paymentTotals.set(key, entry);
        schedule.push({ movementId, month: paidOn, currency, amountMinor });
      };
      for (const quota of billedQuotas) {
        if (quota.pendingMinor <= 0) continue;
        // Lo vencido es lo primero que toca pagar: cuenta en el mes de hoy.
        const paidOn = monthKeyOf(quota.paidOn);
        addPayment(compareISO(paidOn, fromMonth) < 0 ? fromMonth : paidOn, quota.pendingMinor);
      }
      for (const charge of pending) {
        const month = monthKeyOf(charge.billedOn);
        if (compareISO(month, fromMonth) < 0 || compareISO(month, horizonEnd) > 0) continue;
        addPayment(monthKeyOf(cardDueForClose(card, charge.billedOn)), charge.amountMinor);
        const key = `${month}|${charge.currency}`;
        const entry = monthTotals.get(key) ?? { month, currency: charge.currency, amountMinor: 0, planCount: 0 };
        entry.amountMinor += charge.amountMinor;
        entry.planCount += 1;
        monthTotals.set(key, entry);
      }
    }
  }

  return {
    plans: plans.sort((a, b) => b.remainingMinor + b.billedMinor - a.remainingMinor - a.billedMinor || compareISO(b.purchaseDate, a.purchaseDate)),
    schedule,
    byMonth: [...monthTotals.values()].sort(byMonthThenCurrency),
    byPaymentMonth: [...paymentTotals.values()].sort(byMonthThenCurrency),
    committedMinorByCurrency,
    billedMinorByCurrency,
    interestMinorByCurrency
  };
};

// ---- payment instruments -------------------------------------------------------

// Resolve the instrument a movement was paid with. New movements carry `instrumentId`;
// older ones only have the legacy `paymentMedium` key, so it falls back to whichever
// instrument declares that key. Reading through ONE function means every surface —
// lists, breakdowns, charts — agrees on what "paid with" means.
export const instrumentOf = (doc: ProfileDocument, m: Movement): PaymentInstrument | undefined => {
  if (m.kind === "transfer") return undefined;
  const instruments = doc.paymentInstruments ?? [];
  if (m.instrumentId) return instruments.find((i) => i.id === m.instrumentId);
  if (m.paymentMedium) return instruments.filter(isLive).find((i) => i.legacyMedium === m.paymentMedium);
  return undefined;
};

// The account an instrument draws from, when the user has declared it. This is the
// relation that makes "¿cuánto gasté por Yape?" answerable against real money.
export const instrumentAccount = (doc: ProfileDocument, instrumentId?: string): Account | undefined => {
  if (!instrumentId) return undefined;
  const instrument = (doc.paymentInstruments ?? []).find((i) => i.id === instrumentId);
  return instrument?.accountId ? accountById(doc, instrument.accountId) : undefined;
};

// ---- loans (ADR-0008) ----------------------------------------------------------

const loanById = (doc: ProfileDocument, id: string): Loan | undefined => doc.loans?.find((l) => l.id === id);

const paymentsToLoan = (doc: ProfileDocument, loanId: string): { id: string; date: string; amountMinor: Minor; createdAt: number; excessTo?: "next"; inBalance?: boolean }[] => {
  const out: { id: string; date: string; amountMinor: Minor; createdAt: number; excessTo?: "next"; inBalance?: boolean }[] = [];
  for (const m of liveMovements(doc)) {
    if (m.kind === "transfer" && legIs(m.to, "loan", loanId, doc)) {
      out.push({ id: m.id, date: m.date, amountMinor: m.amountToMinor ?? m.amountMinor, createdAt: m.createdAt ?? 0, excessTo: m.excessTo, inBalance: m.inBalance });
    }
  }
  return out.sort((a, b) => compareISO(a.date, b.date));
};

/** Lo que un acuerdo tomó de una tarjeta: baja su deuda sin tocar ninguna
 *  cuenta. No es un pago, y quien sume pagos tiene que saltarlo. */
export const isDebtMove = (m: Movement): boolean => m.kind === "transfer" && m.from.kind === "loan" && m.to.kind === "card";
/** El acuerdo al que ya pasó una deuda que `despues` baja. Quitarla deja la tarjeta con un
 *  saldo a favor que no existe, o esconde una compra posterior. Un ajuste de deuda posterior
 *  al acuerdo ya resume esos días: entonces la deuda de hoy no cambia y no hay nada que cuidar. */
export const agreementOverdrawn = (antes: ProfileDocument, despues: ProfileDocument): Loan | undefined => {
  for (const m of liveMovements(despues)) {
    if (m.kind !== "transfer" || !isDebtMove(m)) continue;
    const loan = (despues.loans ?? []).find((item) => item.id === m.from.id && isLive(item));
    const lane = ledgerCurrency(despues, m.to);
    const lower = (asOf?: string) => cardDebt(despues, m.to.id, asOf, lane) < cardDebt(antes, m.to.id, asOf, lane);
    if (loan && lower() && lower(m.date) && cardDebt(despues, m.to.id, m.date, lane) < 0) return loan;
  }
  return undefined;
};
export const agreementSources = (doc: ProfileDocument, loanId: string): TransferMovement[] =>
  liveMovements(doc).filter((m): m is TransferMovement => m.kind === "transfer" && isDebtMove(m) && legIs(m.from, "loan", loanId, doc));

export interface AgreementDueState extends AgreementDue { pendingMinor: Minor }
export interface AgreementReading {
  stage: AgreementStage;
  /** La suma del cronograma. */
  agreedMinor: Minor;
  paidMinor: Minor;
  balanceMinor: Minor;
  /** Lo que el banco perdona: se reconoce al terminar de pagar, no al firmar. */
  discountMinor: Minor;
  completed: boolean;
  dues: AgreementDueState[];
}
const stagesInOrder = (loan: Loan): AgreementStage[] => [...(loan.agreement?.stages ?? [])].sort((a, b) => compareISO(a.on, b.on) || a.at - b.at);

/** El acuerdo como estaba en `asOf`; null si no es un acuerdo o aún no empezaba.
 *  Un pago cubre primero la fecha más antigua. En un pago único se debe el saldo
 *  entero hasta completar lo acordado: ahí, y no antes, se perdona el resto. */
export const agreementReading = (doc: ProfileDocument, loanId: string, asOf = todayISO()): AgreementReading | null => {
  const loan = loanById(doc, loanId);
  if (!loan?.agreement) return null;
  const stages = stagesInOrder(loan).filter((stage) => compareISO(stage.on, asOf) <= 0);
  const stage = stages.at(-1);
  if (!stage) return null;
  const first = stages.length === 1;
  const paidMinor = paymentsToLoan(doc, loanId)
    .filter((payment) => compareISO(payment.date, asOf) <= 0 && (first
      ? compareISO(payment.date, stage.on) >= 0
      // Lo pagado antes de la etapa ya está en el saldo que dijo el banco.
      : compareISO(payment.date, stage.on) > 0 || (payment.date === stage.on && payment.createdAt > stage.at)))
    .reduce((sum, payment) => sum + payment.amountMinor, 0);
  const agreedMinor = stage.dues.reduce((sum, due) => sum + due.amountMinor, 0);
  const completed = paidMinor >= agreedMinor;
  let left = paidMinor;
  const dues = [...stage.dues].sort((a, b) => compareISO(a.date, b.date)).map((due) => {
    const covered = Math.min(left, due.amountMinor);
    left -= covered;
    return { ...due, pendingMinor: due.amountMinor - covered };
  });
  const startMinor = stage.form === "cuotas" ? agreedMinor : Math.max(stage.owedMinor, agreedMinor);
  return {
    stage, agreedMinor, paidMinor, dues, completed,
    balanceMinor: completed ? 0 : startMinor - paidMinor,
    discountMinor: stage.form === "pago-unico" ? Math.max(0, stage.owedMinor - agreedMinor) : 0
  };
};

/** Cómo se llama lo que toca pagar: un acuerdo no siempre tiene cuotas. */
export const loanDueLabel = (loan: Loan): string => loan.agreement ? loan.name : loan.schedule ? `Pago ${loan.name}` : `Cuota ${loan.name}`;

export const loanHasPayments = (doc: ProfileDocument, loanId: string): boolean => paymentsToLoan(doc, loanId).length > 0;

/* Dónde entró el dinero del préstamo: la transferencia que SALE de él hacia
   una cuenta tuya. No toca el saldo del préstamo —ya está dentro del saldo de
   apertura—; sólo sube la cuenta que lo recibió. */
export const loanDisbursement = (doc: ProfileDocument, loanId: string): TransferMovement | undefined =>
  liveMovements(doc).find((m): m is TransferMovement => m.kind === "transfer" && m.to.kind !== "card" && legIs(m.from, "loan", loanId, doc));

/** El préstamo visto desde su último saldo del banco: ese saldo, su fecha y lo
 *  que seguía vencido ocupan el lugar de los de apertura. */
type LoanFrom = Loan & { cp?: LoanCheckpoint };
const loanFrom = (loan: Loan, asOf?: string): LoanFrom => {
  const cp = loan.agreement ? undefined : checkpointAt(loan.checkpoints, asOf);
  return cp ? { ...loan, openingBalanceMinor: cp.balanceMinor, openingAsOf: cp.date, openingOverdue: cp.overdue, cp } : loan;
};
/** Los pagos que ese saldo todavía no resume. */
const countsFrom = (loan: LoanFrom) => (payment: Pick<Movement, "date" | "createdAt" | "inBalance">): boolean =>
  loan.cp ? !absorbedBy(payment, loan.cp) : compareISO(payment.date, loan.openingAsOf) >= 0;

// Outstanding balance, DERIVED (never stored): walk month by month from the opening
// anchor, accruing interest on the running balance and subtracting the payments
// actually recorded that month. Interest accrues on the BALANCE, not on a schedule —
// so a missed payment grows the debt, which is the honest behaviour.
export const loanBalance = (doc: ProfileDocument, loanId: string, asOf = todayISO()): Minor => {
  const base = loanById(doc, loanId);
  if (!base) return 0;
  const loan = loanFrom(base, asOf);
  if (loan.agreement) return agreementReading(doc, loanId, asOf)?.balanceMinor ?? 0;
  if (compareISO(asOf, loan.openingAsOf) < 0) return 0;
  const monthlyRate = loan.annualRatePercent != null && loan.annualRatePercent > 0
    ? monthlyRateFromAnnual(loan.annualRatePercent)
    : 0;
  /* Un pago anterior al ancla ya está dentro del saldo de apertura: restarlo
     otra vez lo contaba dos veces (D14). El del mismo día del ancla sí cuenta. */
  const payments = paymentsToLoan(doc, loanId).filter((p) => compareISO(p.date, asOf) <= 0 && countsFrom(loan)(p));

  let balance = loan.openingBalanceMinor;
  let cursor = loan.openingAsOf;
  let paid = 0;
  // Cap the walk: 100 years of months is far beyond any real loan, and guards a
  // corrupt opening date from spinning forever.
  for (let step = 0; step < 1200 && compareISO(cursor, asOf) < 0; step++) {
    const fullPeriodEnd = addMonths(cursor, 1);
    const partial = compareISO(fullPeriodEnd, asOf) > 0;
    const nextCursor = partial ? asOf : fullPeriodEnd;
    /* Un periodo a medias devenga su parte, no el mes entero: antes, al día
       siguiente de registrar el préstamo ya se debía un mes de interés y el
       patrimonio caía de golpe (D14). */
    /* El interés corre por los días que estuvo cada saldo: pagar cuatro días
       tarde cuesta cuatro días, no el mes entero (DEU-57). */
    const days = daysBetween(cursor, fullPeriodEnd);
    let from = cursor;
    let accrued = 0;
    const accrue = (to: string) => {
      if (monthlyRate > 0 && balance > 0) accrued += balance * monthlyRate * (daysBetween(from, to) / days);
      from = to;
    };
    while (paid < payments.length && compareISO(payments[paid]!.date, nextCursor) <= 0) {
      accrue(payments[paid]!.date);
      balance -= payments[paid]!.amountMinor;
      paid += 1;
    }
    accrue(nextCursor);
    balance += Math.round(accrued);
    cursor = nextCursor;
  }
  // Any payment dated exactly at the anchor still counts.
  while (paid < payments.length) {
    balance -= payments[paid]!.amountMinor;
    paid += 1;
  }
  return Math.max(0, balance);
};

/** Con ese saldo inicial, los pagos ya hechos superan la deuda y el saldo, que no baja de
 *  cero, escondería la diferencia. Con un ajuste de saldo decide el ajuste. Se prueba con un
 *  céntimo más porque quedar justo en cero sí es posible. */
export const loanOverpaidBy = (doc: ProfileDocument, loan: Loan, asOf = todayISO()): boolean =>
  !loan.agreement && !checkpointAt(loan.checkpoints, asOf)
  && loanBalance({ ...doc, loans: [{ ...loan, openingBalanceMinor: loan.openingBalanceMinor + 1 }] }, loan.id, asOf) === 0;

export interface LoanDueState { date: string; amountMinor: Minor; pendingMinor: Minor; /** Por definir: hay un día, pero todavía no un monto. No suma en ninguna cuenta. */ open?: true }
/** Los días de pago de un préstamo sin cuota mensual, con lo pendiente de cada
 *  uno. Lo ya pagado se lee del saldo, no de los pagos: así también cuenta lo que
 *  bajó con «Ajustar saldo». Cubre primero la fecha más antigua. */
export const loanSchedule = (doc: ProfileDocument, loan: Loan, today = todayISO()): LoanDueState[] => {
  if (!loan.schedule || loan.agreement) return [];
  let left = loanBalance(doc, loan.id, today);
  let covered = Math.max(0, (loan.scheduleBaseMinor ?? loan.openingBalanceMinor) - left);
  return [...loan.schedule].sort((a, b) => compareISO(a.date, b.date)).map((due): LoanDueState => {
    if (due.open) return { date: due.date, amountMinor: 0, pendingMinor: 0, ...(left > 0 ? { open: true as const } : {}) };
    if (due.amountMinor == null) {
      const paid = covered;
      // Con tasa, el saldo sigue creciendo hasta el día del pago.
      const pendingMinor = left > 0 && loan.annualRatePercent && compareISO(due.date, today) > 0
        ? left + loanBalance({ ...doc, movements: doc.movements.filter((m) => compareISO(m.date, today) <= 0) }, loan.id, due.date) - loanBalance(doc, loan.id, today)
        : left;
      covered = 0;
      left = 0;
      return { date: due.date, amountMinor: paid + pendingMinor, pendingMinor };
    }
    const paid = Math.min(covered, due.amountMinor);
    covered -= paid;
    const pendingMinor = Math.min(due.amountMinor - paid, left);
    left -= pendingMinor;
    return { date: due.date, amountMinor: due.amountMinor, pendingMinor };
  });
};
/** Con una persona no hay vencimientos: un día que pasó sin pago sigue pendiente
 *  y se cuenta hoy, sin darlo por vencido. */
const isFlexible = (loan: Loan): boolean => loan.schedule != null && loan.lenderKind === "person";

export const loanBalancesByCurrency = (doc: ProfileDocument, asOf?: string): CurrencyTotals => {
  const totals: CurrencyTotals = {};
  for (const loan of (doc.loans ?? []).filter(isLive)) {
    addToTotals(totals, loan.currency, loanBalance(doc, loan.id, asOf));
  }
  return totals;
};

export const nextLoanDueDate = (doc: ProfileDocument, loanId: string, today = todayISO()): string | undefined => {
  const loan = loanById(doc, loanId);
  if (!loan) return undefined;
  if (loan.agreement) return agreementReading(doc, loanId, today)?.dues.find((due) => due.pendingMinor > 0 && compareISO(due.date, today) >= 0)?.date;
  if (loan.schedule) return loanSchedule(doc, loan, today).find((due) => due.pendingMinor > 0 && compareISO(due.date, today) >= 0)?.date;
  const from = loan.firstDueOn && compareISO(loan.firstDueOn, today) > 0 ? loan.firstDueOn : today;
  const thisMonth = dayInMonthOf(from, loan.dueDay);
  return compareISO(thisMonth, from) >= 0 ? thisMonth : dayInMonthOf(addMonths(from, 1), loan.dueDay);
};

/** El monto ya conocido de la cuota de ese mes. */
const knownInstallment = (loan: Loan, dueOn: string) => loan.installmentsOn?.find((one) => one.month === monthKeyOf(dueOn) && !one.open);

/** ¿La cuota de esa fecha es solo una estimación? */
export const isEstimatedInstallment = (loan: Loan, dueOn: string): boolean => Boolean(loan.variable) && !knownInstallment(loan, dueOn);

/** Ese pago, ya con su monto. Lo demás del cronograma no cambia. */
export const definedPayment = (loan: Loan, paid: { date: string; amountMinor: Minor; paidBy: string }): Pick<Loan, "schedule" | "installmentsOn"> => loan.schedule
  ? { schedule: loan.schedule.map((due) => due.date === paid.date ? { ...paid } : due) }
  : { installmentsOn: [...(loan.installmentsOn ?? []).filter((one) => one.month !== monthKeyOf(paid.date)), { month: monthKeyOf(paid.date), amountMinor: paid.amountMinor, paidBy: paid.paidBy }].sort((a, b) => a.month.localeCompare(b.month)) };

/** Borrar, reponer o corregir el pago que definió un monto cambia también ese
 *  monto: sin su pago vuelve a estar por definir. */
export const withPaymentsDefined = (before: ProfileDocument, after: ProfileDocument, t: number): ProfileDocument => {
  if (before.movements === after.movements || !after.loans?.some((loan) => loan.schedule?.some((due) => due.paidBy) || loan.installmentsOn?.some((one) => one.paidBy))) return after;
  const paidIn = (doc: ProfileDocument, loan: Loan, id: string): Minor => {
    const move = doc.movements.find((m) => m.id === id && isLive(m));
    return move?.kind === "transfer" && move.to.kind === "loan" && move.to.id === loan.id ? move.amountMinor : 0;
  };
  let changed = false;
  const loans = after.loans.map((loan) => {
    const was = before.loans?.find((one) => one.id === loan.id);
    // El mismo guardado ya reescribió el préstamo: vale lo que dejó.
    if (!was || was.schedule !== loan.schedule || was.installmentsOn !== loan.installmentsOn || was.checkpoints !== loan.checkpoints || was.openingAsOf !== loan.openingAsOf) return loan;
    let touched = false;
    const redefined = <T extends { amountMinor?: Minor; open?: true; paidBy?: string }>(entry: T): T => {
      if (!entry.paidBy) return entry;
      const had = paidIn(before, loan, entry.paidBy);
      const has = paidIn(after, loan, entry.paidBy);
      if (had === has) return entry;
      const move = before.movements.find((m) => m.id === entry.paidBy);
      const point = checkpointAt(loan.checkpoints);
      // Un ajuste posterior del saldo ya contaba este pago: la deuda no cambia.
      if (move && point && absorbedBy(move, point)) return entry;
      touched = true;
      return { ...entry, open: has ? undefined : true, ...(had && has ? { amountMinor: (entry.amountMinor ?? 0) + has - had } : {}) };
    };
    const schedule = loan.schedule?.map(redefined);
    const installmentsOn = loan.installmentsOn?.map(redefined);
    if (!touched) return loan;
    changed = true;
    return { ...loan, ...(schedule ? { schedule } : {}), ...(installmentsOn ? { installmentsOn } : {}), updatedAt: t };
  });
  return changed ? { ...after, loans } : after;
};

/** El pago que un abono completa cuando su monto no estaba cerrado: el primer día
 *  por definir, o la cuota variable más antigua sin pagar si es estimada. Con lo
 *  pagado queda definido, y así ni sobra ni falta frente a una estimación. */
export const loanOpenPayment = (doc: ProfileDocument, loan: Loan, today = todayISO()): { date: string; /** Lo ya cubierto de esa fecha. */ coveredMinor: Minor } | undefined => {
  if (loan.agreement || loanBalance(doc, loan.id, today) <= 0) return undefined;
  if (loan.schedule) {
    const first = loanSchedule(doc, loan, today).find((due) => due.open || due.pendingMinor > 0);
    return first?.open ? { date: first.date, coveredMinor: 0 } : undefined;
  }
  if (!loan.variable || loan.installmentMinor <= 0) return undefined;
  let paid = coveredByPayments(doc, loan, today);
  for (const due of loanDuesBefore(loan, today)) {
    if (paid < due.amountMinor) return isEstimatedInstallment(loan, due.date) ? { date: due.date, coveredMinor: paid } : undefined;
    paid -= due.amountMinor;
  }
  const next = nextPendingLoanDue(doc, loan, today);
  return next && isEstimatedInstallment(loan, next.date) ? { date: next.date, coveredMinor: loanInstallmentOn(loan, next.date) - next.pendingMinor } : undefined;
};

export interface OverdueInstallments {
  /** La primera cuota que quedó sin pagar completa. */
  dueOn: string;
  lastDueOn: string;
  installments: number;
  amountMinor: Minor;
}

/** Las cuotas cuya fecha ya pasó, desde el saldo de apertura. La del mismo día
 *  del saldo no cuenta: quien lo anotó ya sabía si la había pagado. */
/** La cuota que regía en esa fecha: un pago anticipado puede bajar la de las
 *  siguientes, y las anteriores se pagaron con la de entonces. */
export const loanInstallmentOn = (loan: Loan, dueOn: string): Minor =>
  knownInstallment(loan, dueOn)?.amountMinor ?? [...(loan.pastInstallments ?? [])].sort((a, b) => compareISO(a.until, b.until)).find((past) => compareISO(dueOn, past.until) <= 0)?.installmentMinor ?? loan.installmentMinor;

/* Un pago pregunta por todas las cuotas anteriores, y cada lectura recorre todos
   los pagos: con cinco años de cuotas eran miles de vueltas por dibujo. Mientras
   sean el mismo préstamo y el mismo libro, la respuesta no cambia. */
const duesByLoan = new WeakMap<Loan, Map<string, { date: string; amountMinor: Minor }[]>>();
const loanDuesBefore = (base: Loan, today: string): { date: string; amountMinor: Minor }[] => {
  let byDay = duesByLoan.get(base);
  if (!byDay) { byDay = new Map(); duesByLoan.set(base, byDay); }
  let dues = byDay.get(today);
  if (!dues) { dues = readLoanDuesBefore(base, today); byDay.set(today, dues); }
  return dues;
};
const readLoanDuesBefore = (base: Loan, today: string): { date: string; amountMinor: Minor }[] => {
  const loan = loanFrom(base, today);
  /* Desde un saldo del banco sí cuenta la del mismo día: si ya se pagó, está en
     lo adelantado (`aheadMinor`). */
  const after = loan.cp ? 0 : 1;
  const dues: { date: string; amountMinor: Minor }[] = [];
  /* Lo que ya venía vencido al registrarlo: una cuota por mes desde esa fecha
     hasta el día del saldo; si sobra, va con la última. */
  let late = Math.min(loan.openingOverdue?.minorByCurrency[loan.currency] ?? 0, loan.openingBalanceMinor);
  for (let index = 0; loan.openingOverdue && late > 0; index += 1) {
    const date = index === 0 ? loan.openingOverdue.dueOn : dayInMonthOf(addMonths(dayInMonthOf(loan.openingOverdue.dueOn, 1), index), loan.dueDay);
    const nextDate = dayInMonthOf(addMonths(dayInMonthOf(loan.openingOverdue.dueOn, 1), index + 1), loan.dueDay);
    const last = loan.installmentMinor <= 0 || compareISO(nextDate, loan.openingAsOf) >= after;
    const amountMinor = last ? late : Math.min(late, loan.installmentMinor);
    dues.push({ date, amountMinor });
    late -= amountMinor;
  }
  if (loan.installmentMinor <= 0) return dues.filter((due) => compareISO(due.date, today) < 0);
  const month = dayInMonthOf(loan.openingAsOf, 1);
  for (let index = 0; index < 1200; index += 1) {
    const due = dayInMonthOf(addMonths(month, index), loan.dueDay);
    if (compareISO(due, today) >= 0) break;
    if (loan.firstDueOn && compareISO(due, loan.firstDueOn) < 0) continue;
    if (compareISO(due, loan.openingAsOf) >= after) dues.push({ date: due, amountMinor: loanInstallmentOn(loan, due) });
  }
  return dues;
};
/** Qué hace un pago con las cuotas (DEU-15; Reglamento de la SBS). Lo que pasa
 *  de DOS cuotas, contada la del periodo y aparte lo vencido, es un pago
 *  anticipado: cubre lo vencido y la cuota del periodo, y el resto baja el
 *  capital. Con dos cuotas o menos, o si la persona pidió adelantar cuotas
 *  (`excessTo: "next"`), cubre las siguientes en orden. */
export interface LoanPaymentSplit { kind: "cuotas" | "anticipado"; lateMinor: Minor; periodMinor: Minor; capitalMinor: Minor }
export const splitLoanPayment = (doc: ProfileDocument, loanId: string, payment: { amountMinor: Minor; date: string; excessTo?: "next" }, coveredMinor?: Minor): LoanPaymentSplit => {
  const loan = loanById(doc, loanId);
  const amountMinor = payment.amountMinor;
  if (!loan || loan.agreement || loan.installmentMinor <= 0) return { kind: "cuotas", lateMinor: 0, periodMinor: amountMinor, capitalMinor: 0 };
  const covered = coveredMinor ?? coveredByPayments(doc, loan, payment.date);
  const dueMinor = loanDuesBefore(loan, payment.date).reduce((sum, due) => sum + due.amountMinor, 0);
  const lateMinor = Math.min(amountMinor, Math.max(0, dueMinor - covered));
  const installment = loanInstallmentOn(loan, nextLoanDueDate(doc, loanId, payment.date) ?? payment.date);
  const rest = amountMinor - lateMinor;
  if (payment.excessTo === "next" || rest <= 2 * installment) return { kind: "cuotas", lateMinor, periodMinor: rest, capitalMinor: 0 };
  const periodMinor = Math.max(0, installment - Math.max(0, covered - dueMinor));
  return { kind: "anticipado", lateMinor, periodMinor, capitalMinor: rest - periodMinor };
};

/** Cómo quedaría un préstamo con un pago más. Se registra ahora: uno del mismo
 *  día que el último saldo guardado va después de él, como al guardarlo. */
export const loanReadingWithPayment = (doc: ProfileDocument, loanId: string, payment: { amountMinor: Minor; date: string; accountId: string }): LoanReading | null => {
  const t = Date.now();
  return loanReading({ ...doc, movements: [...doc.movements, { id: "pago-previsto", kind: "transfer", amountMinor: payment.amountMinor, date: payment.date, from: { kind: "account", id: payment.accountId }, to: { kind: "loan", id: loanId }, createdAt: t, updatedAt: t }] }, loanId);
};

/** Cada pago desde la apertura con lo que hizo, en el orden en que se pagó. */
type LoanWalk = { id: string; amountMinor: Minor; split: LoanPaymentSplit }[];
const walkByDoc = new WeakMap<ProfileDocument, WeakMap<Loan, Map<string, LoanWalk>>>();
const loanPaymentWalk = (doc: ProfileDocument, base: Loan, today: string): LoanWalk => {
  let byLoan = walkByDoc.get(doc);
  if (!byLoan) { byLoan = new WeakMap(); walkByDoc.set(doc, byLoan); }
  let byDay = byLoan.get(base);
  if (!byDay) { byDay = new Map(); byLoan.set(base, byDay); }
  let walk = byDay.get(today);
  if (!walk) { walk = readLoanPaymentWalk(doc, base, today); byDay.set(today, walk); }
  return walk;
};
const readLoanPaymentWalk = (doc: ProfileDocument, base: Loan, today: string): LoanWalk => {
  const loan = loanFrom(base, today);
  let covered = loan.cp?.aheadMinor ?? 0;
  return paymentsToLoan(doc, loan.id)
    .filter((payment) => countsFrom(loan)(payment) && compareISO(payment.date, today) <= 0)
    .sort((a, b) => compareISO(a.date, b.date) || a.createdAt - b.createdAt)
    .map((payment) => {
      const split = splitLoanPayment(doc, loan.id, payment, covered);
      covered += split.lateMinor + split.periodMinor;
      return { id: payment.id, amountMinor: payment.amountMinor, split };
    });
};
/** Cuánto de las cuotas cubren los pagos registrados. */
const coveredByPayments = (doc: ProfileDocument, loan: Loan, today: string): Minor =>
  loanPaymentWalk(doc, loan, today).reduce((sum, { split }) => sum + split.lateMinor + split.periodMinor, loanFrom(loan, today).cp?.aheadMinor ?? 0);

/** Los pagos que pasan de dos cuotas, y si bajaron el capital o adelantaron
 *  cuotas. Los demás no tienen tipo que elegir. */
export const loanPrepayments = (doc: ProfileDocument, loanId: string, today = todayISO()): Map<string, "anticipado" | "adelanto"> => {
  const loan = loanById(doc, loanId);
  if (!loan || loan.agreement || loan.installmentMinor <= 0) return new Map();
  return new Map(loanPaymentWalk(doc, loan, today).flatMap(({ id, split }): [string, "anticipado" | "adelanto"][] =>
    split.kind === "anticipado" ? [[id, "anticipado"]] : split.periodMinor > 2 * loan.installmentMinor ? [[id, "adelanto"]] : []));
};

/** Lo vencido de un préstamo (2026-12-22): cuotas cuya fecha pasó, menos lo
 *  pagado, que cubre primero la más antigua. Hasta ahora ninguna pantalla lo
 *  sabía: con cuatro cuotas sin pagar sólo se veía «toca el 15 ene.». */
export const overdueInstallments = (doc: ProfileDocument, loanId: string, today = todayISO()): OverdueInstallments | null => {
  const loan = loanById(doc, loanId);
  if (loan?.agreement) {
    const late = agreementReading(doc, loanId, today)?.dues.filter((due) => due.pendingMinor > 0 && compareISO(due.date, today) < 0) ?? [];
    if (late.length === 0) return null;
    return { dueOn: late[0]!.date, lastDueOn: late.at(-1)!.date, installments: late.length, amountMinor: late.reduce((sum, due) => sum + due.pendingMinor, 0) };
  }
  if (!loan) return null;
  if (loan.schedule) {
    const late = isFlexible(loan) ? [] : loanSchedule(doc, loan, today).filter((due) => due.pendingMinor > 0 && compareISO(due.date, today) < 0);
    return late.length ? { dueOn: late[0]!.date, lastDueOn: late.at(-1)!.date, installments: late.length, amountMinor: late.reduce((sum, due) => sum + due.pendingMinor, 0) } : null;
  }
  let paid = coveredByPayments(doc, loan, today);
  // La última cuota puede ser menor, y después de ella ya no vence ninguna.
  let owed = loanBalance(doc, loanId, today);
  const late: string[] = [];
  let amountMinor = 0;
  for (const due of loanDuesBefore(loan, today)) {
    const covered = Math.min(paid, due.amountMinor);
    paid -= covered;
    const pending = Math.min(due.amountMinor - covered, owed);
    if (pending <= 0) continue;
    late.push(due.date);
    amountMinor += pending;
    owed -= pending;
  }
  return late.length ? { dueOn: late[0]!, lastDueOn: late.at(-1)!, installments: late.length, amountMinor } : null;
};

export interface LoanReading {
  loanId: string;
  currency: string;
  balanceMinor: Minor;
  paidMinor: Minor; // recorded payments so far
  installmentMinor: Minor;
  /** Lo que falta de la próxima fecha: la inicial de un acuerdo no vale lo mismo
   *  que una cuota, y una cuota puede estar pagada en parte. */
  nextDueMinor?: Minor;
  nextDueDate?: string;
  /** Cuotas que vencieron sin pago registrado; null si va al día. */
  overdue: OverdueInstallments | null;
  annualRatePercent?: number;
  /** Months left at the agreed installment; null when it never amortizes or is unknown. */
  monthsRemaining: number | null;
  /* El interés de UN mes sobre el saldo de hoy. Se llena sólo cuando la
     cuota no alcanza a cubrirlo, que es cuando la deuda no baja nunca: la
     pantalla decía «No se amortiza» y se quedaba callada sobre el porqué,
     teniendo el número a mano. Saber que el interés del mes es S/ 711 y la
     cuota S/ 200 dice además cuánto hay que subirla. */
  monthlyInterestMinor?: Minor;
  /** Los días de pago, si no se paga con una cuota mensual. */
  schedule?: LoanDueState[];
  /** Progress 0..1 against the opening anchor, for a track. */
  progress: number;
}

export const loanReading = (doc: ProfileDocument, loanId: string, today = todayISO()): LoanReading | null => {
  const loan = loanById(doc, loanId);
  if (!loan) return null;
  const balanceMinor = loanBalance(doc, loanId, today);
  const overdue = overdueInstallments(doc, loanId, today);
  const paidMinor = paymentsToLoan(doc, loanId)
    .filter((p) => compareISO(p.date, today) <= 0)
    .reduce((sum, p) => sum + p.amountMinor, 0);
  if (loan.agreement) {
    const state = agreementReading(doc, loanId, today);
    const next = state?.dues.find((due) => due.pendingMinor > 0 && compareISO(due.date, today) >= 0);
    return {
      loanId, currency: loan.currency, balanceMinor, paidMinor,
      installmentMinor: next?.amountMinor ?? loan.installmentMinor,
      nextDueMinor: next?.pendingMinor ?? 0,
      nextDueDate: next?.date,
      overdue,
      annualRatePercent: state?.stage.ratePercent,
      monthsRemaining: state?.dues.filter((due) => due.pendingMinor > 0).length ?? 0,
      progress: state && state.agreedMinor > 0 ? Math.min(1, state.paidMinor / state.agreedMinor) : 0
    };
  }
  if (loan.schedule) {
    const schedule = loanSchedule(doc, loan, today);
    const next = schedule.find((due) => due.pendingMinor > 0 && compareISO(due.date, today) >= 0);
    return {
      loanId, currency: loan.currency, balanceMinor, paidMinor, installmentMinor: 0,
      nextDueMinor: next?.pendingMinor ?? 0,
      nextDueDate: next?.date,
      overdue, schedule,
      annualRatePercent: loan.annualRatePercent,
      monthsRemaining: schedule.filter((due) => due.pendingMinor > 0).length,
      progress: loan.openingBalanceMinor > 0 ? Math.min(1, Math.max(0, 1 - balanceMinor / loan.openingBalanceMinor)) : 0
    };
  }
  const monthlyRate = loan.annualRatePercent != null && loan.annualRatePercent > 0
    ? monthlyRateFromAnnual(loan.annualRatePercent)
    : 0;

  let monthsRemaining: number | null = null;
  let monthlyInterestMinor: Minor | undefined;
  if (balanceMinor <= 0) monthsRemaining = 0;
  else if (loan.installmentMinor > 0) {
    let running = balanceMinor;
    let months = 0;
    while (months < 1200) {
      const interest = Math.round(running * monthlyRate);
      // The installment must beat the interest, or the balance never falls.
      if (loan.installmentMinor <= interest) { months = -1; monthlyInterestMinor = interest; break; }
      running = running + interest - loan.installmentMinor;
      months += 1;
      if (running <= 0) break;
    }
    monthsRemaining = months >= 0 && months < 1200 ? months : null;
  }

  const next = balanceMinor > 0 ? nextPendingLoanDue(doc, loan, today) : undefined;
  return {
    loanId,
    currency: loan.currency,
    balanceMinor,
    paidMinor,
    installmentMinor: loan.installmentMinor,
    ...(next && loan.installmentMinor > 0 ? { nextDueMinor: Math.max(0, Math.min(next.pendingMinor, balanceMinor - (overdue?.amountMinor ?? 0))) } : {}),
    nextDueDate: next?.date,
    overdue,
    annualRatePercent: loan.annualRatePercent,
    monthsRemaining,
    monthlyInterestMinor,
    progress: loan.openingBalanceMinor > 0
      ? Math.min(1, Math.max(0, 1 - balanceMinor / loan.openingBalanceMinor))
      : 0
  };
};

/** Lo ya adelantado de las cuotas que vienen: lo que cubrieron los pagos menos
 *  las cuotas que ya vencieron. Pagar el 16 la cuota del 15 no borra la del mes
 *  siguiente, y un pago anticipado tampoco: su resto bajó el capital. */
export const loanPaidAhead = (doc: ProfileDocument, loan: Loan, today: string): Minor =>
  Math.max(0, coveredByPayments(doc, loan, today) - loanDuesBefore(loan, today).reduce((sum, due) => sum + due.amountMinor, 0));

/** La próxima cuota con algo por pagar: una ya adelantada se salta. */
const nextPendingLoanDue = (doc: ProfileDocument, loan: Loan, today: string): { date: string; pendingMinor: Minor } | undefined => {
  const first = nextLoanDueDate(doc, loan.id, today);
  if (!first) return undefined;
  if (loan.installmentMinor <= 0) return { date: first, pendingMinor: 0 };
  let ahead = loanPaidAhead(doc, loan, today);
  for (let index = 0; index < 1200; index += 1) {
    const date = dayInMonthOf(addMonths(first, index), loan.dueDay);
    const installment = loanInstallmentOn(loan, date);
    if (ahead < installment) return { date, pendingMinor: installment - ahead };
    ahead -= installment;
  }
  return undefined;
};

/** Lo que un préstamo pide en un ciclo: lo ya pagado en él (hasta la cuota) más
 *  las cuotas que faltan, hasta que la deuda se acaba. Con interés si se declaró
 *  la tasa, igual que `loanReading`. */
export const loanDuesInRange = (doc: ProfileDocument, loanId: string, range: { startDate: string; endDate: string }, today = todayISO()): Minor => {
  const loan = loanById(doc, loanId);
  if (loan?.agreement) {
    // Lo que falta de lo vencido se suma aparte; el resto del cronograma es de su ciclo.
    return (agreementReading(doc, loanId, today)?.dues ?? [])
      .filter((due) => compareISO(due.date, range.startDate) >= 0 && compareISO(due.date, range.endDate) <= 0)
      .reduce((sum, due) => sum + due.amountMinor - (compareISO(due.date, today) < 0 ? due.pendingMinor : 0), 0);
  }
  if (loan?.schedule) {
    const inRange = (date: string) => compareISO(date, range.startDate) >= 0 && compareISO(date, range.endDate) <= 0;
    return loanSchedule(doc, loan, today).reduce((sum, due) => {
      const past = compareISO(due.date, today) < 0;
      // Lo vencido con un banco se suma aparte; lo que quedó de un día con una persona se cuenta hoy.
      const pendingOn = past ? (isFlexible(loan) ? today : undefined) : due.date;
      return sum + (inRange(due.date) ? due.amountMinor - due.pendingMinor : 0) + (pendingOn && inRange(pendingOn) ? due.pendingMinor : 0);
    }, 0);
  }
  if (!loan || loan.installmentMinor <= 0) return 0;
  const paidIn = (from: string, to: string) => paymentsToLoan(doc, loanId)
    .filter((payment) => compareISO(payment.date, from) >= 0 && compareISO(payment.date, to) <= 0)
    .reduce((sum, payment) => sum + payment.amountMinor, 0);
  let total = compareISO(range.startDate, today) > 0 ? 0
    : Math.min(loanInstallmentOn(loan, range.startDate), paidIn(range.startDate, compareISO(today, range.endDate) < 0 ? today : range.endDate));
  const firstDue = nextLoanDueDate(doc, loanId, today);
  if (!firstDue) return total;
  const monthlyRate = loan.annualRatePercent != null && loan.annualRatePercent > 0 ? monthlyRateFromAnnual(loan.annualRatePercent) : 0;
  // Lo vencido no es de ningún ciclo que viene: se debe hoy y va aparte.
  let running = loanBalance(doc, loanId, today) - (overdueInstallments(doc, loanId, today)?.amountMinor ?? 0);
  let ahead = loanPaidAhead(doc, loan, today);
  for (let index = 0; index < 1200 && running > 0; index += 1) {
    const due = dayInMonthOf(addMonths(firstDue, index), loan.dueDay);
    if (compareISO(due, range.endDate) > 0) break;
    if (index > 0) running += Math.round(running * monthlyRate);
    const installment = loanInstallmentOn(loan, due);
    const covered = Math.min(ahead, installment);
    ahead -= covered;
    const pending = Math.min(running, installment - covered);
    if (compareISO(due, range.startDate) >= 0) total += pending;
    running -= pending;
  }
  return total;
};

// ---- receivables ("me lo deben") -----------------------------------------------

// A reimbursable expense you fronted for someone else. It left your account, so it is
// real spend today; what is pending is the part nobody has paid back yet. Refunds
// pointing at it (refundOf) are the repayment.
export interface Receivable {
  movementId: string;
  date: string;
  label: string;
  /** A quién se le cobra; ausente en lo marcado antes de que se preguntara. */
  owedBy?: string;
  currency: string;
  amountMinor: Minor; // what you fronted
  /** Lo que le toca a la otra persona: el gasto entero, o su parte si fue a medias. */
  owedMinor: Minor;
  repaidMinor: Minor; // refunds already received against it
  pendingMinor: Minor;
}

export const receivables = (doc: ProfileDocument): Receivable[] => {
  const catName = new Map(doc.categories.map((c) => [c.id, c.name]));
  const repaidByMovement = new Map<string, Minor>();
  for (const m of liveMovements(doc)) {
    if (m.kind === "expense" && m.refundOf) {
      repaidByMovement.set(m.refundOf, (repaidByMovement.get(m.refundOf) ?? 0) + m.amountMinor);
    }
  }
  const out: Receivable[] = [];
  for (const m of liveMovements(doc)) {
    if (m.kind !== "expense" || !m.reimbursable || m.refundOf) continue;
    const currency = movementCurrency(doc, m);
    if (!currency) continue;
    const repaidMinor = repaidByMovement.get(m.id) ?? 0;
    const owedMinor = Math.min(m.owedMinor ?? m.amountMinor, m.amountMinor);
    const pendingMinor = Math.max(0, owedMinor - repaidMinor);
    out.push({
      movementId: m.id,
      date: m.date,
      label: m.note?.trim() || catName.get(m.categoryId) || "Gasto",
      owedBy: m.owedBy?.trim() || undefined,
      currency,
      amountMinor: m.amountMinor,
      owedMinor,
      repaidMinor,
      pendingMinor
    });
  }
  return out.sort((a, b) => compareISO(b.date, a.date));
};

/** Los gastos que aún admiten un reembolso, del más nuevo al más viejo, en el
 *  último año. Lo de la casa que alguien adelantó vive en dos libros y se
 *  devuelve desde Transferencia o Aportes: aquí no entra. */
export interface Refundable {
  movementId: string;
  date: string;
  currency: string;
  /** Lo que todavía no se ha devuelto. */
  leftMinor: Minor;
  /** De eso, lo que debe otra persona; sin deudor no va. */
  pendingMinor?: Minor;
  owedBy?: string;
  /** La tarjeta con que se pagó: el reembolso también puede volver a ella. */
  cardId?: string;
  /** Un gasto de la casa que pagó esta persona: lo devuelve la cuenta común, con
   *  una transferencia, y no se guarda como reembolso. */
  house?: { linkId: string; label: string; emoji?: string; paidWith?: string; accountId?: string };
}

export const refundables = (doc: ProfileDocument, today: string): Refundable[] => {
  const from = addDays(today, -365);
  const cash = new Set(doc.accounts.filter((account) => account.liquidity === "caja").map((account) => account.id));
  const refunded = new Map<string, Minor>();
  for (const m of liveMovements(doc)) if (m.kind === "expense" && m.refundOf) refunded.set(m.refundOf, (refunded.get(m.refundOf) ?? 0) + m.amountMinor);
  const pending = new Map(receivables(doc).map((item) => [item.movementId, item.pendingMinor]));
  const out: Array<Refundable & { createdAt: number }> = [];
  for (const m of liveMovements(doc)) {
    if (m.kind !== "expense" || m.refundOf || m.linkId || m.advanceFor || m.paidBy || m.householdSpread || (m.accountId && cash.has(m.accountId))) continue;
    if (compareISO(m.date, from) < 0 || compareISO(m.date, today) > 0) continue;
    const currency = movementCurrency(doc, m);
    const leftMinor = m.amountMinor - (refunded.get(m.id) ?? 0);
    if (!currency || leftMinor <= 0) continue;
    out.push({ movementId: m.id, date: m.date, currency, leftMinor, pendingMinor: pending.get(m.id) || undefined, owedBy: m.reimbursable ? m.owedBy?.trim() || undefined : undefined,
      cardId: m.paymentMethod === "credit" ? m.cardId : undefined, createdAt: m.createdAt });
  }
  return out.sort((a, b) => compareISO(b.date, a.date) || b.createdAt - a.createdAt).map(({ createdAt: _, ...item }) => item);
};

// ---- household (shared profile) -------------------------------------------------

export interface HouseholdMemberPosition {
  profileId: string;
  paidMinor: Minor; // what this person actually put in
  shareMinor: Minor; // what the split says was theirs to pay
  netMinor: Minor; // paid - share: positive means the house owes them
}

export interface HouseholdMonth {
  month: string;
  currency: string;
  sharedMinor: Minor; // expenses that name who paid, and therefore split
  /** Gasto sin `paidBy` que salió de la CUENTA COMÚN. En el modelo de plan y
   *  fondeo éste es el caso normal —la casa paga lo suyo— y llamarlo «sin decir
   *  quién pagó» lo presentaba como un dato que falta cuando no falta nada. */
  fromCommonMinor: Minor;
  /** Gasto sin `paidBy` que NO salió de la común: ahí sí falta el dato. */
  unattributedMinor: Minor;
  members: HouseholdMemberPosition[];
}

// Integer split that loses no cent: floor by weight, then hand the remaining cents to
// whoever the division shortchanged most — the largest-remainder method. Handing them
// out in member order instead would be simpler and quietly unfair: the first person
// listed would absorb the leftover cent of EVERY expense, which over a month of thirty
// is a real and always one-sided difference. Ties break by position only after the
// remainders are compared, so the result stays deterministic. The parts always add back
// to `totalMinor`, which is what keeps the net positions summing to exactly zero.
export const shareOut = (totalMinor: Minor, weights: number[]): Minor[] => {
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  if (total <= 0 || weights.length === 0) return weights.map(() => 0);
  const sign = totalMinor < 0 ? -1 : 1;
  const absolute = Math.abs(totalMinor);
  const exact = weights.map((weight) => (absolute * weight) / total);
  const parts = exact.map((value) => Math.floor(value));
  let rest = absolute - parts.reduce((sum, part) => sum + part, 0);
  const byRemainder = exact
    .map((value, index) => ({ index, remainder: value - Math.floor(value) }))
    .sort((a, b) => b.remainder - a.remainder || a.index - b.index);
  for (let cursor = 0; rest > 0; cursor += 1) {
    parts[byRemainder[cursor % byRemainder.length].index] += 1;
    rest -= 1;
  }
  return parts.map((part) => part * sign);
};

// Divide the month by the household rule. A capped member pays the lesser of their even
// share and their cap, and whoever is left covers the rest — which needs a loop, not one
// pass: freeing one member raises everybody else's share, which can push a second member
// over their own cap. Water-filling settles that in at most one round per member.
// If every member is capped and the caps still do not cover the month, the caps cannot
// hold: the excess is divided evenly rather than silently dropped, because money that
// was really spent has to land on somebody.
/** El acuerdo de la casa, venga de donde venga.
 *
 *  Prefiere el array sincronizable `householdAgreements` —una fila por persona,
 *  que la fusión por id resuelve sin comerse ninguna edición— y cae al viejo
 *  `preferences.householdSplitRule` para los documentos escritos antes de que
 *  existiera. Sin migración: reescribir el documento de alguien en silencio es
 *  justo lo que este producto no hace. */
/** Con `cycle`, lo que vale en ESE ciclo: su tope suelto si lo hay, y el porcentaje
 *  de entonces. Sin él, lo último acordado. */
export const householdAgreementsOf = (doc: ProfileDocument, cycle?: string): { profileId: string; capMinor?: Minor; contributionDay?: number; sharePercent?: number }[] => {
  const rows = (doc.householdAgreements ?? []).filter(isLive);
  if (rows.length > 0) return rows.map(({ profileId, capMinor, capByCycle, contributionDay, sharePercent, shareUntil }) => {
    const until = cycle ? Object.keys(shareUntil ?? {}).filter((key) => key >= cycle).sort()[0] : undefined;
    return { profileId, capMinor: (cycle ? capByCycle?.[cycle] : undefined) ?? capMinor, contributionDay, sharePercent: until ? shareUntil![until] : sharePercent };
    // Una fila que sólo guarda porcentajes anteriores no dice nada de lo vigente.
  }).filter((row) => row.capMinor != null || row.contributionDay != null || row.sharePercent != null);
  return doc.preferences.householdSplitRule ?? [];
};

/** Cuándo se unió cada integrante que llegó a una casa ya en marcha. */
export type HouseJoins = Map<string, { on: string; at: number }>;

export const houseJoinsOf = (doc: Pick<ProfileDocument, "householdAgreements">, members: string[]): HouseJoins =>
  new Map((doc.householdAgreements ?? []).filter((row) => isLive(row) && row.joinedOn && members.includes(row.profileId))
    .map((row) => [row.profileId, { on: row.joinedOn!, at: row.joinedAt ?? 0 }]));

/** Quiénes participan de lo que lleva esa fecha. El mismo día del ingreso decide
 *  la hora del registro. */
const presentOn = (joins: HouseJoins, members: string[], date: string, at = Number.POSITIVE_INFINITY): string[] => {
  if (joins.size === 0) return members;
  const present = members.filter((id) => {
    const join = joins.get(id);
    return !join || compareISO(date, join.on) > 0 || (date === join.on && at >= join.at);
  });
  return present.length > 0 ? present : members;
};

/** Quiénes participan de un gasto. Quien lo pagó siempre, y un reembolso sigue a
 *  su gasto. */
const presentIn = (doc: ProfileDocument, joins: HouseJoins, members: string[], m: ExpenseMovement): string[] => {
  if (joins.size === 0) return members;
  const original = m.refundOf ? doc.movements.find((other): other is ExpenseMovement => other.id === m.refundOf && other.kind === "expense") : undefined;
  const { date, createdAt, paidBy } = original ?? m;
  const present = presentOn(joins, members, date, createdAt);
  return paidBy && members.includes(paidBy) && !present.includes(paidBy) ? members.filter((id) => id === paidBy || present.includes(id)) : present;
};

/** Quiénes pagan la cuota de un ciclo: los que estaban al comprar, o todos los de
 *  ese ciclo si la compra tiene su propio reparto. */
export const cuotaPeople = (doc: ProfileDocument, members: string[], m: ExpenseMovement, cycle: string): string[] => {
  const joins = houseJoinsOf(doc, members);
  if (joins.size === 0) return members;
  return m.split ? presentOn(joins, members, financialMonthRange(cycle, doc.preferences.startDayOfMonth ?? 1).endDate) : presentIn(doc, joins, members, m);
};

/** Un monto por cada grupo de personas entre las que se reparte. */
type PresenceGroups = Map<string, { people: string[]; minor: Minor }>;

const addToGroup = (groups: PresenceGroups, people: string[], minor: Minor) => {
  const key = people.join("|");
  groups.set(key, { people, minor: (groups.get(key)?.minor ?? 0) + minor });
};

/** El reparto de cada grupo con el mismo acuerdo. El tope de una persona es uno
 *  solo: lo que ya puso en un grupo se le descuenta en el siguiente. */
const sharesByPresence = (groups: PresenceGroups, members: string[], rule: { profileId: string; capMinor?: Minor; sharePercent?: number }[]): Map<string, Minor> => {
  const due = new Map<string, Minor>(members.map((id) => [id, 0]));
  for (const { people, minor } of [...groups.values()].sort((a, b) => a.people.length - b.people.length)) {
    const left = rule.map((row) => (row.capMinor == null ? row : { ...row, capMinor: Math.max(0, row.capMinor - Math.max(0, due.get(row.profileId) ?? 0)) }));
    for (const [id, part] of householdShares(minor, people, left)) due.set(id, (due.get(id) ?? 0) + part);
  }
  return due;
};

/** Desde qué ciclo conviene que valga un porcentaje nuevo: el actual, o el
 *  siguiente si alguien ya depositó o ya pasó un día acordado. Con el actual, la
 *  casa le pediría al otro una parte calculada con otro acuerdo. */
export const shareChangeCycle = (doc: ProfileDocument, members: string[], today = todayISO()): { current: string; next: string; suggested: string } => {
  const startDay = doc.preferences.startDayOfMonth ?? 1;
  const current = financialMonthKeyOf(today, startDay);
  const next = financialMonthKeyOf(addDays(financialMonthRange(current, startDay).endDate, 1), startDay);
  const started = householdContributions(doc, current, members).length > 0
    || householdAgreementsOf(doc).some((row) => row.contributionDay != null && members.includes(row.profileId) && compareISO(householdDueInCycle(current, row.contributionDay, startDay), today) <= 0);
  return { current, next, suggested: started ? next : current };
};

/** Los ciclos que empiezan antes de esta fecha conservan su cálculo: una partida
 *  ajustada valía sólo en el ciclo siguiente (Gonzalo, 2026-12-23: sus registros
 *  tienen sentido desde aquí). */
export const VIGENCIA_DESDE = "2026-12-25";

/** El monto que una partida trae a `cycle` de lo decidido antes, o el del fijo.
 *  Vale el último decidido «desde» un ciclo, sin importar cuántos hayan pasado. */
export const inheritedPlanAmount = (doc: Pick<ProfileDocument, "householdPlan" | "preferences">, rule: RecurringRule, cycle: string): Minor => {
  const startDay = doc.preferences.startDayOfMonth ?? 1;
  const start = financialMonthRange(cycle, startDay).startDate;
  const oldest = compareISO(start, VIGENCIA_DESDE) >= 0 ? "" : financialMonthKeyOf(addDays(start, -1), startDay);
  const decided = (doc.householdPlan ?? [])
    .filter((line) => isLive(line) && line.ruleId === rule.id && line.cycle < cycle && line.cycle >= oldest && (!line.onlyThisCycle || line.onwardMinor != null))
    .sort((a, b) => (a.cycle < b.cycle ? 1 : a.cycle > b.cycle ? -1 : 0))[0];
  // Un semanal cae cuatro o cinco veces: el monto decidido sólo manda si no es el del fijo en su ciclo.
  const ofRule = (key: string) => rule.cadence === "monthly" ? rule.amountMinor : rule.amountMinor * Math.max(1, houseRuleInCycle(rule, key, startDay).times);
  const minor = decided ? (decided.onlyThisCycle ? decided.onwardMinor! : decided.plannedMinor) : undefined;
  return minor == null || (rule.cadence !== "monthly" && minor === ofRule(decided.cycle)) ? ofRule(cycle) : minor;
};

/** Lo previsto para un fijo de la casa en un ciclo. En un libro sin presupuesto
 *  de la casa es el monto del fijo. */
export const plannedAmountOf = (doc: ProfileDocument, rule: RecurringRule, cycle: string): Minor => !doc.householdPlan?.length ? rule.amountMinor
  : doc.householdPlan.find((line) => isLive(line) && line.ruleId === rule.id && line.cycle === cycle)?.plannedMinor ?? inheritedPlanAmount(doc, rule, cycle);

/** ¿El fijo está en el presupuesto de ese ciclo? Uno retirado o con fecha de fin
 *  sale desde entonces, y uno nuevo no aparece en los ciclos anteriores. */
const ruleInCycle = (rule: RecurringRule, cycle: string, startDay: number): boolean => {
  const range = financialMonthRange(cycle, startDay);
  if (compareISO(rule.startDate, VIGENCIA_DESDE) >= 0 && compareISO(rule.startDate, range.endDate) > 0) return false;
  if (!rule.endDate || compareISO(range.startDate, VIGENCIA_DESDE) < 0) return true;
  const last = rule.cadence === "monthly" && rule.dueDay != null ? householdDueInCycle(cycle, rule.dueDay, startDay) : range.startDate;
  return compareISO(last, rule.endDate) <= 0;
};

/** Lo que pesa cada integrante en el reparto (Gonzalo, 2026-12-12: «yo pago
 *  como el 60 %»). Quien declaró un porcentaje pesa eso; los demás se reparten
 *  en partes iguales lo que falte para 100. Sin ningún porcentaje todos pesan
 *  lo mismo, que es el reparto parejo de siempre. */
export const householdWeights = (members: string[], rule?: { profileId: string; sharePercent?: number }[]): Map<string, number> => {
  const declared = new Map((rule ?? [])
    .filter((entry) => entry.sharePercent != null && Number.isFinite(entry.sharePercent) && members.includes(entry.profileId))
    .map((entry) => [entry.profileId, Math.max(0, Math.min(100, entry.sharePercent as number))]));
  if (declared.size === 0) return new Map(members.map((id) => [id, 1]));
  const others = members.filter((id) => !declared.has(id));
  const taken = [...declared.values()].reduce((sum, value) => sum + value, 0);
  const each = others.length > 0 ? Math.max(0, 100 - taken) / others.length : 0;
  return new Map(members.map((id) => [id, declared.get(id) ?? each]));
};

export const householdShares = (totalMinor: Minor, members: string[], rule?: { profileId: string; capMinor?: Minor; sharePercent?: number }[]): Map<string, Minor> => {
  const shares = new Map<string, Minor>(members.map((id) => [id, 0]));
  if (members.length === 0 || totalMinor === 0) return shares;
  const capOf = new Map((rule ?? []).filter((entry) => entry.capMinor != null).map((entry) => [entry.profileId, entry.capMinor as Minor]));
  const weightOf = householdWeights(members, rule);
  const sign = totalMinor < 0 ? -1 : 1;
  let rest = Math.abs(totalMinor);
  let free = [...members];
  /* Los pesos de quienes siguen libres; si todos pesan cero (alguien declaró
     100 % y tiene tope), lo que sobra se reparte parejo antes que perderse. */
  const weightsOf = (ids: string[]) => {
    const weights = ids.map((id) => weightOf.get(id) ?? 0);
    return weights.some((weight) => weight > 0) ? weights : ids.map(() => 1);
  };

  // A cap only means anything on money going out; a refunded month runs even.
  if (sign > 0) {
    for (let pass = 0; pass < members.length && free.length > 0; pass += 1) {
      const weights = weightsOf(free);
      const totalWeight = weights.reduce((sum, weight) => sum + weight, 0);
      const capped = free.filter((id, index) => capOf.has(id) && (capOf.get(id) as Minor) <= Math.floor((rest * weights[index]) / totalWeight));
      if (capped.length === 0) break;
      for (const id of capped) {
        const cap = capOf.get(id) as Minor;
        shares.set(id, cap);
        rest -= cap;
      }
      free = free.filter((id) => !capped.includes(id));
    }
  }

  const receivers = free.length > 0 ? free : members;
  const parts = shareOut(rest, free.length > 0 ? weightsOf(receivers) : receivers.map(() => 1));
  receivers.forEach((id, index) => shares.set(id, (shares.get(id) ?? 0) + parts[index]));
  return new Map([...shares].map(([id, value]) => [id, value * sign]));
};

// A shared profile answers one question: who put the money in, and whose spending was it.
// Only expenses naming `paidBy` take part; one that does not say who paid cannot be
// attributed, so it is reported apart instead of being split by assumption. An expense
// with `paidBy` and no `split` divides evenly, which is what a shared profile means by
// default (ADR-0005, "Semantica mancomunada"). A refund inverts its sign, like everywhere
// else. Settlements are transfers, not expenses, so they do not appear here: this is the
// month's spending position, not the running balance after paying each other back.
export const householdMonth = (
  doc: ProfileDocument,
  monthKey: string,
  members: string[],
  currency = "PEN"
): HouseholdMonth => {
  const paid = new Map<string, Minor>(members.map((id) => [id, 0]));
  const share = new Map<string, Minor>(members.map((id) => [id, 0]));
  let sharedMinor = 0;
  let unattributedMinor = 0;
  let fromCommonMinor = 0;
  const commonId = householdCommonAccountId(doc, members);
  const joins = houseJoinsOf(doc, members);
  const ruled: PresenceGroups = new Map();

  for (const m of movementsForMonth(doc, monthKey)) {
    if (m.kind !== "expense" || movementCurrency(doc, m) !== currency) continue;
    const amountMinor = m.refundOf ? -m.amountMinor : m.amountMinor;
    if (!m.paidBy || !paid.has(m.paidBy)) {
      // Lo que salió de la cuenta común lo pagó la casa, y eso es un hecho
      // completo. Lo demás sin `paidBy` sí es un hueco.
      if (commonId && m.accountId === commonId) fromCommonMinor += amountMinor;
      else unattributedMinor += amountMinor;
      continue;
    }
    sharedMinor += amountMinor;
    paid.set(m.paidBy, (paid.get(m.paidBy) ?? 0) + amountMinor);
    if (!m.split) {
      // No split declared: this one obeys the household rule, and the rule reads the
      // MONTH. Their agreement is "you put 500 and I cover the rest" — a monthly
      // arrangement. Applying it expense by expense is what made the cents drift.
      addToGroup(ruled, presentIn(doc, joins, members, m), amountMinor);
      continue;
    }
    const people = presentIn(doc, joins, members, m);
    const parts = shareOut(amountMinor, splitWeights(m.split, people));
    people.forEach((id, index) => share.set(id, (share.get(id) ?? 0) + parts[index]));
  }

  for (const [id, part] of sharesByPresence(ruled, members, householdAgreementsOf(doc, monthKey))) {
    share.set(id, (share.get(id) ?? 0) + part);
  }

  return {
    month: monthKey,
    currency,
    sharedMinor,
    fromCommonMinor,
    unattributedMinor,
    members: members.map((profileId) => {
      const paidMinor = paid.get(profileId) ?? 0;
      const shareMinor = share.get(profileId) ?? 0;
      return { profileId, paidMinor, shareMinor, netMinor: paidMinor - shareMinor };
    })
  };
};


/** De varias cuentas de la casa, la que más aportes recibió. Sin aportes, la que
 *  más movimientos tiene. Sin nada registrado, la que se abrió primero. */
const accountInHouseUse = (doc: ProfileDocument, members: string[], accounts: Account[]): string | undefined => {
  if (accounts.length < 2) return accounts[0]?.id;
  const contributions = new Map<string, number>();
  const moves = new Map<string, number>();
  const count = (tally: Map<string, number>, id: string) => tally.set(id, (tally.get(id) ?? 0) + 1);
  for (const m of doc.movements) {
    if (!isLive(m)) continue;
    if (m.kind !== "transfer") { if (m.accountId) count(moves, m.accountId); continue; }
    if (!m.from.profileId) count(moves, m.from.id);
    if (m.to.profileId) continue;
    count(moves, m.to.id);
    if (m.from.profileId && members.includes(m.from.profileId)) count(contributions, m.to.id);
  }
  for (const tally of [contributions, moves]) {
    const [first] = accounts.filter((account) => tally.has(account.id)).sort((a, b) => tally.get(b.id)! - tally.get(a.id)!);
    if (first) return first.id;
  }
  const holders = (account: Account) => members.filter((member) => account.holderProfileIds?.includes(member)).length;
  return [...accounts].sort((a, b) => compareISO(a.openingAsOf, b.openingAsOf) || holders(b) - holders(a))[0].id;
};

// Which account the house settles from: the one whose declared holders cover every
// member. That is what a joint account IS, so it is read from the data rather than
// configured a second time. Undefined when no account is held by all of them.
export const householdCommonAccountId = (doc: ProfileDocument, members: string[]): string | undefined => {
  if (members.length === 0) return undefined;
  // The cash box also lists every member as a holder, so without this it would be
  // picked as the joint account on day one — and every settlement would be aimed at
  // the one account that must always read zero.
  /* Por identificador y no por el orden de la lista: tras juntar lo de dos
     teléfonos el orden no es el mismo, y cada uno elegía una cuenta común
     distinta cuando hay más de una. */
  const candidates = doc.accounts.filter(isLive).filter((account) => account.liquidity !== "caja").sort((a, b) => (a.id < b.id ? -1 : 1));
  const shared = (account: typeof candidates[number]) => members.filter((member) => (account.holderProfileIds ?? []).includes(member)).length;
  const full = candidates.find((account) => shared(account) === members.length);
  /* La que ya recibe los aportes sigue siendo la común aunque se abra otra. Una
     cuenta abierta antes de que entrara la otra persona no la tiene de titular,
     y crear «Ahorro de la casa» la reemplazaba. */
  if (full) return accountInHouseUse(doc, members, candidates.filter((account) => !account.archived && shared(account) > 0)) ?? full.id;
  /* Someone who joined the house AFTER its only account was opened is not among
     its holders yet — Gonzalo opened «Cuenta mancomunada» while he was the only
     member. When the house has exactly one account, that one is the common one:
     without this, the newcomer's first contribution had nowhere to go. Two
     accounts held separately are still NOT a common account. */
  return candidates.length === 1 && shared(candidates[0]) > 0 ? candidates[0].id : undefined;
};

// The household cash box: the anchor a member-advanced expense is charged against. It is
// replenished by the advance leg in the same breath, so its balance is always zero.
export const householdCashBoxId = (doc: ProfileDocument): string | undefined =>
  doc.accounts.filter(isLive).find((account) => account.liquidity === "caja")?.id;


export interface HouseholdContribution {
  movementId: string;
  date: string;
  profileId: string; // who deposited
  amountMinor: Minor;
  accountId: string; // the joint account it landed in
  /** Depositado antes de que abriera el ciclo al que corresponde. */
  early?: boolean;
}

// What each member actually deposited into the house's accounts this month. A
// contribution is a transfer leg arriving from ANOTHER profile — that is precisely what
// `addContribution` writes, and the only thing the shared book is allowed to know about
// it (ADR-0005: the private account it left never appears here). Ordinary income into a
// joint account is NOT a contribution: somebody could be paid there.
export interface HouseholdMedium {
  key: string;          // owner + label, which is what makes two media the same one
  ownerProfileId: string;
  label: string;
  kind: PaidWith["kind"];
  amountMinor: Minor;
  count: number;
}

// What Crédito answers in a house, after ADR-0005 Enmienda 1: with WHICH medium the
// month's house spending was paid, and whose it was. Its purpose is the decision they
// actually make at the end of the month — which card has to be paid out of the common
// fund, and to whom that money goes back.
//
// Grouped by owner+label rather than by `ref`, because the ref is an id in somebody
// else's book and may be absent here; the label is what this book can always state.
// Expenses that name no medium are left out entirely rather than bucketed as
// "unknown": ADR-0005 keeps naming the medium OPTIONAL, so their absence is a choice
// somebody made, not a gap to fill in.
export const householdMedia = (
  doc: ProfileDocument,
  monthKey: string,
  members: string[],
  currency = "PEN"
): HouseholdMedium[] => {
  const byKey = new Map<string, HouseholdMedium>();
  for (const m of movementsForMonth(doc, monthKey)) {
    if (m.kind !== "expense" || !m.paidWith) continue;
    if (movementCurrency(doc, m) !== currency) continue;
    if (!members.includes(m.paidWith.ownerProfileId)) continue;
    const { ownerProfileId, label, kind } = m.paidWith;
    const key = `${ownerProfileId}|${label}`;
    const amountMinor = m.refundOf ? -m.amountMinor : m.amountMinor;
    const seen = byKey.get(key);
    if (seen) {
      seen.amountMinor += amountMinor;
      seen.count += 1;
      continue;
    }
    byKey.set(key, { key, ownerProfileId, label, kind, amountMinor, count: 1 });
  }
  return [...byKey.values()].sort((a, b) => b.amountMinor - a.amountMinor || a.label.localeCompare(b.label));
};

export interface HouseholdCardChannel {
  key: string;
  ownerProfileId: string;
  label: string;
  /** Lo que la casa gastó por ese plástico. */
  spentMinor: Minor;
  /** Lo que la cuenta común ya le pagó. */
  paidMinor: Minor;
  pendingMinor: Minor;
}

/** Lo que la casa tiene pendiente en cada tarjeta.
 *
 *  «Las tarjetas de crédito se usan en las personales pero ambos depositamos en
 *  la mancomunada y desde esa cuenta se pagan las tarjetas.» La tarjeta no es un
 *  préstamo de una persona a la casa: es un CANAL de pago de la casa que pasa
 *  por un plástico personal. Así que lo pendiente no se le debe a Gonzalo, se le
 *  debe a su Visa — y se cierra cuando la común la paga.
 *
 *  Acumulativo, no por ciclo: una compra con tarjeta se paga uno o dos meses
 *  después, y cortarlo por ciclo dejaría el pendiente huérfano en cuanto
 *  cambiara el mes.
 *
 *  Un gasto que no nombra su medio no entra: ADR-0005 mantiene nombrarlo
 *  OPCIONAL, así que su ausencia es una decisión de alguien, no un hueco que
 *  rellenar adivinando. */
export const householdCardChannels = (
  doc: ProfileDocument,
  members: string[],
  asOf = todayISO(),
  currency = "PEN"
): HouseholdCardChannel[] => {
  const byKey = new Map<string, HouseholdCardChannel>();
  const touch = (ownerProfileId: string, label: string) => {
    const key = `${ownerProfileId}|${label}`;
    const seen = byKey.get(key);
    if (seen) return seen;
    const fresh: HouseholdCardChannel = { key, ownerProfileId, label, spentMinor: 0, paidMinor: 0, pendingMinor: 0 };
    byKey.set(key, fresh);
    return fresh;
  };

  for (const m of liveMovements(doc)) {
    if (compareISO(m.date, asOf) > 0) continue;
    const paidWith = m.paidWith;
    if (!paidWith || paidWith.kind !== "card") continue;
    if (!members.includes(paidWith.ownerProfileId)) continue;
    if (m.kind === "expense") {
      if (movementCurrency(doc, m) !== currency) continue;
      touch(paidWith.ownerProfileId, paidWith.label).spentMinor += m.refundOf ? -m.amountMinor : m.amountMinor;
    } else if (m.kind === "transfer" && m.from.profileId == null) {
      // La pierna compartida de una liquidación: sale de la casa hacia el
      // miembro, y su etiqueta dice a qué plástico fue.
      touch(paidWith.ownerProfileId, paidWith.label).paidMinor += m.amountMinor;
    }
  }

  return [...byKey.values()]
    .map((channel) => ({ ...channel, pendingMinor: channel.spentMinor - channel.paidMinor }))
    .filter((channel) => channel.spentMinor !== 0 || channel.paidMinor !== 0)
    .sort((a, b) => b.pendingMinor - a.pendingMinor || a.label.localeCompare(b.label));
};

export interface HouseholdContributionDue {
  profileId: string;
  /** El día del mes acordado, tal cual se declaró. */
  day: number;
  dueOn: string;
  expectedMinor?: Minor;
  /** Lo que ya entró de esa persona a la cuenta común en el CICLO del vencimiento. */
  arrivedMinor: Minor;
  state: "pendiente" | "llegó" | "no llegó";
}

export interface HouseholdPlanReading {
  /** La línea guardada, si ya se decidió algo sobre ella en este ciclo. */
  lineId?: string;
  ruleId?: string;
  label: string;
  categoryId?: string;
  plannedMinor: Minor;
  included: boolean;
  /** Lo que de verdad se gastó contra esa regla en el ciclo. */
  actualMinor: Minor;
  dueOn?: string;
  /** `true` mientras nadie haya tocado la línea: es propuesta, no decisión. */
  draft: boolean;
  /** Qué clase de partida es (revamp F10, lo que Gonzalo describió):
   *  - `fecha`: un gasto fijo con día de pago (alquiler, luz): cuenta lo que
   *    se registró contra él;
   *  - `asignado`: un monto asignado sin fecha (alimentación S/ 300): cuenta
   *    TODO lo gastado en su categoría en el ciclo;
   *  - `cuota`: la cuota de este ciclo de un gasto repartido (la lavadora en
   *    tres): no se apaga, es un compromiso ya tomado. */
  kind?: "fecha" | "asignado" | "cuota";
  /** El monto es una estimación (luz, agua): la regla lo declara. */
  estimated?: boolean;
  /** Los gastos que esta partida reclamó en el ciclo, para abrirlos y decir
   *  quién pagó y cuándo. */
  movementIds?: string[];
  spread?: { index: number; count: number };
  movementId?: string;
  /** Quién adelantó el gasto repartido (su tarjeta), para nombrarlo. */
  payerProfileId?: string;
  /** Reparto propio de esta partida, si no sigue el general (Gonzalo,
   *  2026-12-12: «una cuota puede ser 50-50 aunque el aporte sea 60-40»). */
  split?: Split;
}

export interface HouseholdCyclePlan {
  cycle: string;
  range: FinancialMonthRange;
  lines: HouseholdPlanReading[];
  plannedMinor: Minor;
  actualMinor: Minor;
  /** Gasto real del ciclo que ninguna línea reclama. */
  unplannedMinor: Minor;
  /** Y CUÁLES son, con nombre y fecha. Un total suelto —«S/ 484.00 de lo
   *  gastado no corresponde a ninguna partida»— no deja hacer nada: no se
   *  sabe qué pasó ni si volverá a pasar. «Algunos son gastos variados que no
   *  se tienen previstos y que pasan en el mes» (2026-09-22). */
  unplanned: HouseholdUnplannedRow[];
  varianceMinor: Minor;
}

export interface HouseholdUnplannedRow {
  movementId: string;
  label: string;
  date: string;
  categoryId?: string;
  /** Lo que pesa EN ESTE CICLO: la cuota si el gasto va repartido. */
  amountMinor: Minor;
  /** De cuántas partes es ésta, cuando la casa lo reparte. */
  spread?: { index: number; count: number };
}

/** El plan de un ciclo de la casa: qué esperamos gastar, cosa por cosa.
 *
 *  El catálogo de fijos ya existe —las `RecurringRule` del libro compartido— y
 *  no se duplica. Lo que faltaba era decir QUÉ TOCA este ciclo, porque «la
 *  comida de Antonia dura mes y medio o dos meses» y una cadencia mensual
 *  miente la mitad de las veces.
 *
 *  Devuelve SIEMPRE un borrador: cada regla viva sin línea propia en este ciclo
 *  se propone con el último monto decidido «desde» un ciclo, y si no hubo, con
 *  el de la regla. Apagarla vale sólo en su ciclo. **No escribe nada al leerse** — la misma regla que ya
 *  gobierna los vencimientos: la app propone, la persona confirma.
 *
 *  Lo real se empareja por `recurringRuleId`, que es lo que `postRecurrence`
 *  escribe. Lo que no lo trae cae en `unplannedMinor`: emparejar por categoría
 *  sería una invención con cara de dato, porque una categoría tiene muchos
 *  gastos y ninguno dice de qué compromiso viene. */
/** Cuántas veces cae un fijo de la casa en un ciclo, y qué día si es anual. El
 *  mensual cae una vez, desde su primer día de pago hasta su fecha de fin: anotado el
 *  22 con día 5, no pide el 5 que ya pasó. */
const houseRuleInCycle = (rule: RecurringRule, cycle: string, startDay: number): { times: number; ended: boolean; dueOn?: string } => {
  const range = financialMonthRange(cycle, startDay);
  if (rule.cadence === "monthly") {
    const dueOn = rule.dueDay != null ? householdDueInCycle(cycle, rule.dueDay, startDay) : undefined;
    const ended = rule.endDate != null && compareISO(rule.endDate, dueOn ?? range.startDate) < 0;
    return { times: ended || compareISO(rule.startDate, dueOn ?? range.endDate) > 0 ? 0 : 1, ended, dueOn };
  }
  const dates = recurringOccurrenceDates(rule, range.endDate).filter((date) => compareISO(date, range.startDate) >= 0);
  return { times: dates.length, ended: rule.endDate != null && compareISO(rule.endDate, range.startDate) < 0, dueOn: rule.cadence === "yearly" ? dates[0] : undefined };
};

export const householdCyclePlan = (
  doc: ProfileDocument,
  cycle: string,
  currency = "PEN"
): HouseholdCyclePlan => {
  const startDay = doc.preferences.startDayOfMonth ?? 1;
  const range = financialMonthRange(cycle, startDay);
  const saved = (doc.householdPlan ?? []).filter(isLive).filter((line) => line.cycle === cycle);
  const previousCycle = financialMonthKeyOf(addDays(range.startDate, -1), startDay);
  const previous = (doc.householdPlan ?? []).filter(isLive).filter((line) => line.cycle === previousCycle);

  /* Lo que el ciclo cuesta, con los gastos repartidos contando SU cuota.
     Con una lavadora de S/ 1,800 en doce, el ciclo decía que se había pasado
     en S/ 2,014 cuando la caja que hace falta este ciclo por ella es S/ 150:
     la cifra iba desviada en S/ 1,650. El movimiento sigue siendo uno solo
     por su monto entero —el libro no se parte—; lo que se reparte es esta
     lectura, igual que `cardCharges` reparte un consumo entre estados. */
  let spentMinor = 0;
  const pesoDelCiclo = new Map<string, { amountMinor: Minor; spread?: { index: number; count: number } }>();
  for (const m of liveMovements(doc)) {
    if (m.kind !== "expense" || movementCurrency(doc, m) !== currency) continue;
    const signo = m.refundOf ? -1 : 1;
    const reparto = m.householdSpread;
    if (reparto && reparto.count >= 2) {
      const indice = monthsBetweenKeys(reparto.startCycle, cycle);
      if (indice < 0 || indice >= reparto.count) continue;
      const cuota = splitMinor(m.amountMinor, reparto.count)[indice] * signo;
      spentMinor += cuota;
      pesoDelCiclo.set(m.id, { amountMinor: cuota, spread: { index: indice + 1, count: reparto.count } });
      continue;
    }
    if (!isWithinRange(m.date, range)) continue;
    spentMinor += m.amountMinor * signo;
    pesoDelCiclo.set(m.id, { amountMinor: m.amountMinor * signo });
  }
  /* Lo registrado por regla sale de `movementsMeetingRule`, la MISMA vara que
     usa el panel de fechas. Antes esto miraba sólo `recurringRuleId` y las
     dos pantallas se contradecían: el panel daba el alquiler por pagado y el
     plan, justo encima, lo daba por registrar. Nada se postea solo, así que
     el vínculo sólo existe si el gasto se registró DESDE la recurrencia. */
  const spentByRule = new Map<string, Minor>();
  const idsByRule = new Map<string, string[]>();
  const reclamados = new Set<string>();
  /* Una cuota de un gasto repartido ya es un compromiso: la reclama su propia
     partida (abajo), así que ninguna regla ni ningún «fuera del plan» la
     vuelve a contar. */
  for (const [id, peso] of pesoDelCiclo) if (peso.spread) reclamados.add(id);
  /* Una partida APAGADA en el ciclo no reclama gastos (Gonzalo, 2026-09-26):
     «Internet», que este ciclo no entra, se quedaba con el balón de gas por
     compartir categoría, y el gas desaparecía del total y de toda lista. Lo
     que ninguna partida encendida reclama cae en «Gastos variables». */
  /* Un fijo que no cae en este ciclo —el anual en otro mes, el que ya terminó o
     el que aún no empieza— tampoco reclama ni se pide en los aportes. Con un pago
     suyo registrado sí cuenta: se pagó antes o después de su fecha. */
  const caen = new Map((doc.recurringRules ?? []).filter(isLive).map((rule) => [rule.id, houseRuleInCycle(rule, cycle, startDay)] as const));
  const pagadas = new Set(liveMovements(doc).flatMap((m) => m.kind === "expense" && m.recurringRuleId && isWithinRange(m.date, range) ? [m.recurringRuleId] : []));
  const terminada = (ruleId?: string) => ruleId != null && Boolean(caen.get(ruleId)?.ended) && !pagadas.has(ruleId);
  const guardadas = new Set(saved.map((line) => line.ruleId));
  const noCae = (ruleId: string) => terminada(ruleId) || (caen.get(ruleId)?.times === 0 && !pagadas.has(ruleId) && !guardadas.has(ruleId));
  const apagadas = new Set([...saved.filter((line) => !line.included && line.ruleId).map((line) => line.ruleId!), ...[...caen.keys()].filter(noCae)]);
  const reglasDeGasto = (doc.recurringRules ?? []).filter(isLive).filter((rule) => rule.type === "expense" && !apagadas.has(rule.id)
    && (guardadas.has(rule.id) || pagadas.has(rule.id) || ruleInCycle(rule, cycle, startDay)));
  // Primero los gastos fijos CON fecha: reclaman lo registrado contra ellos.
  /* Un gasto fijo es el que tiene día, o el que se declaró fijo y aún espera su
     día. Lo demás sin día es presupuesto que se va gastando. */
  const esFijo = (r: RecurringRule) => r.dueDay != null || Boolean(r.fixedPayment);
  const nombre = (texto: string | undefined) => (texto ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("es-PE").trim();
  const nombra = (nota: string, rule: RecurringRule) => {
    const recibo = nombre(rule.label);
    return Boolean(recibo) && Boolean(nota) && (nota.includes(recibo) || recibo.includes(nota));
  };
  /* «Agua» de S/ 75 no es la luz de S/ 80 aunque compartan subcategoría y se
     parezcan en el monto: si la descripción nombra a otro fijo, es de ése. */
  const nombraAOtro = (m: Movement, rule: RecurringRule) => {
    const nota = nombre(m.note);
    return Boolean(nota) && !nombra(nota, rule) && reglasDeGasto.some((other) => other.id !== rule.id && other.categoryId === rule.categoryId && esFijo(other) && nombra(nota, other));
  };
  for (const rule of reglasDeGasto.filter(esFijo)) {
    let suyos = movementsMeetingRule(doc, rule, range).filter((m) => movementCurrency(doc, m) === currency && !reclamados.has(m.id)
      && ((m as ExpenseMovement).recurringRuleId === rule.id || !nombraAOtro(m, rule)));
    /* Un recibo con fecha pero monto que cambia —«la luz o el agua pasan todos
       los meses, tienen una fecha pero no vienen igual»—: si nada coincide por
       monto, lo reclama el gasto de SU categoría en el ciclo más parecido a lo
       previsto. Uno solo: un recibo es un pago por ciclo. */
    if (!suyos.length && rule.categoryId) {
      /* Y sólo si el gasto se LLAMA como el recibo (Gonzalo, 2026-09-26: «¿por
         qué gas e internet están en lo mismo? Yo puedo quitar internet y seguir
         gastando en gas»). Compartir categoría no basta: el balón de gas caía
         como el pago del internet por ser el más parecido de su categoría. */
      const previsto = compareISO(range.startDate, VIGENCIA_DESDE) >= 0 ? plannedAmountOf(doc, rule, cycle) : rule.amountMinor;
      /* …o si su monto se parece de verdad a lo previsto: un recibo que varía
         varía poco («la luz no viene igual»), no un 33 % como el gas frente al
         internet. */
      const seLlamaAsi = (m: ExpenseMovement) => {
        // Sin descripción, un gasto se llama como su categoría.
        const nota = nombre(m.note) || nombre(doc.categories.find((c) => c.id === m.categoryId)?.name);
        const porNombre = nombra(nota, rule);
        const porMonto = previsto > 0 && Math.abs(m.amountMinor - previsto) <= previsto * 0.2;
        return porNombre || porMonto;
      };
      const candidatos = liveMovements(doc).filter((m): m is ExpenseMovement => m.kind === "expense" && !reclamados.has(m.id)
        && !m.householdSpread && m.categoryId === rule.categoryId && isWithinRange(m.date, range) && movementCurrency(doc, m) === currency && seLlamaAsi(m)
        && !paysOtherRule(doc, m, rule.id) && !nombraAOtro(m, rule));
      const cercano = candidatos.sort((x, y) => Math.abs(x.amountMinor - previsto) - Math.abs(y.amountMinor - previsto))[0];
      if (cercano) suyos = [cercano];
    }
    const suma = suyos.reduce((total, m) => total + ((m as ExpenseMovement).refundOf ? -m.amountMinor : m.amountMinor), 0);
    for (const m of suyos) reclamados.add(m.id);
    if (suma !== 0) spentByRule.set(rule.id, suma);
    if (suyos.length) idsByRule.set(rule.id, suyos.map((m) => m.id));
  }
  /* Luego los montos ASIGNADOS, sin fecha: «a la alimentación le hemos
     asignado 300 soles». Cuentan todo lo gastado en su categoría en el ciclo
     —no sólo lo que coincide con el monto, que es la vara de un recibo—. */
  /* Y una bolsa mira el GRUPO de su categoría, no una sola: «los 300 de
     alimentación» cubren el mercado y la despensa. Gonzalo registró la comida
     en Despensa y la partida, que miraba sólo Mercado, no la vio (2026-09-26).
     Un grupo que ya tiene otra bolsa propia no se reparte dos veces: la
     categoría exacta manda sobre el grupo. */
  const grupoDe = new Map((doc.categories ?? []).filter(isLive).map((c) => [c.id, c.groupId]));
  const bolsas = reglasDeGasto.filter((r) => !esFijo(r));
  const exactas = new Set(bolsas.map((r) => r.categoryId).filter(Boolean));
  /* Sólo se abre al grupo cuando en él no vive ningún recibo con fecha: el gas
     que se va gastando en «Vivienda» no puede tragarse el alquiler ni la luz. */
  const gruposConFecha = new Set(reglasDeGasto.filter((r) => esFijo(r) && r.categoryId).map((r) => grupoDe.get(r.categoryId!)).filter(Boolean));
  for (const rule of bolsas) {
    const propio = rule.categoryId ? grupoDe.get(rule.categoryId) : undefined;
    const grupo = propio && !gruposConFecha.has(propio) ? propio : undefined;
    const esSuya = (categoryId: string | undefined) => Boolean(rule.categoryId) && (categoryId === rule.categoryId
      || (grupo != null && grupoDe.get(categoryId ?? "") === grupo && !exactas.has(categoryId)));
    const suyos = liveMovements(doc).filter((m) => m.kind === "expense" && !reclamados.has(m.id) && pesoDelCiclo.has(m.id)
      && (m.recurringRuleId === rule.id || esSuya(m.categoryId)));
    const suma = suyos.reduce((total, m) => total + (pesoDelCiclo.get(m.id)?.amountMinor ?? 0), 0);
    for (const m of suyos) reclamados.add(m.id);
    if (suma !== 0) spentByRule.set(rule.id, suma);
    if (suyos.length) idsByRule.set(rule.id, suyos.map((m) => m.id));
  }

  /* El semanal se va pagando de a pocos: con el primer pago no está pagado. */
  const claseDe = (regla: RecurringRule) => esFijo(regla) && regla.cadence !== "weekly" ? "fecha" as const : "asignado" as const;
  const reglaDe = (line: HouseholdPlanLine) => line.ruleId ? (doc.recurringRules ?? []).find((rule) => rule.id === line.ruleId && isLive(rule)) : undefined;
  const lines: HouseholdPlanReading[] = saved.filter((line) => !terminada(line.ruleId)).map((line) => ({
    lineId: line.id,
    ruleId: line.ruleId,
    /* El nombre y la subcategoría son del fijo: con la partida ya tocada este
       ciclo, renombrarla no se veía y fusionar su subcategoría la dejaba en una
       retirada. */
    label: reglaDe(line)?.label ?? line.label,
    categoryId: reglaDe(line)?.categoryId ?? line.categoryId,
    plannedMinor: line.plannedMinor,
    included: line.included,
    actualMinor: line.ruleId ? spentByRule.get(line.ruleId) ?? 0 : 0,
    /* La fecha sale de la REGLA, igual que en un borrador. Sin esto, tocar una
       partida —que es lo que la guarda— le borraba la fecha de pago: «Luz · se
       paga el 20 set.» pasaba a «Sin fecha declarada» por haberla apagado. La
       decisión de si entra no tiene nada que ver con cuándo se paga. */
    dueOn: (() => {
      const regla = line.ruleId ? (doc.recurringRules ?? []).filter(isLive).find((r) => r.id === line.ruleId) : undefined;
      /* La fecha DENTRO del ciclo: con un ciclo del 25, el alquiler del 4 es el
         4 del mes siguiente, no el 4 del mes en que el ciclo empieza. */
      return regla ? caen.get(regla.id)?.dueOn : undefined;
    })(),
    draft: false,
    kind: (() => {
      const regla = line.ruleId ? (doc.recurringRules ?? []).filter(isLive).find((r) => r.id === line.ruleId) : undefined;
      return regla ? claseDe(regla) : "fecha" as const;
    })(),
    estimated: Boolean(line.ruleId && (doc.recurringRules ?? []).find((r) => r.id === line.ruleId)?.amountVaries),
    movementIds: line.ruleId ? idsByRule.get(line.ruleId) : undefined,
    split: line.ruleId ? (doc.recurringRules ?? []).find((r) => r.id === line.ruleId)?.householdSplit : line.split
  }));

  const decided = new Set(saved.map((line) => line.ruleId).filter(Boolean));
  for (const rule of (doc.recurringRules ?? []).filter(isLive)) {
    if (rule.type !== "expense" || decided.has(rule.id) || terminada(rule.id) || !(pagadas.has(rule.id) || ruleInCycle(rule, cycle, startDay))) continue;
    const before = previous.find((line) => line.ruleId === rule.id);
    const { dueOn } = caen.get(rule.id)!;
    lines.push({
      ruleId: rule.id,
      label: rule.label,
      categoryId: rule.categoryId,
      // Lo decidido manda sobre lo que diga la regla: si ajustaron el agua a
      // mano, volver al monto de la regla borraría ese trabajo cada mes.
      plannedMinor: inheritedPlanAmount(doc, rule, cycle),
      /* Apagarla vale sólo en su ciclo. La que apagó una versión anterior
         sigue apagada en el siguiente, como cuando se guardó. */
      included: !noCae(rule.id) && (before?.onlyThisCycle === undefined ? before?.included ?? true : true),
      actualMinor: spentByRule.get(rule.id) ?? 0,
      dueOn,
      draft: true,
      kind: claseDe(rule),
      estimated: Boolean(rule.amountVaries),
      movementIds: idsByRule.get(rule.id),
      split: rule.householdSplit
    });
  }

  /* ORDEN ESTABLE, y no «primero lo guardado y luego los borradores».
     Tocar una partida la guarda, así que la fila SALTABA de sitio justo bajo
     el dedo que la acababa de tocar: apagar «Luz» la mandaba encima de
     «Alquiler». El orden lo fija la regla —su `sortOrder`, y a igualdad su
     etiqueta— que no cambia por haber decidido nada. */
  const ordenDeRegla = new Map((doc.recurringRules ?? []).filter(isLive)
    .map((rule, indice) => [rule.id, indice] as const));
  lines.sort((a, b) => {
    const oa = a.ruleId ? ordenDeRegla.get(a.ruleId) ?? Number.MAX_SAFE_INTEGER : Number.MAX_SAFE_INTEGER;
    const ob = b.ruleId ? ordenDeRegla.get(b.ruleId) ?? Number.MAX_SAFE_INTEGER : Number.MAX_SAFE_INTEGER;
    return oa !== ob ? oa - ob : a.label.localeCompare(b.label, "es-PE");
  });

  /* Las cuotas de lo repartido van AL FINAL y fijas: la lavadora en tres sale
     de la cuenta común como un gasto fijo mientras dure («las cuotas van a
     salir de la cuenta mancomunada como un gasto fijo por tres meses»). */
  for (const m of liveMovements(doc)) {
    const peso = pesoDelCiclo.get(m.id);
    if (m.kind !== "expense" || !peso?.spread) continue;
    lines.push({
      label: m.note?.trim() || (doc.categories ?? []).find((c) => c.id === m.categoryId)?.name || "Gasto repartido",
      categoryId: m.categoryId,
      plannedMinor: peso.amountMinor,
      included: true,
      actualMinor: peso.amountMinor,
      draft: false,
      kind: "cuota",
      spread: peso.spread,
      movementId: m.id,
      movementIds: [m.id],
      payerProfileId: m.paidBy,
      split: m.split
    });
  }

  const plannedMinor = lines.filter((line) => line.included).reduce((total, line) => total + line.plannedMinor, 0);
  const reclamado = lines.reduce((total, line) => total + line.actualMinor, 0);

  /* Y CUÁLES son los gastos que ninguna partida reclama. El total suelto no
     dejaba hacer nada con ellos: «S/ 484.00 de lo gastado no corresponde a
     ninguna partida» no dice qué pasó ni si volverá a pasar. Salen del mismo
     peso por ciclo que ya se calculó arriba, así que un gasto repartido
     aparece por su CUOTA y dice de cuántas es. */
  const categoriaDeLaCasa = new Map((doc.categories ?? []).filter(isLive).map((c) => [c.id, c.name]));
  const unplanned: HouseholdUnplannedRow[] = liveMovements(doc)
    .filter((m): m is ExpenseMovement => m.kind === "expense" && !reclamados.has(m.id) && pesoDelCiclo.has(m.id))
    .map((m) => {
      const peso = pesoDelCiclo.get(m.id)!;
      return {
        movementId: m.id,
        label: m.note?.trim() || categoriaDeLaCasa.get(m.categoryId) || "Gasto de la casa",
        date: m.date,
        categoryId: m.categoryId,
        amountMinor: peso.amountMinor,
        spread: peso.spread
      };
    })
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));

  return {
    cycle,
    range,
    lines,
    plannedMinor,
    actualMinor: spentMinor,
    unplannedMinor: Math.max(0, spentMinor - reclamado),
    unplanned,
    varianceMinor: spentMinor - plannedMinor
  };
};

export interface HouseholdFundingMember {
  profileId: string;
  /** Lo que le toca poner este ciclo, ya con su tope aplicado. */
  dueMinor: Minor;
  depositedMinor: Minor;
  missingMinor: Minor;
}

export interface HouseholdFunding {
  cycle: string;
  currency: string;
  /** Lo que hay que fondear: el plan del ciclo. Sin plan, lo que costó. */
  targetMinor: Minor;
  plannedMinor: Minor;
  actualMinor: Minor;
  members: HouseholdFundingMember[];
  depositedMinor: Minor;
  missingMinor: Minor;
  /** Lo que este ciclo se puso de más. No es de nadie: se queda en la casa. */
  surplusMinor: Minor;
  /** Lo que el ciclo se pasó de su plan. No se le vuelve a pedir a nadie: sale
   *  de la reserva de la casa, que existe justamente para esto. */
  beyondPlanMinor: Minor;
  /** Lo que pesa cada quien en el plan general, si alguien se unió después. */
  generalWeights?: number[];
}

/** Cuánto pone cada uno este ciclo, y cuánto falta.
 *
 *  Sale del PLAN, no de lo que alguien adelantó: «envisionamos el gasto, y a
 *  partir de allí Rocco da 500 y yo doy lo que falta». Nadie le debe nada a
 *  nadie — hay un número que falta, y una regla que dice de quién.
 *
 *  Cuando lo real supera lo planeado el objetivo sube a lo real: es un `max`,
 *  no una regla nueva, y el exceso cae solo en quien no tiene tope porque eso
 *  es lo que `householdShares` ya hace. Rocco con tope 500 sigue en 500 aunque
 *  la casa se pase, que es la razón de ser del tope.
 *
 *  Al revés no se compensa: si se gastó menos, el objetivo sigue siendo el
 *  plan. Bajar lo que falta poner porque un mes salió barato vaciaría el fondo
 *  antes de que exista. */
/** Los pesos de un reparto propio: parejo, o los declarados. Sin miembros
 *  con peso positivo, parejo. */
export const splitWeights = (split: Split, members: string[]): number[] => {
  if (split.mode !== "custom" || !split.shares) return members.map(() => 1);
  const weights = members.map((id) => Math.max(0, split.shares?.[id] ?? 0));
  return weights.some((weight) => weight > 0) ? weights : members.map(() => 1);
};

/** ¿La parte de quien pagó esta compra va en su depósito, en ese ciclo? */
export const quotaInDepositOn = (m: Pick<ExpenseMovement, "quotaInDeposit">, cycle: string): boolean =>
  (m.quotaInDeposit ?? []).filter((change) => change.from <= cycle).sort((a, b) => a.from.localeCompare(b.from)).at(-1)?.on ?? false;

/** Tu parte de UNA cuota de la casa que adelantaste con tu tarjeta, leída
 *  desde el libro de la casa («he configurado mitad y mitad en el compartido y
 *  en el personal nada me lo dice», Gonzalo, 2026-12-12). Usa el reparto de
 *  esa compra si lo tiene; si no, el acuerdo general del ciclo. */
export const householdPartOfLinked = (
  sharedDoc: ProfileDocument, members: string[], linkId: string, payerId: string, amountMinor: Minor
): { mineMinor: Minor; backMinor: Minor; mode: "own" | "general"; percent: number; depositFrom?: string } | undefined => {
  const index = members.indexOf(payerId);
  if (index < 0) return undefined;
  const expense = sharedDoc.movements.find((m) => m.deletedAt == null && m.kind === "expense" && m.linkId === linkId);
  if (!expense || expense.kind !== "expense") return undefined;
  const agreed = householdAgreementsOf(sharedDoc, financialMonthKeyOf(todayISO(), sharedDoc.preferences.startDayOfMonth ?? 1));
  const people = expense.split ? members : presentIn(sharedDoc, houseJoinsOf(sharedDoc, members), members, expense);
  const weights = expense.split
    ? splitWeights(expense.split, members)
    : members.map((id) => householdWeights(people, agreed).get(id) ?? 0);
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  /* Con el acuerdo general, la misma vara que la casa: porcentajes Y topes. */
  const mineMinor = expense.split
    ? shareOut(amountMinor, weights)[index] ?? 0
    : householdShares(amountMinor, people, agreed).get(payerId) ?? 0;
  return { mineMinor, backMinor: amountMinor - mineMinor, mode: expense.split ? "own" : "general", percent: total > 0 ? Math.round((weights[index] / total) * 1000) / 10 : 0, ...(quotaInDepositOn(expense, "9999-12") ? { depositFrom: expense.quotaInDeposit!.filter((change) => change.on).map((change) => change.from).sort().at(-1) } : {}) };
};

/** Lo que pone cada quien en el ciclo: las partidas con reparto propio se
 *  dividen con el suyo («la cama 50-50»), y el resto del plan con el acuerdo
 *  general (porcentaje y topes). Sin plan, todo con el acuerdo. */
export const householdPlanShares = (
  plan: HouseholdCyclePlan,
  targetMinor: Minor,
  members: string[],
  rule: { profileId: string; capMinor?: Minor; sharePercent?: number }[]
): Map<string, Minor> => {
  const own = plan.plannedMinor > 0 ? plan.lines.filter((line) => line.included && line.split && line.plannedMinor !== 0) : [];
  const ownMinor = own.reduce((sum, line) => sum + line.plannedMinor, 0);
  const due = householdShares(targetMinor - ownMinor, members, rule);
  for (const line of own) {
    const parts = shareOut(line.plannedMinor, splitWeights(line.split as Split, members));
    members.forEach((id, index) => due.set(id, (due.get(id) ?? 0) + parts[index]));
  }
  return due;
};

/** Lo mismo en una casa a la que alguien se unió después: cada parte del ciclo se
 *  reparte entre quienes ya estaban en su fecha. Un pago va por el día en que se
 *  hizo y uno pendiente, por su vencimiento. De un presupuesto, lo gastado antes
 *  del ingreso es de quienes estaban y el resto, de todos. */
const planSharesByPresence = (
  doc: ProfileDocument, plan: HouseholdCyclePlan, targetMinor: Minor, members: string[], joins: HouseJoins,
  rule: { profileId: string; capMinor?: Minor; sharePercent?: number }[], currency: string
): { due: Map<string, Minor>; generalWeights: number[] } => {
  const movements = new Map(liveMovements(doc).filter((m): m is ExpenseMovement => m.kind === "expense").map((m) => [m.id, m]));
  const signedOf = (m: ExpenseMovement) => (m.refundOf ? -m.amountMinor : m.amountMinor);
  const atClose = presentOn(joins, members, plan.range.endDate);
  const byDate = (a: ExpenseMovement, b: ExpenseMovement) => compareISO(a.date, b.date) || a.createdAt - b.createdAt;

  const partsOf = (line: HouseholdPlanReading): { people: string[]; minor: Minor }[] => {
    if (line.kind === "cuota") return [{ people: cuotaPeople(doc, members, movements.get(line.movementId!)!, plan.cycle), minor: line.plannedMinor }];
    const paid = (line.movementIds ?? []).flatMap((id) => movements.get(id) ?? []).sort(byDate);
    const spent: PresenceGroups = new Map();
    for (const m of paid) addToGroup(spent, presentIn(doc, joins, members, m), signedOf(m));
    let rest = line.plannedMinor;
    const parts = [...spent.values()].map(({ people, minor }) => {
      const taken = Math.min(rest, Math.max(0, minor));
      rest -= taken;
      return { people, minor: taken };
    });
    const last = line.kind === "fecha" ? paid.at(-1) : undefined;
    return [...parts, { people: last ? presentIn(doc, joins, members, last) : line.kind === "fecha" && line.dueOn ? presentOn(joins, members, line.dueOn) : atClose, minor: rest }];
  };

  const general: PresenceGroups = new Map();
  const own = new Map<string, Minor>(members.map((id) => [id, 0]));
  if (plan.plannedMinor > 0) {
    for (const line of plan.lines) {
      if (!line.included || line.plannedMinor === 0) continue;
      for (const { people, minor } of partsOf(line)) {
        if (!line.split) { addToGroup(general, people, minor); continue; }
        const parts = shareOut(minor, splitWeights(line.split, people));
        people.forEach((id, index) => own.set(id, own.get(id)! + parts[index]));
      }
    }
  } else {
    let rest = targetMinor;
    for (const m of movements.values()) {
      if ((m.householdSpread?.count ?? 0) >= 2 || !isWithinRange(m.date, plan.range) || movementCurrency(doc, m) !== currency) continue;
      addToGroup(general, presentIn(doc, joins, members, m), signedOf(m));
      rest -= signedOf(m);
    }
    if (rest !== 0) addToGroup(general, atClose, rest);
  }

  const shares = sharesByPresence(general, members, rule);
  const widest = householdShares(general.get(atClose.join("|"))?.minor ?? 0, atClose, rule);
  const weights = [...widest.values()].some((minor) => minor > 0) ? widest : householdWeights(atClose, rule);
  return { due: new Map(members.map((id) => [id, shares.get(id)! + own.get(id)!])), generalWeights: members.map((id) => weights.get(id) ?? 0) };
};

export const householdFunding = (
  doc: ProfileDocument,
  cycle: string,
  members: string[],
  currency = "PEN"
): HouseholdFunding => {
  const plan = householdCyclePlan(doc, cycle, currency);
  /* El objetivo del ciclo es el PLAN, no lo que terminó costando. Textual,
     2026-09-22: «iniciando el ciclo definimos para ese monto ponerlo en la
     cuenta mancomunada al inicio del ciclo y eso cubre los gastos del resto
     del mes que ya habíamos envisionado, aunque puede ser que algunos
     terminen costando más o menos pero eso se queda en la cuenta como
     reserva o sirve para pagar algo adicional».
     Antes era `max(planeado, real)`: un ciclo que se pasaba volvía a abrir el
     reparto a media carrera y le pedía la diferencia a quien no tiene tope.
     Lo que se pasa sale de la reserva, que es para lo que está. Sin plan no
     hay nada que repartir salvo lo que costó, y ahí sí manda el real. */
  const targetMinor = plan.plannedMinor > 0 ? plan.plannedMinor : plan.actualMinor;
  const joins = houseJoinsOf(doc, members);
  const byPresence = joins.size > 0 ? planSharesByPresence(doc, plan, targetMinor, members, joins, householdAgreementsOf(doc, cycle), currency) : undefined;
  const due = byPresence?.due ?? householdPlanShares(plan, targetMinor, members, householdAgreementsOf(doc, cycle));

  const depositedBy = new Map<string, Minor>(members.map((id) => [id, 0]));
  for (const contribution of householdContributions(doc, cycle, members, currency)) {
    depositedBy.set(contribution.profileId, (depositedBy.get(contribution.profileId) ?? 0) + contribution.amountMinor);
  }

  const rows: HouseholdFundingMember[] = members.map((profileId) => {
    const dueMinor = due.get(profileId) ?? 0;
    const depositedMinor = depositedBy.get(profileId) ?? 0;
    return { profileId, dueMinor, depositedMinor, missingMinor: Math.max(0, dueMinor - depositedMinor) };
  });

  const depositedMinor = rows.reduce((total, row) => total + row.depositedMinor, 0);
  return {
    cycle,
    currency,
    targetMinor,
    plannedMinor: plan.plannedMinor,
    actualMinor: plan.actualMinor,
    members: rows,
    depositedMinor,
    missingMinor: rows.reduce((total, row) => total + row.missingMinor, 0),
    surplusMinor: Math.max(0, depositedMinor - plan.actualMinor),
    beyondPlanMinor: plan.plannedMinor > 0 ? Math.max(0, plan.actualMinor - plan.plannedMinor) : 0,
    ...(byPresence ? { generalWeights: byPresence.generalWeights } : {})
  };
};

/** Los abonos que la casa espera, y si llegaron.
 *
 *  Una casa no discute el pasado: discute si llegó lo que se acordó. Sin un día
 *  declarado esto no se puede ni preguntar, que es por lo que el acuerdo
 *  necesitaba `contributionDay`.
 *
 *  Lo que se compara es lo que ENTRÓ a la cuenta común de esa persona en el mes,
 *  no un movimiento concreto: un abono puede llegar partido en dos, o un día
 *  antes, y exigir coincidencia exacta convertiría un dato útil en un reproche
 *  equivocado. Por la misma razón hay días de gracia antes de decir que no
 *  llegó, y pasado el mes la casa se calla: a estas alturas o se arregló fuera
 *  de la app o nadie lo va a resolver leyendo una alerta. */
/** La fecha en que vence el abono de un `day` dentro de un CICLO de la casa. */
export const householdDueInCycle = (cycleKey: string, day: number, startDay: number): string => {
  const range = financialMonthRange(cycleKey, startDay);
  const inRange = (date: string) => compareISO(date, range.startDate) >= 0 && compareISO(date, range.endDate) <= 0;
  const opening = dayInMonthOf(range.startDate, day);
  if (inRange(opening)) return opening;
  const closing = dayInMonthOf(range.endDate, day);
  return inRange(closing) ? closing : range.endDate;
};

/** Tus abonos a la casa como salidas conocidas de TU caja.
 *
 *  Gonzalo, 2026-09-25: «No está proyectando el abono de la casa, que es el 30
 *  en mi caso». El acuerdo (día y tope) vive en el libro compartido y la
 *  proyección de Inicio › Calendario sólo leía el personal, así que el saldo a
 *  30 días salía más alto de lo que va a quedar.
 *
 *  Por cada ciclo de la casa cuyo vencimiento cae en la ventana: lo que te
 *  FALTA poner en ese ciclo (lo acordado menos lo que ya abonaste). Si ese
 *  ciclo aún no tiene plan, se usa tu parte del ciclo en curso y se dice
 *  «estimado»: es la mejor cifra conocida, no una inventada. */
export const householdContributionCashEvents = (
  sharedDoc: ProfileDocument,
  memberId: string,
  members: string[],
  fromDate: string,
  horizonDays = 30,
  currency = "PEN",
  houseName = "la casa"
): KnownCashEvent[] => {
  const agreement = householdAgreementsOf(sharedDoc).find((entry) => entry.profileId === memberId);
  if (!agreement?.contributionDay || !members.includes(memberId)) return [];
  const day = Math.min(Math.max(Math.trunc(agreement.contributionDay), 1), 31);
  const startDay = sharedDoc.preferences.startDayOfMonth ?? 1;
  const toDate = addDays(fromDate, horizonDays);
  const currentCycle = financialMonthKeyOf(fromDate, startDay);
  const currentShare = householdFunding(sharedDoc, currentCycle, members, currency).members.find((row) => row.profileId === memberId)?.dueMinor ?? 0;
  const events: KnownCashEvent[] = [];
  let cycle = currentCycle;
  while (compareISO(financialMonthRange(cycle, startDay).startDate, toDate) <= 0) {
    const due = householdDueInCycle(cycle, day, startDay);
    /* El de este ciclo sin depositar se sigue debiendo después de su día: entra
       hoy, como un fijo atrasado. Antes desaparecía y lo disponible subía solo. */
    const late = compareISO(due, fromDate) < 0;
    if (compareISO(due, toDate) <= 0) {
      const funding = householdFunding(sharedDoc, cycle, members, currency);
      const row = funding.members.find((entry) => entry.profileId === memberId);
      const planned = funding.targetMinor > 0;
      const amountMinor = planned ? (row?.missingMinor ?? 0) : Math.max(0, currentShare - (row?.depositedMinor ?? 0));
      if (amountMinor > 0) events.push({ id: `house:${memberId}:${due}`, date: late ? fromDate : due, ...(late ? { overdue: true, dueOn: due } : {}), label: `Aporte a ${enFrase(houseName)}${planned ? "" : " (estimado)"}`, amountMinor, kind: "houseContribution" });
    }
    cycle = financialMonthKeyOf(addDays(financialMonthRange(cycle, startDay).endDate, 1), startDay);
  }
  return events;
};

export const householdContributionDues = (
  doc: ProfileDocument,
  members: string[],
  today = todayISO(),
  daysAhead = 7,
  graceDays = 2,
  overdueDays = 21,
  currency = "PEN"
): HouseholdContributionDue[] => {
  const rule = householdAgreementsOf(doc);
  const startDay = doc.preferences.startDayOfMonth ?? 1;
  const out: HouseholdContributionDue[] = [];

  /* El vencimiento vive dentro del CICLO, no dentro del mes del calendario.
     El ciclo de esta casa puede empezar el 26, y entonces «2026-10» es del 26 de
     setiembre al 25 de octubre: un abono del día 30 cae ahí dentro aunque su
     fecha diga setiembre. Buscarlo con el mes de su fecha —lo que hacía esta
     función— lo buscaba en una ventana que ya había cerrado el día 25, así que
     no aparecía nunca y la casa decía «no llegó» para siempre. */
  const dueInCycle = (cycleKey: string, day: number): string => householdDueInCycle(cycleKey, day, startDay);
  const nextCycleOf = (cycleKey: string) => financialMonthKeyOf(
    addDays(financialMonthRange(cycleKey, startDay).endDate, 1), startDay);

  for (const entry of rule) {
    if (entry.contributionDay == null) continue;
    if (!members.includes(entry.profileId)) continue;
    const day = Math.min(Math.max(Math.trunc(entry.contributionDay), 1), 31);
    const llegadoEn = (cycleKey: string) => householdContributions(doc, cycleKey, members, currency)
      .filter((contribution) => contribution.profileId === entry.profileId)
      .reduce((total, contribution) => total + contribution.amountMinor, 0);

    /* El del ciclo en curso manda mientras siga sin resolverse. Pasar al
       siguiente en cuanto vence la gracia escondía justo el caso que da sentido
       al día: el abono que NO llegó. Sólo se mira al que viene cuando el de éste
       ya entró. Y pasado el plazo largo la casa se calla, por la misma razón que
       los pagos fijos: un «no llegó» de hace tres semanas o se arregló fuera de
       la app o no se va a arreglar leyendo una alerta, y equivocarse ahí cuesta
       más confianza que callar. */
    const cycleKey = financialMonthKeyOf(today, startDay);
    const thisCycleDue = dueInCycle(cycleKey, day);
    const arrivedThisCycle = llegadoEn(cycleKey);
    const vencido = compareISO(today, addDays(thisCycleDue, graceDays)) > 0;
    const olvidado = compareISO(today, addDays(thisCycleDue, overdueDays)) > 0;
    const rueda = (arrivedThisCycle > 0 || olvidado) && vencido;
    const dueCycle = rueda ? nextCycleOf(cycleKey) : cycleKey;
    const dueOn = rueda ? dueInCycle(dueCycle, day) : thisCycleDue;
    if (compareISO(dueOn, addDays(today, daysAhead)) > 0) continue;

    const arrivedMinor = rueda ? llegadoEn(dueCycle) : arrivedThisCycle;
    const state = arrivedMinor > 0 ? "llegó"
      : compareISO(today, addDays(dueOn, graceDays)) > 0 ? "no llegó"
        : "pendiente";
    out.push({ profileId: entry.profileId, day, dueOn, expectedMinor: householdAgreementsOf(doc, dueCycle).find((row) => row.profileId === entry.profileId)?.capMinor, arrivedMinor, state });
  }
  return out.sort((a, b) => compareISO(a.dueOn, b.dueOn));
};

export const householdContributions = (doc: ProfileDocument, monthKey: string, members: string[], currency = "PEN"): HouseholdContribution[] => {
  const out: HouseholdContribution[] = [];
  const startDay = doc.preferences.startDayOfMonth ?? 1;
  for (const m of liveMovements(doc)) {
    if (m.kind !== "transfer") continue;
    const byDate = financialMonthKeyOf(m.date, startDay);
    if ((m.houseCycle ?? byDate) !== monthKey) continue;
    const from = m.from;
    if (from.profileId == null || from.profileId === doc.profileId) continue;
    if (!members.includes(from.profileId)) continue;
    if (m.to.kind !== "account") continue;
    // A leg landing in the cash box is an ADVANCE, not a contribution: it reimburses a
    // member for money they already spent on the house. Counting it here would credit
    // every advance twice — once as spending they fronted, once as money they put in.
    if (doc.accounts.find((account) => account.id === m.to.id)?.liquidity === "caja") continue;
    if (ledgerCurrency(doc, m.to) !== currency) continue;
    out.push({
      movementId: m.id,
      date: m.date,
      profileId: from.profileId,
      amountMinor: m.amountToMinor ?? m.amountMinor,
      accountId: m.to.id,
      ...(byDate !== monthKey ? { early: true } : {})
    });
  }
  return out.sort((a, b) => compareISO(b.date, a.date));
};

export interface HouseholdPosition {
  profileId: string;
  advancedMinor: Minor;    // house spending they fronted with their own money
  contributedMinor: Minor; // money they put into the joint account
  shareMinor: Minor;       // their part of everything the house spent
  settledMinor: Minor;     // what the house has already paid them back
  positionMinor: Minor;    // positive: the house owes them
}

// What each member stands at, CUMULATIVELY — not per month. Their cycle crosses the
// month end (July's spending is settled with August's due date) and settlements arrive
// late and partial, so a monthly position would show a phantom debt every 31st and
// forget the remainder in silence. The running balance is the only one that reconciles.
//
// The identity this has to satisfy, and the reason `shareMinor` covers spending paid
// from the JOINT account too rather than only advances:
//     Σ positionMinor === balance of the joint account + balance of the cash box
// The cash box is always zero, so: what the house holds is exactly what it owes, or is
// owed. Leaving joint-paid spending out of the share breaks that identity immediately.
export const householdPositions = (
  doc: ProfileDocument,
  members: string[],
  asOf?: string,
  currency = "PEN"
): HouseholdPosition[] => {
  /* Empezar de cero (2026-12-12): lo anterior al corte es historial y no
     cuenta en la posición de nadie. */
  const freshStart = doc.preferences.householdFreshStartOn;
  const within = (date: string) => (!asOf || compareISO(date, asOf) <= 0) && (!freshStart || compareISO(date, freshStart) >= 0);
  const cashBoxId = householdCashBoxId(doc);
  const advanced = new Map<string, Minor>(members.map((id) => [id, 0]));
  const contributed = new Map<string, Minor>(members.map((id) => [id, 0]));
  const settled = new Map<string, Minor>(members.map((id) => [id, 0]));
  const joins = houseJoinsOf(doc, members);
  // Lo que la casa gastó menos lo que recibió por su cuenta.
  const cost: PresenceGroups = new Map();

  for (const m of liveMovements(doc)) {
    if (!within(m.date)) continue;
    if (m.kind === "income") {
      // Money the house receives that nobody contributed still belongs to its members,
      // so it lowers what they owe. Without this the identity below fails by exactly
      // the income: the house would hold money nobody is credited for.
      if (movementCurrency(doc, m) === currency) addToGroup(cost, presentOn(joins, members, m.date, m.createdAt), -m.amountMinor);
      continue;
    }
    if (m.kind === "expense") {
      if (movementCurrency(doc, m) !== currency) continue;
      const amountMinor = m.refundOf ? -m.amountMinor : m.amountMinor;
      addToGroup(cost, presentIn(doc, joins, members, m), amountMinor);
      if (cashBoxId && m.accountId === cashBoxId && m.paidBy && advanced.has(m.paidBy)) {
        advanced.set(m.paidBy, (advanced.get(m.paidBy) ?? 0) + amountMinor);
      }
      continue;
    }
    if (m.kind !== "transfer") continue;
    // Money arriving from a member's own profile: a contribution when it lands in a real
    // house account, and merely the leg that refills the cash box when it lands there.
    const from = m.from;
    if (from.profileId != null && from.profileId !== doc.profileId && contributed.has(from.profileId)
      && m.to.kind === "account" && m.to.id !== cashBoxId && ledgerCurrency(doc, m.to) === currency) {
      contributed.set(from.profileId, (contributed.get(from.profileId) ?? 0) + (m.amountToMinor ?? m.amountMinor));
    }
    // Money leaving the house towards a member: the house paying back what it owed.
    const to = m.to;
    if (to.profileId != null && to.profileId !== doc.profileId && settled.has(to.profileId)
      && from.kind === "account" && from.profileId == null && ledgerCurrency(doc, from) === currency) {
      settled.set(to.profileId, (settled.get(to.profileId) ?? 0) + m.amountMinor);
    }
  }

  // The rule divides what the house actually COST: spending net of its own income. A cap
  // is about how much somebody can put in, so it applies to the net. A surplus (income
  // above spending) divides evenly, because a ceiling on paying says nothing about
  // sharing a windfall.
  const shares = sharesByPresence(cost, members, householdAgreementsOf(doc));
  return members.map((profileId) => {
    const advancedMinor = advanced.get(profileId) ?? 0;
    const contributedMinor = contributed.get(profileId) ?? 0;
    const shareMinor = shares.get(profileId) ?? 0;
    const settledMinor = settled.get(profileId) ?? 0;
    return {
      profileId,
      advancedMinor,
      contributedMinor,
      shareMinor,
      settledMinor,
      positionMinor: advancedMinor + contributedMinor - shareMinor - settledMinor
    };
  });
};

export interface HouseholdSettlementCoverage {
  currency: string;
  owedMinor: Minor;      // what the house owes its members, all instruments included
  availableMinor: Minor; // what the joint account holds
  shortfallMinor: Minor;
  covered: boolean;
}

// The question the shared book can answer on its own: when it is time to pay everyone
// back, is the money there? This replaces `householdCoverage`, which asked only about a
// credit card and therefore ignored every sol paid in cash, Yape or Plin — most of this
// household's spending. What a member then does with the money, including paying their
// own card, belongs to their private book.
export const householdSettlementCoverage = (
  doc: ProfileDocument,
  members: string[],
  asOf?: string,
  currency = "PEN"
): HouseholdSettlementCoverage => {
  const owedMinor = householdPositions(doc, members, asOf, currency)
    .reduce((sum, position) => sum + Math.max(0, position.positionMinor), 0);
  const commonAccountId = householdCommonAccountId(doc, members);
  const availableMinor = commonAccountId ? accountBalance(doc, commonAccountId, asOf) : 0;
  const shortfallMinor = Math.max(0, owedMinor - availableMinor);
  return { currency, owedMinor, availableMinor, shortfallMinor, covered: shortfallMinor === 0 };
};

export interface HouseIncomeItem {
  id: string;
  amountMinor: Minor;
  date: string;
  note?: string;
}

export interface HouseIncomeNotice {
  currency: string;
  amountMinor: Minor;
  count: number;
  movementIds: string[];
  /** One entry per deposit, not just the total. Fixing this needs to say WHOSE each one
   *  was, and two deposits in a month may well be from different people — a single
   *  "convert it" acting on the sum would be guessing on their behalf. */
  items: HouseIncomeItem[];
}

// Income landing in a house account, which is almost always a contribution somebody
// recorded the ordinary way. It matters because it is the one silent failure left: the
// house's own income lowers what everybody has to put in, so a contribution written as
// income quietly drops each member's share — possibly to zero — and the screen simply
// says nobody owes anything. Nothing here decides it is wrong; it surfaces it so a
// person can. A house CAN genuinely be paid (a refund, a deposit returned).
export const houseIncomeNotice = (doc: ProfileDocument, monthKey: string, currency = "PEN"): HouseIncomeNotice => {
  const items: HouseIncomeItem[] = [];
  let amountMinor = 0;
  for (const m of movementsForMonth(doc, monthKey)) {
    if (m.kind !== "income" || movementCurrency(doc, m) !== currency) continue;
    items.push({ id: m.id, amountMinor: m.amountMinor, date: m.date, note: m.note });
    amountMinor += m.amountMinor;
  }
  return { currency, amountMinor, count: items.length, movementIds: items.map((item) => item.id), items };
};

export interface PersonalMargin {
  currency: string;
  incomeMinor: Minor;
  toHouseholdMinor: Minor;  // what left towards the shared profile this month
  otherCashOutMinor: Minor; // everything else that left: card payments, quotas, own spending
  marginMinor: Minor;       // what is actually left, not what looks left
}

// Read from a PERSONAL profile: how much of this month's income is already spoken for,
// and what is genuinely left. His own words for the gap this closes: the app showed
// 1.231 when the real room was «como 400», because the contribution to the house and the
// washing-machine quota both leave and neither is consumption.
// Money coming back FROM the house (a refund of what he advanced) nets against what went
// out, so a month that settles does not read as if he had given twice.
export const personalMargin = (doc: ProfileDocument, monthKey: string, currency = "PEN"): PersonalMargin => {
  const t = totals(doc, monthKey);
  const incomeMinor = t.incomeMinor[currency] ?? 0;
  const cashOutMinor = t.cashOutMinor[currency] ?? 0;
  let grossToHouseholdMinor = 0;
  let backFromHouseholdMinor = 0;
  for (const m of movementsForMonth(doc, monthKey)) {
    if (m.kind !== "transfer") continue;
    if (m.to.profileId != null && m.to.profileId !== doc.profileId
      && m.from.kind === "account" && m.from.profileId == null && ledgerCurrency(doc, m.from) === currency) {
      grossToHouseholdMinor += m.amountMinor;
    }
    if (m.from.profileId != null && m.from.profileId !== doc.profileId
      && m.to.kind === "account" && m.to.profileId == null && ledgerCurrency(doc, m.to) === currency) {
      backFromHouseholdMinor += m.amountToMinor ?? m.amountMinor;
    }
  }
  // `cashOutMinor` only knows about money leaving. Money arriving from the house is a
  // transfer too, and ignoring it would read a month that settled as if he had given
  // twice — so the margin is income less what stayed away, not less everything that left.
  const otherCashOutMinor = cashOutMinor - grossToHouseholdMinor;
  const toHouseholdMinor = grossToHouseholdMinor - backFromHouseholdMinor;
  return {
    currency,
    incomeMinor,
    toHouseholdMinor,
    otherCashOutMinor,
    marginMinor: incomeMinor - otherCashOutMinor - toHouseholdMinor
  };
};

export interface UpcomingDue {
  ruleId: string;
  label: string;
  dueOn: string;
  /** Lo que falta por pagar: menos que el fijo si ya se pagó una parte. */
  amountMinor: Minor;
  /** Lo ya pagado de esta fecha, si va en partes. */
  paidMinor?: Minor;
  /** La de la cuenta o la tarjeta con que se paga; sin medio elegido no se sabe. */
  currency?: string;
  daysAway: number; // negative when the date already passed
  overdue: boolean; // past its date and nothing recorded against it
  /** Cuántas fechas de esta regla pasaron sin confirmarse, contando ésta. */
  missedCount: number;
}

/* Hasta dónde se mira hacia atrás buscando fechas sin confirmar: dos ciclos.
 * Sin tope, una regla antigua que nunca se registró desde la app llenaría la
 * lista de meses que ya nadie puede arreglar; con el de antes (14 días) un
 * pago atrasado dejaba de avisarse justo cuando más importaba. */
export const DUES_LOOKBACK_DAYS = 62;
/* Un gasto fijo sin pagar se sigue restando hasta registrarlo u omitirlo: a los 62
 * días dejaba de restarse y «Disponible» subía sin que nadie pagara. Lo que ya había
 * salido del plazo cuando se cambió la regla no vuelve. Un ingreso conserva el plazo:
 * no resta nada. */
const UNPAID_SINCE = "2026-10-25";
export const duesFloor = (today: string, type: RecurringRule["type"] = "expense"): string => {
  const floor = addDays(today, -DUES_LOOKBACK_DAYS);
  return type === "expense" && compareISO(floor, UNPAID_SINCE) > 0 ? UNPAID_SINCE : floor;
};

// What the house has coming up, and what already passed without anybody recording it.
// Built on `RecurringRule`, which is the expectation layer and posts nothing on its own:
// the rule says what repeats, so nothing here invents a calendar or a movement.
// A rule counts as met when a movement of the same kind and amount exists within the
// window around its date — deliberately loose, because somebody paying the rent a day
// early should not be nagged, and a wrong "unpaid" is worse than a missing one.
/** Registrado desde otro fijo vivo: es el pago de ése, aunque se parezca al de `ruleId`. */
const paysOtherRule = (doc: ProfileDocument, m: ExpenseMovement, ruleId: string): boolean =>
  m.recurringRuleId != null && m.recurringRuleId !== ruleId && (doc.recurringRules ?? []).some((rule) => rule.id === m.recurringRuleId && isLive(rule));

/* Los movimientos del ciclo que CUMPLEN una regla recurrente.
 *
 * Una sola vara para una sola pregunta —«¿esto ya se registró este ciclo?»—
 * porque había dos y se contradecían en la misma pantalla: en Hogar ›
 * Acuerdos, el panel de fechas daba el alquiler por pagado (coincide la
 * categoría y el monto) mientras el plan, justo encima, decía «Todavía sin
 * registrar» porque sólo miraba el vínculo `recurringRuleId`. La misma regla,
 * el mismo mes, dos respuestas.
 *
 * Dos pruebas, en orden de confianza, las dos acotadas al ciclo:
 *  1. Un gasto ATADO a la regla lo dice explícitamente, sea cual sea su monto.
 *     Es lo que escribe `postRecurrence`.
 *  2. Un gasto de la MISMA CATEGORÍA y el MISMO MONTO dentro del ciclo. Sin
 *     ella, registrar el alquiler a mano desde Gastos —que es como se hace
 *     hoy, porque nada se postea solo— deja la regla eternamente «sin
 *     registrar».
 * La tercera prueba de `upcomingDues` —mismo monto cerca de la fecha, sin
 * categoría— depende de su ventana de gracia y se queda allí. */
export const movementsMeetingRule = (
  doc: ProfileDocument,
  rule: RecurringRule,
  cycle: { startDate: string; endDate: string }
): Movement[] => liveMovements(doc).filter((m) => {
  if (m.kind !== "expense" || !isWithinRange(m.date, cycle)) return false;
  if (m.recurringRuleId === rule.id) return true;
  if (paysOtherRule(doc, m, rule.id)) return false;
  return Boolean(rule.categoryId) && m.categoryId === rule.categoryId && m.amountMinor === rule.amountMinor;
});

export const upcomingDues = memoLibro((
  doc: ProfileDocument,
  today = todayISO(),
  daysAhead = 7,
  graceDays = 3,
  /** Los gastos piden «Registrar este gasto»; los ingresos, «Llegó». La misma
   *  pregunta —¿ya ocurrió esta fecha?— con la misma vara. */
  type: RecurringRule["type"] = "expense",
  /** Cada fecha pendiente del plazo, no solo la primera de cada fijo: una fecha
   *  atrasada no oculta la siguiente ni una semanal cuenta una sola vez. */
  everyDate = false
): UpcomingDue[] => {
  const horizon = addDays(today, daysAhead);
  const floor = duesFloor(today, type);
  const out: UpcomingDue[] = [];
  for (const rule of (doc.recurringRules ?? []).filter(isLive)) {
    if (rule.type !== type) continue;
    /* Sin día no hay vencimiento: un presupuesto que se va gastando, o un gasto
       fijo que aún espera su fecha, no puede estar «atrasado». Sin esto la
       fecha de inicio hacía de vencimiento y aparecía «Internet quedó sin
       registrar (vencía el 25 set.)» (2026-09-26). */
    if (isUndatedRule(rule)) continue;
    const dates = recurringOccurrenceDates(rule, horizon).filter((date) => compareISO(date, floor) >= 0);
    const confirmed = confirmedRecurrenceDates(doc, rule, dates, graceDays);
    const missed = dates.filter((date) => compareISO(date, today) < 0 && !confirmed.has(date));
    const dueOn = missed[0] ?? dates.find((date) => compareISO(date, today) >= 0 && !confirmed.has(date));
    if (!dueOn) continue;
    const daysAway = Math.round((localNoon(dueOn).getTime() - localNoon(today).getTime()) / 86_400_000);
    const parts = partialPayments(doc, rule);
    const part = parts.get(dueOn);
    const currency = recurringRuleCurrency(doc, rule);
    if (everyDate) for (const date of dates) {
      if (compareISO(date, today) < 0 || date === dueOn || confirmed.has(date)) continue;
      const paid = parts.get(date);
      out.push({ ruleId: rule.id, label: rule.label, dueOn: date, amountMinor: paid?.leftMinor ?? rule.amountMinor, ...(paid?.paidMinor ? { paidMinor: paid.paidMinor } : {}), ...(currency ? { currency } : {}), daysAway: daysBetween(today, date), overdue: false, missedCount: 0 });
    }
    out.push({ ruleId: rule.id, label: rule.label, dueOn, amountMinor: part?.leftMinor ?? rule.amountMinor, ...(part?.paidMinor ? { paidMinor: part.paidMinor } : {}), ...(currency ? { currency } : {}), daysAway, overdue: daysAway < 0, missedCount: missed.length });
  }
  return out.sort((a, b) => compareISO(a.dueOn, b.dueOn));
});

/** La próxima fecha de una regla tal como la lee Plan › Fijos, con la MISMA
 *  asignación que `upcomingDues`: se pregunta por todas las fechas desde el
 *  mismo piso hasta la próxima, para que un movimiento que ya confirmó la fecha
 *  anterior no confirme también ésta. `estado` distingue lo que llegó o se pagó
 *  de lo que sólo se omitió: omitir no es pagar. */
export interface RuleNextStatus { primera?: string; estado: "pendiente" | "registrada" | "omitida"; next?: string }
const nextRuleOccurrence = (rule: RecurringRule, from: string): string | undefined =>
  isUndatedRule(rule) ? undefined : recurringOccurrenceDates(rule, addMonths(from, 12)).find((date) => compareISO(date, from) >= 0);

/** Un fijo mensual sin día: se reparte en el mes, no vence. Leer su fecha de
 *  inicio como vencimiento le inventaba una «Próxima» en Plan › Fijos. */
export const isUndatedRule = (rule: Pick<RecurringRule, "cadence" | "dueDay">): boolean =>
  rule.cadence === "monthly" && rule.dueDay == null;

/** En la casa, un gasto sin día es un presupuesto que se va usando (el mercado),
 *  salvo que se haya declarado fijo mientras espera su fecha. */
export const isHouseBudget = (doc: Pick<ProfileDocument, "householdAgreements" | "householdPlan">, rule: RecurringRule): boolean =>
  rule.type === "expense" && isUndatedRule(rule) && !rule.fixedPayment && Boolean(doc.householdAgreements?.length || doc.householdPlan?.length);

/** ¿Este fijo ya terminó? Con fecha, cuando no le queda ninguna por delante (la
 *  última cuota del 5 no espera al 31 para dejar de sumar); sin día, cuando
 *  pasó su fecha de fin. */
export const ruleHasEnded = (rule: RecurringRule, today = todayISO()): boolean => {
  if (rule.endDate == null) return false;
  if (isUndatedRule(rule) || compareISO(rule.endDate, today) < 0) return compareISO(rule.endDate, today) < 0;
  const from = compareISO(rule.startDate, today) > 0 ? rule.startDate : today;
  return !recurringOccurrenceDates(rule, rule.endDate).some((date) => compareISO(date, from) >= 0);
};
export const ruleNextStatus = (doc: ProfileDocument, rule: RecurringRule, today = todayISO(), graceDays = 3): RuleNextStatus => {
  const primera = nextRuleOccurrence(rule, today);
  if (!primera) return { estado: "pendiente" };
  const floor = duesFloor(today, rule.type);
  const dates = recurringOccurrenceDates(rule, primera).filter((date) => compareISO(date, floor) >= 0);
  if (!dates.includes(primera)) dates.push(primera);
  const met = recurrenceMatches(doc, rule, dates, graceDays).get(primera);
  if (!met) return { primera, estado: "pendiente", next: primera };
  return { primera, estado: "skipped" in met ? "omitida" : "registrada", next: nextRuleOccurrence(rule, addDays(primera, 1)) };
};

/** En qué va un fijo hoy, para las listas que sólo lo nombran. */
export interface RuleState {
  kind: "atrasado" | "pendiente" | "pagado" | "omitido" | "sin-dia" | "terminado"; date?: string; next?: string;
  /** Lo que falta de esa fecha, si ya se pagó una parte. */
  leftMinor?: Minor;
}
export const ruleState = (doc: ProfileDocument, rule: RecurringRule, today = todayISO()): RuleState => {
  const parts = partialPayments(doc, rule);
  const left = (date?: string) => { const part = date ? parts.get(date) : undefined; return part?.paidMinor ? { leftMinor: part.leftMinor } : {}; };
  if (!isUndatedRule(rule)) {
    const floor = duesFloor(today, rule.type);
    const dates = recurringOccurrenceDates(rule, addDays(today, -1)).filter((date) => compareISO(date, floor) >= 0);
    const confirmed = confirmedRecurrenceDates(doc, rule, dates);
    const missed = dates.find((date) => !confirmed.has(date));
    if (missed) return { kind: "atrasado", date: missed, ...left(missed) };
  }
  if (ruleHasEnded(rule, today)) return { kind: "terminado", date: rule.endDate };
  if (isUndatedRule(rule)) return { kind: "sin-dia" };
  const { primera, estado, next } = ruleNextStatus(doc, rule, today);
  if (estado === "pendiente") {
    /* El 22, con el alquiler del 5 pagado, decir «Vence el 5 nov.» no contestaba
       si el de este ciclo ya salió. Si lo que sigue es de otro ciclo, manda lo
       que pasó en éste. */
    const month = financialMonthRange(financialMonthKeyOf(today, doc.preferences.startDayOfMonth ?? 1), doc.preferences.startDayOfMonth ?? 1);
    if (next && compareISO(next, month.endDate) > 0) {
      const last = recurringOccurrenceDates(rule, today).filter((date) => compareISO(date, month.startDate) >= 0).at(-1);
      const met = last ? matchesInRange(doc, rule, [last]).get(last) : undefined;
      if (last && met) return { kind: "skipped" in met ? "omitido" : "pagado", date: last, next };
    }
    return { kind: "pendiente", date: next, ...left(next) };
  }
  return { kind: estado === "omitida" ? "omitido" : "pagado", date: primera, next };
};

const STATE_ORDER: Record<RuleState["kind"], number> = { atrasado: 0, pendiente: 1, pagado: 2, omitido: 2, "sin-dia": 3, terminado: 4 };
/** Los fijos en el orden en que piden algo: lo atrasado, lo que vence, lo ya
 *  pagado, lo que no tiene día y lo terminado. */
export const rulesByState = (doc: ProfileDocument, rules: readonly RecurringRule[], today = todayISO()): { rule: RecurringRule; state: RuleState }[] =>
  rules.map((rule) => ({ rule, state: ruleState(doc, rule, today) }))
    .sort((a, b) => STATE_ORDER[a.state.kind] - STATE_ORDER[b.state.kind]
      || compareISO(a.state.next ?? a.state.date ?? "", b.state.next ?? b.state.date ?? "")
      || a.rule.label.localeCompare(b.rule.label, "es"));

/** Las fechas de fijos (gastos e ingresos) que quedaron sin confirmar antes de
 *  `today`, con la misma vara y la misma ventana que `upcomingDues`. Al volver
 *  de una pausa son ruido: el saldo declarado ya resume lo que pasó, y pedir
 *  «registrar» un alquiler de octubre lo contaría dos veces. */
export interface MissedDue { ruleId: string; label: string; type: RecurringRule["type"]; dates: string[]; amountMinor: Minor; currency: string }
export const missedDuesBefore = (doc: ProfileDocument, today = todayISO(), graceDays = 3): MissedDue[] => {
  const out: MissedDue[] = [];
  for (const rule of (doc.recurringRules ?? []).filter(isLive)) {
    if (isUndatedRule(rule)) continue;
    const dates = recurringOccurrenceDates(rule, addDays(today, -1)).filter((date) => compareISO(date, duesFloor(today, rule.type)) >= 0 && compareISO(date, today) < 0);
    const confirmed = confirmedRecurrenceDates(doc, rule, dates, graceDays);
    const missed = dates.filter((date) => !confirmed.has(date));
    if (missed.length) out.push({ ruleId: rule.id, label: rule.label, type: rule.type, dates: missed, amountMinor: missed.reduce((sum, date) => sum + dueAmountOf(doc, rule)(date), 0), currency: recurringRuleCurrency(doc, rule) ?? "PEN" });
  }
  return out;
};

/** ¿Hubo una pausa? El último día con algo registrado (un movimiento hasta
 *  hoy, o un punto de partida) y cuántos días van desde entonces. Sin nada
 *  registrado no hay pausa: hay un libro nuevo. */
export const PAUSE_DAYS = 21;
/** Días que puede tardar el primer registro de un ciclo para darlo por entero. */
const START_SLACK_DAYS = 5;

/** Los días con algún registro, de cualquier tipo: anotar un ingreso también es usar la app. */
export const recordDates = memoByDoc((doc: ProfileDocument, until: string): string[] =>
  allRecordDates(doc).filter((date) => compareISO(date, until) <= 0));
/** Todos de una vez: comparar doce ciclos recorría el libro entero doce veces. */
const allRecordDates = memoByDoc((doc: ProfileDocument): string[] =>
  [...new Set(liveMovements(doc).map((m) => spreadQuotas.get(m) ?? m.date))].sort());

/** Al poner el saldo del banco salió que faltaba anotar buena parte del ciclo: la
 *  diferencia supera la cuarta parte de lo gastado. Alcanza a todos los ciclos que
 *  van desde el punto de partida anterior. Los primeros días de un ciclo hablan
 *  del que terminó. (Gonzalo, 2026-12-23: «para ese entonces aún no llenaba la app».) */
export const hasMissingRecords = memoByDoc((doc: ProfileDocument, monthKey: string): boolean => {
  const range = financialMonthRange(monthKey, doc.preferences.startDayOfMonth ?? 1);
  const gaps: CurrencyTotals = {};
  for (const account of doc.accounts.filter(isLive)) {
    accountCheckpointViews(doc, account.id).forEach((view, index, views) => {
      const since = views[index - 1]?.date ?? account.openingAsOf;
      if (compareISO(view.date, addDays(range.startDate, START_SLACK_DAYS)) <= 0 || (since && compareISO(since, range.endDate) > 0)) return;
      gaps[account.currency] = (gaps[account.currency] ?? 0) + view.gapMinor;
    });
  }
  const spent = totals(doc, monthKey).expenseAccrualMinor;
  // Entre cuentas propias las diferencias se compensan: solo cuenta el neto.
  return Object.entries(gaps).some(([currency, gap]) => Math.abs(gap ?? 0) * 4 > Math.max(0, spent[currency] ?? 0) && gap !== 0);
});

/** Un ciclo se registró entero: empezó a tiempo y no tuvo una pausa larga. Es la
 *  única vara para comparar o promediar ciclos: medio ciclo registrado, o uno
 *  vacío, da un «más que el anterior» o un promedio que no existió. En la casa no
 *  cuenta lo anterior a su corte. */
export const isCompleteCycle = memoByDoc((doc: ProfileDocument, monthKey: string): boolean => {
  const range = financialMonthRange(monthKey, doc.preferences.startDayOfMonth ?? 1);
  const freshStart = doc.preferences.householdFreshStartOn;
  if (freshStart && compareISO(freshStart, range.startDate) > 0) return false;
  if (hasMissingRecords(doc, monthKey)) return false;
  const dates = recordDates(doc, range.endDate);
  if (!dates.length || compareISO(dates[0], addDays(range.startDate, START_SLACK_DAYS)) > 0) return false;
  const inside = dates.filter((date) => compareISO(date, range.startDate) >= 0);
  if (!inside.length) return false;
  const marks = [range.startDate, ...inside, range.endDate];
  if (marks.some((date, index) => index > 0 && daysBetween(marks[index - 1], date) >= PAUSE_DAYS)) return false;
  /* Sin el alquiler anotado, el ciclo siguiente parecía diez veces más caro: si
     los fijos sin registrar superan a lo registrado, falta la mayor parte. */
  const spent: CurrencyTotals = {};
  for (const m of movementsForMonth(doc, monthKey)) {
    // Una compra repartida entre ciclos (la cama en cinco) no dice que el resto esté anotado.
    if (m.kind !== "expense" || (m.householdSpread?.count ?? 0) >= 2 || spreadQuotas.has(m)) continue;
    const currency = movementCurrency(doc, m) ?? "PEN";
    spent[currency] = (spent[currency] ?? 0) + m.amountMinor * expenseSign(m);
  }
  const missing: CurrencyTotals = {};
  for (const rule of (doc.recurringRules ?? []).filter(isLive)) {
    if (rule.type !== "expense" || isUndatedRule(rule)) continue;
    const due = recurringOccurrenceDates(rule, range.endDate).filter((date) => compareISO(date, range.startDate) >= 0);
    if (due.length === 0) continue;
    const met = matchesInRange(doc, rule, due);
    const currency = recurringRuleCurrency(doc, rule) ?? "PEN";
    missing[currency] = (missing[currency] ?? 0) + due.filter((date) => !met.has(date)).length * rule.amountMinor;
  }
  return Object.entries(missing).every(([currency, minor]) => (minor ?? 0) <= (spent[currency] ?? 0));
});
/** Ya terminó y se registró entero. */
const isClosedAndComplete = (doc: ProfileDocument, monthKey: string, today: string): boolean =>
  compareISO(financialMonthRange(monthKey, doc.preferences.startDayOfMonth ?? 1).endDate, today) < 0 && isCompleteCycle(doc, monthKey);
export const registrationPause = (doc: ProfileDocument, today = todayISO()): { lastDate: string; days: number } | null => {
  let lastDate: string | undefined;
  for (const m of liveMovements(doc)) {
    if (compareISO(m.date, today) <= 0 && (!lastDate || compareISO(m.date, lastDate) > 0)) lastDate = m.date;
  }
  if (!lastDate) return null;
  for (const entity of [...doc.accounts, ...doc.creditCards]) {
    for (const cp of entity.checkpoints ?? []) if (compareISO(cp.date, lastDate) > 0) lastDate = cp.date;
  }
  const days = daysBetween(lastDate, today);
  return days >= PAUSE_DAYS ? { lastDate, days } : null;
};

// ---- Inicio › Por revisar (registrar en tres toques, 2026-12-12) ---------------

/** Los gastos del formulario corto que nadie dio por revisados y a los que les
 *  falta un dato: una subcategoría que exista o de dónde salió el dinero. Sin
 *  descripción no es un dato pendiente. Los más nuevos primero. */
export const quickCaptureInbox = (doc: ProfileDocument): ExpenseMovement[] => {
  const vigentes = new Set(doc.categories.filter(isLive).map((category) => category.id));
  return liveMovements(doc)
    .filter((m): m is ExpenseMovement => m.kind === "expense" && m.quickCapture === true && m.reviewedAt == null)
    .filter((m) => !vigentes.has(m.categoryId) || !(m.paymentMethod === "credit" ? m.cardId : m.accountId))
    .sort((a, b) => compareISO(b.date, a.date) || (b.time ?? "").localeCompare(a.time ?? "") || b.createdAt - a.createdAt);
};

/** Lo «sin registrar» de un punto de partida que todavía se puede repartir en
 *  gastos: la plata que salió de una cuenta (o la deuda que subió en una
 *  tarjeta) sin que la app lo supiera. Un gasto fechado ANTES del punto de
 *  partida lo achica solo, sin mover el saldo de hoy (ver `AccountCheckpoint`).
 *
 *  Sólo lo que salió: una diferencia a favor (plata que entró sin registrar)
 *  no es un gasto que repartir. */
export interface UnrecordedGap {
  /** El punto de partida y, en una tarjeta, la moneda: una tarjeta de dos
   *  monedas puede dejar dos diferencias en el mismo punto de partida. */
  id: string;
  checkpointId: string;
  kind: "account" | "card";
  entityId: string;
  name: string;
  currency: string;
  /** El día del punto de partida. */
  date: string;
  /** El día que toma un gasto repartido: la víspera del punto de partida, sin
   *  bajar del anterior ni de la apertura. */
  spendDate: string;
  /** Lo que falta repartir, positivo. */
  amountMinor: Minor;
}
export const unrecordedGaps = (doc: ProfileDocument): UnrecordedGap[] => {
  const out: UnrecordedGap[] = [];
  /* La víspera, si cabe: desde el punto de partida anterior (inclusive, porque
     lo escrito después de declararlo ya no lo resume) y desde la apertura. Sin
     víspera posible —el punto de partida es del día en que se abrió— no hay
     dónde repartir y no se ofrece. */
  const spendDateFor = (cpDate: string, previous: string | undefined, opening: string): string | null => {
    const date = addDays(cpDate, -1);
    const floor = previous && compareISO(previous, opening) > 0 ? previous : opening;
    return compareISO(date, floor) < 0 ? null : date;
  };
  for (const account of doc.accounts) {
    if (account.deletedAt != null || account.archived) continue;
    const raw = sortedCheckpoints(account.checkpoints);
    const views = accountCheckpointViews(doc, account.id);
    views.forEach((view, index) => {
      if (view.gapMinor >= 0 || raw[index]?.gapSettledAt != null) return;
      const spendDate = spendDateFor(view.date, raw[index - 1]?.date, account.openingAsOf);
      if (spendDate) out.push({ id: view.id, checkpointId: view.id, kind: "account", entityId: account.id, name: account.name, currency: account.currency, date: view.date, spendDate, amountMinor: -view.gapMinor });
    });
  }
  for (const card of doc.creditCards) {
    if (card.deletedAt != null || card.archived) continue;
    const raw = sortedCheckpoints(card.checkpoints);
    for (const view of cardCheckpointViews(doc, card.id)) {
      const index = raw.findIndex((cp) => cp.id === view.id);
      if (view.gapMinor <= 0 || raw[index]?.gapSettledAt != null) continue;
      const spendDate = spendDateFor(view.date, raw[index - 1]?.date, card.openingAsOf);
      if (spendDate) out.push({ id: `${view.id}:${view.currency}`, checkpointId: view.id, kind: "card", entityId: card.id, name: card.name, currency: view.currency, date: view.date, spendDate, amountMinor: view.gapMinor });
    }
  }
  return out.sort((a, b) => compareISO(b.date, a.date));
};

/** Desde qué diferencia vale la pena buscar el movimiento que falta. Una menor se
 *  guarda y no se pregunta más (Gonzalo, 2026-12-25: «hay que ser un poquito más
 *  laxos con eso y permitir ajustes»). */
const MAYOR_AJUSTE: Record<string, Minor> = { PEN: 5_000, USD: 1_500 };
export const isLargeAdjustment = (minor: Minor, currency: string): boolean => Math.abs(minor) >= (MAYOR_AJUSTE[currency] ?? 5_000);

/** Las diferencias que Inicio propone repartir. Ni las pequeñas ni las de quien
 *  vuelve después de semanas sin registrar: retomar no deja una tarea. */
export const gapsToReview = (doc: ProfileDocument): UnrecordedGap[] => {
  const live = liveMovements(doc);
  return unrecordedGaps(doc).filter((gap) => {
    if (!isLargeAdjustment(gap.amountMinor, gap.currency)) return false;
    const owner = gap.kind === "account" ? accountById(doc, gap.entityId) : cardById(doc, gap.entityId);
    const cp = owner?.checkpoints?.find((one) => one.id === gap.checkpointId);
    if (!cp) return false;
    let last: string | undefined;
    for (const m of live) if (compareISO(m.date, cp.date) <= 0 && (m.createdAt ?? 0) <= cp.at && (!last || compareISO(m.date, last) > 0)) last = m.date;
    return last != null && daysBetween(last, cp.date) < PAUSE_DAYS;
  });
};

/** Los ajustes de saldo de un ciclo, en una moneda: cuánto movieron en conjunto lo
 *  que se dispone menos lo que se debe. No son gasto ni ingreso. Pasar dinero entre
 *  cuentas propias sin registrarlo deja dos ajustes que se compensan. */
export const balanceAdjustments = memoByDoc((doc: ProfileDocument, monthKey: string, currency: string): { count: number; netMinor: Minor } => {
  const { startDate, endDate } = financialMonthRange(monthKey, doc.preferences.startDayOfMonth ?? 1);
  let count = 0, netMinor = 0;
  const add = (points: readonly { id: string; adjust?: true }[] | undefined, view: { id: string; date: string; gapMinor: Minor }, sign: 1 | -1) => {
    if (view.gapMinor === 0 || compareISO(view.date, startDate) < 0 || compareISO(view.date, endDate) > 0 || !points?.some((cp) => cp.id === view.id && cp.adjust)) return;
    count += 1;
    netMinor += sign * view.gapMinor;
  };
  for (const account of doc.accounts) if (isLive(account) && account.currency === currency) for (const view of accountCheckpointViews(doc, account.id)) add(account.checkpoints, view, 1);
  for (const card of doc.creditCards) if (isLive(card)) for (const view of cardCheckpointViews(doc, card.id)) if (view.currency === currency) add(card.checkpoints, view, -1);
  return { count, netMinor };
});

/** Cuántos días ANTES de su fecha puede llegar lo que confirma una fecha
 *  mensual o anual. El sueldo del 30 que cae el 28 —o el viernes 27 porque el
 *  30 es domingo— es el caso de todos los meses, y con el ciclo empezando el 30
 *  cae incluso en el ciclo anterior. */
const EARLY_CONFIRMATION_DAYS = 10;

/* Qué fechas de una regla ya están CONFIRMADAS.
 *
 * Una sola vara para dos pantallas que la necesitan: los avisos («atrasado»,
 * «vence hoy») y la proyección de caja. La proyección no la tenía, y sumaba el
 * sueldo en su fecha aunque ya hubiera entrado dos días antes —medido: con
 * S/ 2,900 cobrados el 28 y la regla del 30, cerraba en S/ 6,300 cuando lo real
 * era S/ 3,400— y restaba el recibo que ya se había pagado.
 *
 * Pruebas, en orden de confianza, todas dentro de la ventana de la fecha (su
 * ciclo, ampliado hacia atrás para lo que llega antes; en una regla semanal,
 * sólo los días de gracia alrededor):
 *  1. Un movimiento ATADO a la regla (`recurringRuleId`), sea cual sea su monto.
 *  2. El mismo concepto y el mismo monto: misma categoría si es gasto, misma
 *     fuente si es ingreso. Es lo que pasa cuando se anota a mano.
 *  3. El mismo monto cerca de la fecha, si nada dice que es otro gasto; o un
 *     sueldo de la misma fuente con otro monto.
 * Y una marca que no es prueba de pago sino decisión: la fecha omitida a mano
 * (`skippedDates`).
 *
 * Cada movimiento confirma UNA sola fecha. Con el ciclo empezando cerca del día
 * de pago, las ventanas de dos meses seguidos se tocan, y sin esa regla el mismo
 * sueldo daba por cobrados dos meses.
 *
 * Y confirma UN solo fijo. Dos suscripciones del mismo monto y la misma
 * categoría se daban las dos por pagadas con un solo cargo: lo que ya está
 * atado a otro fijo no sirve de prueba para éste, y lo que está suelto se
 * reparte entre los fijos que lo podrían reclamar, primero el que mejor calza
 * y luego el de fecha más cercana. */
export type RecurrenceMatch = { movementId: string; /** 3 atado, 2 mismo concepto y monto, 1 sólo monto y fecha. */ rank: number } | { skipped: true };
const matchDates = (
  doc: ProfileDocument,
  rule: RecurringRule,
  dates: readonly string[],
  graceDays = 3
): Map<string, RecurrenceMatch> => {
  const isSkipped = skippedBy(rule);
  /* Sólo los movimientos cerca de las fechas que se preguntan: una ventana nunca
     pasa de un ciclo más diez días. Recorrer TODO el libro por cada regla —y cada
     pantalla pregunta por todas— costaba ~18 ms por llamada con 5 000 movimientos. */
  const sorted = [...dates].sort(compareISO);
  const from = sorted.length ? addDays(sorted[0]!, -45) : "";
  const to = sorted.length ? addDays(sorted.at(-1)!, 45) : "";
  const siblings = (doc.recurringRules ?? []).filter((other) => isLive(other) && other.type === rule.type && other.id !== rule.id);
  const siblingIds = new Set(siblings.map((other) => other.id));
  const cercanos = entreFechas<ExpenseMovement | IncomeMovement>(rule.type === "income" ? liveIncomes(doc) : liveExpenses(doc), from, to);
  const candidates = cercanos
    .filter((m) => m.recurringRuleId == null || !siblingIds.has(m.recurringRuleId));
  const claimed = new Set<string>();
  const out = new Map<string, RecurrenceMatch>();
  const rankFor = confirmationRank(doc, rule, graceDays);
  const distance = (m: Movement, dueOn: string) => Math.abs(daysBetween(dueOn, m.date));
  /* Un pago ATADO a este fijo que llegó fuera de la ventana de su fecha (el
     alquiler de marzo pagado el 26 de abril, con el de abril ya pagado) no
     probaba nada: la fecha volvía como atrasada. Si no le toca a ninguna otra
     fecha, salda la más antigua que falte antes de él. */
  const settleLate = (taken: ReadonlySet<string> = new Set()) => {
    if (sorted.every((dueOn) => out.has(dueOn))) return out;
    // Un gasto se resta hasta pagarlo (`duesFloor`): su pago lo salda, llegue cuando llegue.
    const until = rule.type === "expense" ? "9999-12-31" : addDays(sorted.at(-1)!, DUES_LOOKBACK_DAYS);
    const late = entreFechas<ExpenseMovement | IncomeMovement>(rule.type === "income" ? liveIncomes(doc) : liveExpenses(doc), from, until)
      .filter((m) => m.recurringRuleId === rule.id && !claimed.has(m.id))
      .sort((a, b) => compareISO(a.date, b.date));
    if (late.length === 0 || isUndatedRule(rule)) return out;
    const asked = new Set(sorted);
    const others = new Set(recurringOccurrenceDates(rule, addDays(late.at(-1)!.date, 45)).filter((date) => !asked.has(date) && !taken.has(date) && !isSkipped(date)));
    for (const m of late) {
      const own = [...others].find((dueOn) => rankFor(m, dueOn) > 0);
      if (own) { others.delete(own); continue; }
      const missed = sorted.find((dueOn) => !out.has(dueOn) && compareISO(dueOn, m.date) < 0);
      if (missed) { claimed.add(m.id); out.set(missed, { movementId: m.id, rank: 3 }); }
    }
    return out;
  };

  /* Omitir una fecha y después registrar su pago es haberla pagado. Sólo cuenta
     un pago ATADO a este fijo que no sirva para ninguna fecha sin omitir: el
     sueldo que llega antes es del ciclo que viene, no del omitido. */
  const paidAfterSkipping = (found: Map<string, RecurrenceMatch>) => {
    if (isUndatedRule(rule) || !sorted.some(isSkipped)) return found;
    const near = recurringOccurrenceDates(rule, addDays(to, 45)).filter((date) => compareISO(date, addDays(from, -45)) >= 0);
    for (const m of candidates) {
      if (m.recurringRuleId !== rule.id || claimed.has(m.id)) continue;
      const own = near.filter((dueOn) => rankFor(m, dueOn) === 3);
      if (own.length === 0 || own.some((dueOn) => !isSkipped(dueOn))) continue;
      const dueOn = own.reduce((best, date) => (distance(m, date) < distance(m, best) ? date : best));
      const match = found.get(dueOn);
      if (match && "skipped" in match) found.set(dueOn, { movementId: m.id, rank: 3 });
    }
    return found;
  };

  /* Los fijos que compiten por un mismo movimiento suelto. Casi nunca hay: sólo
     entonces se reparte en conjunto, con las fechas de todos. */
  const loose = candidates.filter((m) => m.recurringRuleId !== rule.id && sorted.some((dueOn) => rankFor(m, dueOn) > 0));
  const rivals = loose.length === 0 ? [] : siblings.map((other) => {
    const rank = confirmationRank(doc, other, graceDays);
    const omitted = skippedBy(other);
    const own = isUndatedRule(other) ? [] : recurringOccurrenceDates(other, to).filter((date) => compareISO(date, from) >= 0 && !omitted(date));
    return { id: other.id, rank, dates: own };
  }).filter((other) => loose.some((m) => other.dates.some((dueOn) => other.rank(m, dueOn) > 0)));

  for (const dueOn of sorted) if (isSkipped(dueOn)) out.set(dueOn, { skipped: true });
  /* Con rivales, las otras fechas de esta misma regla también cuentan: si no, el
     pago de otro mes quedaba libre y lo reclamaba quien no debía. */
  const mine = [...new Set([...sorted, ...(rivals.length === 0 || isUndatedRule(rule) ? [] : recurringOccurrenceDates(rule, to).filter((date) => compareISO(date, from) >= 0))])]
    .filter((dueOn) => !isSkipped(dueOn));
  const pool = rivals.length === 0 ? candidates : cercanos;
  const pairs = [{ id: rule.id, rank: rankFor, dates: mine }, ...rivals].flatMap((who) => who.dates.flatMap((dueOn) => pool.flatMap((m) => {
    if (m.recurringRuleId != null && m.recurringRuleId !== who.id && (siblingIds.has(m.recurringRuleId) || m.recurringRuleId === rule.id)) return [];
    const rank = who.rank(m, dueOn);
    return rank > 0 ? [{ slot: `${who.id}|${dueOn}`, who: who.id, dueOn, movementId: m.id, rank, distance: distance(m, dueOn) }] : [];
  })));
  pairs.sort((a, b) => b.rank - a.rank || a.distance - b.distance || compareISO(a.dueOn, b.dueOn) || a.who.localeCompare(b.who) || a.movementId.localeCompare(b.movementId));
  type Pair = (typeof pairs)[number];
  const settled = new Map<string, Pair>();
  const holder = new Map<string, Pair>();
  const give = (pair: Pair) => { settled.set(pair.slot, pair); holder.set(pair.movementId, pair); };
  for (const pair of pairs) if (!holder.has(pair.movementId) && !settled.has(pair.slot)) give(pair);
  /* Repartir por cercanía puede gastar en una fecha flexible (el mes entero) el
     único pago que servía para otra (la semana): con un pago por fecha, una
     volvía como atrasada. La que quedó sin pago pide el suyo a quien pueda
     tomar otro, y así ninguna fecha pagada se pierde. */
  const bySlot = new Map<string, Pair[]>();
  for (const pair of pairs) { const own = bySlot.get(pair.slot); if (own) own.push(pair); else bySlot.set(pair.slot, [pair]); }
  const reseat = (slot: string, tried: Set<string>): boolean => {
    for (const pair of bySlot.get(slot) ?? []) {
      if (tried.has(pair.movementId)) continue;
      tried.add(pair.movementId);
      const current = holder.get(pair.movementId);
      if (!current || reseat(current.slot, tried)) { give(pair); return true; }
    }
    return false;
  };
  for (const slot of bySlot.keys()) if (!settled.has(slot)) reseat(slot, new Set());

  /* Lo atado que llegó tarde salda lo vencido antes que lo que aún no vence. */
  for (const slot of [...bySlot.keys()].filter((key) => !settled.has(key)).sort()) {
    const late = bySlot.get(slot)!.find((pair) => {
      const current = holder.get(pair.movementId);
      const paidOn = pool.find((m) => m.id === pair.movementId)!;
      return paidOn.recurringRuleId === pair.who && current?.who === pair.who && compareISO(pair.dueOn, paidOn.date) < 0 && compareISO(current.dueOn, paidOn.date) > 0;
    });
    if (late) { settled.delete(holder.get(late.movementId)!.slot); give(late); }
  }

  for (const id of holder.keys()) claimed.add(id);
  for (const dueOn of sorted) { const pair = settled.get(`${rule.id}|${dueOn}`); if (pair) out.set(dueOn, { movementId: pair.movementId, rank: pair.rank }); }
  return paidAfterSkipping(settleLate(new Set(mine.filter((dueOn) => settled.has(`${rule.id}|${dueOn}`)))));
};

/* El mismo libro, la misma regla y las mismas fechas dan lo mismo, y cada pantalla lo
   vuelve a preguntar. La llave es el libro entero: el nombre de una categoría y el día
   en que empieza el ciclo también deciden. */
const emparejados = new WeakMap<ProfileDocument, WeakMap<RecurringRule, Map<string, Map<string, RecurrenceMatch>>>>();
export const recurrenceMatches = (doc: ProfileDocument, rule: RecurringRule, dates: readonly string[], graceDays = 3): Map<string, RecurrenceMatch> => {
  let porRegla = emparejados.get(doc);
  if (!porRegla) { porRegla = new WeakMap(); emparejados.set(doc, porRegla); }
  let porFechas = porRegla.get(rule);
  if (!porFechas) { porFechas = new Map(); porRegla.set(rule, porFechas); }
  const clave = `${graceDays}|${dates.join()}`;
  let hecho = porFechas.get(clave);
  if (!hecho) { hecho = emparejar(doc, rule, dates, graceDays); porFechas.set(clave, hecho); }
  return new Map(hecho);
};
const emparejar = (doc: ProfileDocument, rule: RecurringRule, dates: readonly string[], graceDays: number): Map<string, RecurrenceMatch> => {
  const parts = partialPayments(doc, rule);
  if (parts.size === 0) return matchDates(doc, rule, dates, graceDays);
  /* Lo pagado en partes ya tiene fecha: no sirve de prueba para otra. */
  const taken = new Set([...parts.values()].flatMap((part) => part.movementIds));
  const out = matchDates({ ...doc, movements: doc.movements.filter((m) => !taken.has(m.id)) }, rule, dates.filter((date) => !parts.has(date)), graceDays);
  const omitted = skippedBy(rule);
  for (const date of dates) {
    const part = parts.get(date);
    if (!part) continue;
    /* Omitir lo que falta después de pagar una parte es darla por completa. */
    if (part.movementIds.length > 0 && (part.leftMinor === 0 || omitted(date))) out.set(date, { movementId: part.movementIds[0], rank: 3 });
    else if (omitted(date)) out.set(date, { skipped: true });
  }
  return out;
};

/** Lo pagado y lo que falta de cada fecha que se está pagando en partes. */
export interface PartialPayment { paidMinor: Minor; leftMinor: Minor; movementIds: string[] }
export const partialPayments = (doc: ProfileDocument, rule: RecurringRule): Map<string, PartialPayment> => {
  const out = new Map<string, PartialPayment>();
  if (!rule.partialDates?.length || isUndatedRule(rule)) return out;
  for (const date of rule.partialDates) out.set(date, { paidMinor: 0, leftMinor: rule.amountMinor, movementIds: [] });
  const linked = liveMovements(doc).filter((m): m is ExpenseMovement | IncomeMovement => m.kind === rule.type && m.recurringRuleId === rule.id);
  for (const m of linked) {
    const nearest = recurringOccurrenceDates(rule, addDays(m.date, 45))
      .reduce<string | undefined>((best, date) => (best == null || Math.abs(daysBetween(date, m.date)) < Math.abs(daysBetween(best, m.date)) ? date : best), undefined);
    const part = nearest == null ? undefined : out.get(nearest);
    if (!part) continue;
    part.paidMinor += m.amountMinor;
    part.leftMinor = Math.max(0, rule.amountMinor - part.paidMinor);
    part.movementIds.push(m.id);
  }
  return out;
};

/** Lo que pide una fecha: el monto del fijo, o lo que falta si va en partes. */
export const dueAmountOf = (doc: ProfileDocument, rule: RecurringRule) => {
  const parts = partialPayments(doc, rule);
  return (date: string): Minor => parts.get(date)?.leftMinor ?? rule.amountMinor;
};

export const confirmedRecurrenceDates = (
  doc: ProfileDocument,
  rule: RecurringRule,
  dates: readonly string[],
  graceDays = 3
): Set<string> => new Set(recurrenceMatches(doc, rule, dates, graceDays).keys());

/** Lo mismo para las fechas de UN ciclo, emparejadas junto con sus vecinas. Por
 *  separado, el alquiler del 5 pagado tarde el 19 daba por pagado también el del
 *  mes siguiente si el ciclo empezaba el 15, y ese pago no se anunciaba. */
export const matchesInRange = (doc: ProfileDocument, rule: RecurringRule, dates: readonly string[]): Map<string, RecurrenceMatch> => {
  if (dates.length === 0 || isUndatedRule(rule)) return recurrenceMatches(doc, rule, dates);
  const [from, to] = [addDays(dates[0]!, -31), addDays(dates.at(-1)!, 31)];
  const around = recurringOccurrenceDates(rule, to).filter((date) => compareISO(date, from) >= 0);
  const matches = recurrenceMatches(doc, rule, [...new Set([...dates, ...around])]);
  return new Map([...matches].filter(([date]) => dates.includes(date)));
};

/** Las fechas que alguien omitió a mano. Una regla mensual o anual tiene una sola
 *  fecha por mes: una omisión guardada con otra fecha del mismo mes (la que daba
 *  el calendario viejo, que corría el día 31 al 30, o la de antes de cambiar el
 *  día de pago) sigue siendo la omisión de ese mes. */
export const skippedBy = (rule: Pick<RecurringRule, "cadence" | "skippedDates">) => {
  const skipped = new Set(rule.skippedDates ?? []);
  const months = new Set(rule.cadence === "weekly" ? [] : [...skipped].map((date) => date.slice(0, 7)));
  return (dueOn: string): boolean => skipped.has(dueOn) || months.has(dueOn.slice(0, 7));
};

const PALABRAS_COMUNES = new Set(["del", "los", "las", "por", "para", "con", "pago", "recibo", "cuota"]);
/** Las palabras de un nombre que sirven para reconocerlo. */
const palabrasPropias = (texto: string | undefined): string[] =>
  normalizeForMatch(texto ?? "").split(/[^\p{L}\p{N}]+/u).filter((palabra) => palabra.length > 2 && !PALABRAS_COMUNES.has(palabra));

/** Qué tan bien prueba un movimiento la fecha de una regla: 3 atado a ella,
 *  2 mismo concepto y monto, 1 mismo monto cerca de la fecha o un sueldo de la
 *  misma fuente con otro monto, 0 nada. */
const confirmationRank = (doc: ProfileDocument, rule: RecurringRule, graceDays: number) => {
  const startDay = doc.preferences.startDayOfMonth ?? 1;
  /* Un fijo que «varía» (la luz, el agua) casi nunca llega por el monto
     previsto: exigir el exacto lo dejaba atrasado para siempre y la
     proyección lo restaba otra vez. Se acepta ±20 %, la misma vara que el
     plan de la casa usa para reconocer un recibo (D12). */
  const montoParecido = (minor: Minor): boolean => rule.amountVaries
    ? rule.amountMinor > 0 && Math.abs(minor - rule.amountMinor) <= rule.amountMinor * 0.2
    : minor === rule.amountMinor;
  /* Un sueldo de la MISMA fuente casi nunca llega exacto (descuentos, una
     hora extra): con la fuente igual se acepta ±20 %, como un fijo que varía.
     Un bono de la misma fuente, muy distinto, no pasa (Gonzalo, 2026-12-12:
     «¿qué pasa si un día me pagan antes?»). */
  const ingresoParecido = (minor: Minor): boolean => rule.amountMinor > 0 && Math.abs(minor - rule.amountMinor) <= rule.amountMinor * 0.2;
  /* Una gratificación, una CTS o un bono no prueban el sueldo, salvo que estén
     atados a él. Un ingreso fijo anual sí puede ser justamente esa gratificación. */
  const extraordinario = (m: ExpenseMovement | IncomeMovement): boolean => m.kind === "income" && rule.cadence !== "yearly" && m.extraordinary === true;
  const sameConcept = (m: ExpenseMovement | IncomeMovement): boolean => m.kind === "expense"
    ? montoParecido(m.amountMinor) && Boolean(rule.categoryId) && m.categoryId === rule.categoryId
    : !extraordinario(m) && (montoParecido(m.amountMinor) || ingresoParecido(m.amountMinor)) && Boolean(rule.sourceId) && m.sourceId === rule.sourceId;
  /* Lo registrado como «Sueldo» de la misma fuente es ese sueldo aunque llegue
     con otro monto: si no, se sumaba y además se seguía esperando el previsto.
     Con la mitad o menos puede ser una parte, y se espera el resto. */
  const sueldoConOtroMonto = (m: ExpenseMovement | IncomeMovement, dueOn: string): boolean => m.kind === "income"
    && m.incomeKind === "sueldo" && !extraordinario(m) && Boolean(rule.sourceId) && m.sourceId === rule.sourceId
    && m.amountMinor * 2 > rule.amountMinor && compareISO(m.date, addDays(dueOn, -EARLY_CONFIRMATION_DAYS)) >= 0;
  /* Un monto igual no basta si el gasto es claramente otro: un taxi de S/ 80 daba
     por pagado el recibo de luz de S/ 80. Manda la categoría; si falta en uno de
     los dos, el nombre. Sin ninguna seña en contra, el monto sigue valiendo. */
  const nombreDelFijo = new Set(palabrasPropias(rule.label));
  const esOtroGasto = (m: ExpenseMovement | IncomeMovement): boolean => {
    if (m.kind !== "expense") return false;
    const nombre = palabrasPropias(m.note);
    if (nombre.some((palabra) => nombreDelFijo.has(palabra))) return false;
    return rule.categoryId && m.categoryId ? m.categoryId !== rule.categoryId : nombre.length > 0;
  };
  const windows = new Map<string, { near: { startDate: string; endDate: string }; window: { startDate: string; endDate: string } }>();
  const windowsOf = (dueOn: string) => {
    const known = windows.get(dueOn);
    if (known) return known;
    const near = { startDate: addDays(dueOn, -graceDays), endDate: addDays(dueOn, graceDays) };
    let window = near;
    if (rule.cadence !== "weekly") {
      const cycle = financialMonthRange(financialMonthKeyOf(dueOn, startDay), startDay);
      const early = addDays(dueOn, -EARLY_CONFIRMATION_DAYS);
      window = {
        startDate: compareISO(early, cycle.startDate) < 0 ? early : cycle.startDate,
        endDate: compareISO(near.endDate, cycle.endDate) > 0 ? near.endDate : cycle.endDate
      };
    }
    const made = { near, window };
    windows.set(dueOn, made);
    return made;
  };
  /* Casi ningún gasto tiene el monto del fijo ni está atado a él: se descarta por el
     monto antes de mirar fechas. Con 5 000 movimientos y varios fijos, comparar las
     fechas de todos detenía la app al guardar. */
  const sinSenas = (m: ExpenseMovement | IncomeMovement): boolean => m.kind === "expense"
    && m.recurringRuleId !== rule.id && m.amountMinor !== rule.amountMinor && !montoParecido(m.amountMinor);
  return (m: ExpenseMovement | IncomeMovement, dueOn: string): number => {
    if (sinSenas(m)) return 0;
    const { near, window } = windowsOf(dueOn);
    if (isWithinRange(m.date, window) && m.recurringRuleId === rule.id) return 3;
    if (isWithinRange(m.date, window) && sameConcept(m)) return 2;
    if (isWithinRange(m.date, window) && sueldoConOtroMonto(m, dueOn)) return 1;
    if (isWithinRange(m.date, near) && m.amountMinor === rule.amountMinor && !extraordinario(m) && !esOtroGasto(m)) return 1;
    /* Atado y pagado hasta quince días tarde: le toca a la fecha que venció, no
       a la que viene, si esa fecha no tiene mejor prueba. El del 5 pagado el
       19, con el ciclo desde el 15, contaba como el del mes siguiente. */
    if (rule.cadence !== "weekly" && m.recurringRuleId === rule.id && compareISO(m.date, dueOn) > 0 && compareISO(m.date, addDays(dueOn, 15)) <= 0) return 1;
    return 0;
  };
};

// Still-owed totals per currency. Informational: a receivable is NOT added to net
// worth — the money is out of the account and repayment is not guaranteed.
export const pendingReceivablesByCurrency = (doc: ProfileDocument): CurrencyTotals => {
  const totals: CurrencyTotals = {};
  for (const item of receivables(doc)) {
    if (item.pendingMinor > 0) addToTotals(totals, item.currency, item.pendingMinor);
  }
  return totals;
};

// ---- cost of credit ------------------------------------------------------------

// Effective monthly rate from a contractual TEA: (1 + TEA)^(1/12) − 1. Peruvian cards
// quote TEA, so compounding the annual figure — not dividing it by 12 — is the honest
// conversion.
export const monthlyRateFromAnnual = (annualRatePercent: number): number =>
  (1 + annualRatePercent / 100) ** (1 / 12) - 1;

export interface CreditPayoff {
  months: number;
  totalInterestMinor: Minor;
  totalPaidMinor: Minor;
  /** False when the minimum payment never covers the monthly interest: the balance grows. */
  amortizes: boolean;
}

export interface CreditCostReading {
  cardId: string;
  currency: string;
  annualRatePercent?: number;
  monthlyRatePercent?: number;
  /** Balance that would carry interest if the statement is not paid in full: total debt
   *  minus the installments already agreed (those carry their own pactado interest). */
  revolvingMinor: Minor;
  monthlyInterestMinor?: Minor;
  minimumPaymentMinor?: Minor;
  /** De dónde sale ese mínimo: sólo el del banco es un dato, lo demás se estima. */
  minimumSource?: MinimumSource;
  payoff?: CreditPayoff;
}

const PAYOFF_MONTH_CAP = 600; // 50 years — a runaway guard, not a real horizon

// Simulate clearing `balance` paying ONLY the minimum each month. Deliberately narrow:
// it assumes no new purchases, no fees/insurance/ITF, and a minimum quoted as a flat
// percent of the balance. Those exclusions are stated in the UI, not hidden here.
export const simulatePayoff = (balanceMinor: Minor, monthlyRate: number, minimumPercent: number): CreditPayoff => {
  if (balanceMinor <= 0) return { months: 0, totalInterestMinor: 0, totalPaidMinor: 0, amortizes: true };

  // Whether the minimum outruns the interest is STRUCTURAL, not a matter of how long
  // you wait: both the payment and the interest scale with the balance, so the ratio
  // is the same every month. Deciding it here keeps rounding noise from masquerading
  // as a debt that never clears.
  if ((1 + monthlyRate) * (minimumPercent / 100) <= monthlyRate) {
    return { months: PAYOFF_MONTH_CAP, totalInterestMinor: 0, totalPaidMinor: 0, amortizes: false };
  }

  let balance = balanceMinor;
  let totalInterest = 0;
  let totalPaid = 0;
  for (let month = 1; month <= PAYOFF_MONTH_CAP; month++) {
    const interest = Math.round(balance * monthlyRate);
    const owed = balance + interest;
    const nominalPayment = Math.round(owed * (minimumPercent / 100));
    // Settle the remainder once the rounded minimum stops reducing the balance —
    // otherwise integer rounding leaves a few céntimos circling forever.
    const payment = nominalPayment >= owed || nominalPayment <= interest ? owed : nominalPayment;
    totalInterest += interest;
    totalPaid += payment;
    balance = owed - payment;
    if (balance <= 0) return { months: month, totalInterestMinor: totalInterest, totalPaidMinor: totalPaid, amortizes: true };
  }
  return { months: PAYOFF_MONTH_CAP, totalInterestMinor: totalInterest, totalPaidMinor: totalPaid, amortizes: false };
};

/* What a single card payment costs next month (plan 2027, fase 6). A Peruvian card
 * charges no interest when the closed statement is paid in full; whatever part of it
 * stays unpaid revolves at the card's monthly rate. Approximate on purpose: it ignores
 * daily accrual, fees and insurance, and the UI says «aproximado». */
export interface PaymentCost {
  /** Part of the closed statement that stays unpaid. */
  unpaidMinor: Minor;
  /** Interest that unpaid part would accrue in one month; undefined without a TEA. */
  interestMinor?: Minor;
}
export const paymentCost = (statementMinor: Minor, payMinor: Minor, annualRatePercent?: number): PaymentCost => {
  const unpaidMinor = Math.max(0, statementMinor - Math.max(0, payMinor));
  if (annualRatePercent == null || annualRatePercent <= 0) return { unpaidMinor };
  return { unpaidMinor, interestMinor: Math.round(unpaidMinor * monthlyRateFromAnnual(annualRatePercent)) };
};

// What carrying this card costs, per currency lane. Every field that depends on a rate
// the user has not entered stays undefined — the reading degrades to "no consta",
// never to a guessed rate.
export const creditCostReading = (
  doc: ProfileDocument,
  cardId: string,
  currency?: string,
  today = todayISO()
): CreditCostReading | null => {
  const card = cardById(doc, cardId);
  if (!card) return null;
  const lane = currency ?? card.currency;
  const revolvingMinor = Math.max(0, cardDebt(doc, cardId, undefined, lane) - futureInstallmentBalance(doc, cardId, today, lane));
  const reading: CreditCostReading = { cardId, currency: lane, revolvingMinor };
  /* El del estado cerrado; si no hay ninguno por pagar, el que saldría de lo
     que se debe hoy. */
  const due = statementMinimum(doc, cardId, today, lane);
  if (revolvingMinor > 0 && !card.minimumPaymentPercent) {
    reading.minimumPaymentMinor = due?.minimumMinor ?? minimumCapital(revolvingMinor, lane, card.minimumPaymentDivisor);
    reading.minimumSource = due?.source ?? "estimado";
  }

  if (card.annualRatePercent != null && card.annualRatePercent > 0) {
    const monthlyRate = monthlyRateFromAnnual(card.annualRatePercent);
    reading.annualRatePercent = card.annualRatePercent;
    reading.monthlyRatePercent = monthlyRate * 100;
    reading.monthlyInterestMinor = Math.round(revolvingMinor * monthlyRate);
    if (card.minimumPaymentPercent != null && card.minimumPaymentPercent > 0) {
      reading.minimumPaymentMinor = Math.round(revolvingMinor * (card.minimumPaymentPercent / 100));
      reading.minimumSource = "porcentaje";
      reading.payoff = simulatePayoff(revolvingMinor, monthlyRate, card.minimumPaymentPercent);
    } else if (revolvingMinor > 0) {
      /* Las cuotas del estado cerrado y las del próximo se pagan enteras en su
         mes: no se estiran con el mínimo, así que no entran en la ruta. */
      const close = cardLastClose(card, today);
      const quotas = Math.min(currentStatementBalance(doc, cardId, today, lane), quotasBilledBy(doc, card, lane, close, today))
        + Math.min(nextStatementAccruing(doc, cardId, today, lane), quotasBilledBy(doc, card, lane, cardCloseOf(card, addDays(close, 1)), today));
      const route = simulateMinimumRoute(Math.max(0, revolvingMinor - quotas), monthlyRate, lane, card.minimumPaymentDivisor);
      reading.payoff = { ...route, months: Math.max(route.months, quotas > 0 ? 1 : 0), totalPaidMinor: route.totalPaidMinor + Math.min(quotas, revolvingMinor) };
    }
  }
  return reading;
};

// ---- savings -------------------------------------------------------------------

// Reserved/held toward a goal. earmark: sum of allocations (moves no money). backed:
// net of transfers into/out of the goal (real money that has left the account).
export const goalReserved = (doc: ProfileDocument, goalId: string, asOf?: string): Minor => {
  const goal = goalById(doc, goalId);
  if (!goal) return 0;
  if (goal.funding === "earmark") {
    return doc.savingsAllocations
      .filter((a) => isLive(a) && a.goalId === goalId && (!asOf || compareISO(a.date, asOf) <= 0))
      .reduce((s, a) => s + a.amountMinor, 0);
  }
  let held = 0;
  for (const m of liveMovements(doc)) {
    if (asOf && compareISO(m.date, asOf) > 0) continue;
    if (m.kind !== "transfer") continue;
    if (legIs(m.to, "savings", goalId, doc)) held += m.amountToMinor ?? m.amountMinor;
    if (legIs(m.from, "savings", goalId, doc)) held -= m.amountMinor;
  }
  return held;
};

export interface GoalProgress {
  reservedMinor: Minor;
  targetMinor: Minor;
  percent: number;
  currency: string;
}
export const goalProgress = (doc: ProfileDocument, goalId: string): GoalProgress | null => {
  const goal = goalById(doc, goalId);
  if (!goal) return null;
  const reserved = goalReserved(doc, goalId);
  const target = goal.targetMode === "monthsOfExpenses" && goal.monthsOfExpenses
    ? (goal.monthsOfExpenses * (averageMonthlyExpense(doc)[goal.currency] ?? 0))
    : goal.targetAmountMinor;
  /* 100 % es llegar: con S/ 996 de S/ 1,000 el redondeo daba la meta por completa. */
  const exact = target > 0 ? Math.round((reserved / target) * 100) : 0;
  const percent = reserved < target ? Math.min(99, exact) : exact;
  return { reservedMinor: reserved, targetMinor: target, percent, currency: goal.currency };
};

/** El día en que un ahorro se usó completo. Con saldo otra vez, por un aporte o
 *  porque se borró el retiro, vuelve a estar en curso. */
export const goalUsedOn = (doc: ProfileDocument, goal: SavingsGoal): string | undefined =>
  goal.usedAt != null && goalReserved(doc, goal.id) === 0 ? goal.usedAt : undefined;

// ---- income / expense analytics ------------------------------------------------

export const movementsForMonth = (doc: ProfileDocument, monthKey: string): Movement[] => {
  const period = financialMonthRange(monthKey, doc.preferences.startDayOfMonth ?? 1);
  return liveMovements(doc).filter((movement) => isWithinRange(movement.date, period));
};

export interface MonthTotals {
  incomeMinor: CurrencyTotals;
  expenseAccrualMinor: CurrencyTotals; // devengado: debit + credit purchases
  cashOutMinor: CurrencyTotals; // caja: debit + card payments + savings contributions
  fixedMinor: CurrencyTotals;
  flexibleMinor: CurrencyTotals;
}

// The two honest numbers. Transfers never touch income/expense; card payments and
// savings contributions surface only in cashOut (money leaving your accounts).
export const totals = (doc: ProfileDocument, monthKey: string): MonthTotals => {
  const t: MonthTotals = { incomeMinor: {}, expenseAccrualMinor: {}, cashOutMinor: {}, fixedMinor: {}, flexibleMinor: {} };
  for (const m of movementsForMonth(doc, monthKey)) {
    const cur = movementCurrency(doc, m);
    if (!cur) continue;
    if (m.kind === "income") {
      addToTotals(t.incomeMinor, cur, m.amountMinor);
    } else if (m.kind === "expense") {
      const signed = m.amountMinor * expenseSign(m);
      if (isOwnSpend(m)) {
        addToTotals(t.expenseAccrualMinor, cur, signed);
        addToTotals(m.behavior === "fixed" ? t.fixedMinor : t.flexibleMinor, cur, signed);
      }
      // Cash out stays unconditional, and measurably so: `advanceFor` only ever lands on
      // a CREDIT expense, because an advance paid by debit is written as a transfer and
      // never reaches this branch. Guarding here would be dead code pretending to be a
      // rule — a mutation that adds the guard kills no test, which is how we know.
      if (m.paymentMethod === "debit") addToTotals(t.cashOutMinor, cur, signed);
    } else {
      // transfer: cash leaves your accounts whenever it lands anywhere that is NOT
      // another account of yours — paying a card, funding a goal, paying a loan, or
      // contributing to a shared profile's joint account. Enumerating the destinations
      // instead silently dropped loan payments, so this asks the only question that
      // matters: did the money stay in your accounts? "Yours" has to include the
      // profile: a leg pointing at another profile's account is money gone, even though
      // its kind is still "account".
      const staysWithYou = m.to.kind === "account" && (m.to.profileId == null || m.to.profileId === doc.profileId);
      if (m.from.kind === "account" && (m.from.profileId == null || m.from.profileId === doc.profileId) && !staysWithYou) {
        addToTotals(t.cashOutMinor, cur, m.amountMinor);
      }
    }
  }
  return t;
};

export interface CategorySlice {
  categoryId: string;
  amountMinor: Minor;
  currency: string;
}

// Expense composition by category (per currency), refunds netted, splits distributed.
export const byCategory = (doc: ProfileDocument, monthKey: string): CategorySlice[] => {
  const sums = new Map<string, { amount: Minor; currency: string }>();
  const add = (categoryId: string, amount: Minor, currency: string) => {
    const key = `${categoryId}|${currency}`;
    const cur = sums.get(key) ?? { amount: 0, currency };
    cur.amount += amount;
    sums.set(key, cur);
  };
  for (const m of movementsForMonth(doc, monthKey)) {
    if (m.kind !== "expense" || !isOwnSpend(m)) continue;
    const currency = movementCurrency(doc, m);
    if (!currency) continue;
    const sign = expenseSign(m);
    if (m.splits && m.splits.length) {
      for (const s of m.splits) add(s.categoryId, s.amountMinor * sign, currency);
    } else {
      add(m.categoryId, m.amountMinor * sign, currency);
    }
  }
  return [...sums.entries()]
    .map(([key, v]) => ({ categoryId: key.split("|")[0], amountMinor: v.amount, currency: v.currency }))
    .sort((a, b) => b.amountMinor - a.amountMinor);
};

/* Cuántos movimientos usan cada subcategoría, en TODO el libro.
 *
 * Deliberadamente SIN mes. La pantalla de categorías no elige periodo, así
 * que una cifra mensual citaría un rango que la propia pantalla no nombra —
 * el mismo defecto que se cerró en Crédito con «pago del próximo». Lo que sí
 * es cierto sin fecha es si la subcategoría se usa, y es justo el hecho que
 * gobierna lo que se puede hacer con ella: retirarla exige no tener
 * movimientos asociados, y hasta ahora sólo se descubría intentándolo.
 *
 * Se cuentan los repartos uno a uno: un gasto dividido entre dos
 * subcategorías usa las dos. Y se deja fuera lo adelantado por la casa, cuya
 * categoría vive en el libro compartido y no en éste. */
export const categoryUsageCounts = (doc: ProfileDocument): Map<string, number> => {
  const counts = new Map<string, number>();
  const add = (categoryId: string) => { if (categoryId) counts.set(categoryId, (counts.get(categoryId) ?? 0) + 1); };
  for (const m of liveMovements(doc)) {
    if (m.kind !== "expense" || !isOwnSpend(m)) continue;
    if (m.splits && m.splits.length) for (const s of m.splits) add(s.categoryId);
    else add(m.categoryId);
  }
  return counts;
};

/* Cuántos movimientos usan cada fuente de ingreso, en todo el libro.
 *
 * Espejo de `categoryUsageCounts`, y existe por la misma razón: la pantalla
 * de categorías de ingreso decía «Categoría de ingreso» en TODAS sus filas,
 * un texto constante en la única línea que cada fila tiene para decir algo.
 * El hermano de gastos se reparó primero y éste quedó atrás: dos pantallas
 * simétricas, un solo arreglo. */
export const incomeSourceUsageCounts = (doc: ProfileDocument): Map<string, number> => {
  const counts = new Map<string, number>();
  for (const m of liveMovements(doc)) {
    if (m.kind !== "income" || !m.sourceId) continue;
    counts.set(m.sourceId, (counts.get(m.sourceId) ?? 0) + 1);
  }
  return counts;
};

export interface GroupSlice {
  groupId: string;
  amountMinor: Minor;
  currency: string;
}
export const byGroup = (doc: ProfileDocument, monthKey: string): GroupSlice[] => {
  const catGroup = new Map(doc.categories.map((c) => [c.id, c.groupId ?? "ungrouped"]));
  const sums = new Map<string, { amount: Minor; currency: string }>();
  for (const slice of byCategory(doc, monthKey)) {
    const groupId = catGroup.get(slice.categoryId) ?? "ungrouped";
    const key = `${groupId}|${slice.currency}`;
    const cur = sums.get(key) ?? { amount: 0, currency: slice.currency };
    cur.amount += slice.amountMinor;
    sums.set(key, cur);
  }
  return [...sums.entries()]
    .map(([key, v]) => ({ groupId: key.split("|")[0], amountMinor: v.amount, currency: v.currency }))
    .sort((a, b) => b.amountMinor - a.amountMinor);
};

export interface MonthPoint {
  month: string; // YYYY-MM
  currency: string;
  incomeMinor: Minor;
  expenseMinor: Minor; // accrual
}

export interface ExpenseStructurePoint {
  month: string; // YYYY-MM
  fixedMinor: Minor;
  flexibleMinor: Minor;
  totalMinor: Minor;
}

export interface IncomeStructurePoint {
  month: string;
  habitualMinor: Minor;
  extraordinaryMinor: Minor;
  totalMinor: Minor;
}

export interface SpendingDeviationPoint {
  month: string;
  expenseMinor: Minor | null;
  averageMinor: Minor | null;
  deviationMinor: Minor | null;
}

export interface CategoryConcentrationPoint {
  categoryId: string;
  amountMinor: Minor;
  sharePercent: number;
  cumulativePercent: number;
}

export interface CommitmentBurdenPoint {
  month: string;
  fixedMinor: Minor | null;
  incomeMinor: Minor | null;
  burdenPercent: number | null;
}

export interface MonthlyMarginPoint {
  month: string;
  incomeMinor: Minor | null;
  expenseMinor: Minor | null;
  marginMinor: Minor | null;
  marginPercent: number | null;
}

export interface IncomeSourceConcentrationPoint {
  sourceId: string;
  amountMinor: Minor;
  sharePercent: number;
  cumulativePercent: number;
}

export interface IncomeTimingPoint {
  cycleDay: number;
  incomeMinor: Minor;
  cumulativePercent: number;
}

export interface SpendingPressureCell {
  weekIndex: number;
  weekdayIndex: number;
  amountMinor: Minor;
  movementCount: number;
  observedMonths: number;
}

export interface WeeklyCashFlowPoint {
  weekIndex: number;
  averageIncomeMinor: Minor;
  averageExpenseMinor: Minor;
  averageMarginMinor: Minor;
  observedMonths: number;
}

export interface SpendingDayConcentrationPoint {
  date: string;
  amountMinor: Minor;
  sharePercent: number;
  cumulativePercent: number;
}

export interface MonthlyCardFlowPoint {
  month: string;
  chargesMinor: Minor;
  paymentsMinor: Minor;
  /** Card debt only. `totalDebtMinor` is the figure to show when the question is
   *  "how much do I owe" — a loan holder's debt is not just their cards. */
  debtMinor: Minor;
  loanDebtMinor: Minor;
  /** Lo que se debe a las juntas cuyo pozo ya se recibió. */
  juntaDebtMinor: Minor;
  totalDebtMinor: Minor;
}

export interface MonthlyGoalFundingPoint {
  month: string;
  contributedMinor: Minor;
  releasedMinor: Minor;
  reservedMinor: Minor;
}

export interface GoalFundingPacePoint {
  goalId: string;
  recentAverageMinor: Minor;
  requiredMonthlyMinor: Minor;
  reservedMinor: Minor;
  targetMinor: Minor;
  remainingMinor: Minor;
  targetDate: string;
  overdue: boolean;
  sampleMonths: number;
}

export interface MonthlyCashLowPoint {
  month: string;
  openingMinor: Minor;
  minimumMinor: Minor;
  maximumMinor: Minor;
  closingMinor: Minor;
  maxDrawdownMinor: Minor;
  negativeDays: number;
  daysBelowOpening: number;
  minimumDate: string;
  /** `false` cuando el mes es ANTERIOR a que exista una cuenta líquida en esta
   *  moneda: no es un mes con saldo cero, es un mes sin saldo. */
  observed: boolean;
}

export interface MonthlyExpenseActivityPoint {
  month: string;
  /** `false` cuando el mes es ANTERIOR a la primera noticia que el libro tiene
   *  en esta moneda: no es un mes sin compras, es un mes sin libro. */
  observed: boolean;
  purchaseCount: number;
  activeDays: number;
  grossPurchaseMinor: Minor;
  refundMinor: Minor;
  netExpenseMinor: Minor;
  averagePurchaseMinor: Minor;
  medianPurchaseMinor: Minor;
  percentile90Minor: Minor;
  largestPurchaseMinor: Minor;
}

export interface DayPoint {
  date: string; // YYYY-MM-DD
  currency: string;
  incomeMinor: Minor;
  expenseMinor: Minor; // accrual, refunds netted
}

export interface CashTrajectoryPoint {
  date: string;
  liquidBalanceMinor: Minor;
  cumulativeExpenseMinor: Minor;
  dailyIncomeMinor: Minor;
  dailyExpenseMinor: Minor;
  dailyCashChangeMinor: Minor;
}

export interface CashTrajectory {
  startDate: string;
  endDate: string;
  openingBalanceMinor: Minor;
  points: CashTrajectoryPoint[];
}

// Daily analytical grain for a selected month. Transfers stay outside P&L and
// refunds reduce expense, matching `totals` and the monthly analytical series.
export const dailyTrend = (doc: ProfileDocument, monthKey: string): DayPoint[] => {
  const cells = new Map<string, { income: Minor; expense: Minor }>();
  for (const m of movementsForMonth(doc, monthKey)) {
    if (m.kind === "transfer") continue;
    const currency = movementCurrency(doc, m);
    if (!currency) continue;
    const key = `${m.date}|${currency}`;
    const cell = cells.get(key) ?? { income: 0, expense: 0 };
    if (m.kind === "income") cell.income += m.amountMinor;
    else cell.expense += m.amountMinor * expenseSign(m);
    cells.set(key, cell);
  }
  return [...cells.entries()]
    .map(([key, value]) => {
      const [date, currency] = key.split("|");
      return { date, currency, incomeMinor: value.income, expenseMinor: value.expense };
    })
    .sort((a, b) => compareISO(a.date, b.date));
};

// The day-by-day answer to "how much liquid money did I have while spending rose?".
// The balance is cash reality (accounts only); cumulative expense is accrual reality
// (debit + credit purchases, refunds netted). Their deliberate divergence explains
// card timing instead of pretending a card purchase instantly left the bank account.
export const cashTrajectory = (
  doc: ProfileDocument,
  monthKey: string,
  currency = "PEN",
  today = todayISO()
): CashTrajectory => {
  const period = financialMonthToDate(monthKey, doc.preferences.startDayOfMonth ?? 1, today);
  const dates = datesInRange(period.startDate, period.visibleEndDate);
  const daily = new Map(
    dailyTrend(doc, monthKey)
      .filter((point) => point.currency === currency)
      .map((point) => [point.date, point] as const)
  );
  const openingBalanceMinor = liquidBalancesByCurrency(doc, addDays(period.startDate, -1))[currency] ?? 0;
  let cumulativeExpenseMinor = 0;
  let previousBalanceMinor = openingBalanceMinor;

  return {
    startDate: period.startDate,
    endDate: period.visibleEndDate,
    openingBalanceMinor,
    points: dates.map((date) => {
      const day = daily.get(date);
      const liquidBalanceMinor = liquidBalancesByCurrency(doc, date)[currency] ?? 0;
      cumulativeExpenseMinor += day?.expenseMinor ?? 0;
      const point: CashTrajectoryPoint = {
        date,
        liquidBalanceMinor,
        cumulativeExpenseMinor,
        dailyIncomeMinor: day?.incomeMinor ?? 0,
        dailyExpenseMinor: day?.expenseMinor ?? 0,
        dailyCashChangeMinor: liquidBalanceMinor - previousBalanceMinor
      };
      previousBalanceMinor = liquidBalanceMinor;
      return point;
    })
  };
};

export const monthlyTrend = (doc: ProfileDocument, months = 6): MonthPoint[] => {
  const cells = new Map<string, { income: Minor; expense: Minor }>();
  for (const m of liveMovements(doc)) {
    if (m.kind === "transfer") continue;
    const cur = movementCurrency(doc, m);
    if (!cur) continue;
    const key = `${financialMonthKeyOf(m.date, doc.preferences.startDayOfMonth ?? 1)}|${cur}`;
    const cell = cells.get(key) ?? { income: 0, expense: 0 };
    if (m.kind === "income") cell.income += m.amountMinor;
    else cell.expense += m.amountMinor * expenseSign(m);
    cells.set(key, cell);
  }
  const rows = [...cells.entries()].map(([key, v]) => {
    const [month, currency] = key.split("|");
    return { month, currency, incomeMinor: v.income, expenseMinor: v.expense };
  });
  const lastMonths = [...new Set(rows.map((r) => r.month))].sort().slice(-months);
  return rows.filter((r) => lastMonths.includes(r.month)).sort((a, b) => compareISO(a.month, b.month));
};

// Fixed/flexible structure anchored to the selected financial month. Zero months
// stay visible so a sparse history does not compress time or exaggerate a change.
export const monthlyExpenseStructure = (
  doc: ProfileDocument,
  anchorMonth: string,
  months = 6,
  currency = "PEN"
): ExpenseStructurePoint[] => Array.from({ length: months }, (_, index) => {
  const month = monthKeyOf(addMonths(`${anchorMonth}-01`, index - months + 1));
  const monthTotals = totals(doc, month);
  const fixedMinor = monthTotals.fixedMinor[currency] ?? 0;
  const flexibleMinor = monthTotals.flexibleMinor[currency] ?? 0;
  return { month, fixedMinor, flexibleMinor, totalMinor: fixedMinor + flexibleMinor };
});

// Income is classified only from the user's explicit `extraordinary` mark. We do
// not infer that freelance, rent, salary, or any source is inherently stable.
export const monthlyIncomeStructure = (
  doc: ProfileDocument,
  anchorMonth: string,
  months = 12,
  currency = "PEN"
): IncomeStructurePoint[] => Array.from({ length: months }, (_, index) => {
  const month = monthKeyOf(addMonths(`${anchorMonth}-01`, index - months + 1));
  let habitualMinor = 0;
  let extraordinaryMinor = 0;
  for (const movement of movementsForMonth(doc, month)) {
    if (movement.kind !== "income" || movementCurrency(doc, movement) !== currency) continue;
    if (movement.extraordinary === true) extraordinaryMinor += movement.amountMinor;
    else habitualMinor += movement.amountMinor;
  }
  return { month, habitualMinor, extraordinaryMinor, totalMinor: habitualMinor + extraordinaryMinor };
});

/** ¿Esta pierna es parte de un gasto de la casa que alguien adelantó?
 *  En el libro personal: la salida con débito hacia la caja (`forHousehold`)
 *  o el consumo con tarjeta (`advanceFor`). En el de la casa: el gasto contra
 *  la caja con `paidBy` y `linkId`. El abono a la cuenta común no lo es. */
export const isHouseAdvanceLeg = (doc: ProfileDocument, m: Movement): boolean => {
  if (m.deletedAt != null || !m.linkId) return false;
  if (m.kind === "transfer") return Boolean(m.forHousehold);
  if (m.kind !== "expense") return false;
  if (m.advanceFor) return true;
  return Boolean(m.paidBy && m.accountId && doc.accounts.some((a) => a.id === m.accountId && a.liquidity === "caja"));
};

/** El día del último movimiento que tocó la cuenta, o su saldo inicial si
 *  nunca se movió. Con él, Cuentas dice «sin movimientos desde el 10 set.»
 *  (estudio, 2026-10-03: Efectivo marcó S/ 500 veintitrés días sin que nada
 *  lo dijera; era real, pero sólo él podía saberlo). Sólo la fecha. */
export const lastAccountActivity = (doc: ProfileDocument, accountId: string): string | undefined => {
  const account = doc.accounts.find((a) => a.id === accountId);
  if (!account) return undefined;
  let last: string | undefined;
  for (const m of doc.movements) {
    if (m.deletedAt != null) continue;
    const touches = m.kind === "transfer"
      ? (m.from.kind === "account" && m.from.id === accountId && !m.from.profileId) || (m.to.kind === "account" && m.to.id === accountId && !m.to.profileId)
      : m.kind === "income" ? m.accountId === accountId : m.paymentMethod !== "credit" && m.accountId === accountId;
    if (touches && (last == null || compareISO(m.date, last) > 0)) last = m.date;
  }
  return last ?? account.openingAsOf;
};

export interface RepeatedExpense { label: string; count: number; totalMinor: Minor; medianMinor: Minor; categoryId: string }

/* Lo que más se repite: los gastos variables por nombre en un rango (estudio,
 * 2026-10-03: 9 taxis fueron el 48 % de su gasto propio y los pasajes de S/ 1,
 * la mayoría de las filas). Mismo criterio que los atajos de «Simular un
 * gasto», que ahora lo usan: sin fijos, sin adelantos a la casa, sin
 * devoluciones y sin nota se llama como su categoría. Ordenado por veces y, a igual veces, por el
 * monto típico. Sólo mide. */
export const repeatedExpenses = (doc: ProfileDocument, fromDate: string, toDate: string, currency?: string): RepeatedExpense[] => {
  const byName = new Map<string, { label: string; amounts: Minor[]; categoryId: string; last: string }>();
  const nombres = new Map(doc.categories.map((c) => [c.id, c.name]));
  for (const m of doc.movements) {
    if (m.deletedAt != null || m.kind !== "expense" || m.refundOf || m.advanceFor || m.behavior === "fixed") continue;
    if (compareISO(m.date, fromDate) < 0 || compareISO(m.date, toDate) > 0) continue;
    const nombre = m.note?.trim() || nombres.get(m.categoryId)?.trim();
    if (!nombre) continue;
    if (currency && movementCurrency(doc, m) !== currency) continue;
    const key = nombre.toLocaleLowerCase("es-PE");
    const entry = byName.get(key) ?? { label: nombre, amounts: [], categoryId: m.categoryId, last: m.date };
    entry.amounts.push(m.amountMinor);
    if (compareISO(m.date, entry.last) >= 0) { entry.last = m.date; entry.categoryId = m.categoryId; }
    byName.set(key, entry);
  }
  const median = (values: Minor[]) => [...values].sort((a, b) => a - b)[Math.floor((values.length - 1) / 2)];
  return [...byName.values()]
    .map((entry) => ({ label: entry.label, count: entry.amounts.length, totalMinor: entry.amounts.reduce((a, b) => a + b, 0), medianMinor: median(entry.amounts), categoryId: entry.categoryId }))
    .sort((a, b) => b.count - a.count || b.medianMinor - a.medianMinor);
};

export interface WeeklyCategoryPoint { weekIndex: number; startDate: string; endDate: string; byCategory: Record<string, { count: number; totalMinor: Minor }> }

/** Por semana del rango (de 7 en 7 días desde su inicio; la última se queda con
 *  el resto), cuántos gastos y cuánto en cada una de `categoryIds`. */
export const weeklyCategorySpend = (doc: ProfileDocument, range: { startDate: string; endDate: string }, categoryIds: string[], currency?: string): WeeklyCategoryPoint[] => {
  const wanted = new Set(categoryIds);
  const weeks: WeeklyCategoryPoint[] = [];
  for (let start = range.startDate, index = 0; compareISO(start, range.endDate) <= 0; start = addDays(start, 7), index += 1) {
    const last = compareISO(addDays(start, 13), range.endDate) > 0;
    const end = last ? range.endDate : addDays(start, 6);
    weeks.push({ weekIndex: index, startDate: start, endDate: end, byCategory: Object.fromEntries(categoryIds.map((id) => [id, { count: 0, totalMinor: 0 }])) });
    if (last) break;
  }
  for (const m of doc.movements) {
    if (m.deletedAt != null || m.kind !== "expense" || m.refundOf || !wanted.has(m.categoryId)) continue;
    if (currency && movementCurrency(doc, m) !== currency) continue;
    const week = weeks.find((w) => compareISO(m.date, w.startDate) >= 0 && compareISO(m.date, w.endDate) <= 0);
    if (!week) continue;
    week.byCategory[m.categoryId]!.count += 1;
    week.byCategory[m.categoryId]!.totalMinor += m.amountMinor;
  }
  return weeks;
};

export interface IncomeFixedVariablePoint {
  month: string;
  fixedMinor: Minor;
  variableMinor: Minor;
  /** Lo variable, por fuente y de mayor a menor. */
  variableBySource: { sourceId: string; amountMinor: Minor }[];
}

/* Lo fijo y lo variable de los ingresos (estudio, 2026-10-03): el sueldo y
 * las clases de inglés, que fueron el 22 % del ciclo y no aparecían en
 * ninguna lectura. «Fijo» es sólo lo que llegó confirmando un ingreso fijo
 * declarado (`recurringRuleId`); todo lo demás es variable. Mide lo que ya
 * entró: no proyecta clases que no llegaron, ni supone que una fuente sea
 * estable. */
export const monthlyIncomeFixedVariable = (
  doc: ProfileDocument,
  anchorMonth: string,
  months = 12,
  currency = "PEN"
): IncomeFixedVariablePoint[] => Array.from({ length: months }, (_, index) => {
  const month = monthKeyOf(addMonths(`${anchorMonth}-01`, index - months + 1));
  let fixedMinor = 0;
  let variableMinor = 0;
  const bySource = new Map<string, Minor>();
  for (const movement of movementsForMonth(doc, month)) {
    if (movement.kind !== "income" || movementCurrency(doc, movement) !== currency) continue;
    if (movement.recurringRuleId) { fixedMinor += movement.amountMinor; continue; }
    variableMinor += movement.amountMinor;
    bySource.set(movement.sourceId, (bySource.get(movement.sourceId) ?? 0) + movement.amountMinor);
  }
  const variableBySource = [...bySource].map(([sourceId, amountMinor]) => ({ sourceId, amountMinor })).sort((a, b) => b.amountMinor - a.amountMinor);
  return { month, fixedMinor, variableMinor, variableBySource };
});

/** Los ciclos que lee una serie: los cerrados y completos de la ventana. Sin
 *  ninguno, el elegido con lo que lleva, para que la tarjeta no salga vacía por
 *  falta de historial (Gonzalo, 2026-12-23); quien la muestra dice que es parcial. */
export const readableCycles = (doc: ProfileDocument, anchorMonth: string, months: number, today = todayISO()): { months: string[]; partial: boolean } => {
  const complete = Array.from({ length: months }, (_, index) => monthKeyOf(addMonths(`${anchorMonth}-01`, index - months + 1)))
    .filter((month) => isClosedAndComplete(doc, month, today));
  if (complete.length) return { months: complete, partial: false };
  const started = compareISO(financialMonthRange(anchorMonth, doc.preferences.startDayOfMonth ?? 1).startDate, today) <= 0;
  return { months: started ? [anchorMonth] : [], partial: true };
};

// Deviation from the person's own completed, observed months in the visible
// window. Sparse history stays sparse: no movement is not silently called S/ 0.
export const monthlySpendingDeviation = (
  doc: ProfileDocument,
  anchorMonth: string,
  months = 12,
  currency = "PEN",
  today = todayISO()
): SpendingDeviationPoint[] => {
  const rows = Array.from({ length: months }, (_, index) => {
    const month = monthKeyOf(addMonths(`${anchorMonth}-01`, index - months + 1));
    const complete = isClosedAndComplete(doc, month, today);
    const observed = movementsForMonth(doc, month).some((movement) =>
      movement.kind === "expense" && movementCurrency(doc, movement) === currency
    );
    return { month, complete, expenseMinor: complete && observed ? (totals(doc, month).expenseAccrualMinor[currency] ?? 0) : null };
  });
  const observed = rows.flatMap((row) => row.expenseMinor == null ? [] : [row.expenseMinor]);
  const averageMinor = observed.length ? Math.round(observed.reduce((sum, value) => sum + value, 0) / observed.length) : null;
  return rows.map(({ month, expenseMinor }) => ({
    month,
    expenseMinor,
    averageMinor,
    deviationMinor: expenseMinor == null || averageMinor == null ? null : expenseMinor - averageMinor
  }));
};

// Pareto-ready concentration over an anchored window. The last bucket groups the
// long tail only for presentation; shares always reconcile to the net positive spend.
export const categoryConcentration = (
  doc: ProfileDocument,
  anchorMonth: string,
  months = 6,
  currency = "PEN",
  maxRows = 7
): CategoryConcentrationPoint[] => {
  const sums = new Map<string, Minor>();
  for (let index = months - 1; index >= 0; index--) {
    const month = monthKeyOf(addMonths(`${anchorMonth}-01`, -index));
    for (const slice of byCategory(doc, month)) {
      if (slice.currency !== currency) continue;
      sums.set(slice.categoryId, (sums.get(slice.categoryId) ?? 0) + slice.amountMinor);
    }
  }
  let ranked = [...sums.entries()]
    .map(([categoryId, amountMinor]) => ({ categoryId, amountMinor }))
    .filter((row) => row.amountMinor > 0)
    .sort((a, b) => b.amountMinor - a.amountMinor);
  if (maxRows > 1 && ranked.length > maxRows) {
    ranked = [
      ...ranked.slice(0, maxRows - 1),
      { categoryId: "__other__", amountMinor: ranked.slice(maxRows - 1).reduce((sum, row) => sum + row.amountMinor, 0) }
    ];
  }
  const totalMinor = ranked.reduce((sum, row) => sum + row.amountMinor, 0);
  let cumulativeMinor = 0;
  return ranked.map((row, index) => {
    cumulativeMinor += row.amountMinor;
    return {
      ...row,
      sharePercent: totalMinor > 0 ? (row.amountMinor / totalMinor) * 100 : 0,
      cumulativePercent: index === ranked.length - 1 ? 100 : totalMinor > 0 ? (cumulativeMinor / totalMinor) * 100 : 0
    };
  });
};

// Fixed recorded expense as a share of recorded income. Incomplete months and
// months without income remain blank because a percentage would imply false precision.
export const monthlyCommitmentBurden = (
  doc: ProfileDocument,
  anchorMonth: string,
  months = 12,
  currency = "PEN",
  today = todayISO()
): CommitmentBurdenPoint[] => {
  const readable = readableCycles(doc, anchorMonth, months, today).months;
  return Array.from({ length: months }, (_, index) => {
  const month = monthKeyOf(addMonths(`${anchorMonth}-01`, index - months + 1));
  if (!readable.includes(month)) return { month, fixedMinor: null, incomeMinor: null, burdenPercent: null };
  const monthTotals = totals(doc, month);
  const fixedMinor = monthTotals.fixedMinor[currency] ?? 0;
  const incomeMinor = monthTotals.incomeMinor[currency] ?? 0;
  return {
    month,
    fixedMinor,
    incomeMinor,
    burdenPercent: incomeMinor > 0 ? (fixedMinor / incomeMinor) * 100 : null
  };
});
};

// Completed observed months only. Margin is money left after recorded expenses;
// it is deliberately not named "savings" because the ledger cannot know intent.
export const monthlyMarginTrend = (
  doc: ProfileDocument,
  anchorMonth: string,
  months = 12,
  currency = "PEN",
  today = todayISO()
): MonthlyMarginPoint[] => {
  const readable = readableCycles(doc, anchorMonth, months, today).months;
  return Array.from({ length: months }, (_, index) => {
  const month = monthKeyOf(addMonths(`${anchorMonth}-01`, index - months + 1));
  const observed = movementsForMonth(doc, month).some((movement) =>
    movement.kind !== "transfer" && movementCurrency(doc, movement) === currency
  );
  if (!readable.includes(month) || !observed) {
    return { month, incomeMinor: null, expenseMinor: null, marginMinor: null, marginPercent: null };
  }
  const monthTotals = totals(doc, month);
  const incomeMinor = monthTotals.incomeMinor[currency] ?? 0;
  const expenseMinor = monthTotals.expenseAccrualMinor[currency] ?? 0;
  const marginMinor = incomeMinor - expenseMinor;
  return { month, incomeMinor, expenseMinor, marginMinor, marginPercent: incomeMinor > 0 ? (marginMinor / incomeMinor) * 100 : null };
});
};

export const incomeSourceConcentration = (
  doc: ProfileDocument,
  anchorMonth: string,
  months = 12,
  currency = "PEN",
  maxRows = 7
): IncomeSourceConcentrationPoint[] => {
  const firstMonth = monthKeyOf(addMonths(`${anchorMonth}-01`, -months + 1));
  const sums = new Map<string, Minor>();
  for (const movement of liveMovements(doc)) {
    if (movement.kind !== "income" || movementCurrency(doc, movement) !== currency) continue;
    const month = financialMonthKeyOf(movement.date, doc.preferences.startDayOfMonth ?? 1);
    if (compareISO(month, firstMonth) < 0 || compareISO(month, anchorMonth) > 0) continue;
    sums.set(movement.sourceId, (sums.get(movement.sourceId) ?? 0) + movement.amountMinor);
  }
  let ranked = [...sums.entries()].map(([sourceId, amountMinor]) => ({ sourceId, amountMinor })).filter((row) => row.amountMinor > 0).sort((a, b) => b.amountMinor - a.amountMinor);
  if (maxRows > 1 && ranked.length > maxRows) ranked = [
    ...ranked.slice(0, maxRows - 1),
    { sourceId: "__other__", amountMinor: ranked.slice(maxRows - 1).reduce((sum, row) => sum + row.amountMinor, 0) }
  ];
  const totalMinor = ranked.reduce((sum, row) => sum + row.amountMinor, 0);
  let cumulativeMinor = 0;
  return ranked.map((row, index) => {
    cumulativeMinor += row.amountMinor;
    return { ...row, sharePercent: totalMinor > 0 ? (row.amountMinor / totalMinor) * 100 : 0, cumulativePercent: index === ranked.length - 1 ? 100 : (cumulativeMinor / totalMinor) * 100 };
  });
};

// Aggregate timing profile across completed financial months. Day 1 means the
// first day of the user's configured cycle, not necessarily the calendar month.
export const incomeTimingProfile = (
  doc: ProfileDocument,
  anchorMonth: string,
  months = 6,
  currency = "PEN",
  today = todayISO()
): IncomeTimingPoint[] => {
  const daily = new Array<Minor>(31).fill(0);
  for (const month of readableCycles(doc, anchorMonth, months, today).months) {
    const period = financialMonthRange(month, doc.preferences.startDayOfMonth ?? 1);
    const dates = datesInRange(period.startDate, period.endDate);
    const position = new Map(dates.map((date, dayIndex) => [date, dayIndex]));
    for (const movement of movementsForMonth(doc, month)) {
      if (movement.kind !== "income" || movementCurrency(doc, movement) !== currency) continue;
      const dayIndex = position.get(movement.date);
      if (dayIndex != null) daily[dayIndex] += movement.amountMinor;
    }
  }
  const totalMinor = daily.reduce((sum, amount) => sum + amount, 0);
  let cumulativeMinor = 0;
  return daily.map((incomeMinor, index) => {
    cumulativeMinor += incomeMinor;
    return { cycleDay: index + 1, incomeMinor, cumulativePercent: totalMinor > 0 ? (cumulativeMinor / totalMinor) * 100 : 0 };
  });
};

export const observedCompletedCycles = (doc: ProfileDocument, anchorMonth: string, months: number, currency: string, today: string) =>
  readableCycles(doc, anchorMonth, months, today).months
    .map((month) => ({ month, range: financialMonthRange(month, doc.preferences.startDayOfMonth ?? 1) }))
    .filter(({ month }) => movementsForMonth(doc, month).some((movement) =>
      movement.kind !== "transfer" && movementCurrency(doc, movement) === currency
    ));

// Expense pressure by week of financial cycle and actual weekday. Amounts are
// net of refunds; cells are descriptive totals over completed observed cycles.
export const spendingPressureMatrix = (
  doc: ProfileDocument,
  anchorMonth: string,
  months = 6,
  currency = "PEN",
  today = todayISO()
): SpendingPressureCell[] => {
  const cycles = observedCompletedCycles(doc, anchorMonth, months, currency, today);
  const cells = Array.from({ length: 35 }, (_, index) => ({
    weekIndex: Math.floor(index / 7),
    weekdayIndex: index % 7,
    amountMinor: 0,
    movementCount: 0,
    observedMonths: cycles.length
  }));
  for (const { month, range } of cycles) {
    const positions = new Map(datesInRange(range.startDate, range.endDate).map((date, index) => [date, index]));
    for (const movement of movementsForMonth(doc, month)) {
      if (movement.kind !== "expense" || movementCurrency(doc, movement) !== currency) continue;
      const dayIndex = positions.get(movement.date);
      if (dayIndex == null) continue;
      const weekIndex = Math.min(4, Math.floor(dayIndex / 7));
      const weekdayIndex = (localNoon(movement.date).getDay() + 6) % 7;
      const cell = cells[weekIndex * 7 + weekdayIndex];
      cell.amountMinor += movement.amountMinor * expenseSign(movement);
      cell.movementCount += 1;
    }
  }
  return cells;
};

// Average recorded sources and uses for each week of completed observed cycles.
// Week 5 includes every day after day 28, including short/long cycle differences.
export const weeklyCashFlowProfile = (
  doc: ProfileDocument,
  anchorMonth: string,
  months = 6,
  currency = "PEN",
  today = todayISO()
): WeeklyCashFlowPoint[] => {
  const cycles = observedCompletedCycles(doc, anchorMonth, months, currency, today);
  const rows = Array.from({ length: 5 }, (_, weekIndex) => ({ weekIndex, incomeMinor: 0, expenseMinor: 0 }));
  for (const { month, range } of cycles) {
    const positions = new Map(datesInRange(range.startDate, range.endDate).map((date, index) => [date, index]));
    for (const movement of movementsForMonth(doc, month)) {
      if (movement.kind === "transfer" || movementCurrency(doc, movement) !== currency) continue;
      const dayIndex = positions.get(movement.date);
      if (dayIndex == null) continue;
      const row = rows[Math.min(4, Math.floor(dayIndex / 7))];
      if (movement.kind === "income") row.incomeMinor += movement.amountMinor;
      else row.expenseMinor += movement.amountMinor * expenseSign(movement);
    }
  }
  const divisor = Math.max(1, cycles.length);
  return rows.map((row) => {
    const averageIncomeMinor = Math.round(row.incomeMinor / divisor);
    const averageExpenseMinor = Math.round(row.expenseMinor / divisor);
    return { weekIndex: row.weekIndex, averageIncomeMinor, averageExpenseMinor, averageMarginMinor: averageIncomeMinor - averageExpenseMinor, observedMonths: cycles.length };
  });
};

// Pareto-ready spending days across an anchored window. This shows lumpiness
// without declaring any day abnormal or assigning a behavioral explanation.
export const spendingDayConcentration = (
  doc: ProfileDocument,
  anchorMonth: string,
  months = 6,
  currency = "PEN",
  maxRows = 7,
  today = todayISO()
): SpendingDayConcentrationPoint[] => {
  const firstMonth = monthKeyOf(addMonths(`${anchorMonth}-01`, -months + 1));
  const startDate = financialMonthRange(firstMonth, doc.preferences.startDayOfMonth ?? 1).startDate;
  const anchorEnd = financialMonthRange(anchorMonth, doc.preferences.startDayOfMonth ?? 1).endDate;
  const endDate = compareISO(anchorEnd, today) < 0 ? anchorEnd : today;
  const sums = new Map<string, Minor>();
  for (const movement of liveMovements(doc)) {
    if (movement.kind !== "expense" || movementCurrency(doc, movement) !== currency || !isWithinRange(movement.date, { startDate, endDate })) continue;
    sums.set(movement.date, (sums.get(movement.date) ?? 0) + movement.amountMinor * expenseSign(movement));
  }
  let ranked = [...sums.entries()].map(([date, amountMinor]) => ({ date, amountMinor })).filter((row) => row.amountMinor > 0).sort((a, b) => b.amountMinor - a.amountMinor || compareISO(a.date, b.date));
  if (maxRows > 1 && ranked.length > maxRows) ranked = [
    ...ranked.slice(0, maxRows - 1),
    { date: "__other__", amountMinor: ranked.slice(maxRows - 1).reduce((sum, row) => sum + row.amountMinor, 0) }
  ];
  const totalMinor = ranked.reduce((sum, row) => sum + row.amountMinor, 0);
  let cumulativeMinor = 0;
  return ranked.map((row, index) => {
    cumulativeMinor += row.amountMinor;
    return { ...row, sharePercent: totalMinor > 0 ? (row.amountMinor / totalMinor) * 100 : 0, cumulativePercent: index === ranked.length - 1 ? 100 : (cumulativeMinor / totalMinor) * 100 };
  });
};

// Credit-card facts by financial month. Charges are purchase accruals and payments
// are transfers into a card; neither is inferred from the other. Every result stays
// in one currency lane, while debt is the ledger balance at that month's visible end.
export const monthlyCardFlow = (
  doc: ProfileDocument,
  anchorMonth: string,
  months = 12,
  currency = "PEN",
  today = todayISO()
): MonthlyCardFlowPoint[] => Array.from({ length: months }, (_, index) => {
  const month = monthKeyOf(addMonths(`${anchorMonth}-01`, index - months + 1));
  const period = financialMonthRange(month, doc.preferences.startDayOfMonth ?? 1);
  const asOf = compareISO(period.endDate, today) < 0 ? period.endDate : today;
  let chargesMinor = 0;
  let paymentsMinor = 0;
  for (const movement of movementsForMonth(doc, month)) {
    if (compareISO(movement.date, asOf) > 0) continue;
    if (movement.kind === "expense" && movement.paymentMethod === "credit" && movementCurrency(doc, movement) === currency) {
      chargesMinor += movement.amountMinor * expenseSign(movement);
    } else if (movement.kind === "transfer" && !isDebtMove(movement) && movement.to.kind === "card" && ledgerCurrency(doc, movement.to) === currency) {
      paymentsMinor += movement.amountToMinor ?? movement.amountMinor;
    }
  }
  const debtMinor = doc.creditCards
    .filter(isLive)
    .reduce((sum, card) => sum + cardDebt(doc, card.id, asOf, currency), 0);
  const loanDebtMinor = (doc.loans ?? [])
    .filter((loan) => isLive(loan) && loan.currency === currency)
    .reduce((sum, loan) => sum + loanBalance(doc, loan.id, asOf), 0);
  // A loan payment also leaves your pocket to service debt, so it belongs in the
  // payments bar next to the card payments.
  for (const movement of movementsForMonth(doc, month)) {
    if (compareISO(movement.date, asOf) > 0) continue;
    if (movement.kind === "transfer" && movement.to.kind === "loan" && ledgerCurrency(doc, movement.to) === currency) {
      paymentsMinor += movement.amountToMinor ?? movement.amountMinor;
    }
  }
  /* Una junta es deuda desde que se recibió el pozo: antes, la cuota es dinero a favor. */
  for (const junta of juntasOf(doc).filter((one) => one.currency === currency)) {
    const potOn = juntaReceipts(doc, junta.id, asOf).map((receipt) => receipt.date).concat(junta.openingPot?.on ?? []).sort(compareISO)[0];
    if (potOn) for (const payment of juntaPayments(doc, junta.id, asOf)) if (compareISO(payment.date, potOn) >= 0 && isWithinRange(payment.date, period)) paymentsMinor += payment.amountMinor;
  }
  const juntaDebtMinor = juntaTotals(doc, currency, asOf).owedMinor;
  return { month, chargesMinor, paymentsMinor, debtMinor, loanDebtMinor, juntaDebtMinor, totalDebtMinor: debtMinor + loanDebtMinor + juntaDebtMinor };
});

export const goalFundingForPeriod = (
  doc: ProfileDocument,
  goalId: string,
  range: { startDate: string; endDate: string }
): { contributedMinor: Minor; releasedMinor: Minor } => {
  const goal = goalById(doc, goalId);
  if (!goal) return { contributedMinor: 0, releasedMinor: 0 };
  let contributedMinor = 0;
  let releasedMinor = 0;
  if (goal.funding === "earmark") {
    for (const allocation of doc.savingsAllocations.filter(isLive)) {
      if (allocation.goalId !== goalId || !isWithinRange(allocation.date, range)) continue;
      if (allocation.amountMinor >= 0) contributedMinor += allocation.amountMinor;
      else releasedMinor += -allocation.amountMinor;
    }
  } else {
    for (const movement of liveMovements(doc)) {
      if (movement.kind !== "transfer" || !isWithinRange(movement.date, range)) continue;
      if (legIs(movement.to, "savings", goalId, doc)) contributedMinor += movement.amountToMinor ?? movement.amountMinor;
      if (legIs(movement.from, "savings", goalId, doc)) releasedMinor += movement.amountMinor;
    }
  }
  return { contributedMinor, releasedMinor };
};

// Historical goal funding remains distinct from cash margin: it includes explicit
// savings allocations/transfers only. Releases are visible instead of being hidden
// inside a net number, and the running reserve is evaluated at each month end.
export const monthlyGoalFunding = (
  doc: ProfileDocument,
  anchorMonth: string,
  months = 12,
  currency = "PEN",
  today = todayISO()
): MonthlyGoalFundingPoint[] => Array.from({ length: months }, (_, index) => {
  const month = monthKeyOf(addMonths(`${anchorMonth}-01`, index - months + 1));
  const period = financialMonthRange(month, doc.preferences.startDayOfMonth ?? 1);
  const asOf = compareISO(period.endDate, today) < 0 ? period.endDate : today;
  const visibleRange = { startDate: period.startDate, endDate: asOf };
  let contributedMinor = 0;
  let releasedMinor = 0;
  let reservedMinor = 0;
  for (const goal of doc.savingsGoals.filter((item) => isLive(item) && item.currency === currency)) {
    const funding = goalFundingForPeriod(doc, goal.id, visibleRange);
    contributedMinor += funding.contributedMinor;
    releasedMinor += funding.releasedMinor;
    reservedMinor += goalReserved(doc, goal.id, asOf);
  }
  return { month, contributedMinor, releasedMinor, reservedMinor };
});

// Pace is an arithmetic comparison, not a return forecast: the recent value is
// explicit net funding averaged over the last N financial months; the required
// value is today's remaining target divided by calendar months to the saved date.
// A goal younger than the sample is averaged over the months it has existed: S/ 300
// in its first month read as "S/ 100 al mes" and called a goal on track slow.
const monthsSinceFirstFunding = (doc: ProfileDocument, goalId: string, today: string): number => {
  const startDay = doc.preferences.startDayOfMonth ?? 1;
  const dates = [
    ...doc.savingsAllocations.filter((item) => isLive(item) && item.goalId === goalId).map((item) => item.date),
    ...liveMovements(doc).filter((m) => m.kind === "transfer" && legIs(m.to, "savings", goalId, doc)).map((m) => m.date)
  ].filter((date) => compareISO(date, today) <= 0).sort(compareISO);
  return dates[0] ? monthsBetweenKeys(financialMonthKeyOf(dates[0], startDay), financialMonthKeyOf(today, startDay)) + 1 : Number.POSITIVE_INFINITY;
};
/** El aporte neto por ciclo de una meta, promediado en los últimos `sampleMonths`
 *  o en los que lleva recibiendo. */
export const recentGoalFunding = (doc: ProfileDocument, goalId: string, today: string, sampleMonths = 3): { averageMinor: Minor; sampleMonths: number } => {
  const startDay = doc.preferences.startDayOfMonth ?? 1;
  const anchorMonth = financialMonthKeyOf(today, startDay);
  const sample = Math.max(1, Math.min(sampleMonths, monthsSinceFirstFunding(doc, goalId, today)));
  let netFundingMinor = 0;
  for (let index = sample - 1; index >= 0; index--) {
    const period = financialMonthRange(monthKeyOf(addMonths(`${anchorMonth}-01`, -index)), startDay);
    const endDate = compareISO(period.endDate, today) < 0 ? period.endDate : today;
    const funding = goalFundingForPeriod(doc, goalId, { startDate: period.startDate, endDate });
    netFundingMinor += funding.contributedMinor - funding.releasedMinor;
  }
  return { averageMinor: Math.round(netFundingMinor / sample), sampleMonths: sample };
};

export const goalFundingPace = (
  doc: ProfileDocument,
  today = todayISO(),
  currency = "PEN",
  sampleMonths = 3
): GoalFundingPacePoint[] => {
  return doc.savingsGoals
    .filter((goal) => isLive(goal) && goal.currency === currency && Boolean(goal.targetDate) && goalUsedOn(doc, goal) == null)
    .flatMap((goal) => {
      const progress = goalProgress(doc, goal.id);
      if (!progress || !goal.targetDate || progress.targetMinor <= 0) return [];
      const recent = recentGoalFunding(doc, goal.id, today, sampleMonths);
      const remainingMinor = Math.max(0, progress.targetMinor - progress.reservedMinor);
      const monthsRemaining = cyclesUntil(goal.targetDate, today, doc.preferences.startDayOfMonth ?? 1);
      return [{
        goalId: goal.id,
        recentAverageMinor: recent.averageMinor,
        requiredMonthlyMinor: remainingMinor > 0 ? Math.round(remainingMinor / monthsRemaining) : 0,
        reservedMinor: progress.reservedMinor,
        targetMinor: progress.targetMinor,
        remainingMinor,
        targetDate: goal.targetDate,
        overdue: compareISO(goal.targetDate, today) < 0 && remainingMinor > 0,
        sampleMonths: recent.sampleMonths
      }];
    });
};

// Month-end cash can hide a difficult week. This reconstructs every visible day
// from liquid account ledgers, preserving the person's financial-month boundary.
// Drawdown means the largest fall from a prior intramonth high; it is descriptive.
export const monthlyCashLowPoints = (
  doc: ProfileDocument,
  anchorMonth: string,
  months = 12,
  currency = "PEN",
  today = todayISO()
): MonthlyCashLowPoint[] => {
  /* U7: el saldo de un día sólo cambia si ese día hay un movimiento o empieza
     una cuenta (ver accountBalance); entre esos días es el mismo. Antes se
     recalculaba entero en CADA día del año (≈365 × n). */
  /* Un punto de partida corrige el saldo con el del banco. Ese salto no es una
     caída: la mayor se mide sin cruzarlo. */
  const ajustes = new Set(doc.accounts.filter((account) => isLive(account) && account.currency === currency)
    .flatMap((account) => (account.checkpoints ?? []).map((checkpoint) => checkpoint.date)));
  const diasConCambio = new Set<string>([
    ...liveMovements(doc).map((movement) => movement.date),
    ...doc.accounts.map((account) => account.openingAsOf),
    ...ajustes
  ]);
  return Array.from({ length: months }, (_, index) => {
  const month = monthKeyOf(addMonths(`${anchorMonth}-01`, index - months + 1));
  const period = financialMonthRange(month, doc.preferences.startDayOfMonth ?? 1);
  const visibleEndDate = compareISO(period.endDate, today) < 0 ? period.endDate : today;
  /* Un día anterior al ancla de toda cuenta no es un día con saldo cero: es un
     día sin saldo. `accountBalance` devuelve 0 antes del ancla —correcto, el
     saldo inicial ya resume lo de antes— y este recorrido lo tomaba como un
     mínimo real. Con el libro de Gonzalo, cuyas cuentas arrancan el 20 de
     setiembre, «Saldo mínimo» daba S/ 0.00 los DOCE meses: once que no
     existían y uno cuyo mínimo salía de los días previos al ancla. */
  const primerAncla = doc.accounts
    .filter((account) => isLive(account) && account.currency === currency && account.liquidity !== "cts" && account.liquidity !== "detracciones")
    .map((account) => account.openingAsOf)
    .sort(compareISO)[0];
  // Un ciclo que aún no empieza tampoco tiene saldo mínimo: «empezaste con…» sería inventado.
  const observed = primerAncla != null && compareISO(visibleEndDate, primerAncla) >= 0 && compareISO(period.startDate, today) <= 0;
  const desde = primerAncla != null && compareISO(primerAncla, period.startDate) > 0 ? primerAncla : period.startDate;
  const dates = !observed || compareISO(visibleEndDate, desde) < 0 ? [] : datesInRange(desde, visibleEndDate);
  /* El saldo de partida se lee la víspera del primer día OBSERVADO, no la del
     primer día del mes: si el mes empieza antes del ancla, esa víspera vale 0
     y el mínimo arrancaba ya en cero sin que ningún día real lo tocara. */
  /* Y si ya había cuentas, la víspera del ciclo: es con lo que se empezó. Con el
     cierre del primer día, un sueldo que cae ese día entraba en «empezaste con»
     y no coincidía con el gráfico de saldo del mismo ciclo. */
  const partida = primerAncla != null && compareISO(primerAncla, period.startDate) < 0 ? addDays(period.startDate, -1) : desde;
  const openingMinor = observed ? (liquidBalancesByCurrency(doc, partida)[currency] ?? 0) : 0;
  let minimumMinor = openingMinor;
  let minimumDate = period.startDate;
  let maximumMinor = openingMinor;
  let peakMinor = openingMinor;
  let maxDrawdownMinor = 0;
  let negativeDays = 0;
  let daysBelowOpening = 0;
  let closingMinor = openingMinor;
  let anterior: number | undefined;
  for (const date of dates) {
    const balanceMinor = anterior !== undefined && !diasConCambio.has(date)
      ? anterior
      : liquidBalancesByCurrency(doc, date)[currency] ?? 0;
    anterior = balanceMinor;
    closingMinor = balanceMinor;
    peakMinor = ajustes.has(date) ? balanceMinor : Math.max(peakMinor, balanceMinor);
    maximumMinor = Math.max(maximumMinor, balanceMinor);
    maxDrawdownMinor = Math.max(maxDrawdownMinor, peakMinor - balanceMinor);
    if (balanceMinor < minimumMinor) {
      minimumMinor = balanceMinor;
      minimumDate = date;
    }
    if (balanceMinor < 0) negativeDays += 1;
    if (balanceMinor < openingMinor) daysBelowOpening += 1;
  }
  return { month, openingMinor, minimumMinor, maximumMinor, closingMinor, maxDrawdownMinor, negativeDays, daysBelowOpening, minimumDate, observed };
  });
};

/* La fecha desde la que el libro SABE algo en esta moneda: el ancla más
   temprana de sus instrumentos, o el primer gasto registrado si llegó antes.
   Un mes anterior a ella no es un mes en cero: es un mes del que la app no
   tiene noticia, y dibujarlo como cero convierte «todavía no usabas esto» en
   «no compraste nada». */
const primeraNoticiaDeGasto = (doc: ProfileDocument, currency: string): string | undefined => {
  const anclas = [
    ...doc.accounts.filter((account) => isLive(account) && account.currency === currency).map((account) => account.openingAsOf),
    ...doc.creditCards.filter(isLive).map((card) => card.openingAsOf),
    ...(doc.loans ?? []).filter((loan) => isLive(loan) && loan.currency === currency).map((loan) => loan.openingAsOf),
    ...liveMovements(doc).filter((movement) => movement.kind === "expense" && movementCurrency(doc, movement) === currency).map((movement) => movement.date)
  ].filter(Boolean).sort(compareISO);
  return anclas[0];
};

const medianMinor = (sorted: Minor[]): Minor => {
  if (!sorted.length) return 0;
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[middle] : Math.round((sorted[middle - 1] + sorted[middle]) / 2);
};

// Purchase frequency and ticket size by financial month. Refunds remain separate
// from purchases so a returned item cannot masquerade as a tiny new purchase.
// Percentile 90 uses the nearest-rank definition over the person's own purchases.
export const monthlyExpenseActivity = (
  doc: ProfileDocument,
  anchorMonth: string,
  months = 12,
  currency = "PEN",
  today = todayISO()
): MonthlyExpenseActivityPoint[] => {
  const primeraNoticia = primeraNoticiaDeGasto(doc, currency);
  return Array.from({ length: months }, (_, index) => {
  const month = monthKeyOf(addMonths(`${anchorMonth}-01`, index - months + 1));
  const period = financialMonthRange(month, doc.preferences.startDayOfMonth ?? 1);
  const visibleEndDate = compareISO(period.endDate, today) < 0 ? period.endDate : today;
  const expenses = compareISO(visibleEndDate, period.startDate) < 0
    ? []
    : movementsForMonth(doc, month).filter((movement): movement is ExpenseMovement =>
      movement.kind === "expense"
      && isOwnSpend(movement)
      && movementCurrency(doc, movement) === currency
      && compareISO(movement.date, visibleEndDate) <= 0
    );
  const purchases = expenses.filter((movement) => !movement.refundOf).map((movement) => movement.amountMinor).sort((a, b) => a - b);
  const refundMinor = expenses.filter((movement) => Boolean(movement.refundOf)).reduce((sum, movement) => sum + movement.amountMinor, 0);
  const grossPurchaseMinor = purchases.reduce((sum, amount) => sum + amount, 0);
  const purchaseCount = purchases.length;
  const activeDays = new Set(expenses.filter((movement) => !movement.refundOf).map((movement) => movement.date)).size;
  const percentileIndex = purchaseCount ? Math.max(0, Math.ceil(purchaseCount * 0.9) - 1) : 0;
  return {
    month,
    observed: primeraNoticia != null && compareISO(visibleEndDate, primeraNoticia) >= 0,
    purchaseCount,
    activeDays,
    grossPurchaseMinor,
    refundMinor,
    netExpenseMinor: grossPurchaseMinor - refundMinor,
    averagePurchaseMinor: purchaseCount ? Math.round(grossPurchaseMinor / purchaseCount) : 0,
    medianPurchaseMinor: medianMinor(purchases),
    percentile90Minor: purchases[percentileIndex] ?? 0,
    largestPurchaseMinor: purchases.at(-1) ?? 0
  };
  });
};

/** El límite que vale para una categoría en un ciclo. Cero es sin límite. Uno
 *  puesto para el ciclo que viene (`budgetNext`) no toca al que corre. */
export const categoryLimitOn = (category: Pick<Category, "budgetMinor" | "budgetNext">, monthKey: string): Minor =>
  (category.budgetNext && monthKey >= category.budgetNext.fromCycle ? category.budgetNext.amountMinor : category.budgetMinor) ?? 0;

/** El límite de un grupo en ese ciclo: el suyo o, si no tiene, lo que suman los
 *  de sus categorías. Es la misma cuenta que `groupAmount` en Plan. */
export const groupLimitOn = (doc: Pick<ProfileDocument, "categories" | "categoryGroups">, groupId: string, monthKey: string): Minor => {
  const group = doc.categoryGroups.find((candidate) => candidate.id === groupId);
  const own = group ? categoryLimitOn(group, monthKey) : 0;
  return own > 0 ? own : doc.categories.reduce((sum, category) => sum + (isLive(category) && !category.archived && category.groupId === groupId ? categoryLimitOn(category, monthKey) : 0), 0);
};

export interface BudgetLine {
  id: string;
  usedMinor: Minor;
  budgetMinor: Minor;
  percent: number;
  over: boolean;
}
export const budgetPulse = (doc: ProfileDocument, monthKey: string, currency = "PEN"): BudgetLine[] => {
  const used = new Map(byCategory(doc, monthKey).filter((slice) => slice.currency === currency).map((s) => [s.categoryId, s.amountMinor]));
  return doc.categories
    .filter((c) => isLive(c) && categoryLimitOn(c, monthKey) > 0)
    .map((c) => budgetLine(c.id, used.get(c.id) ?? 0, categoryLimitOn(c, monthKey)));
};
export const budgetPulseByGroup = (doc: ProfileDocument, monthKey: string, currency = "PEN"): BudgetLine[] => {
  const used = new Map(byGroup(doc, monthKey).filter((slice) => slice.currency === currency).map((s) => [s.groupId, s.amountMinor]));
  return doc.categoryGroups
    .filter((g) => isLive(g) && groupLimitOn(doc, g.id, monthKey) > 0)
    .map((g) => budgetLine(g.id, used.get(g.id) ?? 0, groupLimitOn(doc, g.id, monthKey)));
};
const budgetLine = (id: string, usedMinor: Minor, budgetMinor: Minor): BudgetLine => ({
  id,
  usedMinor,
  budgetMinor,
  percent: budgetMinor > 0 ? Math.round((usedMinor / budgetMinor) * 100) : 0,
  over: usedMinor > budgetMinor
});

// ---- net worth, forecast, debt schedule ----------------------------------------

// Net worth = Σ account balances + Σ backed-savings held − Σ card debt, per currency.
// Backed contributions already left their account (accountBalance subtracts the leg),
// so adding the held amount back is NOT double counting. Earmark reservations don't
// move money, so they never affect net worth.
/** El valor de una inversión o un bien a una fecha: su última anotación hasta
 *  ese día. Antes de la primera anotación no vale nada en el libro —no es que
 *  valga cero, es que todavía no estaba— y se cuenta como 0. */
export const assetValue = (asset: Asset, asOf?: string): Minor => {
  let value = 0;
  for (const valuation of asset.valuations ?? []) {
    if (asOf != null && compareISO(valuation.date, asOf) > 0) break;
    value = valuation.valueMinor;
  }
  return value;
};

export const assetsByCurrency = (doc: ProfileDocument, asOf?: string): CurrencyTotals => {
  const totals: CurrencyTotals = {};
  for (const asset of (doc.assets ?? []).filter(isLive)) addToTotals(totals, asset.currency, assetValue(asset, asOf));
  return totals;
};

export const netWorthByCurrency = (doc: ProfileDocument, asOf: string = todayISO()): CurrencyTotals => {
  const totals: CurrencyTotals = {};
  for (const acc of doc.accounts.filter(isLive)) addToTotals(totals, acc.currency, accountBalance(doc, acc.id, asOf));
  for (const g of doc.savingsGoals.filter(isLive)) if (g.funding === "backed") addToTotals(totals, g.currency, goalReserved(doc, g.id, asOf));
  for (const card of doc.creditCards.filter(isLive)) {
    for (const currency of cardCurrencies(card)) addToTotals(totals, currency, -cardDebt(doc, card.id, asOf, currency));
  }
  // Non-card debt counts too (ADR-0008); without this a loan holder's net worth is
  // silently overstated.
  for (const loan of (doc.loans ?? []).filter(isLive)) {
    addToTotals(totals, loan.currency, -loanBalance(doc, loan.id, asOf));
  }
  // Una junta suma lo aportado hasta recibir el pozo y resta lo que falta después.
  for (const junta of juntasOf(doc)) addToTotals(totals, junta.currency, juntaBalance(doc, junta.id, asOf));
  // Inversiones y bienes: por su última anotación de valor (ver `assetValue`).
  for (const [currency, value] of Object.entries(assetsByCurrency(doc, asOf))) addToTotals(totals, currency, value);
  return totals;
};


// ---- normalising the whole document into one currency ---------------------------

// Restate EVERY holding, debt and movement in one currency, using the user's manual
// rate. Doing it once, here, means the 26 selectors downstream need no notion of
// conversion: they keep reading a single-currency document, which is the only thing
// they were ever designed for.
//
// The result is an ESTIMATE and must be labelled as one wherever it is shown: it
// applies today's declared rate to history, so past months are restated at a rate
// that was not in force then. Returns null when any rate is missing — no half-
// converted document ever reaches a screen.
export const convertDocumentTo = (doc: ProfileDocument, target: string): ProfileDocument | null => {
  const currencies = activeCurrencies(doc);
  if (currencies.length <= 1 && currencies[0] === target) return doc;
  const convert = (minor: Minor, from: string): Minor | null => convertMinor(minor, from, target, doc.preferences);
  let failed = false;
  const need = (minor: Minor, from: string): Minor => {
    const value = convert(minor, from);
    if (value == null) { failed = true; return 0; }
    return value;
  };

  const accountCurrency = new Map(doc.accounts.map((account) => [account.id, account.currency]));
  const cardById = new Map(doc.creditCards.map((card) => [card.id, card]));
  const loanCurrency = new Map((doc.loans ?? []).map((loan) => [loan.id, loan.currency]));
  const goalCurrency = new Map(doc.savingsGoals.map((goal) => [goal.id, goal.currency]));
  const juntaCurrency = new Map((doc.juntas ?? []).map((junta) => [junta.id, junta.currency]));

  const ledgerCurrencyOf = (ref: LedgerRef): string | undefined => {
    if (ref.kind === "account") return accountCurrency.get(ref.id);
    if (ref.kind === "card") return ref.currency ?? cardById.get(ref.id)?.currency;
    if (ref.kind === "loan") return loanCurrency.get(ref.id);
    if (ref.kind === "junta") return juntaCurrency.get(ref.id);
    return goalCurrency.get(ref.id);
  };

  const convertOverdue = (overdue?: OpeningOverdue): OpeningOverdue | undefined => overdue && {
    ...overdue, minorByCurrency: { [target]: Object.entries(overdue.minorByCurrency).reduce((total, [currency, minor]) => total + need(minor, currency), 0) }
  };

  /* Unida en una moneda, la tarjeta tiene una sola fecha de apertura. La deuda de
     una moneda habilitada después entra como una cuota única del estado de ese día:
     con la fecha de la tarjeta salía vencida. */
  const openedLater = (card: CreditCard): NonNullable<CreditCard["openingInstallments"]> => {
    const cp = checkpointAt(card.checkpoints);
    return Object.entries(card.openingDebtSince ?? {}).flatMap(([currency, since]) => {
      const amountMinor = cardOpeningDebtForCurrency(card, currency);
      return amountMinor > 0 && compareISO(since, cp?.date ?? card.openingAsOf) > 0
        ? [{ id: `desde-${currency}`, label: "Deuda anterior al registro", currency, amountMinor, count: 1, startMonth: monthKeyOf(cardCloseOf(card, since)), ...(cp ? { checkpointId: cp.id } : {}) }] : [];
    });
  };

  const converted: ProfileDocument = {
    ...doc,
    accounts: doc.accounts.map((account) => ({
      ...account,
      currency: target,
      openingBalanceMinor: need(account.openingBalanceMinor, account.currency),
      checkpoints: account.checkpoints?.map((cp) => ({ ...cp, balanceMinor: need(cp.balanceMinor, account.currency) }))
    })),
    creditCards: doc.creditCards.map((card) => { const later = openedLater(card); const apart = new Set(card.checkpoints?.length ? [] : later.map((plan) => plan.currency)); return {
      ...card,
      currency: target,
      currencies: undefined,
      creditLineCurrency: target,
      creditLimitMinor: need(card.creditLimitMinor, cardLineCurrency(card)),
      creditLimitsMinor: undefined,
      openingDebtMinor: cardCurrencies(card).filter((currency) => !apart.has(currency)).reduce((sum, currency) => sum + need(cardOpeningDebtForCurrency(card, currency), currency), 0),
      openingDebtMinorByCurrency: undefined,
      openingDebtSince: undefined,
      openingOverdue: convertOverdue(card.openingOverdue),
      // Las cuotas de apertura son deuda: sin convertirlas, una lavadora en
      // dólares desaparecía de la tarjeta y el patrimonio subía (D8).
      openingInstallments: (later.length ? [...(card.openingInstallments ?? []), ...later] : card.openingInstallments)?.map((plan) => ({ ...plan, currency: target, amountMinor: need(plan.amountMinor, plan.currency) })),
      statements: card.statements?.map((statement) => {
        const sum = (byCurrency: Record<string, Minor>) => ({ [target]: Object.entries(byCurrency).reduce((total, [currency, minor]) => total + need(minor, currency), 0) });
        return { ...statement, totalMinorByCurrency: sum(statement.totalMinorByCurrency), minimumMinorByCurrency: statement.minimumMinorByCurrency && sum(statement.minimumMinorByCurrency) };
      }),
      // Un punto de partida es deuda declarada: se convierte como la de apertura.
      checkpoints: card.checkpoints?.map((cp) => {
        const sum = (byCurrency?: Record<string, Minor>) => byCurrency
          ? { [target]: Object.entries(byCurrency).reduce((total, [currency, minor]) => total + need(minor, currency), 0) }
          : undefined;
        return { ...cp, overdue: convertOverdue(cp.overdue), debtMinorByCurrency: sum(cp.debtMinorByCurrency) ?? {}, statementMinorByCurrency: sum(cp.statementMinorByCurrency) };
      })
    }; }),
    recurringRules: doc.recurringRules.map((rule) => {
      // Un fijo no tiene moneda propia: la de la cuenta o tarjeta por la que pasa.
      const from = rule.paymentMethod === "credit"
        ? rule.cardCurrency ?? cardById.get(rule.cardId ?? "")?.currency ?? target
        : accountCurrency.get(rule.accountId ?? "") ?? target;
      return { ...rule, amountMinor: need(rule.amountMinor, from), ...(rule.cardCurrency ? { cardCurrency: target } : {}) };
    }),
    loans: (doc.loans ?? []).map((loan) => ({
      ...loan,
      currency: target,
      openingBalanceMinor: need(loan.openingBalanceMinor, loan.currency),
      installmentMinor: need(loan.installmentMinor, loan.currency),
      ...(loan.installmentsOn ? { installmentsOn: loan.installmentsOn.map((one) => ({ ...one, amountMinor: need(one.amountMinor, loan.currency) })) } : {}),
      checkpoints: loan.checkpoints?.map((cp) => ({ ...cp, balanceMinor: need(cp.balanceMinor, loan.currency), overdue: convertOverdue(cp.overdue), aheadMinor: cp.aheadMinor == null ? undefined : need(cp.aheadMinor, loan.currency) })),
      pastInstallments: loan.pastInstallments?.map((past) => ({ ...past, installmentMinor: need(past.installmentMinor, loan.currency) })),
      openingOverdue: convertOverdue(loan.openingOverdue),
      ...(loan.scheduleBaseMinor != null ? { scheduleBaseMinor: need(loan.scheduleBaseMinor, loan.currency) } : {}),
      ...(loan.schedule ? { schedule: loan.schedule.map((due) => ({ ...due, amountMinor: due.amountMinor == null ? undefined : need(due.amountMinor, loan.currency) })) } : {}),
      ...(loan.agreement ? { agreement: { ...loan.agreement, stages: loan.agreement.stages.map((stage) => ({
        ...stage, owedMinor: need(stage.owedMinor, loan.currency),
        dues: stage.dues.map((due) => ({ ...due, amountMinor: need(due.amountMinor, loan.currency) }))
      })) } } : {})
    })),
    savingsGoals: doc.savingsGoals.map((goal) => ({
      ...goal,
      currency: target,
      targetAmountMinor: need(goal.targetAmountMinor, goal.currency),
      ...(goal.usedMinor != null ? { usedMinor: need(goal.usedMinor, goal.currency) } : {})
    })),
    juntas: (doc.juntas ?? []).map((junta) => ({
      ...junta,
      currency: target,
      quotaMinor: need(junta.quotaMinor, junta.currency),
      openingPaid: junta.openingPaid?.map((one) => ({ ...one, amountMinor: need(one.amountMinor, junta.currency) })),
      ...(junta.openingPot ? { openingPot: { ...junta.openingPot, amountMinor: need(junta.openingPot.amountMinor, junta.currency), deducts: junta.openingPot.deducts?.map((one) => ({ ...one, amountMinor: need(one.amountMinor, junta.currency) })) } } : {})
    })),
    assets: (doc.assets ?? []).map((asset) => ({
      ...asset,
      currency: target,
      valuations: asset.valuations.map((valuation) => ({ ...valuation, valueMinor: need(valuation.valueMinor, asset.currency) }))
    })),
    savingsAllocations: doc.savingsAllocations.map((allocation) => ({
      ...allocation,
      amountMinor: need(allocation.amountMinor, goalCurrency.get(allocation.goalId) ?? target)
    })),
    movements: doc.movements.map((movement) => {
      const from = movement.kind === "transfer"
        ? ledgerCurrencyOf(movement.from) ?? target
        : movementCurrency(doc, movement) ?? target;
      const base = { ...movement, amountMinor: need(movement.amountMinor, from) };
      if (movement.kind === "transfer") {
        const toCurrency = ledgerCurrencyOf(movement.to) ?? target;
        return {
          ...base,
          from: { ...movement.from, currency: movement.from.currency ? target : undefined },
          to: { ...movement.to, currency: movement.to.currency ? target : undefined },
          // A cross-currency transfer collapses into one currency, so the separate
          // received amount is no longer a different number.
          amountToMinor: movement.amountToMinor != null ? need(movement.amountToMinor, toCurrency) : undefined,
          ...(movement.loweredInstallment ? { loweredInstallment: { ...movement.loweredInstallment, fromMinor: need(movement.loweredInstallment.fromMinor, toCurrency), toMinor: need(movement.loweredInstallment.toMinor, toCurrency) } } : {}),
          ...(movement.juntaDeducts ? { juntaDeducts: movement.juntaDeducts.map((one) => ({ ...one, amountMinor: need(one.amountMinor, from) })) } : {})
        } as Movement;
      }
      if (movement.kind === "expense") {
        /* Cada parte del reparto se convierte, y la última absorbe el redondeo:
           las categorías tienen que sumar exactamente el total convertido. */
        const splits = movement.splits?.map((split) => ({ ...split, amountMinor: need(split.amountMinor, from) }));
        if (splits?.length) {
          const resto = base.amountMinor - splits.slice(0, -1).reduce((sum, split) => sum + split.amountMinor, 0);
          splits[splits.length - 1] = { ...splits[splits.length - 1], amountMinor: resto };
        }
        return {
          ...base,
          ...(splits ? { splits } : {}),
          ...(movement.owedMinor != null ? { owedMinor: need(movement.owedMinor, from) } : {}),
          cardCurrency: movement.cardCurrency ? target : undefined,
          installments: movement.installments
            ? { ...movement.installments, interestMinor: movement.installments.interestMinor != null ? need(movement.installments.interestMinor, from) : undefined }
            : undefined
        } as Movement;
      }
      if (movement.kind === "income") {
        return {
          ...base,
          ...(movement.grossAmountMinor != null ? { grossAmountMinor: need(movement.grossAmountMinor, from) } : {}),
          ...(movement.withholdingMinor != null ? { withholdingMinor: need(movement.withholdingMinor, from) } : {})
        } as Movement;
      }
      return base as Movement;
    })
  };

  return failed ? null : converted;
};

// ---- multi-currency combined view (manual FX only) -----------------------------

export interface CombinedTotal {
  minor: Minor;
  base: string;
  estimated: true;
}
// A single number ONLY when the user has set a manual, dated rate. Labeled estimated.
export const combinedTotal = (totals: CurrencyTotals, prefs: Preferences): CombinedTotal | null => {
  const fx = prefs.manualFxRate;
  if (!fx) return null;
  let sum = 0;
  for (const [currency, minor] of Object.entries(totals)) {
    if (currency === fx.base) sum += minor;
    else {
      const rate = fx.rates[currency];
      if (rate == null) return null; // missing a rate → no honest combined number
      sum += Math.round(minor * rate);
    }
  }
  return { minor: sum, base: fx.base, estimated: true };
};

// ---- shared helpers ------------------------------------------------------------

// Currencies this profile actually holds or owes in. Drives the Análisis currency
// switch: with a single currency there is nothing to choose and no control appears.
export const activeCurrencies = (doc: ProfileDocument): string[] => {
  const set = new Set<string>();
  for (const account of doc.accounts.filter(isLive)) set.add(account.currency);
  for (const card of doc.creditCards.filter(isLive)) for (const currency of cardCurrencies(card)) set.add(currency);
  for (const loan of (doc.loans ?? []).filter(isLive)) set.add(loan.currency);
  for (const junta of juntasOf(doc)) set.add(junta.currency);
  for (const asset of (doc.assets ?? []).filter(isLive)) set.add(asset.currency);
  return [...set].sort();
};

export const activeMonths = (doc: ProfileDocument): string[] =>
  [...new Set(liveMovements(doc).map((movement) => financialMonthKeyOf(movement.date, doc.preferences.startDayOfMonth ?? 1)))].sort();

/* Los meses financieros CERRADOS que tienen gasto en esta moneda.
 *
 * Es la base sin la cual un promedio mensual no significa nada. El mes en
 * curso no puede promediarse a sí mismo: con un solo gasto registrado el día
 * 1, el «promedio mensual» es ese gasto, y una cobertura calculada contra él
 * dice que el saldo dura años. `expenseCoverageTrend` ya excluye el mes
 * incompleto de su propia base; esto enuncia la misma regla para que
 * cualquiera pueda preguntarla antes de dividir. */
export const closedExpenseMonths = (doc: ProfileDocument, currency = "PEN", today = todayISO()): string[] =>
  activeMonths(doc).filter((month) => {
    const period = financialMonthRange(month, doc.preferences.startDayOfMonth ?? 1);
    if (compareISO(period.endDate, today) >= 0) return false;
    return (totals(doc, month).expenseAccrualMinor[currency] ?? 0) > 0;
  });

// Average monthly accrual expense per currency, over the months that have data.
export const averageMonthlyExpense = (doc: ProfileDocument, today = todayISO()): CurrencyTotals => {
  /* Sobre los meses CERRADOS con gasto, y con el gasto propio (`totals`, que
     deja fuera lo adelantado a la casa). Antes sumaba los adelantos y dividía
     también por el mes en curso —recién empezado— y por meses sin gasto:
     tres meses de 3 000 daban 2 775 (D13). */
  const avg: CurrencyTotals = {};
  for (const currency of activeCurrencies(doc)) {
    const closed = closedExpenseMonths(doc, currency, today);
    if (!closed.length) continue;
    /* Medio ciclo registrado baja el promedio: si hay alguno entero, mandan ésos. */
    const complete = closed.filter((month) => isCompleteCycle(doc, month));
    const months = complete.length ? complete : closed;
    const total = months.reduce((sum, month) => sum + (totals(doc, month).expenseAccrualMinor[currency] ?? 0), 0);
    avg[currency] = Math.round(total / months.length);
  }
  return avg;
};

// Fixed (committed) expenses this month by category — the base for a "subscription
// audit": each has a monthly figure that annualizes to ×12.
export const fixedCommitments = (doc: ProfileDocument, monthKey: string, currency = "PEN"): { categoryId: string; monthlyMinor: Minor }[] => {
  const sums = new Map<string, Minor>();
  for (const m of movementsForMonth(doc, monthKey)) {
    if (m.kind !== "expense" || m.behavior !== "fixed") continue;
    if (movementCurrency(doc, m) !== currency) continue;
    sums.set(m.categoryId, (sums.get(m.categoryId) ?? 0) + m.amountMinor * expenseSign(m));
  }
  return [...sums.entries()].map(([categoryId, monthlyMinor]) => ({ categoryId, monthlyMinor })).sort((a, b) => b.monthlyMinor - a.monthlyMinor);
};

/** Los gastos fijos configurados, al mes y al año, según su frecuencia. No parte de
 *  lo registrado: al empezar el ciclo decía que no había ninguno, y un pago anual
 *  se multiplicaba por doce. El presupuesto de compras de la casa no es un pago. */
export const configuredFixed = (doc: ProfileDocument, currency = "PEN", on = todayISO()): { categoryId: string; monthlyMinor: Minor; annualMinor: Minor }[] => {
  const startDay = doc.preferences.startDayOfMonth ?? 1;
  const cycleEnd = financialMonthRange(financialMonthKeyOf(on, startDay), startDay).endDate;
  const annual = new Map<string, Minor>();
  for (const rule of (doc.recurringRules ?? []).filter(isLive)) {
    if (rule.type !== "expense" || !rule.categoryId || rule.amountMinor <= 0 || compareISO(rule.startDate, cycleEnd) > 0 || ruleHasEnded(rule, on) || isHouseBudget(doc, rule)) continue;
    if ((recurringRuleCurrency(doc, rule) ?? currency) !== currency) continue;
    const times = rule.cadence === "weekly" ? 52 : rule.cadence === "yearly" ? 1 : 12;
    annual.set(rule.categoryId, (annual.get(rule.categoryId) ?? 0) + rule.amountMinor * times);
  }
  return [...annual.entries()].map(([categoryId, annualMinor]) => ({ categoryId, annualMinor, monthlyMinor: Math.round(annualMinor / 12) }))
    .sort((a, b) => b.annualMinor - a.annualMinor || a.categoryId.localeCompare(b.categoryId));
};

// Expense by payment medium this month: credit (card), or the debit instrument
// (Yape/Plin/transfer/debit-card) or plain debit. Answers "how much via Yape?".
export const spendingByMedium = (doc: ProfileDocument, monthKey: string, currency = "PEN"): { key: string; label?: string; amountMinor: Minor }[] => {
  const sums = new Map<string, { label?: string; amountMinor: Minor }>();
  for (const m of movementsForMonth(doc, monthKey)) {
    /* X2: la misma vara que la composición por categoría: lo adelantado para la
       casa (advanceFor) no es gasto propio. Antes las dos donas del mismo ciclo
       daban totales distintos. */
    if (m.kind !== "expense" || !isOwnSpend(m)) continue;
    if (movementCurrency(doc, m) !== currency) continue;
    const instrument = instrumentOf(doc, m);
    // Credit stays its own bucket: the card IS the instrument there, and mixing it
    // with the wallet you happened to tap would double-tell the same story.
    const key = m.paymentMethod === "credit" ? "credit" : instrument?.id ?? m.paymentMedium ?? "debit";
    const entry = sums.get(key) ?? { label: m.paymentMethod === "credit" ? undefined : instrument?.name, amountMinor: 0 };
    entry.amountMinor += m.amountMinor * expenseSign(m);
    sums.set(key, entry);
  }
  return [...sums.entries()].map(([key, entry]) => ({ key, label: entry.label, amountMinor: entry.amountMinor })).sort((a, b) => b.amountMinor - a.amountMinor);
};

// ---- time series (visualizations) ----------------------------------------------

export interface TrendValue {
  month: string; // YYYY-MM
  minor: Minor;
}

export interface NetWorthCompositionPoint {
  month: string;
  holdingsMinor: Minor;
  debtMinor: Minor;
  netWorthMinor: Minor;
  /** `false` en los meses ANTERIORES a que existiera cuenta, tarjeta o
   *  préstamo alguno: no es un patrimonio de cero, es un mes sin balance. */
  observed: boolean;
}

export interface ExpenseCoveragePoint {
  month: string;
  liquidMinor: Minor;
  averageExpenseMinor: Minor;
  coverageMonths: number | null;
  baselineMonths: number;
}

const analyticalMonthAsOf = (doc: ProfileDocument, month: string, today: string): string => {
  const period = financialMonthRange(month, doc.preferences.startDayOfMonth ?? 1);
  return compareISO(period.endDate, today) < 0 ? period.endDate : today;
};

// A personal balance sheet through time: what is held in accounts and backed
// savings, what is owed on cards, and the difference between both. Debt remains a
// positive amount in the data contract; the chart may plot it below zero for legibility.
export const netWorthCompositionTrend = (
  doc: ProfileDocument,
  anchorMonth: string,
  months = 12,
  currency = "PEN",
  today = todayISO()
): NetWorthCompositionPoint[] => Array.from({ length: months }, (_, index) => {
  const month = monthKeyOf(addMonths(`${anchorMonth}-01`, index - months + 1));
  const asOf = analyticalMonthAsOf(doc, month, today);
  const accountMinor = balancesByCurrency(doc, asOf)[currency] ?? 0;
  const backedSavingsMinor = doc.savingsGoals
    .filter((goal) => isLive(goal) && goal.funding === "backed" && goal.currency === currency)
    .reduce((sum, goal) => sum + goalReserved(doc, goal.id, asOf), 0);
  // "Lo que debes" is ALL debt, cards and loans alike. Counting only cards here made
  // this series contradict the Patrimonio neto KPI on the very same screen.
  const cardDebtMinor = doc.creditCards
    .filter(isLive)
    .reduce((sum, card) => sum + cardDebt(doc, card.id, asOf, currency), 0);
  const loanDebtMinor = (doc.loans ?? [])
    .filter((loan) => isLive(loan) && loan.currency === currency)
    .reduce((sum, loan) => sum + loanBalance(doc, loan.id, asOf), 0);
  const juntas = juntaTotals(doc, currency, asOf);
  const debtMinor = cardDebtMinor + loanDebtMinor + juntas.owedMinor;
  const assetMinor = assetsByCurrency(doc, asOf)[currency] ?? 0;
  const holdingsMinor = accountMinor + backedSavingsMinor + assetMinor + juntas.favorMinor;
  /* Antes de que exista el primer instrumento no había un patrimonio de cero:
     no había balance. Con el libro de prueba de la demo, cuyas cuentas y tarjetas
     arrancan el 20 de setiembre, la serie dibujaba once meses planos en
     S/ 0.00 y luego una caída a −2,670.25 — se leía como un derrumbe y era
     el día en que empezó a registrar. */
  const primerAncla = [
    ...doc.accounts.filter((account) => isLive(account) && account.currency === currency).map((account) => account.openingAsOf),
    ...doc.creditCards.filter(isLive).map((card) => card.openingAsOf),
    ...(doc.loans ?? []).filter((loan) => isLive(loan) && loan.currency === currency).map((loan) => loan.openingAsOf),
    ...juntasOf(doc).filter((junta) => junta.currency === currency).map((junta) => junta.openingAsOf),
    ...(doc.assets ?? []).filter((asset) => isLive(asset) && asset.currency === currency).map((asset) => asset.valuations[0]?.date)
  ].filter(Boolean).sort(compareISO)[0];
  return {
    month,
    holdingsMinor,
    debtMinor,
    netWorthMinor: holdingsMinor - debtMinor,
    observed: primerAncla != null && compareISO(asOf, primerAncla) >= 0
  };
});

// Historical liquidity coverage. Each point divides spendable accounts by the
// average of up to three observed financial months. The current incomplete month
// is excluded from its own baseline so month-to-date spending cannot inflate the
// apparent runway. This is descriptive, not a universal emergency-fund target.
export const expenseCoverageTrend = (
  doc: ProfileDocument,
  anchorMonth: string,
  months = 12,
  currency = "PEN",
  today = todayISO()
): ExpenseCoveragePoint[] => Array.from({ length: months }, (_, index) => {
  const month = monthKeyOf(addMonths(`${anchorMonth}-01`, index - months + 1));
  const period = financialMonthRange(month, doc.preferences.startDayOfMonth ?? 1);
  const incomplete = compareISO(period.endDate, today) >= 0;
  const baselineAnchor = incomplete ? monthKeyOf(addMonths(`${month}-01`, -1)) : month;
  const samples = Array.from({ length: 3 }, (_, sampleIndex) => {
    const sampleMonth = monthKeyOf(addMonths(`${baselineAnchor}-01`, sampleIndex - 2));
    return !isCompleteCycle(doc, sampleMonth) ? 0 : totals(doc, sampleMonth).expenseAccrualMinor[currency] ?? 0;
  }).filter((value) => value > 0);
  /* Sin un ciclo completo de referencia, el ritmo del que corre, desde su primera
     semana: antes, el alquiler del primer día daba un gasto mensual enorme. Quien
     empieza a registrar a mitad de ciclo lleva los días desde su primer registro. */
  const firstOn = month === anchorMonth && incomplete ? doc.movements.reduce((first, m) => (isLive(m) && compareISO(m.date, first) < 0 ? m.date : first), today) : period.startDate;
  const elapsed = daysBetween(compareISO(firstOn, period.startDate) > 0 ? firstOn : period.startDate, today) + 1;
  const paceMinor = month === anchorMonth && incomplete && elapsed >= 7
    ? Math.max(0, Math.round((totals(doc, month).expenseAccrualMinor[currency] ?? 0) * (daysBetween(period.startDate, period.endDate) + 1) / elapsed))
    : 0;
  const averageExpenseMinor = samples.length
    ? Math.round(samples.reduce((sum, value) => sum + value, 0) / samples.length)
    : paceMinor;
  const liquidMinor = liquidBalancesByCurrency(doc, analyticalMonthAsOf(doc, month, today))[currency] ?? 0;
  return {
    month,
    liquidMinor,
    averageExpenseMinor,
    coverageMonths: averageExpenseMinor > 0 ? Math.max(0, liquidMinor / averageExpenseMinor) : null,
    baselineMonths: samples.length
  };
});

export interface KnownCashEvent {
  id: string;
  date: string;
  label: string;
  amountMinor: Minor;
  kind: "income" | "expense" | "cardDue" | "houseContribution";
  /** Una fecha que ya pasó sin confirmarse. Entra HOY, porque la plata o sigue
   *  debiéndose o sigue por llegar; `dueOn` guarda la fecha original. */
  overdue?: boolean;
  dueOn?: string;
  /** Con varios estados o cuotas vencidos: cuántos, y la fecha del último. */
  overdueCount?: number;
  lastDueOn?: string;
  /** La tarjeta o el préstamo de una deuda vencida. */
  debt?: "card" | "loan";
  /** Un pago a una persona: tiene día, pero no vence. */
  flexible?: boolean;
  /** Una tarjeta vencida con algún pago después del cierre, pero no entero. */
  partlyPaid?: boolean;
  /** Depende de que otra persona ponga su parte ese día: todavía no está en la
   *  cuenta común y no se puede sacar. */
  awaitsDeposit?: boolean;
  /** Lo que se cobra en otra moneda, antes de convertirlo con tu tipo de cambio. */
  original?: { amountMinor: Minor; currency: string; rate: number };
  /** El fijo que confirma un movimiento anotado con fecha futura. */
  ruleId?: string;
}

/* Cómo se nombra cada evento conocido.
 *
 * Vive junto al tipo y no en la pantalla porque la pantalla lo tenía escrito
 * a mano: `kindLabel: "Pago de tarjeta"` para TODOS los eventos, incluidos
 * los ingresos. En el libro de prueba de la demo, un sueldo —«EMPRESA»,
 * +S/ 2,900.00— salía rotulado «Pago de tarjeta», y la línea de código
 * siguiente ya distinguía `event.kind === "income"` para pintarlo en verde:
 * el dato estaba ahí y el rótulo no lo miraba. */
export const knownCashEventKindLabel = (kind: KnownCashEvent["kind"]): string =>
  kind === "income" ? "Ingreso previsto" : kind === "cardDue" ? "Pago de tarjeta" : kind === "houseContribution" ? "Tu parte del ciclo" : "Salida prevista";

export interface KnownCashForecastPoint {
  date: string;
  balanceMinor: Minor;
  incomeMinor: Minor;
  outflowMinor: Minor;
  eventCount: number;
}

export interface KnownCashForecast {
  fromDate: string;
  toDate: string;
  openingBalanceMinor: Minor;
  points: KnownCashForecastPoint[];
  events: KnownCashEvent[];
}

// A deliberately conservative cash projection: closed card statements plus the DATED
// recurring rules the user has declared (sueldo, alquiler, recibos). It does not guess
// flexible spending, exchange rates, future card purchases, or investment returns —
// only money whose date and amount are already known.
/** Hasta cuántos días de atraso un ingreso fijo sin anotar sigue contando como
 *  plata por llegar. Pasado eso, lo honesto es no prometerla. */
const LATE_INCOME_DAYS = 7;

/** Lo cerrado que todavía no vence, cada estado en su fecha de pago. Casi siempre
 *  es uno solo. Son dos cuando el último cerró antes de que venciera el anterior,
 *  como en una tarjeta que cierra y se paga el mismo día del mes: ese día el
 *  estado recién cerrado salía «por pagar hoy» y al siguiente saltaba un mes. */
export const closedPaymentsAhead = (doc: ProfileDocument, card: CreditCard, today: string, currency: string): { date: string; amountMinor: Minor }[] => {
  const overdueMinor = overdueStatement(doc, card.id, today, currency)?.amountMinor ?? 0;
  const totalMinor = Math.max(0, currentStatementBalance(doc, card.id, today, currency) - overdueMinor);
  if (totalMinor === 0) return [];
  const last = cardLastClose(card, today);
  const previous = cardLastClose(card, addDays(last, -1));
  const [lastDue, previousDue] = [cardDueForClose(card, last), cardDueForClose(card, previous)];
  const inTime = (due: string) => compareISO(due, today) >= 0;
  if (!inTime(lastDue)) return [{ date: nextDueDate(doc, card.id, today) ?? lastDue, amountMinor: totalMinor }];
  if (!inTime(previousDue) || previousDue === lastDue) return [{ date: lastDue, amountMinor: totalMinor }];
  // Los pagos van primero a lo más viejo: lo que falta del anterior es lo cobrado hasta su cierre menos todo lo pagado.
  const { charges, paidMinor } = cardAllocation(doc, card.id, currency, today);
  const billedMinor = [...cardOpeningParts(doc, card, currency), ...charges]
    .reduce((sum, part) => compareISO(part.billedOn, previous) <= 0 ? sum + part.amountMinor : sum, 0);
  const previousMinor = Math.min(totalMinor, Math.max(0, billedMinor - paidMinor - overdueMinor));
  return [{ date: previousDue, amountMinor: previousMinor }, { date: lastDue, amountMinor: totalMinor - previousMinor }]
    .filter((payment) => payment.amountMinor > 0).sort((a, b) => compareISO(a.date, b.date));
};

/** El libro sin los pagos de una tarjeta anotados con fecha que todavía no llega:
 *  ese dinero no salió de la cuenta y hasta ese día el estado se sigue debiendo.
 *  Si no, dejar anotado hoy el pago del 28 subía lo disponible en ese monto. */
const withoutScheduledPayments = (doc: ProfileDocument, cardId: string, today: string): ProfileDocument => {
  const scheduled = (m: Movement) => m.kind === "transfer" && isLive(m) && compareISO(m.date, today) > 0 && legIs(m.to, "card", cardId, doc);
  return doc.movements.some(scheduled) ? { ...doc, movements: doc.movements.filter((m) => !scheduled(m)) } : doc;
};

interface ScheduledPayment extends Pick<TransferMovement, "date"> {
  amountMinor: Minor;
  createdAt?: number;
  excessTo?: TransferMovement["excessTo"];
  /** Las cuotas de tarjeta que quita, por fecha de pago. */
  prepaid?: ReadonlyMap<string, Minor>;
}
/** Los pagos de una deuda anotados para después, desde una cuenta de `currency`. */
const scheduledPayments = (doc: ProfileDocument, kind: "card" | "loan", id: string, today: string, currency: string): (ScheduledPayment & { createdAt: number })[] =>
  liveMovements(doc).filter((m): m is TransferMovement => m.kind === "transfer" && compareISO(m.date, today) > 0 && legIs(m.to, kind, id, doc) && ledgerCurrency(doc, m.to) === currency
    && m.from.kind === "account" && ledgerCurrency(doc, m.from) === currency)
    .map(({ date, amountMinor, createdAt, excessTo }) => ({ date, amountMinor, createdAt, excessTo })).sort((a, b) => compareISO(a.date, b.date) || a.createdAt - b.createdAt);

/** Los pagos anotados para después, cada uno con las cuotas que quitará ese día:
 *  las mismas que quita al registrarse (`allocatePayments`). */
const quotasPrepaidBy = (doc: ProfileDocument, card: CreditCard, lane: string, today: string, scheduled: readonly (ScheduledPayment & { createdAt: number })[]): ScheduledPayment[] => {
  const dueOf = new Map<string, string>(cardCharges(doc, card.id, lane).flatMap((charge) => charge.installment && (!charge.absorbed || charge.carried) ? [[`${charge.movementId}:${charge.installment.index}`, cardDueForClose(card, charge.billedOn)] as const] : []));
  let made = paymentsToCard(doc, card, lane, today);
  let before = allocatePayments(doc, card, lane, made, today).cuts;
  return scheduled.map((payment) => {
    made = [...made, { date: payment.date, createdAt: payment.createdAt, excessTo: payment.excessTo, minor: payment.amountMinor }];
    const after = allocatePayments(doc, card, lane, made, today).cuts;
    const prepaid = new Map<string, Minor>();
    for (const [key, minor] of after) {
      const due = dueOf.get(key);
      const extra = minor - (before.get(key) ?? 0);
      if (due && extra > 0) prepaid.set(due, (prepaid.get(due) ?? 0) + extra);
    }
    before = after;
    return { ...payment, prepaid };
  });
};

/** Lo que un pago anotado para después pasa de lo que ya se debe ese día. También
 *  sale de la cuenta, y baja lo que se debía después: sin esto, el saldo previsto
 *  caía recién el día del pago. */
const paymentsBeyondDues = <T extends { date: string; amountMinor: Minor; aside?: boolean }>(dues: readonly T[], payments: readonly ScheduledPayment[]): { dues: T[]; beyond: { date: string; amountMinor: Minor }[] } => {
  const left = dues.map((due) => due.amountMinor);
  const order = dues.map((_, index) => index).sort((a, b) => compareISO(dues[a]!.date, dues[b]!.date));
  const cut = dues.map(() => 0);
  const beyond = payments.flatMap(({ date, amountMinor, prepaid }) => {
    let rest = amountMinor;
    let extra = 0;
    // Las cuotas que el pago quita son las suyas, casi siempre las últimas; el resto va a lo más próximo.
    for (const [dueDate, minor] of prepaid ?? []) {
      const index = dues.findIndex((due) => due.date === dueDate);
      const used = index < 0 ? 0 : Math.min(rest, minor, left[index]!);
      if (used <= 0) continue;
      left[index]! -= used;
      cut[index]! += used;
      rest -= used;
      extra += used;
    }
    for (const index of order) {
      const used = Math.min(rest, left[index]!);
      left[index]! -= used;
      rest -= used;
      // Lo que va aparte no estaba restado: su pago sale entero ese día.
      if (!dues[index]!.aside && compareISO(dues[index]!.date, date) <= 0) continue;
      cut[index]! += used;
      extra += used;
    }
    return extra + rest > 0 ? [{ date, amountMinor: extra + rest }] : [];
  });
  return { dues: dues.map((due, index) => cut[index] ? { ...due, amountMinor: due.amountMinor - cut[index]! } : due).filter((due) => due.amountMinor > 0), beyond };
};

/** Un ingreso mensual o semanal cuya fecha pasó se espera hasta que se registre,
 *  se omita o llegue (o se registre) su siguiente fecha: olvidarlo a los siete días movía lo
 *  disponible de un día para otro sin que nada pasara. Lo anterior al último
 *  saldo indicado de su cuenta ya está en ese saldo. */
export const stillAwaited = (doc: ProfileDocument, rule: RecurringRule, date: string, dates: readonly string[], confirmed: { has(date: string): boolean }, today: string): boolean => {
  if (compareISO(date, addDays(today, -LATE_INCOME_DAYS)) >= 0) return true;
  if (rule.cadence === "yearly" || dates.some((other) => compareISO(other, date) > 0 && (compareISO(other, today) <= 0 || confirmed.has(other)))) return false;
  const account = accountById(doc, rule.accountId ?? "");
  return !account || (compareISO(date, account.openingAsOf) >= 0 && !(account.checkpoints ?? []).some((point) => compareISO(point.date, date) > 0 && compareISO(point.date, today) <= 0));
};

/** Los pagos que ya tiene una tarjeta: el estado cerrado que todavía no vence y
 *  el abierto, con los consumos anotados hasta hoy. De una compra en cuotas
 *  entra sólo la que trae cada estado. Lo vencido va aparte
 *  (`overdueStatement`). Una sola cuenta para la proyección y lo disponible. */
export interface CardPaymentAhead { date: string; amountMinor: Minor; open: boolean }
export const cardPaymentsAhead = memoLibro((book: ProfileDocument, card: CreditCard, fromDate: string, currency: string): CardPaymentAhead[] => {
  const doc = withoutScheduledPayments(book, card.id, fromDate);
  if (!nextDueDate(doc, card.id, fromDate)) return [];
  const openClose = compareISO(cardCloseOf(card, fromDate), fromDate) > 0
    ? cardCloseOf(card, fromDate)
    : cardCloseOf(card, addDays(fromDate, 1));
  const openDue = cardDueForClose(card, openClose);
  const openMinor = nextStatementAccruing(doc, card.id, fromDate, currency);
  const payments: CardPaymentAhead[] = closedPaymentsAhead(doc, card, fromDate, currency).map((payment) => ({ ...payment, open: false }));
  const shared = payments.find((payment) => payment.date === openDue);
  if (shared) shared.amountMinor += openMinor;
  else payments.push({ date: openDue, amountMinor: openMinor, open: true });
  /* Las cuotas que vienen después: una por estado. Sin ellas, de una compra en
     seis cuotas sólo se veían las dos primeras y el resto del año parecía
     libre. Son las mismas líneas de `futureInstallmentBalance`, por fecha. */
  const nextClose = cardCloseOf(card, fromDate);
  const future = new Map<string, Minor>();
  for (const line of [...cardAllocation(doc, card.id, currency, fromDate).charges, ...cardOpeningParts(doc, card, currency)]) {
    if (compareISO(line.billedOn, nextClose) <= 0) continue;
    const due = cardDueForClose(card, line.billedOn);
    future.set(due, (future.get(due) ?? 0) + line.amountMinor);
  }
  /* Lo que quedó a favor y pasa del estado abierto cubre primero lo más próximo:
     quitarlo del final dejaba el mes siguiente por pagar y saltaba un mes al cerrar. */
  let covered = [...future.values()].reduce((sum, minor) => sum + Math.max(0, minor), 0) - futureInstallmentBalance(doc, card.id, fromDate, currency);
  for (const [date, minor] of [...future].sort(([a], [b]) => compareISO(a, b))) {
    const used = Math.min(covered, Math.max(0, minor));
    covered -= used;
    const amountMinor = Math.max(0, minor) - used;
    const same = payments.find((payment) => payment.date === date);
    if (same) same.amountMinor += amountMinor;
    else payments.push({ date, amountMinor, open: false });
  }
  const scheduled = scheduledPayments(book, "card", card.id, fromDate, currency);
  if (scheduled.length === 0) return payments.filter((payment) => payment.amountMinor > 0);
  const vencido = overdueStatement(doc, card.id, fromDate, currency);
  const late: CardPaymentAhead & { aside?: boolean } = { date: fromDate, amountMinor: vencido?.amountMinor ?? 0, open: false, aside: vencido?.aside };
  const { dues, beyond } = paymentsBeyondDues<CardPaymentAhead & { aside?: boolean }>([late, ...payments], quotasPrepaidBy(book, card, currency, fromDate, scheduled));
  const ahead = dues.filter((due) => due !== late && !due.aside);
  for (const { date, amountMinor } of beyond) {
    const same = ahead.findIndex((payment) => payment.date === date);
    if (same >= 0) ahead[same] = { ...ahead[same]!, amountMinor: ahead[same]!.amountMinor + amountMinor, open: false };
    else ahead.push({ date, amountMinor, open: false });
  }
  return ahead;
});

/** Los fijos que se cobran a una tarjeta y todavía no tienen su consumo: cada
 *  uno saldrá de la cuenta el día en que se paga el estado que lo cobre. Cuando
 *  el consumo se registra, ya viene dentro del pago de la tarjeta. */
export const cardRuleEvents = (doc: ProfileDocument, fromDate: string, horizonDays: number, currency: string): KnownCashEvent[] => {
  const toDate = addDays(fromDate, horizonDays);
  const floor = duesFloor(fromDate);
  const events = doc.recurringRules.filter((rule) => isLive(rule) && rule.type === "expense" && rule.paymentMethod === "credit" && rule.amountMinor > 0 && !isUndatedRule(rule)).flatMap((rule) => {
    const card = doc.creditCards.find((candidate) => candidate.id === rule.cardId && isLive(candidate));
    if (!card || recurringRuleCurrency(doc, rule) !== currency) return [];
    const dates = recurringOccurrenceDates(rule, toDate).filter((date) => compareISO(date, floor) >= 0);
    const confirmed = confirmedRecurrenceDates(doc, rule, dates);
    const amountOn = dueAmountOf(doc, rule);
    return dates.filter((date) => !confirmed.has(date)).map((date) => {
      const due = cardDueForClose(card, cardCloseOf(card, compareISO(date, fromDate) < 0 ? fromDate : date));
      return { id: `cardrule:${rule.id}:${card.id}:${date}`, date: due, label: `${rule.label} (${card.name})`, amountMinor: amountOn(date), kind: "cardDue" as const, cardId: card.id };
    }).filter((event) => compareISO(event.date, toDate) <= 0);
  }).sort((a, b) => compareISO(a.date, b.date));
  /* El saldo a favor de la tarjeta (una devolución de algo ya pagado) cubre
     primero los cobros que vienen: esos no salen de la cuenta. */
  const credit = new Map<string, Minor>();
  return events.flatMap(({ cardId, ...event }) => {
    const left = credit.get(cardId) ?? Math.max(0, -cardDebt(doc, cardId, fromDate, currency));
    const covered = Math.min(left, event.amountMinor);
    credit.set(cardId, left - covered);
    return event.amountMinor > covered ? [{ ...event, amountMinor: event.amountMinor - covered }] : [];
  });
};

export const knownCashForecast = memoLibro((
  doc: ProfileDocument,
  fromDate = todayISO(),
  horizonDays = 30,
  currency = "PEN",
  /** Salidas conocidas que viven en OTRO libro: el abono a la casa está
   *  acordado en el libro compartido, pero la plata sale de tus cuentas. */
  extraEvents: KnownCashEvent[] = []
): KnownCashForecast => {
  const toDate = addDays(fromDate, horizonDays);
  let events: KnownCashEvent[] = extraEvents.filter((event) => compareISO(event.date, fromDate) >= 0 && compareISO(event.date, toDate) <= 0);

  /* Lo que vence HOY también cuenta: el saldo de hoy todavía no lo tiene.
   *
   * Dos pagos posibles por tarjeta: el del estado ya cerrado y el del estado
   * abierto, que cierra en el próximo corte. Con 30 días casi nunca cabía el
   * segundo; hasta el sueldo del mes que viene, sí. Y cuando corte y pago están
   * cerca (cierra el 25, paga el 5), la próxima fecha de pago ES la del estado
   * abierto: sólo con lo ya cerrado, ese pago salía en cero. Lo abierto lleva
   * sólo los consumos registrados hasta hoy, y así lo dice. */
  for (const card of doc.creditCards.filter(isLive)) {
    if (!nextDueDate(doc, card.id, fromDate)) continue;
    /* El estado ya cerrado cuyo vencimiento PASÓ sin pagarse se debe hoy: es
       atrasado, igual que un fijo atrasado. Antes viajaba al próximo
       vencimiento y la proyección lo daba por pagable el mes siguiente (D11). */
    const vencido = overdueStatement(withoutScheduledPayments(doc, card.id, fromDate), card.id, fromDate, currency);
    if (vencido && !vencido.aside) {
      events.push({ id: `card:${card.id}:${fromDate}:${currency}:atrasado`, date: fromDate, dueOn: vencido.dueOn, lastDueOn: vencido.lastDueOn, overdueCount: vencido.statements, debt: "card", overdue: true, ...(vencido.partlyPaid ? { partlyPaid: true } : {}), label: `Pago ${card.name} (vencido)`, amountMinor: vencido.amountMinor, kind: "cardDue" });
    }
    for (const { date, amountMinor, open } of cardPaymentsAhead(doc, card, fromDate, currency)) {
      if (compareISO(date, fromDate) < 0 || compareISO(date, toDate) > 0) continue;
      events.push({ id: `card:${card.id}:${date}:${currency}`, date, label: open ? `Pago ${card.name} (consumos hasta hoy)` : `Pago ${card.name}`, amountMinor, kind: "cardDue" });
    }
  }

  // Loan installments: dated, agreed, and not optional. What was paid ahead of the next
  // due date is this installment paid early, not an extra payment.
  for (const loan of (doc.loans ?? []).filter(isLive)) {
    if (loan.currency !== currency || (loan.installmentMinor <= 0 && !loan.openingOverdue && !loan.schedule)) continue;
    let remaining = loanBalance(doc, loan.id, fromDate);
    /* Las cuotas que ya vencieron sin pago se deben hoy, como la tarjeta
       vencida: antes la proyección empezaba en la próxima y las perdía. */
    const vencidas = overdueInstallments(doc, loan.id, fromDate);
    if (vencidas) {
      events.push({ id: `loan:${loan.id}:${fromDate}:atrasado`, date: fromDate, dueOn: vencidas.dueOn, lastDueOn: vencidas.lastDueOn, overdueCount: vencidas.installments, debt: "loan", overdue: true, label: loan.agreement || loan.schedule ? `${loanDueLabel(loan)} (vencido)` : `Cuota ${loan.name} (vencida)`, amountMinor: vencidas.amountMinor, kind: "expense" });
      remaining -= vencidas.amountMinor;
    }
    if (loan.agreement) {
      for (const due of agreementReading(doc, loan.id, fromDate)?.dues ?? []) {
        if (due.pendingMinor <= 0 || compareISO(due.date, fromDate) < 0 || compareISO(due.date, toDate) > 0) continue;
        events.push({ id: `loan:${loan.id}:${due.date}`, date: due.date, label: loanDueLabel(loan), amountMinor: due.pendingMinor, kind: "expense" });
      }
      continue;
    }
    if (loan.schedule) {
      for (const due of loanSchedule(doc, loan, fromDate)) {
        const past = compareISO(due.date, fromDate) < 0;
        if (due.pendingMinor <= 0 || (past && !isFlexible(loan)) || compareISO(due.date, toDate) > 0) continue;
        events.push({ id: `loan:${loan.id}:${due.date}`, date: past ? fromDate : due.date, label: loanDueLabel(loan), amountMinor: due.pendingMinor, kind: "expense", ...(isFlexible(loan) ? { flexible: true } : {}) });
      }
      continue;
    }
    const firstDue = loan.installmentMinor > 0 ? nextLoanDueDate(doc, loan.id, fromDate) : undefined;
    if (!firstDue) continue;
    let ahead = loanPaidAhead(doc, loan, fromDate);
    for (let index = 0; index < 12 && remaining > 0; index += 1) {
      const due = dayInMonthOf(addMonths(firstDue, index), loan.dueDay);
      if (compareISO(due, toDate) > 0) break;
      const installment = loanInstallmentOn(loan, due);
      const covered = Math.min(ahead, installment);
      ahead -= covered;
      const amountMinor = Math.min(installment - covered, remaining);
      if (amountMinor > 0) {
        events.push({ id: `loan:${loan.id}:${due}`, date: due, label: `Cuota ${loan.name}${isEstimatedInstallment(loan, due) ? " (estimada)" : ""}`, amountMinor, kind: "expense" });
        remaining -= amountMinor;
      }
    }
  }

  // Un pago de préstamo anotado para después que pasa de lo que se debe ese día.
  for (const loan of (doc.loans ?? []).filter(isLive)) {
    const scheduled = scheduledPayments(doc, "loan", loan.id, fromDate, currency).filter((payment) => compareISO(payment.date, toDate) <= 0);
    if (scheduled.length === 0) continue;
    const isDue = (event: KnownCashEvent) => event.id.startsWith(`loan:${loan.id}:`);
    const { dues, beyond } = paymentsBeyondDues(events.filter(isDue), scheduled);
    events = [...events.filter((event) => !isDue(event)), ...dues,
      ...beyond.map(({ date, amountMinor }, index) => ({ id: `loan:${loan.id}:${date}:pago${index}`, date, label: `Pago ${loan.name}`, amountMinor, kind: "expense" as const }))];
  }

  /* Cuotas de una junta: la pendiente se resta hoy, hasta pagarla o descontarla
     del pozo. El pozo no entra: no es seguro cuándo llega ni cuánto. */
  for (const { junta, cuota } of juntaDues(doc, fromDate, toDate)) {
    if (junta.currency !== currency) continue;
    const late = compareISO(cuota.date, fromDate) < 0;
    events.push({ id: `junta:${junta.id}:${cuota.date}`, date: late ? fromDate : cuota.date, ...(late ? { dueOn: cuota.date } : {}), label: juntaCuotaLabel(junta, cuota), amountMinor: cuota.pendingMinor, kind: "expense", flexible: true });
  }

  // Recurring rules. An expense rule paid by CARD is skipped: its money leaves the
  // account through the card's statement, which is already an event above, and
  // counting both would double-charge the same sol.
  const confirming = new Map<string, string>();
  for (const rule of doc.recurringRules.filter(isLive)) {
    if (rule.amountMinor <= 0) continue;
    if (rule.type === "expense" && rule.paymentMethod === "credit") continue;
    /* Sin día no hay fecha que proyectar: una bolsa mensual se va gastando, no
       vence. Fecharla en su inicio acumulaba «atrasadas» hoy (D7), mientras
       `upcomingDues` ya la saltaba con la misma regla. */
    if (isUndatedRule(rule)) continue;
    // A rule has no currency of its own: it inherits the account it moves money
    // through. Without an account there is no cash line to project, and including it
    // in every currency made a soles rule show up as dollars.
    const ruleAccount = accountById(doc, rule.accountId ?? "");
    // Lo que entra a la CTS o a detracciones no está en el saldo de partida: tampoco lo sube.
    if (ruleAccount?.currency !== currency || !isLiquid(ruleAccount)) continue;
    /* Lo ya confirmado —cobrado, pagado u omitido— ya está en el saldo o no
       va a ocurrir: sumarlo otra vez en su fecha era contarlo dos veces. Y lo
       que pasó SIN confirmarse no desaparece: un gasto atrasado se sigue
       debiendo y entra hoy. Un ingreso atrasado, hasta que llegue su siguiente
       fecha (`stillAwaited`). */
    const dates = recurringOccurrenceDates(rule, toDate).filter((date) => compareISO(date, duesFloor(fromDate, rule.type)) >= 0);
    const confirmed = recurrenceMatches(doc, rule, dates);
    for (const match of confirmed.values()) if ("movementId" in match) confirming.set(match.movementId, rule.id);
    const amountOn = dueAmountOf(doc, rule);
    for (const date of dates) {
      if (confirmed.has(date)) continue;
      if (compareISO(date, fromDate) > 0) {
        events.push({ id: `rule:${rule.id}:${date}`, date, label: rule.label, amountMinor: amountOn(date), kind: rule.type });
        continue;
      }
      if (rule.type === "income" && !stillAwaited(doc, rule, date, dates, confirmed, fromDate)) continue;
      const overdue = compareISO(date, fromDate) < 0;
      events.push({ id: `rule:${rule.id}:${date}`, date: fromDate, dueOn: date, overdue, label: rule.label, amountMinor: amountOn(date), kind: rule.type });
    }
  }

  /* Lo que ya está anotado con una fecha que todavía no llega. El saldo de hoy
     no lo cuenta (aún no pasó) y su fijo ya está confirmado, así que sin esto
     desaparecía: registrar hoy el alquiler que vence en cinco días subía lo
     disponible en S/ 1,500 hasta el día del pago. De los ingresos, sólo el que
     confirma un fijo: uno suelto que todavía no llega no se promete (estudio,
     2026-10-03). Los pagos de tarjeta y de préstamo ya están arriba. Una
     transferencia cuenta si saca el dinero de lo disponible: el aporte a la casa
     anotado con la fecha del 30 dejaba de restarse al guardarlo. */
  const liquidHere = (ref: LedgerRef) => {
    const account = ref.kind === "account" && (ref.profileId == null || ref.profileId === doc.profileId) ? accountById(doc, ref.id) : undefined;
    return account != null && isLive(account) && account.currency === currency && isLiquid(account);
  };
  for (const m of liveMovements(doc)) {
    if (compareISO(m.date, fromDate) <= 0 || compareISO(m.date, toDate) > 0) continue;
    if (m.kind === "transfer") {
      if (m.to.kind === "card" || m.to.kind === "loan" || !liquidHere(m.from) || liquidHere(m.to)) continue;
      const toHouse = m.to.profileId != null && m.to.profileId !== doc.profileId;
      events.push({ id: `mov:${m.id}`, date: m.date, label: m.note?.trim() || (toHouse ? "Aporte a la casa" : "Transferencia"), amountMinor: m.amountMinor, kind: toHouse ? "houseContribution" : "expense" });
      continue;
    }
    if (m.kind === "expense" ? m.paymentMethod !== "debit" || Boolean(m.refundOf) : !confirming.has(m.id)) continue;
    const account = accountById(doc, m.accountId ?? "");
    if (!account || !isLive(account) || account.currency !== currency || !isLiquid(account)) continue;
    const label = m.note?.trim() || (m.kind === "income" ? doc.incomeSources.find((source) => source.id === m.sourceId)?.name : doc.categories.find((category) => category.id === m.categoryId)?.name) || (m.kind === "income" ? "Ingreso" : "Gasto");
    const ruleId = confirming.get(m.id);
    events.push({ id: `mov:${m.id}`, date: m.date, label, amountMinor: m.amountMinor, kind: m.kind, ...(ruleId ? { ruleId } : {}) });
  }

  events.sort((a, b) => compareISO(a.date, b.date) || a.label.localeCompare(b.label, "es"));
  const eventsByDate = new Map<string, KnownCashEvent[]>();
  for (const event of events) eventsByDate.set(event.date, [...(eventsByDate.get(event.date) ?? []), event]);

  const openingBalanceMinor = liquidBalancesByCurrency(doc, fromDate)[currency] ?? 0;
  let balanceMinor = openingBalanceMinor;
  const points: KnownCashForecastPoint[] = [];
  for (const date of datesInRange(fromDate, toDate)) {
    const dateEvents = eventsByDate.get(date) ?? [];
    const incomeMinor = dateEvents.filter((event) => event.kind === "income").reduce((sum, event) => sum + event.amountMinor, 0);
    const outflowMinor = dateEvents.filter((event) => event.kind !== "income").reduce((sum, event) => sum + event.amountMinor, 0);
    balanceMinor += incomeMinor - outflowMinor;
    points.push({ date, balanceMinor, incomeMinor, outflowMinor, eventCount: dateEvents.length });
  }

  return { fromDate, toDate, openingBalanceMinor, points, events };
});

/* El «mes» de la app es el CICLO que el usuario declara (`startDayOfMonth`),
 * no el mes calendario (Gonzalo, 2026-09-22). Cada punto es el cierre de un
 * ciclo —el actual, hoy— y lleva la clave del ciclo. Con inicio el día 1 es
 * exactamente el fin de mes de antes. */
const cycleCloses = (doc: ProfileDocument, months: number, today: string): Array<{ month: string; asOf: string }> => {
  const startDay = doc.preferences.startDayOfMonth ?? 1;
  const current = financialMonthKeyOf(today, startDay);
  return Array.from({ length: months }, (_, index) => {
    const back = months - 1 - index;
    const month = monthKeyOf(addMonths(`${current}-01`, -back));
    const end = financialMonthRange(month, startDay).endDate;
    return { month, asOf: back === 0 || compareISO(end, today) > 0 ? today : end };
  });
};

// Net worth at each cycle close for the last `months` (current cycle uses today).
export const netWorthTrend = (doc: ProfileDocument, months = 6, currency = "PEN", today = todayISO()): TrendValue[] =>
  cycleCloses(doc, months, today).map(({ month, asOf }) => ({ month, minor: netWorthByCurrency(doc, asOf)[currency] ?? 0 }));

// Card debt at each cycle close for the last `months` (current cycle uses today).
export const cardDebtTrend = (doc: ProfileDocument, cardId: string, months = 6, today = todayISO(), currency?: string): TrendValue[] =>
  cycleCloses(doc, months, today).map(({ month, asOf }) => ({ month, minor: cardDebt(doc, cardId, asOf, currency) }));

export interface SpendingPace {
  spentMinor: Minor; // accrual expense so far this month
  projectedMinor: Minor; // linear projection to month close
  averageMinor: Minor; // average monthly expense (baseline)
  pacePercent: number; // projected / average * 100 (100 = on your usual pace)
  daysElapsed: number;
  daysInMonth: number;
  /** Months OTHER than this one that the baseline rests on. */
  baselineMonths: number;
  /** False when there is no earlier month, which makes `pacePercent` a comparison of
   *  the month against itself: the average IS this month's spend, so the projection
   *  beats it simply because the month has not finished. That produced "167% over the
   *  house's pace" on a ledger one week old — not a missing number, a confident wrong
   *  one, which is worse. A newly created household is ALWAYS in this state. */
  comparable: boolean;
}

// Spending pace + projected close for a month, vs. the user's average monthly spend.
export const spendingPace = (doc: ProfileDocument, monthKey: string, currency = "PEN", today = todayISO()): SpendingPace => {
  const period = financialMonthToDate(monthKey, doc.preferences.startDayOfMonth ?? 1, today);
  const spent = totals(doc, monthKey).expenseAccrualMinor[currency] ?? 0;
  const daysInMonth = datesInRange(period.startDate, period.endDate).length;
  const daysElapsed = period.hasStarted ? datesInRange(period.startDate, period.visibleEndDate).length : 0;
  const projected = daysElapsed > 0 ? Math.round((spent / daysElapsed) * daysInMonth) : 0;
  // A la fecha que se pregunta: el mes que corre no puede ser su propia referencia.
  const average = averageMonthlyExpense(doc, today)[currency] ?? 0;
  const baselineMonths = activeMonths(doc).filter((key) => key !== monthKey).length;
  return {
    spentMinor: spent,
    projectedMinor: projected,
    averageMinor: average,
    pacePercent: average > 0 ? Math.round((projected / average) * 100) : 0,
    daysElapsed,
    daysInMonth,
    baselineMonths,
    comparable: baselineMonths > 0 && average > 0
  };
};

// Expense amount per hour of day (0..23), for a month or all-time. Only movements
// that carry a `time` are counted; the rest surface as "sin hora" upstream.
export const expensesByHour = (doc: ProfileDocument, monthKey?: string, currency = "PEN"): Minor[] => {
  const buckets = new Array<Minor>(24).fill(0);
  const movements = monthKey ? movementsForMonth(doc, monthKey) : liveMovements(doc);
  for (const m of movements) {
    if (m.kind !== "expense" || !m.time) continue;
    if (movementCurrency(doc, m) !== currency) continue;
    const hour = Number(m.time.slice(0, 2));
    if (Number.isInteger(hour) && hour >= 0 && hour < 24) buckets[hour] += m.amountMinor * expenseSign(m);
  }
  return buckets;
};

export interface MonthComparison {
  currency: string;
  thisMonthMinor: Minor;
  lastMonthMinor: Minor;
  averageMinor: Minor;
  deltaPercent: number; // this vs last, signed
  /** Whether there WAS a previous month at all.
   *
   *  Without it, "last month S/ 0" reads as "you spent nothing last month" when the
   *  truth is that there was no last month. The first is a fact about their spending;
   *  the second is a fact about the app, and confusing the two is how a tool tells a
   *  small lie on its very first screen. */
  hasPreviousMonth: boolean;
}

// This month's expense vs. last month vs. the running average, per base currency.
export const monthComparison = (doc: ProfileDocument, monthKey: string, currency = "PEN"): MonthComparison => {
  const thisMonth = totals(doc, monthKey).expenseAccrualMinor[currency] ?? 0;
  const prevKey = monthKeyOf(addMonths(`${monthKey}-15`, -1));
  const lastMonth = totals(doc, prevKey).expenseAccrualMinor[currency] ?? 0;
  const average = averageMonthlyExpense(doc)[currency] ?? 0;
  const deltaPercent = lastMonth > 0 ? Math.round(((thisMonth - lastMonth) / lastMonth) * 100) : 0;
  return {
    currency,
    thisMonthMinor: thisMonth,
    lastMonthMinor: lastMonth,
    averageMinor: average,
    deltaPercent,
    hasPreviousMonth: activeMonths(doc).some((key) => key < monthKey)
  };
};

/** La moneda de una regla recurrente: la de la cuenta que mueve. Sin cuenta viva
 *  no hay línea de caja que proyectar, y la regla no entra en el pronóstico. */
export const recurringRuleCurrency = (doc: ProfileDocument, rule: RecurringRule): string | undefined =>
  doc.accounts.find((account) => account.id === rule.accountId)?.currency
  /* Un fijo pagado con tarjeta va en la moneda que cobra esa tarjeta: Claude
     en dólares con la Visa Oro se mostraba como S/ (2026-12-12). */
  ?? (rule.cardId ? rule.cardCurrency ?? doc.creditCards.find((card) => card.id === rule.cardId)?.currency : undefined);

/** La moneda en la que se suma el resumen de Recurrentes: la de la primera regla
 *  que declara cuenta, y PEN cuando no hay ninguna.
 *
 *  Vivía en línea en la vista, con un `!` que afirmaba que siempre hay una regla
 *  con cuenta. No la hay: un perfil CON cuentas y SIN reglas —el estado de
 *  cualquiera antes de crear la primera— hacía que `find` devolviera `undefined`
 *  y la pantalla se quedaba en blanco. Sin cuentas no se caía, porque el `find`
 *  interno no llegaba a ejecutar su callback: por eso ningún gate lo vio. */
export const summaryCurrencyOf = (doc: ProfileDocument, rules: readonly RecurringRule[]): string => {
  /* La de una regla CON CUENTA: una pagada con la tarjeta en dólares no debe
     pasar todo el resumen a dólares. */
  const accountCurrency = (rule: RecurringRule) => doc.accounts.find((account) => account.id === rule.accountId)?.currency;
  const withAccount = rules.find(accountCurrency);
  return (withAccount && accountCurrency(withAccount)) ?? rules.map((rule) => recurringRuleCurrency(doc, rule)).find(Boolean) ?? "PEN";
};

export interface RecurringMonthlySummary {
  currency: string;
  monthlyMinor: Minor;
  /** Cuántas reglas entraron en la cifra y cuántas hay en total. */
  countedRules: number;
  totalRules: number;
}

/* El equivalente mensual de un conjunto de reglas, y SOBRE CUÁNTAS se calculó.
 *
 * Semanal × 52 ÷ 12, anual ÷ 12, mensual tal cual, para que las tres se puedan
 * comparar y sumar sin mentir. Dos monedas nunca se suman: la cifra es de una
 * sola, y por eso hace falta decir cuántas reglas quedaron fuera. La casilla
 * decía «Equivalente mensual de TODAS tus reglas» mientras sumaba una sola
 * moneda; sembrando una regla de USD 500 junto a la de S/ 2,900 de la demo,
 * la cifra seguía siendo S/ 2,900 y los quinientos dólares no aparecían.
 *
 * Una regla SIN cuenta no declara moneda; se cuenta en la del resumen, que es
 * lo mismo que hacía la vista, porque excluirla escondería una expectativa
 * declarada sólo por no haber elegido de dónde sale. */
export const recurringMonthlySummary = (doc: ProfileDocument, all: readonly RecurringRule[], today = todayISO()): RecurringMonthlySummary => {
  // Lo que ya terminó no se paga más: sumarlo inflaba «Gastos fijos al mes».
  const rules = all.filter((rule) => !ruleHasEnded(rule, today));
  const currency = summaryCurrencyOf(doc, rules);
  const counted = rules.filter((rule) => (recurringRuleCurrency(doc, rule) ?? currency) === currency);
  const perMonth = (rule: RecurringRule): Minor =>
    rule.cadence === "weekly" ? Math.round((rule.amountMinor * 52) / 12)
      : rule.cadence === "yearly" ? Math.round(rule.amountMinor / 12)
        : rule.amountMinor;
  return {
    currency,
    monthlyMinor: counted.reduce((sum, rule) => sum + perMonth(rule), 0),
    countedRules: counted.length,
    totalRules: rules.length
  };
};

// ---- reglas de autocategorización ------------------------------------------------

/** Minúsculas y sin tildes: «Tambo», «TAMBO» y «tambó» son la misma tienda. */
export const normalizeForMatch = memoPorTexto((value: string): string => value
  .normalize("NFD")
  .replace(/\p{Diacritic}/gu, "")
  .toLocaleLowerCase("es-PE")
  .replace(/\s+/g, " ")
  .trim());

/** El texto de una regla cuenta como palabra entera, o como inicio de palabra
 *  desde cinco letras: «gas» no es «Gastos», y «farma» sí es «Farmacia». El
 *  número pegado de una sucursal no cuenta: «oxxo» es «OXXO1234». */
export const coincideConRegla = (texto: string, regla: string): boolean => {
  const limpio = (valor: string) => normalizeForMatch(valor).replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const aguja = limpio(regla);
  if (!aguja) return false;
  const donde = ` ${limpio(texto)} `;
  return new RegExp(` ${aguja}[\\d ]`).test(donde) || (aguja.length >= 5 && donde.includes(` ${aguja}`));
};

/** La regla que decide la categoría de una descripción, si alguna aplica. Gana
 *  la coincidencia más LARGA: «tambo gas» antes que «tambo». Sólo reglas cuya
 *  categoría sigue viva, para no proponer algo que ya no se puede elegir. */
export const categoryRuleFor = (doc: ProfileDocument, description: string, type: CategoryRule["type"]): CategoryRule | undefined => {
  const text = normalizeForMatch(description);
  if (!text) return undefined;
  const alive = (id: string) => type === "expense"
    ? doc.categories.some((c) => c.id === id && c.deletedAt == null && !c.archived)
    : doc.incomeSources.some((source) => source.id === id && source.deletedAt == null && !source.archived);
  return (doc.categoryRules ?? [])
    .filter((rule) => rule.deletedAt == null && rule.type === type && alive(rule.categoryId))
    .filter((rule) => coincideConRegla(text, rule.match))
    .sort((a, b) => normalizeForMatch(b.match).length - normalizeForMatch(a.match).length)[0];
};

/* U8.5: la moneda en que se escribe el monto de una recurrente. Es la de la
   cuenta elegida (la misma regla que recurringRuleCurrency); sin cuenta
   —pagada con tarjeta—, la de la regla o la primera cuenta del libro. */
export const monedaParaRegla = (doc: ProfileDocument, accountId: string, rule?: RecurringRule): string =>
  doc.accounts.find((account) => account.id === accountId)?.currency
  ?? (rule ? recurringRuleCurrency(doc, rule) : undefined)
  ?? doc.accounts.find(isLive)?.currency
  ?? "PEN";
