// FlowTracker v3 domain model (ADR-0003). One unified ledger: a single `Movement`
// with a discriminated `kind` (income | expense | transfer). Double-entry is correct
// UNDERNEATH (a transfer touches two ledgers); the UI shows one simple movement on
// top. Money is integer minor units (see money.ts) and inherits currency from the
// account/card it touches — a Movement has no currency of its own.
//
// Every syncable record carries `id` + `updatedAt` (ms) + soft-delete `deletedAt`
// tombstone: the substrate for LWW sync (ADR-0002). Colors/icons are SEMANTIC KEYS
// (colorRole/iconKey) resolved to identity tokens at render time, plus an optional
// literal `emoji?` glyph — a rebrand never rewrites stored data.

import { toMinor, type Minor } from "./money";

export const SCHEMA_VERSION = 3 as const;

// ---- shared vocabularies -------------------------------------------------------

export type MovementKind = "income" | "expense" | "transfer";
export type ExpenseBehavior = "fixed" | "flexible";
export type PaymentMethod = "debit" | "credit"; // accounting split: draws from account vs raises card debt
// The INSTRUMENT used, INDEPENDENT of the funding account. e.g. an expense funded by
// the BCP soles account but paid via Yape → accountId = BCP, paymentMedium = "yape".
export type PaymentMedium = "transfer" | "debit-card" | "yape" | "plin" | "cash" | "other";
export type IncomeKind = "sueldo" | "grati" | "cts" | "utilidades" | "bono" | "otro";

export type AccountKind = "bank" | "wallet" | "cash";
// Liquidity restricts what counts toward "available real": CTS is intangible,
// detracciones are frozen, so they inform net worth but not spendable cash.
export type Liquidity = "sueldo" | "cts" | "detracciones" | "ahorro" | "wallet" | "efectivo";

export type GoalFunding = "earmark" | "backed";
export type GoalTargetMode = "fixed" | "monthsOfExpenses";

export type RecurringType = "income" | "expense";
export type Cadence = "monthly" | "weekly" | "yearly";

export type ProfileKind = "personal" | "shared";

// Semantic color role → resolved to a data-viz token by the presentation layer.
export type ColorRole =
  | "income" | "housing" | "food" | "transport" | "health" | "leisure"
  | "education" | "services" | "savings" | "debt" | "other" | "custom";

// Semantic icon key → resolved to a concrete icon (src/lib/icons) at render.
export type IconKey =
  | "income" | "housing" | "food" | "transport" | "health" | "leisure"
  | "education" | "services" | "savings" | "card" | "bank" | "wallet"
  | "cash" | "goal" | "other" | "custom";

// Common shape of every syncable record (used by merge/prune generically).
export interface Versioned {
  id: string;
  updatedAt: number;
  deletedAt?: number;
}

// ---- ledger references ---------------------------------------------------------

export type LedgerRefKind = "account" | "card" | "savings";

// A transfer leg points at one ledger. `profileId` is set only for cross-profile
// (shared) legs; omitted means "this profile".
export interface LedgerRef {
  kind: LedgerRefKind;
  id: string;
  profileId?: string;
}

// ---- movement (unified ledger) -------------------------------------------------

export interface Installments {
  count: number;
  startMonth: string; // YYYY-MM
  interestMinor?: Minor;
}

// One bank line split across several categories (splits sum to the movement amount).
export interface CategorySplit {
  categoryId: string;
  amountMinor: Minor;
}

// Shared-profile split of a movement across participants (by profileId).
export interface Split {
  mode: "even" | "custom";
  shares?: Record<string, number>; // profileId → weight (custom mode)
}

interface MovementBase extends Versioned {
  amountMinor: Minor; // integer > 0; the sign is implied by `kind`/leg
  date: string; // YYYY-MM-DD
  time?: string; // HH:MM — enables the hour heatmap
  note?: string;
  paidBy?: string; // shared profile: profileId of who paid
  split?: Split; // shared profile: how it splits
  createdAt: number;
}

