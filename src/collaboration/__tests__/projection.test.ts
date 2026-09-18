// V4: applying remote events to the document.
//
// The property that decides whether this is correct is not "the right thing happens to
// one event" but "the end state does not depend on the order the pages arrived in".
// Two people on two devices pull at different moments; if the order mattered, they would
// be looking at two different amounts of money and neither screen would say so.
import { describe, expect, it } from "vitest";
import { projectEvents, type EntityEventPayload } from "../projection";
import type { VerifiedWorkspaceEvent } from "../model";
import { householdCashBoxId, householdCommonAccountId, householdPositions, accountBalance } from "../../data/selectors";
import { account, emptyDoc, expense, ref, transfer, T0 } from "../../data/__tests__/helpers";
import type { Movement, ProfileDocument } from "../../data/model";

const ME = "profile-me";
const YOU = "profile-you";
const NOW = T0 + 100_000;

let sequence = 0;
const event = (
  type: VerifiedWorkspaceEvent["type"],
  payload: EntityEventPayload | unknown,
  actorPersonId = ME
): VerifiedWorkspaceEvent => ({
  eventId: `event-${sequence++}`,
  workspaceId: "workspace-casa",
  deviceId: `device-${actorPersonId}`,
  stamp: { wallTime: NOW, counter: sequence, deviceId: `device-${actorPersonId}` },
  deviceSequence: sequence,
  keyVersion: 1,
  type,
  actorPersonId,
  payload,
  signatureVerified: true
});

const movementEvent = (
  type: VerifiedWorkspaceEvent["type"],
  record: Movement,
  extra: Partial<EntityEventPayload> = {},
  actor = ME
) => event(type, { entity: "movements", record, ...extra }, actor);

const groceries = (over: Partial<ReturnType<typeof expense>> = {}) => ({
  ...expense({ amountMinor: 12_000, date: "2026-07-05", accountId: "a1", paidBy: ME }),
  id: "mov-mercado",
  updatedAt: T0 + 1,
  ...over
});

const permutations = <T,>(items: T[]): T[][] => {
  if (items.length <= 1) return [items];
  return items.flatMap((item, index) =>
    permutations([...items.slice(0, index), ...items.slice(index + 1)]).map((rest) => [item, ...rest])
  );
};

const comparable = (document: ProfileDocument) => ({
  movements: [...document.movements].sort((a, b) => a.id.localeCompare(b.id)),
  accounts: [...document.accounts].sort((a, b) => a.id.localeCompare(b.id))
});

