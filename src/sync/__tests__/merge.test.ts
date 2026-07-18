import { describe, expect, it } from "vitest";
import { mergeById, mergeDocuments, pruneTombstones } from "../merge";
import { emptyDoc, expense } from "../../data/__tests__/helpers";
import type { ProfileDocument, Versioned } from "../../data/model";

describe("LWW mergeById", () => {
  it("newest updatedAt wins", () => {
    expect(mergeById([{ id: "x", updatedAt: 1 }], [{ id: "x", updatedAt: 2 }])[0].updatedAt).toBe(2);
  });

  it("is commutative on an updatedAt tie", () => {
    const a = [{ id: "x", updatedAt: 5, v: "a" }];
    const b = [{ id: "x", updatedAt: 5, v: "b" }];
    expect(mergeById(a, b)).toEqual(mergeById(b, a));
  });

  it("a delete wins over a live edit on a tie, either order", () => {
    const live: Versioned[] = [{ id: "x", updatedAt: 5 }];
    const del: Versioned[] = [{ id: "x", updatedAt: 5, deletedAt: 5 }];
    expect(mergeById(live, del)[0].deletedAt).toBe(5);
    expect(mergeById(del, live)[0].deletedAt).toBe(5);
  });
});

describe("mergeDocuments guards", () => {
  it("does not blind-merge across schema versions", () => {
    const local = emptyDoc();
    const remote = emptyDoc({ meta: { updatedAt: 999, schemaVersion: 2 as ProfileDocument["meta"]["schemaVersion"] } });
    expect(mergeDocuments(local, remote)).toBe(local);
  });

  it("propagates a remote tombstone for the same record", () => {
    const local = emptyDoc({ movements: [expense({ id: "m", amountMinor: 100, updatedAt: 1 })] });
    const remote = emptyDoc({ movements: [expense({ id: "m", amountMinor: 100, updatedAt: 5, deletedAt: 5 })] });
    expect(mergeDocuments(local, remote).movements[0].deletedAt).toBe(5);
  });
});

describe("pruneTombstones", () => {
  it("drops old tombstones, keeps recent tombstones and live records", () => {
    const now = 1_700_000_000_000;
    const day = 24 * 60 * 60 * 1000;
    const doc = emptyDoc({
      movements: [
        expense({ id: "live", amountMinor: 100 }),
        expense({ id: "old", amountMinor: 100, deletedAt: now - 100 * day }),
        expense({ id: "recent", amountMinor: 100, deletedAt: now - 1000 })
      ]
    });
    const ids = pruneTombstones(doc, now).movements.map((m) => m.id);
    expect(ids).toContain("live");
    expect(ids).toContain("recent");
    expect(ids).not.toContain("old");
  });
});
