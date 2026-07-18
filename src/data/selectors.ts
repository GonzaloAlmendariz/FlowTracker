// Pure financial selectors (ADR-0003) — the single source of truth for balances,
// composition, structure, trends, and forecasts. No React, fully unit-testable.
// Invariants: tombstoned records (deletedAt set) are excluded everywhere; every
// money aggregate is PER CURRENCY (never sums PEN+USD); TRANSFERS are never counted
// as income or expense (they move money, they don't create or destroy it). Balances
// are always derived here, never stored.

import type {
  Account,
  CreditCard,
  ExpenseMovement,
  LedgerRef,
  Movement,
  Preferences,
  ProfileDocument,
  SavingsGoal
} from "./model";
import { addToTotals, type CurrencyTotals, type Minor } from "./money";
import { addDays, addMonths, compareISO, dayInMonthOf, dayOfMonth, monthKeyOf, todayISO } from "./dates";

export const isLive = <T extends { deletedAt?: number }>(r: T): boolean => r.deletedAt == null;

const upTo = (asOf?: string) => (date: string) => (asOf ? compareISO(date, asOf) <= 0 : true);

const liveMovements = (doc: ProfileDocument): Movement[] => doc.movements.filter(isLive);
const accountById = (doc: ProfileDocument, id: string): Account | undefined => doc.accounts.find((a) => a.id === id);
const cardById = (doc: ProfileDocument, id: string): CreditCard | undefined => doc.creditCards.find((c) => c.id === id);
const goalById = (doc: ProfileDocument, id: string): SavingsGoal | undefined => doc.savingsGoals.find((g) => g.id === id);

// A refund expense returns money: it inverts sign everywhere (balance, debt, composition).
const expenseSign = (m: ExpenseMovement): 1 | -1 => (m.refundOf ? -1 : 1);

// A transfer leg belongs to this profile when it has no explicit foreign profileId.
const legIs = (ref: LedgerRef, kind: LedgerRef["kind"], id: string, doc: ProfileDocument): boolean =>
  ref.kind === kind && ref.id === id && (ref.profileId == null || ref.profileId === doc.profileId);

// The currency a movement is denominated in — inherited from the account/card it touches.
export const movementCurrency = (doc: ProfileDocument, m: Movement): string | undefined => {
  if (m.kind === "income") return accountById(doc, m.accountId)?.currency;
  if (m.kind === "expense") return m.paymentMethod === "debit" ? accountById(doc, m.accountId ?? "")?.currency : cardById(doc, m.cardId ?? "")?.currency;
  // transfer: denominated in the `from` leg's currency
  return ledgerCurrency(doc, m.from);
};

export const ledgerCurrency = (doc: ProfileDocument, ref: LedgerRef): string | undefined => {
  if (ref.kind === "account") return accountById(doc, ref.id)?.currency;
  if (ref.kind === "card") return cardById(doc, ref.id)?.currency;
  return goalById(doc, ref.id)?.currency;
};

// ---- accounts (ledger) ---------------------------------------------------------

// Derived current balance of one account at `asOf` (default: all time). Single currency.
export const accountBalance = (doc: ProfileDocument, accountId: string, asOf?: string): Minor => {
  const acc = accountById(doc, accountId);
  if (!acc) return 0;
  const within = upTo(asOf);
  let bal = acc.openingBalanceMinor;
  for (const m of liveMovements(doc)) {
    if (!within(m.date)) continue;
    if (m.kind === "income" && m.accountId === accountId) bal += m.amountMinor;
    else if (m.kind === "expense" && m.paymentMethod === "debit" && m.accountId === accountId) bal -= m.amountMinor * expenseSign(m);
    else if (m.kind === "transfer") {
      if (legIs(m.from, "account", accountId, doc)) bal -= m.amountMinor;
      if (legIs(m.to, "account", accountId, doc)) bal += m.amountToMinor ?? m.amountMinor;
    }
  }
  return bal;
};

export const balancesByCurrency = (doc: ProfileDocument, asOf?: string): CurrencyTotals => {
  const totals: CurrencyTotals = {};
  for (const acc of doc.accounts.filter(isLive)) addToTotals(totals, acc.currency, accountBalance(doc, acc.id, asOf));
  return totals;
};

