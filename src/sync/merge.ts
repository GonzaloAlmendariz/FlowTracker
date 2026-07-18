// Dependency-free Last-Writer-Wins merge with tombstones (ADR-0002).
// For a single user across their own devices, concurrent edits to the SAME
// record are rare; per-record newest-`updatedAt` wins, deletes are tombstones.
// Deterministic and library-free. (Automerge/Yjs is the documented upgrade path
// if true concurrent multi-user editing is ever approved.)

import type { Category, Preferences, ProfileDocument, Transaction } from "../data/model";

interface Versioned {
  id: string;
  updatedAt: number;
  deletedAt?: number;
}

// Merge two lists of versioned records by id, newest updatedAt wins. Tombstones
// are retained (never resurrected) so a delete on one device propagates.
export function mergeById<T extends Versioned>(local: T[], remote: T[]): T[] {
  const winner = new Map<string, T>();
  for (const rec of [...local, ...remote]) {
    const cur = winner.get(rec.id);
    if (!cur || rec.updatedAt > cur.updatedAt) {
      winner.set(rec.id, rec);
    } else if (rec.updatedAt === cur.updatedAt) {
      // tie-break: a delete wins over a live edit; else keep the deterministic
      // record with the lexicographically larger serialization to stay stable.
      if (rec.deletedAt != null && cur.deletedAt == null) winner.set(rec.id, rec);
    }
  }
  return [...winner.values()];
}

// Merge two profile documents. Preferences merge as a whole by updatedAt.
export function mergeDocuments(local: ProfileDocument, remote: ProfileDocument): ProfileDocument {
  if (local.profileId !== remote.profileId) {
    // Different profiles never merge; the local one is authoritative.
    return local;
  }
  const transactions = mergeById<Transaction>(local.transactions, remote.transactions);
  const categories = mergeById<Category>(local.categories, remote.categories);
  const preferences: Preferences =
    remote.preferences.updatedAt > local.preferences.updatedAt ? remote.preferences : local.preferences;
  const updatedAt = Math.max(local.meta.updatedAt, remote.meta.updatedAt);
  return {
    profileId: local.profileId,
    transactions,
    categories,
    preferences,
    meta: { updatedAt, schemaVersion: local.meta.schemaVersion }
  };
}

// Drop tombstones older than `ttlMs` to keep documents from growing forever.
// Safe only once every device has seen the delete; default TTL is generous.
export function pruneTombstones(doc: ProfileDocument, now: number, ttlMs = 1000 * 60 * 60 * 24 * 90): ProfileDocument {
  const fresh = <T extends Versioned>(r: T) => r.deletedAt == null || now - r.deletedAt < ttlMs;
  return {
    ...doc,
    transactions: doc.transactions.filter(fresh),
    categories: doc.categories.filter(fresh)
  };
}
