// Domain view-models (Phase C): derive the Cuentas / Crédito / Ahorros / Análisis
// sections from the pure selectors, per currency, formatted for display. All numbers
// are computed here from the store document — nothing is stored.

import { colorVar, iconComponentFor } from "../lib/categoryVisual";
import type { AccountKind, Liquidity, ProfileDocument } from "../data/model";
import { formatMoney, type Minor } from "../data/money";
import { todayISO } from "../data/dates";
import {
  accountBalance,
  availableCredit,
  availableReal,
  balancesByCurrency,
  cardDebt,
  cardDebtTrend,
  currentStatementBalance,
  netWorthByCurrency,
  nextDueDate,
  nextStatementAccruing,
  overcommittedSavings,
  goalProgress,
  totals,
  utilization
} from "../data/selectors";

const live = <T extends { deletedAt?: number; archived?: boolean }>(r: T): boolean => r.deletedAt == null && !r.archived;

export type IconComponent = ReturnType<typeof iconComponentFor>;

export interface CurrencyAmount {
  currency: string;
  minor: Minor;
  label: string;
}
const asCurrencyAmounts = (totals: Record<string, Minor>): CurrencyAmount[] =>
  Object.entries(totals).map(([currency, minor]) => ({ currency, minor, label: formatMoney(minor, currency) }));

// ---- Cuentas -------------------------------------------------------------------

const ACCOUNT_KIND_LABEL: Record<AccountKind, string> = { bank: "Banco", wallet: "Billetera", cash: "Efectivo" };
const LIQUIDITY_LABEL: Record<Liquidity, string> = {
  sueldo: "Sueldo",
  cts: "CTS (intangible)",
  detracciones: "Detracciones",
  ahorro: "Ahorro",
  wallet: "Billetera",
  efectivo: "Efectivo"
};

export interface AccountView {
  id: string;
  name: string;
  bankName?: string;
  kind: AccountKind;
  kindLabel: string;
  liquidityLabel?: string;
  linkedAccountName?: string;
  emoji?: string;
  icon: IconComponent;
  color: string;
  currency: string;
  balanceMinor: Minor;
  availableMinor: Minor;
  balanceLabel: string;
  availableLabel: string;
}

export const accountViews = (doc: ProfileDocument): AccountView[] => {
  const nameById = new Map(doc.accounts.map((a) => [a.id, a.name]));
  return doc.accounts.filter(live).map((a) => {
    const balanceMinor = accountBalance(doc, a.id);
    const availableMinor = availableReal(doc, a.id);
    return {
      id: a.id,
      name: a.name,
      bankName: a.bankName,
      kind: a.kind,
      kindLabel: ACCOUNT_KIND_LABEL[a.kind],
      liquidityLabel: a.liquidity ? LIQUIDITY_LABEL[a.liquidity] : undefined,
      linkedAccountName: a.linkedAccountId ? nameById.get(a.linkedAccountId) : undefined,
      emoji: a.emoji,
      icon: iconComponentFor(a.iconKey),
      color: colorVar(a.colorRole),
      currency: a.currency,
      balanceMinor,
      availableMinor,
      balanceLabel: formatMoney(balanceMinor, a.currency),
      availableLabel: formatMoney(availableMinor, a.currency)
    };
  });
};

export const netWorthView = (doc: ProfileDocument): CurrencyAmount[] => asCurrencyAmounts(netWorthByCurrency(doc));
export const balancesView = (doc: ProfileDocument): CurrencyAmount[] => asCurrencyAmounts(balancesByCurrency(doc));

// ---- Crédito -------------------------------------------------------------------

export interface CardView {
  id: string;
  name: string;
  issuerName?: string;
  emoji?: string;
  icon: IconComponent;
  color: string;
  currency: string;
  debtMinor: Minor;
  currentMinor: Minor;
  nextMinor: Minor;
  availableMinor: Minor;
  limitMinor: Minor;
  utilization: number; // 0..1+
  utilizationPercent: number;
  closingDay: number;
  dueDay: number;
  dueDate?: string;
  debtTrend: Minor[];
  debtLabel: string;
  currentLabel: string;
  nextLabel: string;
  availableLabel: string;
  limitLabel: string;
}

