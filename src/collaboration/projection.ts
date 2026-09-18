// V4: what a remote event does to the document.
//
// The personal sync ships the WHOLE document in one `entity.amend` and last-writer-wins
// the result. For two devices of one person that is fine — they are rarely edited at the
// same second. For two people sharing a house it is not: if Renzo adds the groceries
// while Gonzalo adds the rent, a document-level LWW keeps one snapshot and silently
// discards the other person's entry. Nobody would see an error; the money would just be
// gone from the screen. So the household projects PER ENTITY, which is what ADR-0005
// asks for: "crear movimientos es conmutativo e idempotente".
//
// Two properties this file exists to hold:
//
//  * **Convergence.** Replicas may apply pages in different orders — one device pulls a
//    page before another's earlier-stamped event has even been pushed. The end state must
//    not depend on that. So an amend never means "overwrite with mine"; it means "keep
//    whichever version wins the total order", and that order is `better()` from
//    `sync/merge.ts` — the same one the LWW merge already proved commutative. Writing a
//    second comparator here would be reproving that property, worse.
//
//  * **A concurrent edit stays visible.** ADR-0005: "una edición verdaderamente
//    concurrente de la misma entidad se conserva como conflicto visible". Convergence
//    alone would silently drop the loser. An amend therefore states which version it was
//    written against; when that is not the version on disk, the two edits were concurrent,
//    and the fact is recorded even though the order still decides who wins.
import { SYNC_ARRAYS, type ProfileDocument, type Versioned } from "../data/model";
import { better } from "../sync/merge";
import type { VerifiedWorkspaceEvent } from "./model";

export type ProjectableCollection = (typeof SYNC_ARRAYS)[number];

const COLLECTIONS = new Set<string>(SYNC_ARRAYS);

export interface EntityEventPayload {
  entity: ProjectableCollection;
  record: Versioned;
  /** The `updatedAt` the author was looking at when they amended. Absent on a create.
   *  Its only job is to notice concurrency; it never decides the winner. */
  basedOnUpdatedAt?: number;
}

export type ProjectionConflictReason =
  | "payload-no-reconocible"
  | "coleccion-desconocida"
  | "enmienda-sin-entidad"
  | "edicion-concurrente"
  | "enmienda-descartada";

export interface ProjectionConflict {
  eventId: string;
  actorPersonId: string;
  reason: ProjectionConflictReason;
  entity?: string;
  recordId?: string;
  /** True when this event's version is the one now on screen. On a concurrent edit the
   *  loser is the one somebody has to be told about. */
  applied: boolean;
  at: number;
}

export interface ProjectionResult {
  document: ProfileDocument;
  conflicts: ProjectionConflict[];
  /** Events that actually changed something. Zero means the page was all duplicates,
   *  which is the normal case for an event this device itself wrote. */
  changed: number;
}

/** Two records with the same content are the same record, whatever `better()` hands
 *  back. Comparing by reference instead would count an event this device already had as
 *  a change, mark the document dirty and push it straight back to everybody else — a
 *  loop that costs nothing to start and never stops on its own. */
const sameRecord = (x: Versioned, y: Versioned): boolean => x === y || JSON.stringify(x) === JSON.stringify(y);

const isVersioned = (value: unknown): value is Versioned => {
  const record = value as Partial<Versioned> | null;
  return Boolean(record) && typeof record?.id === "string" && record.id.length > 0
    && typeof record.updatedAt === "number" && Number.isFinite(record.updatedAt);
};

const readPayload = (payload: unknown): EntityEventPayload | null => {
  const candidate = payload as Partial<EntityEventPayload> | null;
  if (!candidate || typeof candidate.entity !== "string") return null;
  if (!isVersioned(candidate.record)) return null;
  return candidate as EntityEventPayload;
};

/** Apply accepted events to the document. Pure: the caller decides what to do with the
 *  result, which is what lets the replica commit it and a test replay it in any order. */