// Sum of earmark reservations sitting in a given account (integrity: must not exceed balance).
export const earmarkedForAccount = (doc: ProfileDocument, accountId: string): Minor => {
  let sum = 0;
  for (const g of doc.savingsGoals.filter(isLive)) {
    if (g.funding !== "earmark" || g.backingAccountId !== accountId) continue;
    sum += goalReserved(doc, g.id);
  }
  return sum;
};

// Fixed commitments from recurring expense rules on this account whose dated occurrence
// this month is still ahead (committed but not yet spent) — used by availableReal.
const remainingFixedThisMonth = (doc: ProfileDocument, accountId: string, today = todayISO()): Minor => {
  let sum = 0;
  for (const r of doc.recurringRules.filter(isLive)) {
    if (r.type !== "expense" || r.accountId !== accountId || r.dueDay == null) continue;
    const due = dayInMonthOf(today, r.dueDay);
    if (compareISO(due, today) >= 0) sum += r.amountMinor;
  }
  return sum;
};

// The most useful number: what you can actually spend from this account right now.
export const availableReal = (doc: ProfileDocument, accountId: string, today = todayISO()): Minor =>
  accountBalance(doc, accountId) - earmarkedForAccount(doc, accountId) - remainingFixedThisMonth(doc, accountId, today);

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
    if (earmarked > real) out.push({ accountId: acc.id, earmarkedMinor: earmarked, realBalanceMinor: real });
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

// Accumulated debt: opening + credit charges − payments (transfers to the card), at `asOf`.
export const cardDebt = (doc: ProfileDocument, cardId: string, asOf?: string): Minor => {
  const card = cardById(doc, cardId);
  if (!card) return 0;
  const within = upTo(asOf);
  let debt = card.openingDebtMinor;
  for (const m of liveMovements(doc)) {
    if (!within(m.date)) continue;
    if (m.kind === "expense" && m.paymentMethod === "credit" && m.cardId === cardId) debt += m.amountMinor * expenseSign(m);
    else if (m.kind === "transfer" && legIs(m.to, "card", cardId, doc)) debt -= m.amountToMinor ?? m.amountMinor;
  }
  return debt;
};

export const utilization = (doc: ProfileDocument, cardId: string): number => {
  const card = cardById(doc, cardId);
  if (!card || card.creditLimitMinor <= 0) return 0;
  return cardDebt(doc, cardId) / card.creditLimitMinor;
};

export const availableCredit = (doc: ProfileDocument, cardId: string): Minor => {
  const card = cardById(doc, cardId);
  if (!card) return 0;
  return Math.max(0, card.creditLimitMinor - cardDebt(doc, cardId));
};

// "Pago de este mes": debt from statements that have already closed and remain unpaid.
export const currentStatementBalance = (doc: ProfileDocument, cardId: string, today = todayISO()): Minor => {
  const card = cardById(doc, cardId);
  if (!card) return 0;
  let closedCharges = 0;
  let payments = 0;
  for (const m of liveMovements(doc)) {
    if (m.kind === "expense" && m.paymentMethod === "credit" && m.cardId === cardId) {
      if (compareISO(statementCloseOf(m.date, card.closingDay), today) <= 0) closedCharges += m.amountMinor * expenseSign(m);
    } else if (m.kind === "transfer" && legIs(m.to, "card", cardId, doc) && compareISO(m.date, today) <= 0) {
      payments += m.amountToMinor ?? m.amountMinor;
    }
  }
  const debt = cardDebt(doc, cardId);
  return Math.max(0, Math.min(closedCharges - payments, debt));
};

// "Pago del próximo": debt still accruing in the open (not-yet-closed) statement.
export const nextStatementAccruing = (doc: ProfileDocument, cardId: string, today = todayISO()): Minor =>
  Math.max(0, cardDebt(doc, cardId) - currentStatementBalance(doc, cardId, today));

export const nextDueDate = (doc: ProfileDocument, cardId: string, today = todayISO()): string | undefined => {
  const card = cardById(doc, cardId);
  if (!card) return undefined;
  const thisMonth = dayInMonthOf(today, card.dueDay);
  return compareISO(thisMonth, today) >= 0 ? thisMonth : dayInMonthOf(addMonths(today, 1), card.dueDay);
};

