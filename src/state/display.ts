// View-model layer (Phase B): maps the v3 store document to the simple display
// shapes the existing screens render, so the UI runs on the new unified ledger
// without every screen re-learning the model. Transfers are excluded from these
// income/expense views (Phase C surfaces them in Crédito/Cuentas/Ahorros). Amounts
// are shown in major units (display only); the store keeps integer-minor truth.

import { colorVar, iconComponentFor } from "../lib/categoryVisual";
import type { Category, IncomeSource, ProfileDocument } from "../data/model";
import { monthlyTrend as monthlyTrendSelector } from "../data/selectors";
import { parseMoneyToMinor, toMajor } from "../data/money";
import type { MovementInput } from "../data/validate";

const CUR = "PEN";

export type IconComponent = ReturnType<typeof iconComponentFor>;

export interface DisplayCategory {
  id: string;
  name: string;
  color: string;
  icon: IconComponent;
  emoji?: string;
  budget?: number; // major units
  isIncome: boolean; // true for income sources (shown when registering income)
}

export interface DisplayTx {
  id: string;
  description: string;
  amount: number; // major, positive
  type: "income" | "expense";
  behavior?: "fixed" | "flexible";
  categoryId: string; // expense category id, or income source id
  date: string;
  note?: string;
}

export interface TrendPoint {
  month: string; // short label
  income: number;
  expense: number;
}

const liveVisible = <T extends { deletedAt?: number; archived?: boolean }>(r: T): boolean => r.deletedAt == null && !r.archived;

const toDisplayCategory = (c: Category): DisplayCategory => ({
  id: c.id,
  name: c.name,
  color: colorVar(c.colorRole),
  icon: iconComponentFor(c.iconKey),
  emoji: c.emoji,
  budget: c.budgetMinor != null ? toMajor(c.budgetMinor, CUR) : undefined,
  isIncome: false
});

const sourceToDisplayCategory = (s: IncomeSource): DisplayCategory => ({
  id: s.id,
  name: s.name,
  color: colorVar(s.colorRole ?? "income"),
  icon: iconComponentFor(s.iconKey ?? "income"),
  emoji: s.emoji,
  isIncome: true
});

// Income sources first, then expense categories (both as DisplayCategory).
export const displayCategories = (doc: ProfileDocument): DisplayCategory[] => [
  ...doc.incomeSources.filter(liveVisible).map(sourceToDisplayCategory),
  ...doc.categories
    .filter(liveVisible)
    .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))
    .map(toDisplayCategory)
];

export const displayTransactions = (doc: ProfileDocument): DisplayTx[] => {
  const catName = new Map(doc.categories.map((c) => [c.id, c.name]));
  const srcName = new Map(doc.incomeSources.map((s) => [s.id, s.name]));
  const out: DisplayTx[] = [];
  for (const m of doc.movements) {
    if (m.deletedAt != null || m.kind === "transfer") continue;
    if (m.kind === "income") {
      out.push({ id: m.id, description: m.note ?? srcName.get(m.sourceId) ?? "Ingreso", amount: toMajor(m.amountMinor, CUR), type: "income", categoryId: m.sourceId, date: m.date, note: m.note });
    } else {
      out.push({ id: m.id, description: m.note ?? catName.get(m.categoryId) ?? "Gasto", amount: toMajor(m.amountMinor, CUR), type: "expense", behavior: m.behavior, categoryId: m.categoryId, date: m.date, note: m.note });
    }
  }
  return out.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
};

const MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const monthLabel = (ym: string): string => MONTHS[Number(ym.slice(5, 7)) - 1] ?? ym;

export const displayTrend = (doc: ProfileDocument): TrendPoint[] =>
  monthlyTrendSelector(doc, 6)
    .filter((p) => p.currency === CUR)
    .map((p) => ({ month: monthLabel(p.month), income: toMajor(p.incomeMinor, CUR), expense: toMajor(p.expenseMinor, CUR) }));

// ---- formatters (es-PE / PEN) --------------------------------------------------

export const currency = new Intl.NumberFormat("es-PE", { style: "currency", currency: "PEN" });
export const compactCurrency = new Intl.NumberFormat("es-PE", { style: "currency", currency: "PEN", notation: "compact", maximumFractionDigits: 1 });
export const dateLabel = new Intl.DateTimeFormat("es-PE", { day: "2-digit", month: "short" });

// ---- form → store input --------------------------------------------------------

export interface MovementForm {
  description: string;
  amount: string; // raw user string
  type: "income" | "expense";
  behavior: "fixed" | "flexible";
  categoryId: string; // expense category id, or income source id
  date: string;
}

// Build a store MovementInput from the simple dialog form. Phase B routes every
// expense as debit from the first account and every income into it; Phase C adds
// the payment-method / account / card pickers.
export const buildMovementInput = (form: MovementForm, doc: ProfileDocument): MovementInput | { error: string } => {
  const amountMinor = parseMoneyToMinor(form.amount, CUR);
  if (amountMinor == null || amountMinor <= 0) return { error: "Ingresa un monto mayor que cero." };
  const account = doc.accounts.find(liveVisible);
  if (!account) return { error: "No hay una cuenta disponible para registrar el movimiento." };
  const note = form.description.trim() || undefined;
  if (form.type === "income") {
    return { kind: "income", amountMinor, date: form.date, note, accountId: account.id, sourceId: form.categoryId };
  }
  return { kind: "expense", amountMinor, date: form.date, note, paymentMethod: "debit", accountId: account.id, categoryId: form.categoryId, behavior: form.behavior };
};
