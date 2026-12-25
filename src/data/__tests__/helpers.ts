// Test factories: build precise ProfileDocuments and movements without the store.
import {
  SCHEMA_VERSION,
  type Account,
  type CreditCard,
  type ExpenseMovement,
  type IncomeMovement,
  type LedgerRef,
  type ProfileDocument,
  type SavingsAllocation,
  type SavingsGoal,
  type TransferMovement
} from "../model";

export const T0 = 1_700_000_000_000;

let n = 0;
export const uid = (): string => `x${n++}`;

export const emptyDoc = (over: Partial<ProfileDocument> = {}): ProfileDocument => ({
  profileId: "p1",
  movements: [],
  accounts: [],
  creditCards: [],
  loans: [],
  paymentInstruments: [],
  savingsGoals: [],
  savingsAllocations: [],
  incomeSources: [],
  categories: [],
  categoryGroups: [],
  recurringRules: [],
  householdPlan: [],
  householdAgreements: [],
  categoryRules: [],
  assets: [],
  movementComments: [],
  refundNotices: [],
  juntas: [],
  preferences: { motion: true, compact: false, startDayOfMonth: 1, updatedAt: T0 },
  meta: { updatedAt: T0, schemaVersion: SCHEMA_VERSION },
  ...over
});

export const account = (id: string, currency = "PEN", openingBalanceMinor = 0): Account => ({
  id,
  name: id,
  kind: "bank",
  currency,
  openingBalanceMinor,
  openingAsOf: "2026-01-01",
  colorRole: "other",
  iconKey: "bank",
  updatedAt: T0
});

export const card = (id: string, over: Partial<CreditCard> = {}): CreditCard => ({
  id,
  name: id,
  currency: "PEN",
  creditLimitMinor: 100_000,
  closingDay: 15,
  dueDay: 5,
  openingDebtMinor: 0,
  openingAsOf: "2026-01-01",
  colorRole: "debt",
  iconKey: "card",
  updatedAt: T0,
  ...over
});

export const goal = (id: string, over: Partial<SavingsGoal> = {}): SavingsGoal => ({
  id,
  name: id,
  currency: "PEN",
  targetAmountMinor: 100_000,
  targetMode: "fixed",
  funding: "earmark",
  colorRole: "savings",
  iconKey: "goal",
  updatedAt: T0,
  ...over
});

export const allocation = (goalId: string, amountMinor: number, date = "2026-07-05"): SavingsAllocation => ({
  id: uid(),
  goalId,
  amountMinor,
  date,
  updatedAt: T0
});

export const income = (o: Partial<IncomeMovement> & { amountMinor: number; accountId: string; sourceId: string }): IncomeMovement => ({
  kind: "income",
  id: o.id ?? uid(),
  amountMinor: o.amountMinor,
  date: o.date ?? "2026-07-01",
  note: o.note,
  accountId: o.accountId,
  sourceId: o.sourceId,
  categoryId: o.categoryId,
  incomeKind: o.incomeKind,
  extraordinary: o.extraordinary,
  recurringRuleId: o.recurringRuleId,
  createdAt: T0,
  updatedAt: o.updatedAt ?? T0,
  deletedAt: o.deletedAt
});

export const expense = (o: Partial<ExpenseMovement> & { amountMinor: number }): ExpenseMovement => ({
  kind: "expense",
  id: o.id ?? uid(),
  amountMinor: o.amountMinor,
  date: o.date ?? "2026-07-01",
  time: o.time,
  note: o.note,
  paymentMethod: o.paymentMethod ?? "debit",
  accountId: o.accountId,
  cardId: o.cardId,
  cardCurrency: o.cardCurrency,
  paymentMedium: o.paymentMedium,
  instrumentId: o.instrumentId,
  categoryId: o.categoryId ?? "food",
  behavior: o.behavior ?? "flexible",
  installments: o.installments,
  splits: o.splits,
  refundOf: o.refundOf,
  reimbursable: o.reimbursable,
  paidBy: o.paidBy,
  // Y12: también lo descartaba, y la prueba de que ninguna referencia local
  // cruza a la casa nunca miró `paidWith.ownerProfileId` (ni su `ref`).
  paidWith: o.paidWith,
  split: o.split,
  // El helper los descartaba, así que cualquier prueba sobre un adelanto medía un
  // gasto SIN los campos del adelanto y pasaba por la razón equivocada.
  advanceFor: o.advanceFor,
  // Lo mismo con el vínculo a la regla recurrente: sin él, una prueba sobre
  // «este gasto cumple la regla» medía un gasto suelto. Volvió a morder.
  recurringRuleId: o.recurringRuleId,
  forHousehold: o.forHousehold,
  linkId: o.linkId,
  createdAt: T0,
  updatedAt: o.updatedAt ?? T0,
  deletedAt: o.deletedAt
});

export const transfer = (o: Partial<TransferMovement> & { amountMinor: number; from: LedgerRef; to: LedgerRef }): TransferMovement => ({
  kind: "transfer",
  id: o.id ?? uid(),
  amountMinor: o.amountMinor,
  date: o.date ?? "2026-07-01",
  from: o.from,
  to: o.to,
  amountToMinor: o.amountToMinor,
  goalId: o.goalId,
  createdAt: T0,
  updatedAt: o.updatedAt ?? T0,
  deletedAt: o.deletedAt
});

/** Un movimiento sin efecto en gastos ni ingresos, cada diez días: esos meses se registraron enteros. */
export const registrado = (accountId: string, ...months: string[]): TransferMovement[] => months.flatMap((month) =>
  ["01", "11", "21"].map((day) => transfer({ amountMinor: 1, date: `${month}-${day}`, from: ref("account", accountId), to: ref("account", accountId) })));

export const ref = (kind: LedgerRef["kind"], id: string): LedgerRef => ({ kind, id });
