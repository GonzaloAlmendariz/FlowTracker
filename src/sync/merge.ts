// Dependency-free Last-Writer-Wins merge with tombstones (ADR-0002/0003). For a
// single user across their own devices, concurrent edits to the SAME record are rare;
// per-record newest-`updatedAt` wins, deletes are tombstones. The merge is generalized
// across ALL syncable arrays (SYNC_ARRAYS) and its tie-break is DETERMINISTIC and
// COMMUTATIVE — merge(a,b) === merge(b,a) — so two devices converge to the same result
// regardless of who syncs first. (Automerge/Yjs is the documented upgrade path if true
// concurrent multi-user editing is ever approved.)

import { SYNC_ARRAYS, type Preferences, type ProfileDocument, type Versioned } from "../data/model";

// Total order over two versions of the same record: newer updatedAt wins; on a tie a
// delete wins over a live edit; on a further tie the larger JSON serialization wins
// (arbitrary but stable and order-independent).
//
// Exported because the v4 event projection needs the SAME order: an event log replayed
// in a different order on another device must land on the same record, and reproving
// that property for a second comparator would be reproving it badly.
export function better<T extends Versioned>(x: T, y: T): T {
  if (x.updatedAt !== y.updatedAt) return x.updatedAt > y.updatedAt ? x : y;
  const xDel = x.deletedAt != null;
  const yDel = y.deletedAt != null;
  if (xDel !== yDel) return xDel ? x : y;
  return JSON.stringify(x) >= JSON.stringify(y) ? x : y;
}

// Merge two lists of versioned records by id under the total order above. Tombstones
// are retained (never resurrected) so a delete on one device propagates.
export function mergeById<T extends Versioned>(local: T[], remote: T[]): T[] {
  const winner = new Map<string, T>();
  for (const rec of [...local, ...remote]) {
    const cur = winner.get(rec.id);
    winner.set(rec.id, cur ? better(rec, cur) : rec);
  }
  return [...winner.values()];
}

// Merge two profile documents. Guards: different profiles never merge (local wins);
// a schemaVersion mismatch is NOT blind-merged (that would drop fields the other
// schema doesn't know) — local is kept and the caller migrates first.
export function mergeDocuments(local: ProfileDocument, remote: ProfileDocument): ProfileDocument {
  if (local.profileId !== remote.profileId) return local;
  if (remote.meta.schemaVersion !== local.meta.schemaVersion) return local;

  const merged: ProfileDocument = { ...local };
  const mergedArrays = merged as unknown as Record<string, unknown>;
  for (const key of SYNC_ARRAYS) {
    // `?? []`: una clave de SYNC_ARRAYS puede faltar en un documento que viene
    // de otro dispositivo con una versión anterior de la app. Sin esto la fusión
    // entera muere con «local is not iterable» y el sync se para en seco.
    mergedArrays[key] = mergeById((local[key] ?? []) as Versioned[], (remote[key] ?? []) as Versioned[]);
  }
  const preferences: Preferences = remote.preferences.updatedAt > local.preferences.updatedAt ? remote.preferences : local.preferences;
  return {
    ...merged,
    preferences,
    meta: { updatedAt: Math.max(local.meta.updatedAt, remote.meta.updatedAt), schemaVersion: local.meta.schemaVersion }
  };
}

// Drop tombstones older than `ttlMs` to keep documents from growing forever. Safe only
// once every device has seen the delete; the generous default trades space for safety.
// (A "seen-by-all" watermark prune is the documented follow-on — see ADR-0002 §sync.)
export function pruneTombstones(doc: ProfileDocument, now: number, ttlMs = 1000 * 60 * 60 * 24 * 90): ProfileDocument {
  const fresh = <T extends Versioned>(r: T) => r.deletedAt == null || now - r.deletedAt < ttlMs;
  const pruned: ProfileDocument = { ...doc };
  const prunedArrays = pruned as unknown as Record<string, unknown>;
  for (const key of SYNC_ARRAYS) {
    prunedArrays[key] = ((doc[key] ?? []) as Versioned[]).filter(fresh);
  }
  return pruned;
}