export function projectEvents(
  document: ProfileDocument,
  events: VerifiedWorkspaceEvent[],
  now: number
): ProjectionResult {
  const conflicts: ProjectionConflict[] = [];
  let changed = 0;
  // One mutable copy of each touched collection; untouched ones keep their identity so
  // React's reference checks do not re-render half the app for one groceries entry.
  const touched = new Map<string, Map<string, Versioned>>();

  const collectionOf = (entity: string): Map<string, Versioned> | null => {
    if (!COLLECTIONS.has(entity)) return null;
    const existing = touched.get(entity);
    if (existing) return existing;
    const records = document[entity as ProjectableCollection] as Versioned[];
    const map = new Map(records.map((record) => [record.id, record]));
    touched.set(entity, map);
    return map;
  };

  for (const event of events) {
    const note = (reason: ProjectionConflictReason, applied: boolean, entity?: string, recordId?: string) =>
      conflicts.push({ eventId: event.eventId, actorPersonId: event.actorPersonId, reason, applied, entity, recordId, at: now });

    if (event.type !== "entity.create" && event.type !== "entity.amend" && event.type !== "entity.reverse") continue;

    const payload = readPayload(event.payload);
    if (!payload) {
      note("payload-no-reconocible", false);
      continue;
    }
    const collection = collectionOf(payload.entity);
    if (!collection) {
      note("coleccion-desconocida", false, payload.entity);
      continue;
    }

    const incoming = payload.record;
    const current = collection.get(incoming.id);

    if (event.type === "entity.create") {
      // Idempotent and commutative, in that order: an event that arrives twice, or after
      // the record it creates already exists, must not undo an amendment that landed in
      // between. Falling through to the total order does both.
      if (!current) {
        collection.set(incoming.id, incoming);
        changed += 1;
        continue;
      }
      const winner = better(incoming, current);
      if (!sameRecord(winner, current)) {
        collection.set(incoming.id, winner);
        changed += 1;
      }
      continue;
    }

    if (event.type === "entity.reverse") {
      // A financial movement is never rewritten out of existence: it is tombstoned, and
      // the tombstone carries a time so the total order can rank it.
      if (!current) {
        note("enmienda-sin-entidad", false, payload.entity, incoming.id);
        continue;
      }
      if (current.deletedAt != null) continue;
      const reversed = { ...current, deletedAt: incoming.updatedAt, updatedAt: incoming.updatedAt };
      const winner = better(reversed, current);
      if (!sameRecord(winner, current)) {
        collection.set(incoming.id, winner);
        changed += 1;
      }
      continue;
    }

    // entity.amend
    if (!current) {
      // A gap, not a create: applying it would resurrect an entity this replica has no
      // history for, and ADR-0005 puts gaps in quarantine rather than guessing.
      note("enmienda-sin-entidad", false, payload.entity, incoming.id);
      continue;
    }
    const concurrent = payload.basedOnUpdatedAt != null && payload.basedOnUpdatedAt !== current.updatedAt;
    const winner = better(incoming, current);
    const applied = !sameRecord(winner, current);
    if (applied) {
      collection.set(incoming.id, winner);
      changed += 1;
    }
    // Recorded whether it won or lost. Losing silently is the failure this guards — and
    // it is not only the concurrent case: an amendment written against the version that
    // IS on disk can still lose the total order, if the clock behind it moved backwards.
    // That one looked unremarkable and disappeared without a word until a round-trip
    // test caught it.
    if (concurrent) note("edicion-concurrente", applied, payload.entity, incoming.id);
    else if (!applied) note("enmienda-descartada", false, payload.entity, incoming.id);
  }

  // A page of events this device already has changes nothing, and must therefore leave
  // the document's identity AND its `updatedAt` alone: bumping either would make the
  // replica look dirty and queue a pointless event back to everybody else.
  if (!changed) return { document, conflicts, changed };

  const next: ProfileDocument = { ...document };
  for (const [entity, records] of touched) {
    (next as unknown as Record<string, unknown>)[entity] = [...records.values()];
  }
  next.meta = { ...document.meta, updatedAt: Math.max(document.meta.updatedAt, now) };
  return { document: next, conflicts, changed };
}