describe("projecting entity events", () => {
  it("creates a movement the other person recorded", () => {
    const base = emptyDoc({ accounts: [account("a1", "PEN", 1_000_000)] });

    const result = projectEvents(base, [movementEvent("entity.create", groceries(), {}, YOU)], NOW);

    expect(result.changed).toBe(1);
    expect(result.document.movements.map((movement) => movement.id)).toEqual(["mov-mercado"]);
    expect(result.conflicts).toEqual([]);
  });

  it("ignores the same creation arriving twice", () => {
    const base = emptyDoc({ accounts: [account("a1", "PEN", 1_000_000)] });
    const once = projectEvents(base, [movementEvent("entity.create", groceries())], NOW);

    const twice = projectEvents(once.document, [movementEvent("entity.create", groceries())], NOW + 1);

    expect(twice.changed).toBe(0);
    expect(twice.document.movements).toHaveLength(1);
  });

  it("leaves the document untouched when the whole page is already known", () => {
    const base = emptyDoc({ accounts: [account("a1", "PEN", 1_000_000)], movements: [groceries()] });

    const result = projectEvents(base, [movementEvent("entity.create", groceries())], NOW);

    // Same object, same updatedAt: a page of duplicates must not make the replica look
    // dirty and queue a pointless event back to everybody else.
    expect(result.document).toBe(base);
    expect(result.document.meta.updatedAt).toBe(base.meta.updatedAt);
  });

  it("does not undo a later amendment when the original creation arrives out of order", () => {
    const base = emptyDoc({ accounts: [account("a1", "PEN", 1_000_000)] });
    const amended = { ...groceries(), amountMinor: 15_000, updatedAt: T0 + 50 };
    const withAmendment = projectEvents(base, [movementEvent("entity.create", amended)], NOW);

    const late = projectEvents(withAmendment.document, [movementEvent("entity.create", groceries())], NOW + 1);

    expect((late.document.movements[0] as { amountMinor: number }).amountMinor).toBe(15_000);
  });

  it("amends an existing movement", () => {
    const base = emptyDoc({ accounts: [account("a1", "PEN", 1_000_000)], movements: [groceries()] });
    const corrected = { ...groceries(), amountMinor: 13_500, updatedAt: T0 + 20 };

    const result = projectEvents(base, [movementEvent("entity.amend", corrected, { basedOnUpdatedAt: T0 + 1 }, YOU)], NOW);

    expect((result.document.movements[0] as { amountMinor: number }).amountMinor).toBe(13_500);
    expect(result.conflicts).toEqual([]);
  });

  it("refuses an amendment for a movement this replica never saw", () => {
    const base = emptyDoc({ accounts: [account("a1", "PEN", 1_000_000)] });

    const result = projectEvents(base, [movementEvent("entity.amend", groceries(), { basedOnUpdatedAt: T0 })], NOW);

    // Applying it would resurrect an entity with no history here.
    expect(result.document.movements).toEqual([]);
    expect(result.conflicts[0]).toMatchObject({ reason: "enmienda-sin-entidad", applied: false });
  });

  it("records a concurrent edit even when the incoming version wins", () => {
    const base = emptyDoc({ accounts: [account("a1", "PEN", 1_000_000)], movements: [groceries({ updatedAt: T0 + 30 })] });
    const theirs = { ...groceries(), amountMinor: 19_000, updatedAt: T0 + 40 };

    const result = projectEvents(base, [movementEvent("entity.amend", theirs, { basedOnUpdatedAt: T0 + 1 }, YOU)], NOW);

    expect((result.document.movements[0] as { amountMinor: number }).amountMinor).toBe(19_000);
    expect(result.conflicts[0]).toMatchObject({ reason: "edicion-concurrente", applied: true, actorPersonId: YOU });
  });

  it("records a concurrent edit that LOSES, which is the one nobody would otherwise notice", () => {
    const base = emptyDoc({ accounts: [account("a1", "PEN", 1_000_000)], movements: [groceries({ amountMinor: 20_000, updatedAt: T0 + 90 })] });
    const theirs = { ...groceries(), amountMinor: 19_000, updatedAt: T0 + 40 };

    const result = projectEvents(base, [movementEvent("entity.amend", theirs, { basedOnUpdatedAt: T0 + 1 }, YOU)], NOW);

    expect((result.document.movements[0] as { amountMinor: number }).amountMinor).toBe(20_000);
    expect(result.conflicts[0]).toMatchObject({ reason: "edicion-concurrente", applied: false, actorPersonId: YOU });
  });

  it("records an amendment that lost without being concurrent", () => {
    const base = emptyDoc({ accounts: [account("a1", "PEN", 1_000_000)], movements: [groceries({ updatedAt: T0 + 900 })] });
    // Written against exactly the version on disk, so nothing looks concurrent — and yet
    // it loses the total order because its own stamp is older. Silence here was a real
    // gap: the amendment simply vanished.
    const older = { ...groceries(), amountMinor: 1, updatedAt: T0 + 5 };

    const result = projectEvents(base, [movementEvent("entity.amend", older, { basedOnUpdatedAt: T0 + 900 })], NOW);

    expect((result.document.movements[0] as { amountMinor: number }).amountMinor).toBe(12_000);
    expect(result.conflicts[0]).toMatchObject({ reason: "enmienda-descartada", applied: false });
  });

  it("says nothing about an amendment that was not concurrent", () => {
    const base = emptyDoc({ accounts: [account("a1", "PEN", 1_000_000)], movements: [groceries()] });
    const next = { ...groceries(), amountMinor: 13_000, updatedAt: T0 + 20 };

    const result = projectEvents(base, [movementEvent("entity.amend", next, { basedOnUpdatedAt: T0 + 1 })], NOW);

    expect(result.conflicts).toEqual([]);
  });

  it("tombstones a reversal instead of erasing the movement", () => {
    const base = emptyDoc({ accounts: [account("a1", "PEN", 1_000_000)], movements: [groceries()] });

    const result = projectEvents(base, [movementEvent("entity.reverse", { ...groceries(), updatedAt: T0 + 60 })], NOW);

    // ADR-0005: an accepted financial movement is never rewritten without a trace.
    expect(result.document.movements).toHaveLength(1);
    expect(result.document.movements[0]?.deletedAt).toBe(T0 + 60);
  });

  it("ignores a reversal that arrives twice", () => {
    const base = emptyDoc({ accounts: [account("a1", "PEN", 1_000_000)], movements: [groceries()] });
    const once = projectEvents(base, [movementEvent("entity.reverse", { ...groceries(), updatedAt: T0 + 60 })], NOW);

    const twice = projectEvents(once.document, [movementEvent("entity.reverse", { ...groceries(), updatedAt: T0 + 70 })], NOW);

    expect(twice.changed).toBe(0);
  });

  it("refuses a payload it cannot read, without touching anything", () => {
    const base = emptyDoc({ accounts: [account("a1", "PEN", 1_000_000)] });

    const result = projectEvents(base, [
      event("entity.create", { entity: "movements", record: { updatedAt: 1 } }),
      event("entity.create", { entity: "cuentasInventadas", record: { id: "x", updatedAt: 1 } })
    ], NOW);

    expect(result.document).toBe(base);
    expect(result.conflicts.map((conflict) => conflict.reason)).toEqual(["payload-no-reconocible", "coleccion-desconocida"]);
  });

  it("ignores events that are not about entities at all", () => {
    const base = emptyDoc({ accounts: [account("a1", "PEN", 1_000_000)] });

    const result = projectEvents(base, [event("membership.add", { personId: YOU })], NOW);

    expect(result.document).toBe(base);
    expect(result.conflicts).toEqual([]);
  });
});

