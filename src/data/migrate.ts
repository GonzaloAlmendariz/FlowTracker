// Best-effort importer (ADR-0003). Since the v3 rebuild was authorized, migration no
// longer conditions the design: we read prior v1 (Flow Catcher) / v2 (FlowTracker)
// data and map it to the unified ledger under a synthetic "General" account on debit.
// Anything that does not map cleanly is QUARANTINED (reported), never dropped silently
// — the correct model wins over preserving old data, but nothing vanishes without a
// trace. Prior keys are READ ONLY, so a rollback keeps working.

import {
  SCHEMA_VERSION,
  V1_KEYS,
  V2_KEYS,
  seedDocument,
  seedHouseholdDocument,
  seedPaymentInstruments,
  type Account,
  type ExpenseMovement,
  type IncomeMovement,
  type IncomeSource,
  type Movement,
  type Profile,
  type ProfileDocument,
  type ProfileKind,
  type Registry
} from "./model";
import type { Repository } from "./repository";
import { toMinor } from "./money";
import { isValidISODate } from "./dates";

export interface QuarantineItem {
  source: "v1" | "v2";
  raw: unknown;
  reason: string;
}

export interface BootResult {
  registry: Registry;
  document: ProfileDocument;
  migratedFromV1: boolean;
  quarantine: QuarantineItem[];
}

const GENERAL_ACCOUNT_ID = "acc-general";
const LEGACY_SOURCE_ID = "src-legacy";

const isObj = (v: unknown): v is Record<string, unknown> => Boolean(v) && typeof v === "object" && !Array.isArray(v);

const stampFromDate = (date: string, fallback: number): number => {
  const t = Date.parse(`${date}T12:00:00`);
  return Number.isFinite(t) ? t : fallback;
};

// v1/v3 category ids diverged; remap the known ones, fall back to "other".
const CATEGORY_REMAP: Record<string, string> = { services: "utilities", income: "other" };
const KNOWN_CATEGORIES = new Set(["housing", "food", "utilities", "transport", "health", "leisure", "education", "other"]);
const remapCategory = (id: string): string => (KNOWN_CATEGORIES.has(id) ? id : CATEGORY_REMAP[id] ?? "other");

const generalAccount = (now: number, today: string): Account => ({
  id: GENERAL_ACCOUNT_ID,
  name: "General",
  kind: "bank",
  liquidity: "sueldo",
  currency: "PEN",
  openingBalanceMinor: 0,
  openingAsOf: today,
  colorRole: "other",
  iconKey: "bank",
  updatedAt: now
});

const legacySource = (now: number): IncomeSource => ({ id: LEGACY_SOURCE_ID, name: "Ingreso", colorRole: "income", iconKey: "income", updatedAt: now });

// Map one legacy transaction to a Movement, or return a quarantine reason.
function mapLegacyMovement(raw: unknown, now: number, index: number): Movement | { error: string } {
  if (!isObj(raw)) return { error: "El registro no es un objeto." };
  const { amount, type, date, categoryId, behavior, description, note } = raw;
  if (typeof amount !== "number" || !Number.isFinite(amount) || amount <= 0) return { error: "Monto ausente, no numérico o ≤ 0." };
  if (type !== "income" && type !== "expense") return { error: `Tipo desconocido: ${String(type)}.` };
  if (typeof date !== "string" || !isValidISODate(date)) return { error: `Fecha inválida: ${String(date)}.` };

  const amountMinor = toMinor(amount, "PEN");
  const noteText = typeof description === "string" && description.trim() ? description.trim() : typeof note === "string" && note.trim() ? note.trim() : undefined;
  const t = stampFromDate(date, now);
  const id = `mov-legacy-${index}`;

  if (type === "income") {
    const m: IncomeMovement = { kind: "income", id, amountMinor, date, note: noteText, accountId: GENERAL_ACCOUNT_ID, sourceId: LEGACY_SOURCE_ID, createdAt: t, updatedAt: t };
    return m;
  }
  const m: ExpenseMovement = {
    kind: "expense",
    id,
    amountMinor,
    date,
    note: noteText,
    paymentMethod: "debit",
    accountId: GENERAL_ACCOUNT_ID,
    categoryId: remapCategory(typeof categoryId === "string" ? categoryId : "other"),
    behavior: behavior === "fixed" ? "fixed" : "flexible",
    createdAt: t,
    updatedAt: t
  };
  return m;
}

