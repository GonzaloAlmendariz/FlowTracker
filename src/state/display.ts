// View-model layer (Phase B): maps the v3 store document to the simple display
// shapes the existing screens render, so the UI runs on the new unified ledger
// without every screen re-learning the model. Transfers are excluded from these
// income/expense views (Phase C surfaces them in Crédito/Cuentas/Ahorros). Amounts
// are shown in major units (display only); the store keeps integer-minor truth.

import { colorVar, iconComponentFor } from "../lib/categoryVisual";
import type { Category, IncomeKind, IncomeSource, PaymentMedium, ProfileDocument } from "../data/model";
import { monthlyTrend as monthlyTrendSelector } from "../data/selectors";
import { parseMoneyToMinor, toMajor } from "../data/money";
import type { MovementInput } from "../data/validate";

const CUR = "PEN";

export type IconComponent = ReturnType<typeof iconComponentFor>;

// Payment media (the instrument used), independent of the funding account.
// Payment media are the rails that move money OUT of an account (Yape/Plin/transfer/
// debit card). Cash is not a medium — paying cash uses the Efectivo account directly.
export const MEDIUM_OPTIONS: { value: PaymentMedium; label: string; emoji: string }[] = [
  { value: "transfer", label: "Transferencia", emoji: "🏦" },
  { value: "debit-card", label: "Tarjeta de débito", emoji: "💳" },
  { value: "yape", label: "Yape", emoji: "📲" },
  { value: "plin", label: "Plin", emoji: "📲" },
  { value: "other", label: "Otro", emoji: "•" }
];
const MEDIUM_LABEL = new Map(MEDIUM_OPTIONS.map((o) => [o.value, o.label]));
export const mediumLabel = (m?: PaymentMedium): string | undefined => (m ? MEDIUM_LABEL.get(m) ?? m : undefined);

// Income kinds. grati/CTS/utilidades/bono are extraordinary (1–2×/year), so they
// should be flagged apart from the regular monthly salary.
export const INCOME_KIND_OPTIONS: { value: IncomeKind; label: string; extraordinary: boolean }[] = [
  { value: "sueldo", label: "Sueldo", extraordinary: false },
  { value: "grati", label: "Gratificación", extraordinary: true },
  { value: "cts", label: "CTS", extraordinary: true },
  { value: "utilidades", label: "Utilidades", extraordinary: true },
  { value: "bono", label: "Bono", extraordinary: true },
  { value: "otro", label: "Otro", extraordinary: false }
];
const INCOME_KIND_LABEL = new Map(INCOME_KIND_OPTIONS.map((o) => [o.value, o.label]));
export const incomeKindLabel = (k?: IncomeKind): string | undefined => (k ? INCOME_KIND_LABEL.get(k) : undefined);
export const isExtraordinaryKind = (k?: IncomeKind): boolean => INCOME_KIND_OPTIONS.find((o) => o.value === k)?.extraordinary ?? false;