// A card's own ledger: its charges (credit expenses from Gastos, tagged to the
// current or next statement) and its payments/advances (transfers to the card from
// Cuentas). This is what makes the Crédito section visibly talk to Gastos + Cuentas.
export interface CardEntry {
  id: string;
  date: string;
  label: string;
  amountMinor: Minor;
  type: "charge" | "payment";
  statement: "current" | "next";
  installments?: number;
}
export const cardLedger = (doc: ProfileDocument, cardId: string, today = todayISO()): CardEntry[] => {
  const card = cardById(doc, cardId);
  if (!card) return [];
  const catName = new Map(doc.categories.map((c) => [c.id, c.name]));
  const out: CardEntry[] = [];
  for (const m of liveMovements(doc)) {
    if (m.kind === "expense" && m.paymentMethod === "credit" && m.cardId === cardId) {
      const closed = compareISO(statementCloseOf(m.date, card.closingDay), today) <= 0;
      out.push({ id: m.id, date: m.date, label: m.note?.trim() || catName.get(m.categoryId) || "Consumo", amountMinor: m.amountMinor * expenseSign(m), type: "charge", statement: closed ? "current" : "next", installments: m.installments?.count });
    } else if (m.kind === "transfer" && legIs(m.to, "card", cardId, doc)) {
      out.push({ id: m.id, date: m.date, label: "Pago / adelanto", amountMinor: m.amountToMinor ?? m.amountMinor, type: "payment", statement: "current" });
    }
  }
  return out.sort((a, b) => compareISO(b.date, a.date));
};

// ---- savings -------------------------------------------------------------------

