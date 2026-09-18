// V4d: turning a save into events, at the one place a save happens.
//
// The property that makes this trustworthy is a round trip: project what the diff
// produced onto the book it started from, and get the book it ended at. Anything less is
// a save that looks complete here and arrives incomplete there.
import { describe, expect, it } from "vitest";
import { diffDocuments, hasEntityChanges } from "../diff";
import { projectEvents } from "../projection";
import type { VerifiedWorkspaceEvent } from "../model";
import { SYNC_ARRAYS, type ProfileDocument } from "../../data/model";
import { account, card, emptyDoc, expense, goal, T0 } from "../../data/__tests__/helpers";

const NOW = T0 + 100_000;

let sequence = 0;
const asEvents = (document: ProfileDocument, next: ProfileDocument): VerifiedWorkspaceEvent[] =>
  diffDocuments(document, next, NOW).map((change) => ({
    eventId: `event-${sequence++}`,
    workspaceId: "workspace-casa",
    deviceId: "device-mio",
    stamp: { wallTime: NOW, counter: sequence, deviceId: "device-mio" },
    deviceSequence: sequence,
    keyVersion: 1,
    type: change.type,
    actorPersonId: "person-me",
    payload: change.payload,
    signatureVerified: true
  }));

const entities = (document: ProfileDocument) =>
  Object.fromEntries(SYNC_ARRAYS.map((entity) => [
    entity,
    [...(document[entity] as { id: string }[])].sort((a, b) => a.id.localeCompare(b.id))
  ]));

const roundTrips = (before: ProfileDocument, after: ProfileDocument) => {
  const projected = projectEvents(before, asEvents(before, after), NOW);
  expect(entities(projected.document)).toEqual(entities(after));
  return projected;
};

const groceries = (over = {}) => ({ ...expense({ amountMinor: 12_000, date: "2026-09-05", accountId: "a1" }), id: "mov-mercado", updatedAt: T0 + 1, ...over });
const base = () => emptyDoc({ accounts: [account("a1", "PEN", 1_000_000)] });

describe("reading a save as events", () => {
  it("sees a new movement as a creation", () => {
    const before = base();
    const after = { ...before, movements: [groceries()] };

    const changes = diffDocuments(before, after, NOW);

    expect(changes).toHaveLength(1);
    expect(changes[0]).toMatchObject({ type: "entity.create", payload: { entity: "movements" } });
    expect(changes[0]?.payload.basedOnUpdatedAt).toBeUndefined();
    roundTrips(before, after);
  });

  it("sees a corrected amount as an amendment, against the version it replaced", () => {
    const before = { ...base(), movements: [groceries()] };
    const after = { ...before, movements: [groceries({ amountMinor: 13_500, updatedAt: T0 + 40 })] };

    const changes = diffDocuments(before, after, NOW);

    expect(changes[0]).toMatchObject({ type: "entity.amend" });
    // The causal token has to be the OLD updatedAt. The new one would make every
    // amendment look unconflicted, which is how a real conflict goes unseen.
    expect(changes[0]?.payload.basedOnUpdatedAt).toBe(T0 + 1);
    roundTrips(before, after);
  });

  it("sees a tombstone as a reversal, not an amendment", () => {
    const before = { ...base(), movements: [groceries()] };
    const after = { ...before, movements: [groceries({ deletedAt: T0 + 60, updatedAt: T0 + 60 })] };

    const changes = diffDocuments(before, after, NOW);

    // The two mean different things to whoever reads the other book.
    expect(changes[0]?.type).toBe("entity.reverse");
    roundTrips(before, after);
  });

  it("sees an outright removal as a reversal, so it does not live on forever elsewhere", () => {
    const before = { ...base(), movements: [groceries()] };
    const after = { ...before, movements: [] };

    const changes = diffDocuments(before, after, NOW);

    expect(changes[0]).toMatchObject({ type: "entity.reverse", payload: { entity: "movements" } });
    expect(changes[0]?.payload.record.deletedAt).toBe(NOW);
    // Not a literal round trip: the other book keeps a tombstone where this one has
    // nothing, which is the correct outcome and the reason tombstones exist.
    const projected = projectEvents(before, asEvents(before, after), NOW);
    expect(projected.document.movements[0]?.deletedAt).toBe(NOW);
  });

  it("says nothing when nothing changed", () => {
    const before = { ...base(), movements: [groceries()] };

    expect(diffDocuments(before, { ...before }, NOW)).toEqual([]);
    expect(hasEntityChanges(before, { ...before })).toBe(false);
  });

  it("ignores a bumped meta or preferences, which are not entities", () => {
    const before = { ...base(), movements: [groceries()] };
    const after = {
      ...before,
      meta: { ...before.meta, updatedAt: NOW },
      preferences: { ...before.preferences, compact: true, updatedAt: NOW }
    };

    // ADR-0005 keeps LWW for non-financial preferences, and they have no id to be an
    // entity by.
    expect(diffDocuments(before, after, NOW)).toEqual([]);
  });
});