describe("convergence", () => {
  // Scope, stated rather than assumed: the relay hands every replica the SAME total
  // order, and the engine refuses a page whose sequence goes backwards, so a create
  // always reaches a replica before the amendments written against it. Convergence is
  // therefore asserted over orders that respect that — not over every permutation, which
  // would be claiming a guarantee the design does not make. The case it excludes has its
  // own test below, and it is not silent.
  const causal = <T,>(orders: T[][], comesFirst: T, thenThis: T): T[][] =>
    orders.filter((order) => order.indexOf(comesFirst) < order.indexOf(thenThis));

  it("lands on the same document whatever order the events arrive in", () => {
    const base = emptyDoc({ accounts: [account("a1", "PEN", 1_000_000)] });
    const rent = { ...groceries(), id: "mov-alquiler", amountMinor: 150_000, updatedAt: T0 + 5 };
    const events = [
      movementEvent("entity.create", groceries()),
      movementEvent("entity.create", rent, {}, YOU),
      movementEvent("entity.amend", { ...groceries(), amountMinor: 13_000, updatedAt: T0 + 20 }, { basedOnUpdatedAt: T0 + 1 }),
      movementEvent("entity.amend", { ...groceries(), amountMinor: 14_000, updatedAt: T0 + 25 }, { basedOnUpdatedAt: T0 + 1 }, YOU)
    ];

    const orders = causal(causal(permutations(events), events[0]!, events[2]!), events[0]!, events[3]!);
    const outcomes = orders.map((order) => JSON.stringify(comparable(projectEvents(base, order, NOW).document)));

    expect(orders.length).toBeGreaterThan(5);
    expect(new Set(outcomes).size).toBe(1);
  });

  it("loses an amendment whose creation never arrived — and says so", () => {
    const base = emptyDoc({ accounts: [account("a1", "PEN", 1_000_000)] });
    const create = movementEvent("entity.create", groceries());
    const amend = movementEvent("entity.amend", { ...groceries(), amountMinor: 13_000, updatedAt: T0 + 20 }, { basedOnUpdatedAt: T0 + 1 });

    // Reachable in one way only: the relay rejects the create and accepts the amendment
    // from the same batch, so the create is retried and lands afterwards. The amendment
    // is then gone for good.
    const first = projectEvents(base, [amend], NOW);
    const then = projectEvents(first.document, [create], NOW + 1);

    expect((then.document.movements[0] as { amountMinor: number }).amountMinor).toBe(12_000);
    // The loss is recorded, which is the whole mitigation: ADR-0005 wants gaps
    // quarantined rather than guessed, and a silent resurrection would be worse than a
    // visible gap.
    expect(first.conflicts[0]).toMatchObject({ reason: "enmienda-sin-entidad", applied: false, recordId: "mov-mercado" });
  });

  it("converges even when a page is replayed in the middle of another order", () => {
    const base = emptyDoc({ accounts: [account("a1", "PEN", 1_000_000)] });
    const create = movementEvent("entity.create", groceries());
    const amend = movementEvent("entity.amend", { ...groceries(), amountMinor: 13_000, updatedAt: T0 + 20 }, { basedOnUpdatedAt: T0 + 1 });

    const straight = projectEvents(base, [create, amend], NOW).document;
    const replayed = projectEvents(projectEvents(base, [create, amend], NOW).document, [create, amend, create], NOW + 1).document;

    expect(comparable(replayed)).toEqual(comparable(straight));
  });
});