interface LegacyRead {
  source: "v1" | "v2";
  list: unknown[];
  motion?: string;
  density?: string;
}

// Detect prior data: v2 profile first (richer), else v1 flat keys. Read-only.
function readLegacy(repo: Repository): LegacyRead | null {
  const v2reg = repo.readRaw(V2_KEYS.registry);
  if (v2reg) {
    try {
      const reg = JSON.parse(v2reg) as { activeProfileId?: string };
      if (reg?.activeProfileId) {
        const raw = repo.readRaw(V2_KEYS.profilePrefix + reg.activeProfileId);
        if (raw) {
          const doc = JSON.parse(raw) as { transactions?: unknown };
          if (Array.isArray(doc?.transactions)) return { source: "v2", list: doc.transactions };
        }
      }
    } catch {
      /* fall through to v1 */
    }
  }
  const v1 = repo.readRaw(V1_KEYS.transactions);
  if (v1 != null) {
    let list: unknown[] = [];
    try {
      const parsed = JSON.parse(v1);
      if (Array.isArray(parsed)) list = parsed;
    } catch {
      /* leave list empty; nothing to import */
    }
    return { source: "v1", list, motion: repo.readRaw(V1_KEYS.motion) ?? undefined, density: repo.readRaw(V1_KEYS.density) ?? undefined };
  }
  return null;
}

function importLegacy(legacy: LegacyRead, now: number, today: string): BootResult {
  const { profile, document } = freshProfileDocument(now, today);
  document.accounts = [...document.accounts, generalAccount(now, today)];
  document.incomeSources = [...document.incomeSources, legacySource(now)];

  const movements: Movement[] = [];
  const quarantine: QuarantineItem[] = [];
  legacy.list.forEach((raw, i) => {
    const mapped = mapLegacyMovement(raw, now, i);
    if ("error" in mapped) quarantine.push({ source: legacy.source, raw, reason: mapped.error });
    else movements.push(mapped);
  });
  document.movements = movements;

  if (legacy.source === "v1") {
    if (legacy.motion === "off") document.preferences.motion = false;
    if (legacy.density === "compact") document.preferences.compact = true;
  }

  const registry: Registry = { schemaVersion: SCHEMA_VERSION, activeProfileId: profile.id, profiles: [profile] };
  return { registry, document, migratedFromV1: true, quarantine };
}

// A fresh, seeded profile document (no prior data).
export function freshProfileDocument(now: number, today: string, name = "Personal", kind: ProfileKind = "personal"): { profile: Profile; document: ProfileDocument } {
  const id = `p-${now}`;
  const profile: Profile = { id, name, kind, currency: "PEN", locale: "es-PE", createdAt: now, updatedAt: now };
  const document = kind === "shared" ? seedHouseholdDocument(id, now, today) : seedDocument(id, now, today);
  return { profile, document };
}

// Fill in arrays a document predates. Additive only: never rewrites what is already
// there, so a profile saved before payment instruments existed gains the seeds and its
// legacy `paymentMedium` movements resolve through them (see selectors.instrumentOf).
export function backfillDocument(doc: ProfileDocument, now: number): ProfileDocument {
  const needsInstruments = !doc.paymentInstruments?.length;
  if (!needsInstruments && doc.loans) return doc;
  return {
    ...doc,
    loans: doc.loans ?? [],
    paymentInstruments: needsInstruments ? seedPaymentInstruments(now) : doc.paymentInstruments
  };
}

// Boot entry point: load existing v3, else import v1/v2, else fresh seed.
export function bootstrap(repo: Repository, now: number, today: string): BootResult {
  const existing = repo.loadRegistry();
  if (existing) {
    const doc = repo.loadProfile(existing.activeProfileId);
    if (doc) return { registry: existing, document: backfillDocument(doc, now), migratedFromV1: false, quarantine: [] };
  }
  const legacy = readLegacy(repo);
  if (legacy) {
    const imported = importLegacy(legacy, now, today);
    repo.saveRegistry(imported.registry);
    repo.saveProfile(imported.document);
    return imported;
  }
  const { profile, document } = freshProfileDocument(now, today);
  const registry: Registry = { schemaVersion: SCHEMA_VERSION, activeProfileId: profile.id, profiles: [profile] };
  repo.saveRegistry(registry);
  repo.saveProfile(document);
  return { registry, document, migratedFromV1: false, quarantine: [] };
}