describe("a save that touched several things at once", () => {
  it("reports every collection, not just movements", () => {
    const before = base();
    const after: ProfileDocument = {
      ...before,
      movements: [groceries()],
      creditCards: [card("t1")],
      savingsGoals: [goal("g1", { targetAmountMinor: 500_000 })],
      accounts: [account("a1", "PEN", 1_000_000), account("a2", "PEN", 20_000)]
    };

    const changes = diffDocuments(before, after, NOW);

    expect(new Set(changes.map((change) => change.payload.entity)))
      .toEqual(new Set(["movements", "creditCards", "savingsGoals", "accounts"]));
    roundTrips(before, after);
  });

  it("round-trips a save that creates, amends and reverses in one go", () => {
    const before = {
      ...base(),
      movements: [groceries(), { ...groceries(), id: "mov-alquiler", amountMinor: 150_000 }]
    };
    const after = {
      ...before,
      movements: [
        groceries({ amountMinor: 13_000, updatedAt: T0 + 40 }),
        { ...groceries(), id: "mov-alquiler", amountMinor: 150_000, deletedAt: T0 + 50, updatedAt: T0 + 50 },
        { ...groceries(), id: "mov-luz", amountMinor: 8_000, updatedAt: T0 + 60 }
      ]
    };

    const projected = roundTrips(before, after);

    expect(projected.conflicts).toEqual([]);
    expect(projected.changed).toBe(3);
  });

  it("does not mistake a reorder for a change", () => {
    const before = {
      ...base(),
      movements: [groceries(), { ...groceries(), id: "mov-alquiler", amountMinor: 150_000 }]
    };
    const after = { ...before, movements: [...before.movements].reverse() };

    // The cheap pre-check compares in order and will say "maybe"; the diff is what
    // decides, and it must say nothing.
    expect(diffDocuments(before, after, NOW)).toEqual([]);
  });

  it("notices a change the cheap pre-check is asked about", () => {
    const before = { ...base(), movements: [groceries()] };
    const after = { ...before, movements: [groceries({ amountMinor: 99_000, updatedAt: T0 + 40 })] };

    expect(hasEntityChanges(before, after)).toBe(true);
  });
});

describe("the round trip holds over a generated history", () => {
  it("reproduces the second book from the first, whatever the save did", () => {
    let before = base();
    let seed = 7;
    let clock = T0;
    const random = () => (seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648) / 2_147_483_648;
    // Monotonic, and never touching a tombstoned record: both are what the store does.
    // The generator has to stay inside what the app can produce, or it tests a history
    // that cannot happen and hides the ones that can.
    const stamp = () => (clock += 1 + Math.floor(random() * 5));

    for (let step = 0; step < 80; step += 1) {
      const movements = [...before.movements];
      const live = movements.map((movement, index) => ({ movement, index })).filter((entry) => entry.movement.deletedAt == null);
      const roll = random();
      if (roll < 0.45 || !live.length) {
        movements.push({ ...groceries(), id: `mov-${step}`, amountMinor: Math.floor(random() * 90_000) + 100, updatedAt: stamp() });
      } else if (roll < 0.8) {
        const { index } = live[Math.floor(random() * live.length)]!;
        movements[index] = { ...movements[index]!, amountMinor: Math.floor(random() * 90_000) + 100, updatedAt: stamp() };
      } else {
        const { index } = live[Math.floor(random() * live.length)]!;
        const at = stamp();
        movements[index] = { ...movements[index]!, deletedAt: at, updatedAt: at };
      }
      const after = { ...before, movements };

      const projected = projectEvents(before, asEvents(before, after), NOW);
      expect(entities(projected.document)).toEqual(entities(after));
      before = after;
    }
  });

  it("does NOT carry a save that lowers updatedAt, and that is the total order working", () => {
    const before = { ...base(), movements: [groceries({ amountMinor: 20_000, updatedAt: T0 + 900 })] };
    const after = { ...before, movements: [groceries({ amountMinor: 1, updatedAt: T0 + 5 })] };

    const projected = projectEvents(before, asEvents(before, after), NOW);

    // The limit, stated: the round trip holds only while `updatedAt` moves forward. The
    // store stamps `Date.now()`, so this needs the machine clock to jump backwards — rare,
    // not impossible. The event still travels; the other side keeps the newer version and
    // records the disagreement rather than taking an older amount on faith.
    expect((projected.document.movements[0] as { amountMinor: number }).amountMinor).toBe(20_000);
    expect(projected.conflicts[0]).toMatchObject({ reason: "enmienda-descartada", applied: false });
  });
});