export interface IncomeMovement extends MovementBase {
  kind: "income";
  accountId: string;
  sourceId: string;
  categoryId?: string;
  paymentMedium?: PaymentMedium; // how it arrived (transfer, Yape, cash…), independent of accountId
  incomeKind?: IncomeKind;
  extraordinary?: boolean; // grati/CTS/utilidades — de-seasonalizes the average
  grossAmountMinor?: Minor; // independents: gross before withholding (metadata)
  withholdingMinor?: Minor; // 4ta (8%) / 1ra (5%) retention (metadata)
}

export interface ExpenseMovement extends MovementBase {
  kind: "expense";
  paymentMethod: PaymentMethod;
  accountId?: string; // required when paymentMethod === "debit" — the FUNDING account
  cardId?: string; // required when paymentMethod === "credit"
  paymentMedium?: PaymentMedium; // the INSTRUMENT (Yape/Plin/débito/efectivo…), independent of accountId
  categoryId: string;
  behavior: ExpenseBehavior;
  recurringRuleId?: string;
  installments?: Installments;
  splits?: CategorySplit[];
  refundOf?: string; // nets against the original expense id; NOT income
  reimbursable?: boolean; // "me lo deben" — a receivable, not net spend until repaid
}

export interface TransferMovement extends MovementBase {
  kind: "transfer";
  from: LedgerRef;
  to: LedgerRef;
  amountToMinor?: Minor; // cross-currency: amount received on the `to` side (manual)
  goalId?: string; // funding a backed goal
}

export type Movement = IncomeMovement | ExpenseMovement | TransferMovement;

// ---- entities ------------------------------------------------------------------

export interface Account extends Versioned {
  name: string;
  bankName?: string;
  kind: AccountKind;
  liquidity?: Liquidity;
  linkedAccountId?: string; // a wallet (Yape/Plin) can be associated with a funding bank account
  currency: string; // ISO 4217
  openingBalanceMinor: Minor; // may be negative (overdraft)
  openingAsOf: string; // YYYY-MM-DD
  colorRole: ColorRole;
  iconKey: IconKey;
  emoji?: string;
  archived?: boolean;
}

export interface CreditCard extends Versioned {
  name: string;
  issuerName?: string;
  currency: string;
  creditLimitMinor: Minor;
  closingDay: number; // statement close day (1..31)
  dueDay: number; // payment due day (1..31)
  openingDebtMinor: Minor; // >= 0
  openingAsOf: string;
  colorRole: ColorRole;
  iconKey: IconKey;
  emoji?: string;
  archived?: boolean;
}

export interface SavingsGoal extends Versioned {
  name: string;
  currency: string;
  targetAmountMinor: Minor; // used when targetMode === "fixed"
  targetMode: GoalTargetMode;
  monthsOfExpenses?: number; // used when targetMode === "monthsOfExpenses"
  targetDate?: string;
  funding: GoalFunding; // earmark (reserve, no cash move) | backed (real account)
  backingAccountId?: string;
  shared?: boolean;
  ownerProfileId?: string;
  participantProfileIds?: string[];
  colorRole: ColorRole;
  iconKey: IconKey;
  emoji?: string;
  archived?: boolean;
}

// Earmark goals only: reserves/releases part of a real account balance. Moves no money.
export interface SavingsAllocation extends Versioned {
  goalId: string;
  amountMinor: Minor; // +reserve / −release
  date: string;
}

export interface IncomeSource extends Versioned {
  name: string;
  colorRole?: ColorRole;
  iconKey?: IconKey;
  emoji?: string;
  archived?: boolean;
}

export interface Category extends Versioned {
  name: string;
  groupId?: string;
  colorRole: ColorRole;
  iconKey: IconKey;
  emoji?: string;
  budgetMinor?: Minor;
  sortOrder?: number;
  archived?: boolean;
}