describe("the household invariant survives the projection", () => {
  // The master identity of ADR-0009: Σ positions = common account + cash box, with the
  // box at zero. If the projection loses a leg, this is what notices.
  const MEMBERS = [ME, YOU];

  const householdBase = (): ProfileDocument => emptyDoc({
    accounts: [
      { ...account("comun", "PEN", 0), holderProfileIds: MEMBERS },
      { ...account("caja", "PEN", 0), holderProfileIds: MEMBERS, liquidity: "caja" }
    ]
  });

  const advanceLegs = (id: string, amountMinor: number, payer: string, at: number): Movement[] => [
    { ...expense({ amountMinor, date: "2026-07-05", accountId: "caja", paidBy: payer }), id: `${id}-gasto`, updatedAt: at, linkId: id },
    // The shape `addHouseholdAdvance` actually writes: `kind: "account"` with the
    // member's profileId as an OPAQUE id, never a real account of theirs (ADR-0005 L46).
    { ...transfer({ amountMinor, date: "2026-07-05", from: { kind: "account", id: payer, profileId: payer }, to: ref("account", "caja") }), id: `${id}-pierna`, updatedAt: at, linkId: id }
  ];

  it("closes exactly once every leg has been projected, in any order", () => {
    const base = householdBase();
    const legs = [...advanceLegs("adelanto-1", 12_000, ME, T0 + 1), ...advanceLegs("adelanto-2", 8_000, YOU, T0 + 2)];
    const events = legs.map((leg) => movementEvent("entity.create", leg));

    for (const order of permutations(events).slice(0, 24)) {
      const projected = projectEvents(base, order, NOW).document;
      const positions = householdPositions(projected, MEMBERS);
      const total = positions.reduce((sum, position) => sum + position.positionMinor, 0);
      const commonId = householdCommonAccountId(projected, MEMBERS);
      const boxId = householdCashBoxId(projected);

      expect(total).toBe(
        (commonId ? accountBalance(projected, commonId) : 0) + (boxId ? accountBalance(projected, boxId) : 0)
      );
      expect(boxId ? accountBalance(projected, boxId) : 0).toBe(0);
    }
  });
});
