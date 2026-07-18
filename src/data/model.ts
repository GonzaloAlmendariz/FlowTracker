// FlowTracker v2 domain model — local-first, sync-ready (ADR-0001).
// Records carry `updatedAt` (ms) and soft-delete `deletedAt` tombstones: the
// substrate for LWW synchronization (ADR-0002). Colors/icons are stored as
// SEMANTIC KEYS and resolved to identity tokens at render time, so a rebrand
// never rewrites stored data.

export const SCHEMA_VERSION = 2 as const;

export type MovementType = "income" | "expense";
export type ExpenseBehavior = "fixed" | "flexible";

// Semantic color role → resolved to a data-viz token by the presentation layer.
export type ColorRole =
  | "income"
  | "housing"
  | "food"
  | "transport"
  | "health"
  | "leisure"
  | "education"
  | "services"
  | "other"
  | "custom";

// Semantic icon key → resolved to a concrete icon by src/lib/icons at render.
export type IconKey =
  | "income"
  | "housing"
  | "food"
  | "transport"
  | "health"
  | "leisure"
  | "education"
  | "services"
  | "other"
  | "custom";

export interface Profile {
  id: string;
  name: string;
  currency: string; // ISO 4217, e.g. "PEN"
  locale: string; // BCP-47, e.g. "es-PE"
  createdAt: number;
  updatedAt: number;
}

export interface Category {
  id: string;
  name: string;
  colorRole: ColorRole;
  iconKey: IconKey;
  budget?: number;
  archived?: boolean;
  updatedAt: number;
  deletedAt?: number;
}

export interface Transaction {
  id: string;
  description: string;
  amount: number;
  type: MovementType;
  behavior?: ExpenseBehavior; // required when type === "expense"
  categoryId: string;
  date: string; // YYYY-MM-DD
  note?: string;
  createdAt: number;
  updatedAt: number;
  deletedAt?: number;
}

export interface Preferences {
  motion: boolean;
  compact: boolean;
  startDayOfMonth: number; // 1..28
  updatedAt: number;
}

// One document per profile.
export interface ProfileDocument {
  profileId: string;
  transactions: Transaction[];
  categories: Category[];
  preferences: Preferences;
  meta: { updatedAt: number; schemaVersion: typeof SCHEMA_VERSION };
}

// Registry index of all profiles on this device.
export interface Registry {
  schemaVersion: typeof SCHEMA_VERSION;
  activeProfileId: string;
  profiles: Profile[];
}

export const REGISTRY_KEY = "flowtracker.v2.registry";
export const profileKey = (id: string) => `flowtracker.v2.profile.${id}`;

// v1 (Flow Catcher) keys — read-only, for non-destructive migration.
export const V1_KEYS = {
  transactions: "flow-catcher.transactions",
  categories: "flow-catcher.categories.v1",
  motion: "flow-catcher.motion",
  density: "flow-catcher.density"
} as const;

export const defaultPreferences = (now: number): Preferences => ({
  motion: true,
  compact: false,
  startDayOfMonth: 1,
  updatedAt: now
});

// Canonical seed categories (semantic keys only; budgets illustrative).
export const seedCategories = (now: number): Category[] => [
  { id: "income", name: "Ingresos", colorRole: "income", iconKey: "income", updatedAt: now },
  { id: "housing", name: "Vivienda", colorRole: "housing", iconKey: "housing", budget: 1900, updatedAt: now },
  { id: "food", name: "Alimentación", colorRole: "food", iconKey: "food", budget: 780, updatedAt: now },
  { id: "transport", name: "Transporte", colorRole: "transport", iconKey: "transport", budget: 420, updatedAt: now },
  { id: "health", name: "Salud", colorRole: "health", iconKey: "health", budget: 340, updatedAt: now },
  { id: "leisure", name: "Tiempo libre", colorRole: "leisure", iconKey: "leisure", budget: 460, updatedAt: now },
  { id: "education", name: "Educación", colorRole: "education", iconKey: "education", budget: 300, updatedAt: now },
  { id: "services", name: "Servicios", colorRole: "services", iconKey: "services", budget: 380, updatedAt: now },
  { id: "other", name: "Otros", colorRole: "other", iconKey: "other", budget: 240, updatedAt: now }
];
