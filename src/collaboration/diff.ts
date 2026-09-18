// What changed between two versions of a book, expressed as events.
//
// Why a diff instead of asking each writer to announce what it did: `store.ts` calls
// `repo.saveProfile` from seventeen places. Hooking seventeen call sites is a design
// whose failure mode is a movement that exists on this screen and never on the other
// one, produced by whichever site somebody forgets — including sites nobody has written
// yet. A diff at the single point where a book is saved cannot be forgotten.
//
// The price is honest and worth naming: a diff sees results, not intentions. It cannot
// tell "corrected the amount" from "deleted and recreated with the same id", and it can
// only say an amendment happened, not why. For a ledger of movements that is enough —
// the record itself is the meaning.
//
// Preferences are deliberately excluded. ADR-0005 keeps LWW for non-financial
// preferences, and they are a single object with one `updatedAt`, not a collection of
// identified records; treating them as an entity here would invent an id that does not
// exist.
import { SYNC_ARRAYS, type ProfileDocument, type Versioned } from "../data/model";
import type { EntityEventType } from "./emit";
import type { EntityEventPayload, ProjectableCollection } from "./projection";

export interface EntityChange {
  type: EntityEventType;
  payload: EntityEventPayload;
}

const sameRecord = (x: Versioned, y: Versioned): boolean => JSON.stringify(x) === JSON.stringify(y);

/** Every change from `before` to `after`, as the events that would reproduce it.
 *
 *  The guarantee this owes and its test proves: projecting these events onto `before`
 *  yields `after`. Anything less means a save that looks complete here and arrives
 *  incomplete there. */
export function diffDocuments(before: ProfileDocument, after: ProfileDocument, now: number): EntityChange[] {
  const changes: EntityChange[] = [];

  for (const entity of SYNC_ARRAYS) {
    const previous = new Map((before[entity as ProjectableCollection] as Versioned[]).map((record) => [record.id, record]));
    const current = after[entity as ProjectableCollection] as Versioned[];

    for (const record of current) {
      const old = previous.get(record.id);
      previous.delete(record.id);
      if (!old) {
        changes.push({ type: "entity.create", payload: { entity, record } });
        continue;
      }
      if (sameRecord(old, record)) continue;
      // A tombstone that was not there before is a reversal, not an amendment: the two
      // mean different things to whoever reads the other book, and ADR-0005 asks for a
      // movement to be reversed rather than rewritten away.
      const type: EntityEventType = old.deletedAt == null && record.deletedAt != null ? "entity.reverse" : "entity.amend";
      changes.push({ type, payload: { entity, record, basedOnUpdatedAt: old.updatedAt } });
    }

    // Anything left was removed outright rather than tombstoned. The domain does not do
    // that, but if it ever did, saying nothing would leave the record alive on every
    // other device forever — so it is sent as a reversal, which is the closest true
    // statement this side can make.
    for (const removed of previous.values()) {
      changes.push({
        type: "entity.reverse",
        payload: { entity, record: { ...removed, updatedAt: now, deletedAt: now }, basedOnUpdatedAt: removed.updatedAt }
      });
    }
  }

  return changes;
}

/** True when two books differ in anything this diff would report. Cheaper than diffing,
 *  for the common case where the answer is no.
 *
 *  It compares arrays in order, so reordering without editing reports a change that the
 *  diff then finds nothing in. That direction is harmless. The direction that would not
 *  be — saying "no change" when there is one — cannot happen, because equal
 *  serializations mean equal arrays. */
export const hasEntityChanges = (before: ProfileDocument, after: ProfileDocument): boolean =>
  SYNC_ARRAYS.some((entity) => {
    const left = before[entity as ProjectableCollection] as Versioned[];
    const right = after[entity as ProjectableCollection] as Versioned[];
    return left.length !== right.length || JSON.stringify(left) !== JSON.stringify(right);
  });
