// Non-destructive v1 (Flow Catcher) → v2 (FlowTracker) migration (ADR-0001).
// v1 localStorage keys are READ but never removed, so a rollback keeps working.

import {
  SCHEMA_VERSION,
  V1_KEYS,
  defaultPreferences,
  seedCategories,
  type Category,
  type ColorRole,
  type IconKey,
  type Preferences,
  type Profile,
  type ProfileDocument,
  type Registry,
  type Transaction
} from "./model";
import type { Repository } from "./repository";

const stampFromDate = (date: string, fallback: number): number => {
  const t = Date.parse(`${date}T12:00:00`);
  return Number.isFinite(t) ? t : fallback;
};

const isObj = (v: unknown): v is Record<string, unknown> =>
  Boolean(v) && typeof v === "object" && !Array.isArray(v);

// Map a v1 transaction (no timestamps) to a v2 record.
export function migrateTransaction(raw: unknown, now: number): Transaction | null {
  if (!isObj(raw)) return null;
  const { id, description, amount, type, behavior, categoryId, date, note } = raw;
  if (
    typeof id !== "string" ||
    typeof description !== "string" ||
    typeof amount !== "number" ||
    !Number.isFinite(amount) ||
    (type !== "income" && type !== "expense") ||
    typeof categoryId !== "string" ||
    typeof date !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(date)
  ) {
    return null;
  }
  const stamp = stampFromDate(date, now);
  return {
    id,
    description,
    amount,
    type,
    behavior: type === "expense" ? (behavior === "fixed" ? "fixed" : "flexible") : undefined,
    categoryId,
    date,
    note: typeof note === "string" ? note : undefined,
    createdAt: stamp,
    updatedAt: stamp
  };
}

// Apply v1 category overrides onto the seed set; append v1 custom categories.
function migrateCategories(raw: unknown, now: number): Category[] {
  const base = seedCategories(now);
  if (!Array.isArray(raw)) return base;
  const overrides = raw.filter(isObj);
  const byId = new Map(base.map((c) => [c.id, c]));
  for (const o of overrides) {
    const id = typeof o.id === "string" ? o.id : "";
    if (!id) continue;
    const name = typeof o.name === "string" ? o.name.trim() : "";
    const budget = typeof o.budget === "number" && Number.isFinite(o.budget) ? o.budget : undefined;
    if (byId.has(id)) {
      const c = byId.get(id)!;
      if (name) c.name = name;
      if (budget !== undefined) c.budget = budget;
      c.updatedAt = now;
    } else if (id.startsWith("custom-") && name) {
      const custom: Category = {
        id,
        name,
        colorRole: "custom" as ColorRole,
        iconKey: "custom" as IconKey,
        budget,
        updatedAt: now
      };
      base.push(custom);
      byId.set(id, custom);
    }
  }
  return base;
}

function migratePreferences(repo: Repository, now: number): Preferences {
  const prefs = defaultPreferences(now);
  const motion = repo.readRaw(V1_KEYS.motion);
  const density = repo.readRaw(V1_KEYS.density);
  if (motion === "off") prefs.motion = false;
  if (density === "compact") prefs.compact = true;
  return prefs;
}

export interface MigrationResult {
  registry: Registry;
  document: ProfileDocument;
  migratedFromV1: boolean;
  transactionCount: number;
}

// Build a fresh default profile (no v1 data present).
export function freshProfile(now: number, name = "Personal"): { profile: Profile; document: ProfileDocument } {
  const id = `p-${now}`;
  const profile: Profile = { id, name, currency: "PEN", locale: "es-PE", createdAt: now, updatedAt: now };
  const document: ProfileDocument = {
    profileId: id,
    transactions: [],
    categories: seedCategories(now),
    preferences: defaultPreferences(now),
    meta: { updatedAt: now, schemaVersion: SCHEMA_VERSION }
  };
  return { profile, document };
}

// Migrate v1 keys into a v2 registry + profile document. Reads only.
export function migrateFromV1(repo: Repository, now: number): MigrationResult | null {
  const rawTx = repo.readRaw(V1_KEYS.transactions);
  const rawCat = repo.readRaw(V1_KEYS.categories);
  if (rawTx == null && rawCat == null) return null; // nothing to migrate

  let parsedTx: unknown = [];
  try {
    parsedTx = rawTx ? JSON.parse(rawTx) : [];
  } catch {
    parsedTx = [];
  }
  let parsedCat: unknown = [];
  try {
    parsedCat = rawCat ? JSON.parse(rawCat) : [];
  } catch {
    parsedCat = [];
  }

  const transactions = (Array.isArray(parsedTx) ? parsedTx : [])
    .map((r) => migrateTransaction(r, now))
    .filter((t): t is Transaction => t !== null);
  const categories = migrateCategories(parsedCat, now);

  const { profile, document } = freshProfile(now, "Personal");
  document.transactions = transactions;
  document.categories = categories;
  document.preferences = migratePreferences(repo, now);

  const registry: Registry = {
    schemaVersion: SCHEMA_VERSION,
    activeProfileId: profile.id,
    profiles: [profile]
  };
  return { registry, document, migratedFromV1: true, transactionCount: transactions.length };
}

// Boot entry point: load existing v2, else migrate v1, else fresh.
export function bootstrap(repo: Repository, now: number): MigrationResult {
  const existing = repo.loadRegistry();
  if (existing) {
    const doc = repo.loadProfile(existing.activeProfileId);
    if (doc) {
      return {
        registry: existing,
        document: doc,
        migratedFromV1: false,
        transactionCount: doc.transactions.filter((t) => t.deletedAt == null).length
      };
    }
  }
  const migrated = migrateFromV1(repo, now);
  if (migrated) {
    repo.saveRegistry(migrated.registry);
    repo.saveProfile(migrated.document);
    return migrated;
  }
  const { profile, document } = freshProfile(now);
  const registry: Registry = { schemaVersion: SCHEMA_VERSION, activeProfileId: profile.id, profiles: [profile] };
  repo.saveRegistry(registry);
  repo.saveProfile(document);
  return { registry, document, migratedFromV1: false, transactionCount: 0 };
}