export const cardViews = (doc: ProfileDocument, today = todayISO()): CardView[] =>
  doc.creditCards.filter(live).map((c) => {
    const debtMinor = cardDebt(doc, c.id);
    const util = utilization(doc, c.id);
    return {
      id: c.id,
      name: c.name,
      issuerName: c.issuerName,
      emoji: c.emoji,
      icon: iconComponentFor(c.iconKey),
      color: colorVar(c.colorRole),
      currency: c.currency,
      debtMinor,
      currentMinor: currentStatementBalance(doc, c.id, today),
      nextMinor: nextStatementAccruing(doc, c.id, today),
      availableMinor: availableCredit(doc, c.id),
      limitMinor: c.creditLimitMinor,
      utilization: util,
      utilizationPercent: Math.round(util * 100),
      closingDay: c.closingDay,
      dueDay: c.dueDay,
      dueDate: nextDueDate(doc, c.id, today),
      debtTrend: cardDebtTrend(doc, c.id, 6, today).map((v) => v.minor),
      debtLabel: formatMoney(debtMinor, c.currency),
      currentLabel: formatMoney(currentStatementBalance(doc, c.id, today), c.currency),
      nextLabel: formatMoney(nextStatementAccruing(doc, c.id, today), c.currency),
      availableLabel: formatMoney(availableCredit(doc, c.id), c.currency),
      limitLabel: formatMoney(c.creditLimitMinor, c.currency)
    };
  });

// ---- Ahorros -------------------------------------------------------------------

export interface GoalView {
  id: string;
  name: string;
  emoji?: string;
  icon: IconComponent;
  color: string;
  currency: string;
  funding: "earmark" | "backed";
  backingAccountId?: string;
  shared?: boolean;
  targetDate?: string;
  reservedMinor: Minor;
  targetMinor: Minor;
  percent: number;
  reservedLabel: string;
  targetLabel: string;
  monthlyNeededLabel?: string; // to reach the target by targetDate
}

const monthsUntil = (targetDate: string, today: string): number => {
  const [ty, tm] = today.split("-").map(Number);
  const [gy, gm] = targetDate.split("-").map(Number);
  return Math.max(1, (gy - ty) * 12 + (gm - tm));
};

export const goalViews = (doc: ProfileDocument): GoalView[] =>
  doc.savingsGoals.filter(live).map((g) => {
    const p = goalProgress(doc, g.id);
    const reservedMinor = p?.reservedMinor ?? 0;
    const targetMinor = p?.targetMinor ?? 0;
    const remaining = Math.max(0, targetMinor - reservedMinor);
    const monthlyNeededLabel = g.targetDate && remaining > 0 ? formatMoney(Math.round(remaining / monthsUntil(g.targetDate, todayISO())), g.currency) : undefined;
    return {
      id: g.id,
      name: g.name,
      emoji: g.emoji,
      icon: iconComponentFor(g.iconKey),
      color: colorVar(g.colorRole),
      currency: g.currency,
      funding: g.funding,
      backingAccountId: g.backingAccountId,
      shared: g.shared,
      targetDate: g.targetDate,
      reservedMinor,
      targetMinor,
      percent: p?.percent ?? 0,
      reservedLabel: formatMoney(reservedMinor, g.currency),
      targetLabel: formatMoney(targetMinor, g.currency),
      monthlyNeededLabel
    };
  });

export interface OvercommitView {
  accountId: string;
  accountName: string;
  earmarkedLabel: string;
  realLabel: string;
}
export const overcommitViews = (doc: ProfileDocument): OvercommitView[] =>
  overcommittedSavings(doc).map((o) => {
    const acc = doc.accounts.find((a) => a.id === o.accountId);
    const currency = acc?.currency ?? "PEN";
    return {
      accountId: o.accountId,
      accountName: acc?.name ?? o.accountId,
      earmarkedLabel: formatMoney(o.earmarkedMinor, currency),
      realLabel: formatMoney(o.realBalanceMinor, currency)
    };
  });

// ---- Análisis (accrual vs cash) ------------------------------------------------

export interface AccrualCashView {
  currency: string;
  accrualLabel: string;
  cashLabel: string;
  incomeLabel: string;
}
export const accrualVsCash = (doc: ProfileDocument, monthKey: string): AccrualCashView[] => {
  const t = totals(doc, monthKey);
  const currencies = new Set([...Object.keys(t.expenseAccrualMinor), ...Object.keys(t.cashOutMinor), ...Object.keys(t.incomeMinor)]);
  return [...currencies].map((currency) => ({
    currency,
    accrualLabel: formatMoney(t.expenseAccrualMinor[currency] ?? 0, currency),
    cashLabel: formatMoney(t.cashOutMinor[currency] ?? 0, currency),
    incomeLabel: formatMoney(t.incomeMinor[currency] ?? 0, currency)
  }));
};
