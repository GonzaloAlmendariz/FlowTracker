// Boot: load what is on disk, or seed a first profile.
//
// It used to also import v1 (Flow Catcher) and v2 data, and this comment still said so
// long after `ab72b69` removed it, on the product owner's instruction to start clean.
// A header describing behaviour the file does not have is worse than no header: it is
// the first thing somebody reads and the last thing they doubt.
//
// Nothing here reads prior-schema keys any more. They stay on disk, untouched and
// unread — deleting them is his call. See docs/scope-lock-v4-workspaces-2026-09-18.md.

import { peruDateOf } from "./dates";
import {
  SCHEMA_VERSION,
  seedDocument,
  seedHouseholdDocument,
  seedPaymentInstruments,
  type Profile,
  type ProfileDocument,
  type ProfileKind,
  type Registry
} from "./model";
import type { Repository } from "./repository";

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
  const needsCardAnchors = (doc.creditCards ?? []).some((card) => !Number.isFinite(card.openingDebtMinor) || !card.openingAsOf);
  if (!needsInstruments && doc.loans && doc.householdAgreements && doc.categoryRules && doc.assets && !needsCardAnchors) return doc;
  return {
    ...doc,
    loans: doc.loans ?? [],
    householdAgreements: doc.householdAgreements ?? [],
    categoryRules: doc.categoryRules ?? [],
    assets: doc.assets ?? [],
    /* `openingDebtMinor` y `openingAsOf` son obligatorios en el tipo pero el
       esquema de entrada nunca los exigió (`schema.ts`, a diferencia de cuentas
       y préstamos). Una tarjeta escrita sin ellos —un export viejo, un sobre de
       sync a medio escribir— atravesaba la frontera y toda su aritmética daba
       NaN: cinco «S/ NaN» en la pantalla de Crédito. Antes que rechazar la
       tarjeta y perderla, se le pone el ancla neutra: cero deuda declarada
       desde hoy, que es lo único que se puede afirmar sin inventar. */
    creditCards: needsCardAnchors
      ? doc.creditCards.map((card) => ({
          ...card,
          openingDebtMinor: Number.isFinite(card.openingDebtMinor) ? card.openingDebtMinor : 0,
          // La fecha de `now` en Lima: en UTC, después de las 19:00 ya era mañana (D16).
          openingAsOf: card.openingAsOf ?? peruDateOf(now)
        }))
      : doc.creditCards,
    paymentInstruments: needsInstruments ? seedPaymentInstruments(now) : doc.paymentInstruments
  };
}

// Boot entry point: load what exists, else seed a fresh profile.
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
