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
import { conCambios } from "../sync/camposMarcados";
import {
  REGISTRY_KEY,
  SCHEMA_VERSION,
  seedDocument,
  seedHouseholdDocument,
  seedPaymentInstruments,
  type CategoryGroup,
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
  /* El grupo que sembraba la app se llamaba «Mi plata» (Gonzalo, 2026-12-22: se
     dice «dinero»). Sólo si nadie lo renombró. La marca sale de la suya, no del
     reloj: dos aparatos que lo corrigen escriben lo mismo y le ganan al viejo. */
  const oldGroup = (group: CategoryGroup) => group.id === "pg-plata" && group.name === "Mi plata";
  const needsGroupName = (doc.categoryGroups ?? []).some(oldGroup);
  if (!needsInstruments && doc.loans && doc.householdAgreements && doc.categoryRules && doc.assets && doc.movementComments && doc.refundNotices && doc.juntas && !needsCardAnchors && !needsGroupName) return doc;
  return {
    ...doc,
    ...(needsGroupName ? { categoryGroups: doc.categoryGroups.map((group) => (oldGroup(group) ? conCambios(group, { name: "Mi dinero" }, group.updatedAt + 1) : group)) } : {}),
    loans: doc.loans ?? [],
    householdAgreements: doc.householdAgreements ?? [],
    categoryRules: doc.categoryRules ?? [],
    assets: doc.assets ?? [],
    movementComments: doc.movementComments ?? [],
    refundNotices: doc.refundNotices ?? [],
    juntas: doc.juntas ?? [],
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
//
// Un libro ilegible no se lleva a los demás (E5). Antes, si el perfil activo o el
// registro no parseaban, se sembraba un perfil nuevo y se guardaba un registro de UNO:
// los otros libros quedaban en disco sin que nada los nombrara. Ahora se abre otro
// libro legible sin reescribir el registro, o se rehace el registro con los libros que
// sí se leen, guardando antes el dañado aparte. Lo ilegible nunca se borra.
const PROFILE_PREFIX = "flowtracker.v3.profile.";

/** ¿Tiene forma de libro? Lo mínimo para que el arranque no reviente: los
 *  arreglos que todo lee al abrir. Lo demás lo completa `backfillDocument`. */
const legible = (doc: ProfileDocument | null): doc is ProfileDocument => Boolean(doc && typeof doc === "object"
  && typeof doc.profileId === "string" && Array.isArray(doc.movements) && Array.isArray(doc.accounts) && Array.isArray(doc.categories));

export function bootstrap(repo: Repository, now: number, today: string): BootResult {
  const existing = repo.loadRegistry();
  if (existing && Array.isArray(existing.profiles) && existing.profiles.length) {
    const doc = repo.loadProfile(existing.activeProfileId);
    if (legible(doc)) return { registry: existing, document: backfillDocument(doc, now) };
    for (const profile of existing.profiles) {
      const other = repo.loadProfile(profile.id);
      if (legible(other)) return { registry: { ...existing, activeProfileId: profile.id }, document: backfillDocument(other, now) };
    }
    // Ninguno se lee: se suma uno nuevo, sin quitar los dañados del registro.
    const { profile, document } = freshProfileDocument(now, today);
    const registry: Registry = { ...existing, activeProfileId: profile.id, profiles: [...existing.profiles, profile] };
    repo.saveRegistry(registry);
    repo.saveProfile(document);
    return { registry, document };
  }

  // Sin registro legible: si hay libros en disco, el registro se rehace con ellos.
  const rotoCrudo = repo.readRaw(REGISTRY_KEY);
  const recuperados = repo.rawKeys()
    .filter((key) => key.startsWith(PROFILE_PREFIX))
    .map((key) => repo.loadProfile(key.slice(PROFILE_PREFIX.length)))
    .filter(legible);
  if (recuperados.length) {
    if (rotoCrudo != null) repo.writeRaw(`${REGISTRY_KEY}.corrupto-${now}`, rotoCrudo);
    const profiles: Profile[] = recuperados.map((doc, index) => ({
      id: doc.profileId,
      name: recuperados.length === 1 ? "Personal" : `Perfil recuperado ${index + 1}`,
      kind: (doc.householdAgreements?.length ? "shared" : "personal") as ProfileKind,
      currency: "PEN", locale: "es-PE", createdAt: now, updatedAt: now
    }));
    const registry: Registry = { schemaVersion: SCHEMA_VERSION, activeProfileId: profiles[0].id, profiles };
    repo.saveRegistry(registry);
    return { registry, document: backfillDocument(recuperados[0], now) };
  }

  /* Aparato vacío: el único arranque que pregunta cuánta plata hay hoy. Si la
     persona entra a una cuenta que ya tiene perfiles, este perfil se descarta
     al sincronizar (`mergeRegistries`) y la pregunta se va con él. La marca
     va antes de `updatedAt`, el orden en que la deja la fusión: si no, el
     documento recién subido se leería como distinto y subiría dos veces. */
  const { profile, document: seeded } = freshProfileDocument(now, today);
  const document: ProfileDocument = { ...seeded, preferences: { firstSteps: "pending", ...seeded.preferences } };
  const registry: Registry = { schemaVersion: SCHEMA_VERSION, activeProfileId: profile.id, profiles: [profile] };
  repo.saveRegistry(registry);
  repo.saveProfile(document);
  return { registry, document };
}