export interface CategoryGroup extends Versioned {
  name: string;
  colorRole: ColorRole;
  emoji?: string;
  budgetMinor?: Minor;
  sortOrder?: number;
  archived?: boolean;
}

// The "expectation", separate from the "fact". With `dueDay` = fixed with a date;
// without = fixed without a date (still a monthly commitment, no calendar slot).
export interface RecurringRule extends Versioned {
  label: string;
  type: RecurringType;
  amountMinor: Minor;
  cadence: Cadence;
  dueDay?: number;
  categoryId?: string; // expense
  sourceId?: string; // income
  paymentMethod?: PaymentMethod;
  accountId?: string;
  cardId?: string;
  behavior?: ExpenseBehavior;
  startDate: string;
  endDate?: string;
}

export interface Profile {
  id: string;
  name: string;
  kind: ProfileKind;
  linkedProfileIds?: string[];
  currency: string; // base/display currency
  locale: string;
  createdAt: number;
  updatedAt: number;
}

// Manual FX only (ADR-0003): user-typed, dated, labeled "estimada". Never automatic.
export interface ManualFxRate {
  base: string; // e.g. "PEN"
  rates: Record<string, number>; // currency → units of base per 1 unit of that currency
  asOf: string; // YYYY-MM-DD
}

export interface Preferences {
  motion: boolean;
  compact: boolean;
  startDayOfMonth: number; // 1..28
  manualFxRate?: ManualFxRate;
  combinedCurrencyView?: boolean;
  updatedAt: number;
}

// ---- profile document ----------------------------------------------------------

export interface ProfileDocument {
  profileId: string;
  movements: Movement[];
  accounts: Account[];
  creditCards: CreditCard[];
  savingsGoals: SavingsGoal[];
  savingsAllocations: SavingsAllocation[];
  incomeSources: IncomeSource[];
  categories: Category[];
  categoryGroups: CategoryGroup[];
  recurringRules: RecurringRule[];
  preferences: Preferences;
  meta: { updatedAt: number; schemaVersion: typeof SCHEMA_VERSION };
}

// The syncable array fields, in one place, so merge/prune iterate generically and
// type-safely. Non-array fields (preferences, meta, profileId) are handled apart.
export const SYNC_ARRAYS = [
  "movements",
  "accounts",
  "creditCards",
  "savingsGoals",
  "savingsAllocations",
  "incomeSources",
  "categories",
  "categoryGroups",
  "recurringRules"
] as const;
export type SyncArrayKey = (typeof SYNC_ARRAYS)[number];

export interface Registry {
  schemaVersion: typeof SCHEMA_VERSION;
  activeProfileId: string;
  profiles: Profile[];
}

// ---- storage keys --------------------------------------------------------------

export const REGISTRY_KEY = "flowtracker.v3.registry";
export const profileKey = (id: string): string => `flowtracker.v3.profile.${id}`;

// Prior-schema keys — READ ONLY, for the best-effort importer (migrate.ts).
export const V1_KEYS = {
  transactions: "flow-catcher.transactions",
  categories: "flow-catcher.categories.v1",
  motion: "flow-catcher.motion",
  density: "flow-catcher.density"
} as const;
export const V2_KEYS = {
  registry: "flowtracker.v2.registry",
  profilePrefix: "flowtracker.v2.profile."
} as const;

// ---- seeds (semantic keys + emoji; PE presets) ---------------------------------

export const defaultPreferences = (now: number): Preferences => ({
  motion: true,
  compact: false,
  startDayOfMonth: 1,
  updatedAt: now
});

export const seedCategoryGroups = (now: number): CategoryGroup[] => [
  { id: "g-essentials", name: "Esenciales", colorRole: "housing", emoji: "🏠", sortOrder: 0, updatedAt: now },
  { id: "g-lifestyle", name: "Estilo de vida", colorRole: "leisure", emoji: "✨", sortOrder: 1, updatedAt: now },
  { id: "g-finance", name: "Finanzas", colorRole: "savings", emoji: "💳", sortOrder: 2, updatedAt: now }
];