// Reserved/held toward a goal. earmark: sum of allocations (moves no money). backed:
// net of transfers into/out of the goal (real money that has left the account).
export const goalReserved = (doc: ProfileDocument, goalId: string): Minor => {
  const goal = goalById(doc, goalId);
  if (!goal) return 0;
  if (goal.funding === "earmark") {
    return doc.savingsAllocations.filter((a) => isLive(a) && a.goalId === goalId).reduce((s, a) => s + a.amountMinor, 0);
  }
  let held = 0;
  for (const m of liveMovements(doc)) {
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
  const percent = target > 0 ? Math.round((reserved / target) * 100) : 0;
  return { reservedMinor: reserved, targetMinor: target, percent, currency: goal.currency };
};

// ---- income / expense analytics ------------------------------------------------

export const movementsForMonth = (doc: ProfileDocument, monthKey: string): Movement[] =>
  liveMovements(doc).filter((m) => monthKeyOf(m.date) === monthKey);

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
      addToTotals(t.expenseAccrualMinor, cur, signed);
      addToTotals(m.behavior === "fixed" ? t.fixedMinor : t.flexibleMinor, cur, signed);
      if (m.paymentMethod === "debit") addToTotals(t.cashOutMinor, cur, signed);
    } else {
      // transfer: cash leaves your accounts when paying a card or funding savings.
      if (m.from.kind === "account" && (m.to.kind === "card" || m.to.kind === "savings")) {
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
    if (m.kind !== "expense") continue;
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
export const monthlyTrend = (doc: ProfileDocument, months = 6): MonthPoint[] => {
  const cells = new Map<string, { income: Minor; expense: Minor }>();
  for (const m of liveMovements(doc)) {
    if (m.kind === "transfer") continue;
    const cur = movementCurrency(doc, m);
    if (!cur) continue;
    const key = `${monthKeyOf(m.date)}|${cur}`;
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

export interface BudgetLine {
  id: string;
  usedMinor: Minor;
  budgetMinor: Minor;
  percent: number;
  over: boolean;
}
export const budgetPulse = (doc: ProfileDocument, monthKey: string): BudgetLine[] => {
  const used = new Map(byCategory(doc, monthKey).map((s) => [s.categoryId, s.amountMinor]));
  return doc.categories
    .filter((c) => isLive(c) && (c.budgetMinor ?? 0) > 0)
    .map((c) => budgetLine(c.id, used.get(c.id) ?? 0, c.budgetMinor ?? 0));
};
export const budgetPulseByGroup = (doc: ProfileDocument, monthKey: string): BudgetLine[] => {
  const used = new Map(byGroup(doc, monthKey).map((s) => [s.groupId, s.amountMinor]));
  return doc.categoryGroups
    .filter((g) => isLive(g) && (g.budgetMinor ?? 0) > 0)
    .map((g) => budgetLine(g.id, used.get(g.id) ?? 0, g.budgetMinor ?? 0));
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
export const netWorthByCurrency = (doc: ProfileDocument, asOf?: string): CurrencyTotals => {
  const totals: CurrencyTotals = {};
  for (const acc of doc.accounts.filter(isLive)) addToTotals(totals, acc.currency, accountBalance(doc, acc.id, asOf));
  for (const g of doc.savingsGoals.filter(isLive)) if (g.funding === "backed") addToTotals(totals, g.currency, goalReserved(doc, g.id));
  for (const card of doc.creditCards.filter(isLive)) addToTotals(totals, card.currency, -cardDebt(doc, card.id, asOf));
  return totals;
};

export interface ForecastItem {
  date: string;
  label: string;
  amountMinor: Minor;
  kind: "income" | "expense" | "cardDue";
}
// Upcoming dated obligations within the horizon: recurring rules with a due day, plus
// each card's next due date. "Esto se te viene."
export const cashFlowForecast = (doc: ProfileDocument, fromDate: string, horizonDays: number): ForecastItem[] => {
  const to = addDays(fromDate, horizonDays);
  const out: ForecastItem[] = [];
  for (const r of doc.recurringRules.filter(isLive)) {
    if (r.dueDay == null || r.cadence !== "monthly") continue;
    for (let mo = 0; mo <= monthsBetween(fromDate, to) + 1; mo++) {
      const date = dayInMonthOf(addMonths(fromDate, mo), r.dueDay);
      if (compareISO(date, fromDate) >= 0 && compareISO(date, to) <= 0) {
        out.push({ date, label: r.label, amountMinor: r.amountMinor, kind: r.type });
      }
    }
  }
  for (const card of doc.creditCards.filter(isLive)) {
    const due = nextDueDate(doc, card.id, fromDate);
    if (due && compareISO(due, to) <= 0) out.push({ date: due, label: `Pago ${card.name}`, amountMinor: currentStatementBalance(doc, card.id, fromDate), kind: "cardDue" });
  }
  return out.sort((a, b) => compareISO(a.date, b.date));
};

export interface DebtRow {
  cardId: string;
  dueDate?: string;
  currentMinor: Minor;
  utilization: number;
  availableMinor: Minor;
}
export const debtSchedule = (doc: ProfileDocument, today = todayISO()): DebtRow[] =>
  doc.creditCards.filter(isLive).map((card) => ({
    cardId: card.id,
    dueDate: nextDueDate(doc, card.id, today),
    currentMinor: currentStatementBalance(doc, card.id, today),
    utilization: utilization(doc, card.id),
    availableMinor: availableCredit(doc, card.id)
  }));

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

export const activeMonths = (doc: ProfileDocument): string[] =>
  [...new Set(liveMovements(doc).map((m) => monthKeyOf(m.date)))].sort();

// Average monthly accrual expense per currency, over the months that have data.
export const averageMonthlyExpense = (doc: ProfileDocument): CurrencyTotals => {
  const months = activeMonths(doc);
  const sum: CurrencyTotals = {};
  for (const m of liveMovements(doc)) {
    if (m.kind !== "expense") continue;
    const cur = movementCurrency(doc, m);
    if (!cur) continue;
    addToTotals(sum, cur, m.amountMinor * expenseSign(m));
  }
  const divisor = Math.max(1, months.length);
  const avg: CurrencyTotals = {};
  for (const [cur, total] of Object.entries(sum)) avg[cur] = Math.round(total / divisor);
  return avg;
};

// months spanned by [a, b], used only to bound the forecast occurrence loop
function monthsBetween(a: string, b: string): number {
  const [ay, am] = a.split("-").map(Number);
  const [by, bm] = b.split("-").map(Number);
  return (by - ay) * 12 + (bm - am);
}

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

// Expense by payment medium this month: credit (card), or the debit instrument
// (Yape/Plin/transfer/debit-card) or plain debit. Answers "how much via Yape?".
export const spendingByMedium = (doc: ProfileDocument, monthKey: string, currency = "PEN"): { key: string; amountMinor: Minor }[] => {
  const sums = new Map<string, Minor>();
  for (const m of movementsForMonth(doc, monthKey)) {
    if (m.kind !== "expense") continue;
    if (movementCurrency(doc, m) !== currency) continue;
    const key = m.paymentMethod === "credit" ? "credit" : m.paymentMedium ?? "debit";
    sums.set(key, (sums.get(key) ?? 0) + m.amountMinor * expenseSign(m));
  }
  return [...sums.entries()].map(([key, amountMinor]) => ({ key, amountMinor })).sort((a, b) => b.amountMinor - a.amountMinor);
};

// ---- time series (visualizations) ----------------------------------------------

export interface TrendValue {
  month: string; // YYYY-MM
  minor: Minor;
}

// Net worth at each month end for the last `months` (current month uses today).
export const netWorthTrend = (doc: ProfileDocument, months = 6, currency = "PEN", today = todayISO()): TrendValue[] => {
  const out: TrendValue[] = [];
  for (let i = months - 1; i >= 0; i--) {
    const monthDate = addMonths(today, -i);
    const asOf = i === 0 ? today : dayInMonthOf(monthDate, 31); // month end (clamped)
    out.push({ month: monthKeyOf(monthDate), minor: netWorthByCurrency(doc, asOf)[currency] ?? 0 });
  }
  return out;
};

// Card debt at each month end for the last `months` (current month uses today).
export const cardDebtTrend = (doc: ProfileDocument, cardId: string, months = 6, today = todayISO()): TrendValue[] => {
  const out: TrendValue[] = [];
  for (let i = months - 1; i >= 0; i--) {
    const monthDate = addMonths(today, -i);
    const asOf = i === 0 ? today : dayInMonthOf(monthDate, 31);
    out.push({ month: monthKeyOf(monthDate), minor: cardDebt(doc, cardId, asOf) });
  }
  return out;
};

export interface SpendingPace {
  spentMinor: Minor; // accrual expense so far this month
  projectedMinor: Minor; // linear projection to month close
  averageMinor: Minor; // average monthly expense (baseline)
  pacePercent: number; // projected / average * 100 (100 = on your usual pace)
  daysElapsed: number;
  daysInMonth: number;
}

// Spending pace + projected close for a month, vs. the user's average monthly spend.
export const spendingPace = (doc: ProfileDocument, monthKey: string, currency = "PEN", today = todayISO()): SpendingPace => {
  const spent = totals(doc, monthKey).expenseAccrualMinor[currency] ?? 0;
  const daysInMonth = Number(dayInMonthOf(`${monthKey}-01`, 31).slice(8, 10));
  const isCurrent = monthKeyOf(today) === monthKey;
  const daysElapsed = isCurrent ? Math.max(1, dayOfMonth(today)) : daysInMonth;
  const projected = Math.round((spent / daysElapsed) * daysInMonth);
  const average = averageMonthlyExpense(doc)[currency] ?? 0;
  return { spentMinor: spent, projectedMinor: projected, averageMinor: average, pacePercent: average > 0 ? Math.round((projected / average) * 100) : 0, daysElapsed, daysInMonth };
};

// Expense amount per hour of day (0..23), for a month or all-time. Only movements
// that carry a `time` are counted; the rest surface as "sin hora" upstream.
export const expensesByHour = (doc: ProfileDocument, monthKey?: string): Minor[] => {
  const buckets = new Array<Minor>(24).fill(0);
  for (const m of liveMovements(doc)) {
    if (m.kind !== "expense" || !m.time) continue;
    if (monthKey && monthKeyOf(m.date) !== monthKey) continue;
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
}

// This month's expense vs. last month vs. the running average, per base currency.
export const monthComparison = (doc: ProfileDocument, monthKey: string, currency = "PEN"): MonthComparison => {
  const thisMonth = totals(doc, monthKey).expenseAccrualMinor[currency] ?? 0;
  const prevKey = monthKeyOf(addMonths(`${monthKey}-15`, -1));
  const lastMonth = totals(doc, prevKey).expenseAccrualMinor[currency] ?? 0;
  const average = averageMonthlyExpense(doc)[currency] ?? 0;
  const deltaPercent = lastMonth > 0 ? Math.round(((thisMonth - lastMonth) / lastMonth) * 100) : 0;
  return { currency, thisMonthMinor: thisMonth, lastMonthMinor: lastMonth, averageMinor: average, deltaPercent };
};