// Label for a spending-by-medium key (from selectors.spendingByMedium).
export const mediumKeyLabel = (key: string): string => {
  if (key === "credit") return "Crédito (tarjeta)";
  if (key === "debit") return "Débito (cuenta)";
  return mediumLabel(key as PaymentMedium) ?? key;
};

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
  time?: string;
  paymentMethod?: "debit" | "credit";
  accountId?: string;
  cardId?: string;
  medium?: PaymentMedium;
  paymentLabel?: string; // funding account (debit) / card (credit) / income destination
  mediumLabel?: string; // the instrument, when set (Yape, Plin, Transferencia…)
  incomeKind?: IncomeKind;
  extraordinary?: boolean;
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
  const accName = new Map(doc.accounts.map((a) => [a.id, a.name]));
  const cardName = new Map(doc.creditCards.map((c) => [c.id, c.name]));
  const out: DisplayTx[] = [];
  for (const m of doc.movements) {
    if (m.deletedAt != null || m.kind === "transfer") continue;
    if (m.kind === "income") {
      out.push({ id: m.id, description: m.note ?? srcName.get(m.sourceId) ?? "Ingreso", amount: toMajor(m.amountMinor, CUR), type: "income", categoryId: m.sourceId, date: m.date, note: m.note, time: m.time, accountId: m.accountId, medium: m.paymentMedium, paymentLabel: accName.get(m.accountId), mediumLabel: mediumLabel(m.paymentMedium), incomeKind: m.incomeKind, extraordinary: m.extraordinary });
    } else {
      const paymentLabel = m.paymentMethod === "credit" ? cardName.get(m.cardId ?? "") ?? "Tarjeta" : accName.get(m.accountId ?? "") ?? "Cuenta";
      out.push({ id: m.id, description: m.note ?? catName.get(m.categoryId) ?? "Gasto", amount: toMajor(m.amountMinor, CUR), type: "expense", behavior: m.behavior, categoryId: m.categoryId, date: m.date, note: m.note, time: m.time, paymentMethod: m.paymentMethod, accountId: m.accountId, cardId: m.cardId, medium: m.paymentMedium, paymentLabel, mediumLabel: mediumLabel(m.paymentMedium) });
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

export interface LedgerOption {
  id: string;
  name: string;
  emoji?: string;
}
export const accountOptions = (doc: ProfileDocument): LedgerOption[] =>
  doc.accounts.filter(liveVisible).map((a) => ({ id: a.id, name: a.bankName ? `${a.name} · ${a.bankName}` : a.name, emoji: a.emoji }));
export const cardOptions = (doc: ProfileDocument): LedgerOption[] =>
  doc.creditCards.filter(liveVisible).map((c) => ({ id: c.id, name: c.name, emoji: c.emoji }));
export const goalOptions = (doc: ProfileDocument): LedgerOption[] =>
  doc.savingsGoals.filter(liveVisible).map((g) => ({ id: g.id, name: g.name, emoji: g.emoji }));

export interface MovementForm {
  description: string;
  amount: string; // raw user string
  type: "income" | "expense";
  behavior: "fixed" | "flexible";
  categoryId: string; // expense category id, or income source id
  date: string;
  time?: string;
  paymentMethod: "debit" | "credit"; // expenses only
  accountId: string; // income destination, or expense debit account
  cardId: string; // expense credit card
  medium?: PaymentMedium; // instrument, independent of the account
  incomeKind?: IncomeKind; // income only
  extraordinary?: boolean; // income only (grati/CTS/…)
}

// Build a store MovementInput from the dialog form. Expenses can be debit (from an
// account) or credit (raising a card's debt); income lands in the chosen account.
export const buildMovementInput = (form: MovementForm, _doc: ProfileDocument): MovementInput | { error: string } => {
  const amountMinor = parseMoneyToMinor(form.amount, CUR);
  if (amountMinor == null || amountMinor <= 0) return { error: "Ingresa un monto mayor que cero." };
  const note = form.description.trim() || undefined;
  const time = form.time || undefined;
  const medium = form.medium || undefined;
  if (form.type === "income") {
    if (!form.accountId) return { error: "Elige la cuenta de destino." };
    return { kind: "income", amountMinor, date: form.date, time, note, accountId: form.accountId, sourceId: form.categoryId, paymentMedium: medium, incomeKind: form.incomeKind, extraordinary: form.extraordinary || undefined };
  }
  if (form.paymentMethod === "credit") {
    if (!form.cardId) return { error: "Elige la tarjeta de crédito." };
    return { kind: "expense", amountMinor, date: form.date, time, note, paymentMethod: "credit", cardId: form.cardId, categoryId: form.categoryId, behavior: form.behavior };
  }
  if (!form.accountId) return { error: "Elige la cuenta de débito." };
  return { kind: "expense", amountMinor, date: form.date, time, note, paymentMethod: "debit", accountId: form.accountId, categoryId: form.categoryId, behavior: form.behavior, paymentMedium: medium };
};
