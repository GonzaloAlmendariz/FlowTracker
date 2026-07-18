// Pure financial selectors (ADR-0001) — the single source of truth for totals,
// composition, structure, and trends. No React, fully unit-testable. Tombstoned
// records (deletedAt set) are excluded everywhere.

import type { Category, ProfileDocument, Transaction } from "./model";

export const isLive = <T extends { deletedAt?: number }>(r: T): boolean => r.deletedAt == null;

export const monthKeyOf = (date: string): string => date.slice(0, 7); // YYYY-MM

export const liveTransactions = (doc: ProfileDocument): Transaction[] =>
  doc.transactions.filter(isLive);

export const liveCategories = (doc: ProfileDocument): Category[] =>
  doc.categories.filter((c) => isLive(c) && !c.archived);

export const transactionsForMonth = (doc: ProfileDocument, monthKey: string): Transaction[] =>
  liveTransactions(doc).filter((t) => monthKeyOf(t.date) === monthKey);

export interface Totals {
  income: number;
  expense: number;
  fixed: number;
  flexible: number;
  balance: number;
}

export const totals = (transactions: Transaction[]): Totals => {
  let income = 0;
  let expense = 0;
  let fixed = 0;
  for (const t of transactions) {
    if (t.type === "income") income += t.amount;
    else {
      expense += t.amount;
      if (t.behavior === "fixed") fixed += t.amount;
    }
  }
  return { income, expense, fixed, flexible: expense - fixed, balance: income - expense };
};

export interface CategorySlice {
  categoryId: string;
  amount: number;
}

// Expense composition by category, descending, tombstones excluded.
export const byCategory = (transactions: Transaction[]): CategorySlice[] => {
  const sums = new Map<string, number>();
  for (const t of transactions) {
    if (t.type !== "expense") continue;
    sums.set(t.categoryId, (sums.get(t.categoryId) ?? 0) + t.amount);
  }
  return [...sums.entries()]
    .map(([categoryId, amount]) => ({ categoryId, amount }))
    .sort((a, b) => b.amount - a.amount);
};

export const fixedVsFlexible = (transactions: Transaction[]): { fixed: number; flexible: number } => {
  const t = totals(transactions);
  return { fixed: t.fixed, flexible: t.flexible };
};

export interface MonthPoint {
  month: string; // YYYY-MM
  income: number;
  expense: number;
}

// Month-over-month trend across all live transactions, most recent last.
export const monthlyTrend = (doc: ProfileDocument, months = 6): MonthPoint[] => {
  const byMonth = new Map<string, { income: number; expense: number }>();
  for (const t of liveTransactions(doc)) {
    const key = monthKeyOf(t.date);
    const cell = byMonth.get(key) ?? { income: 0, expense: 0 };
    if (t.type === "income") cell.income += t.amount;
    else cell.expense += t.amount;
    byMonth.set(key, cell);
  }
  return [...byMonth.entries()]
    .sort((a, b) => (a[0] < b[0] ? -1 : 1))
    .slice(-months)
    .map(([month, v]) => ({ month, ...v }));
};

export interface BudgetLine {
  categoryId: string;
  used: number;
  budget: number;
  percent: number;
  remaining: number;
  over: boolean;
}

export const budgetPulse = (transactions: Transaction[], categories: Category[]): BudgetLine[] => {
  const spent = new Map(byCategory(transactions).map((s) => [s.categoryId, s.amount]));
  return categories
    .filter((c) => (c.budget ?? 0) > 0)
    .map((c) => {
      const used = spent.get(c.id) ?? 0;
      const budget = c.budget ?? 0;
      const percent = budget ? Math.round((used / budget) * 100) : 0;
      return { categoryId: c.id, used, budget, percent, remaining: budget - used, over: used > budget };
    });
};

export const availableMonths = (doc: ProfileDocument): string[] => {
  const set = new Set(liveTransactions(doc).map((t) => monthKeyOf(t.date)));
  return [...set].sort();
};
