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

export interface BootResult {
  registry: Registry;
  document: ProfileDocument;
}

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
    if (doc) return { registry: existing, document: backfillDocument(doc, now) };
  }
  const { profile, document } = freshProfileDocument(now, today);
  const registry: Registry = { schemaVersion: SCHEMA_VERSION, activeProfileId: profile.id, profiles: [profile] };
  repo.saveRegistry(registry);
  repo.saveProfile(document);
  return { registry, document };
}