export const seedCategories = (now: number): Category[] => [
  { id: "housing", name: "Vivienda", groupId: "g-essentials", colorRole: "housing", iconKey: "housing", emoji: "🏠", budgetMinor: toMinor(1900, "PEN"), sortOrder: 0, updatedAt: now },
  { id: "food", name: "Alimentación", groupId: "g-essentials", colorRole: "food", iconKey: "food", emoji: "🍽️", budgetMinor: toMinor(780, "PEN"), sortOrder: 1, updatedAt: now },
  { id: "utilities", name: "Recibos", groupId: "g-essentials", colorRole: "services", iconKey: "services", emoji: "🧾", budgetMinor: toMinor(380, "PEN"), sortOrder: 2, updatedAt: now },
  { id: "transport", name: "Transporte", groupId: "g-essentials", colorRole: "transport", iconKey: "transport", emoji: "🚌", budgetMinor: toMinor(420, "PEN"), sortOrder: 3, updatedAt: now },
  { id: "health", name: "Salud", groupId: "g-essentials", colorRole: "health", iconKey: "health", emoji: "❤️", budgetMinor: toMinor(340, "PEN"), sortOrder: 4, updatedAt: now },
  { id: "leisure", name: "Tiempo libre", groupId: "g-lifestyle", colorRole: "leisure", iconKey: "leisure", emoji: "🎉", budgetMinor: toMinor(460, "PEN"), sortOrder: 5, updatedAt: now },
  { id: "education", name: "Educación", groupId: "g-lifestyle", colorRole: "education", iconKey: "education", emoji: "📚", budgetMinor: toMinor(300, "PEN"), sortOrder: 6, updatedAt: now },
  { id: "other", name: "Otros", colorRole: "other", iconKey: "other", emoji: "•", budgetMinor: toMinor(240, "PEN"), sortOrder: 7, updatedAt: now }
];

export const seedIncomeSources = (now: number): IncomeSource[] => [
  { id: "src-salary", name: "Sueldo", colorRole: "income", iconKey: "income", emoji: "💼", updatedAt: now },
  { id: "src-freelance", name: "Freelance", colorRole: "income", iconKey: "income", emoji: "🧑‍💻", updatedAt: now }
];

export const seedAccounts = (now: number, today: string): Account[] => [
  { id: "acc-bank", name: "Cuenta sueldo", bankName: "BCP", kind: "bank", liquidity: "sueldo", currency: "PEN", openingBalanceMinor: 0, openingAsOf: today, colorRole: "income", iconKey: "bank", emoji: "🏦", updatedAt: now },
  { id: "acc-yape", name: "Yape", kind: "wallet", liquidity: "wallet", currency: "PEN", openingBalanceMinor: 0, openingAsOf: today, colorRole: "services", iconKey: "wallet", emoji: "📱", updatedAt: now },
  { id: "acc-cash", name: "Efectivo", kind: "cash", liquidity: "efectivo", currency: "PEN", openingBalanceMinor: 0, openingAsOf: today, colorRole: "other", iconKey: "cash", emoji: "💵", updatedAt: now }
];

// A complete, empty-but-usable document (fresh start; no prior data).
export const seedDocument = (profileId: string, now: number, today: string): ProfileDocument => ({
  profileId,
  movements: [],
  accounts: seedAccounts(now, today),
  creditCards: [],
  savingsGoals: [],
  savingsAllocations: [],
  incomeSources: seedIncomeSources(now),
  categories: seedCategories(now),
  categoryGroups: seedCategoryGroups(now),
  recurringRules: [],
  preferences: defaultPreferences(now),
  meta: { updatedAt: now, schemaVersion: SCHEMA_VERSION }
});
