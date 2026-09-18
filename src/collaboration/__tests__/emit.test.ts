// V4c: the write half. A local change becomes a signed, encrypted event in the outbox.
//
// The test that matters most here is not the round trip — it is the race. Encrypting is
// async, so two saves close together can both read the same `nextDeviceSequence` and
// produce two events claiming it. The event log calls that a broken device chain and
// quarantines one: a movement that looks saved here and never arrives there.
import { describe, expect, it } from "vitest";
import { amendmentOf, WorkspaceEventEmitter, type EmitterIdentity } from "../emit";
import { DirectoryKeyResolver } from "../keyResolver";
import { createHouseholdWorkspace, mintPersonIdentity } from "../identity";
import {
  generateWorkspaceKeyBytes,
  importWorkspaceKey,
  sealWorkspaceKeyForDevice,
  verifyAndDecryptWorkspaceEvent
} from "../crypto";
import { projectEvents, type EntityEventPayload } from "../projection";
import { WorkspaceReplicaStore } from "../replicaStore";
import { MemoryAdapter, Repository } from "../../data/repository";
import type { CollaborationDirectory, VerifiedWorkspaceEvent } from "../model";
import { account, emptyDoc, expense, T0 } from "../../data/__tests__/helpers";

const WORKSPACE = "workspace-casa";
const NOW = T0 + 100_000;

const setup = async () => {
  const gonzalo = await mintPersonIdentity("Gonzalo", "Su laptop", T0);
  const raw = generateWorkspaceKeyBytes();
  const workspaceKey = await importWorkspaceKey(raw);
  const sealed = await sealWorkspaceKeyForDevice(raw, WORKSPACE, 1, gonzalo.device.id, gonzalo.keys.agreementPublicJwk);
  const directory: CollaborationDirectory = {
    people: [gonzalo.person],
    devices: [gonzalo.device],
    workspaces: [createHouseholdWorkspace("La casa", "PEN", gonzalo.person.id, T0, WORKSPACE)]
  };
  const replicas = new WorkspaceReplicaStore(new Repository(new MemoryAdapter()));
  replicas.ensure(WORKSPACE, gonzalo.device.id);
  const identity: EmitterIdentity = {
    workspaceId: WORKSPACE,
    deviceId: gonzalo.device.id,
    personId: gonzalo.person.id,
    keyVersion: 1,
    workspaceKey,
    signingPrivateKey: gonzalo.keys.signingPrivateKey
  };
  const resolver = new DirectoryKeyResolver(WORKSPACE, () => directory, {
    deviceId: gonzalo.device.id,
    agreementPrivateKey: gonzalo.keys.agreementPrivateKey,
    sealed: () => [sealed]
  });
  return { gonzalo, directory, replicas, identity, resolver, workspaceKey };
};

const groceries = (amountMinor = 12_000, over = {}) => ({
  ...expense({ amountMinor, date: "2026-09-05", accountId: "a1" }),
  id: "mov-mercado",
  updatedAt: T0 + 1,
  ...over
});

const movementPayload = (amountMinor = 12_000): EntityEventPayload => ({ entity: "movements", record: groceries(amountMinor) });

describe("queueing an event", () => {
  it("produces something the read half can verify and open", async () => {
    const { identity, replicas, resolver, gonzalo } = await setup();
    const emitter = new WorkspaceEventEmitter(replicas, identity, () => NOW);

    const encrypted = await emitter.queue("entity.create", movementPayload());

    const verifyKey = await resolver.signingKey(gonzalo.device.id);
    const contentKey = await resolver.workspaceKey(1);
    const opened = await verifyAndDecryptWorkspaceEvent<EntityEventPayload>(encrypted, contentKey!, verifyKey!);

    expect(opened.actorPersonId).toBe(gonzalo.person.id);
    expect(opened.type).toBe("entity.create");
    expect(opened.payload.record.id).toBe("mov-mercado");
  });

  it("leaves nothing readable in the envelope", async () => {
    const { identity, replicas } = await setup();
    const emitter = new WorkspaceEventEmitter(replicas, identity, () => NOW);

    const encrypted = await emitter.queue("entity.create", movementPayload(48_700));

    const envelope = JSON.stringify(encrypted);
    expect(envelope).not.toContain("48700");
    expect(envelope).not.toContain("mov-mercado");
    expect(envelope).not.toContain("entity.create");
  });

  it("puts it in the outbox, where the engine will find it", async () => {
    const { identity, replicas } = await setup();
    const emitter = new WorkspaceEventEmitter(replicas, identity, () => NOW);

    const encrypted = await emitter.queue("entity.create", movementPayload());

    expect(replicas.read(WORKSPACE)?.outbox.map((event) => event.eventId)).toEqual([encrypted.eventId]);
  });
});

describe("the device chain", () => {
  it("gives concurrent saves distinct, consecutive sequence numbers", async () => {
    const { identity, replicas } = await setup();
    const emitter = new WorkspaceEventEmitter(replicas, identity, () => NOW);

    // Fired without awaiting each other: the shape of two quick saves in the UI.
    const events = await Promise.all([
      emitter.queue("entity.create", movementPayload(1_000)),
      emitter.queue("entity.create", movementPayload(2_000)),
      emitter.queue("entity.create", movementPayload(3_000))
    ]);

    expect(events.map((event) => event.deviceSequence)).toEqual([1, 2, 3]);
    expect(new Set(events.map((event) => event.eventId)).size).toBe(3);
  });

  it("links each event to the previous one from this device", async () => {
    const { identity, replicas } = await setup();
    const emitter = new WorkspaceEventEmitter(replicas, identity, () => NOW);

    const events = await Promise.all([
      emitter.queue("entity.create", movementPayload(1_000)),
      emitter.queue("entity.create", movementPayload(2_000)),
      emitter.queue("entity.create", movementPayload(3_000))
    ]);

    // A reader notices a missing event of ours only because of this chain.
    expect(events[0]?.previousDeviceEventId).toBeUndefined();
    expect(events[1]?.previousDeviceEventId).toBe(events[0]?.eventId);
    expect(events[2]?.previousDeviceEventId).toBe(events[1]?.eventId);
  });

  it("advances the logical clock even if the machine clock stands still", async () => {
    const { identity, replicas } = await setup();
    const emitter = new WorkspaceEventEmitter(replicas, identity, () => NOW);

    const events = await Promise.all([
      emitter.queue("entity.create", movementPayload(1_000)),
      emitter.queue("entity.create", movementPayload(2_000))
    ]);

    expect(events[1]!.stamp.counter).toBeGreaterThan(events[0]!.stamp.counter);
  });

  it("does not burn a sequence number on an event that could not be written", async () => {
    const { identity, replicas } = await setup();
    const broken = new WorkspaceEventEmitter(replicas, { ...identity, workspaceKey: undefined as unknown as CryptoKey }, () => NOW);

    await expect(broken.queue("entity.create", movementPayload())).rejects.toThrow();
    const after = new WorkspaceEventEmitter(replicas, identity, () => NOW);
    const recovered = await after.queue("entity.create", movementPayload());

    // Sequence 1 is still free: an outbox entry whose encryption failed would have taken
    // it and broken the chain for everything after.
    expect(recovered.deviceSequence).toBe(1);
    expect(replicas.read(WORKSPACE)?.outbox).toHaveLength(1);
  });

  it("keeps working after one save fails", async () => {
    const { identity, replicas } = await setup();
    const emitter = new WorkspaceEventEmitter(replicas, identity, () => NOW);

    const results = await Promise.allSettled([
      emitter.queue("entity.create", movementPayload(1_000)),
      // An unknown event type is refused inside `encryptWorkspaceEvent`.
      emitter.queue("entity.inventado" as never, movementPayload(2_000)),
      emitter.queue("entity.create", movementPayload(3_000))
    ]);

    // One failure must not wedge every save that comes after it.
    expect(results.map((result) => result.status)).toEqual(["fulfilled", "rejected", "fulfilled"]);
    expect(replicas.read(WORKSPACE)?.outbox).toHaveLength(2);
  });
});

describe("what the other device ends up seeing", () => {
  const verified = async (encrypted: Awaited<ReturnType<WorkspaceEventEmitter["queue"]>>, resolver: DirectoryKeyResolver, deviceId: string) =>
    verifyAndDecryptWorkspaceEvent<EntityEventPayload>(encrypted, (await resolver.workspaceKey(1))!, (await resolver.signingKey(deviceId))!) as unknown as VerifiedWorkspaceEvent;

  it("carries a create all the way into the other book", async () => {
    const { identity, replicas, resolver, gonzalo } = await setup();
    const emitter = new WorkspaceEventEmitter(replicas, identity, () => NOW);
    const theirBook = emptyDoc({ profileId: "profile-casa", accounts: [account("a1", "PEN", 0)] });

    const event = await verified(await emitter.queue("entity.create", movementPayload(12_000)), resolver, gonzalo.device.id);
    const projected = projectEvents(theirBook, [event], NOW);

    expect(projected.document.movements.map((movement) => movement.id)).toEqual(["mov-mercado"]);
  });

  it("an amendment built from the record it replaces reads as no conflict", async () => {
    const { identity, replicas, resolver, gonzalo } = await setup();
    const emitter = new WorkspaceEventEmitter(replicas, identity, () => NOW);
    const theirBook = emptyDoc({ profileId: "profile-casa", accounts: [account("a1", "PEN", 0)], movements: [groceries()] });
    const corrected = groceries(13_500, { updatedAt: T0 + 40 });

    const event = await verified(
      await emitter.queue("entity.amend", amendmentOf("movements", groceries(), corrected)),
      resolver,
      gonzalo.device.id
    );
    const projected = projectEvents(theirBook, [event], NOW);

    expect(projected.conflicts).toEqual([]);
    expect((projected.document.movements[0] as { amountMinor: number }).amountMinor).toBe(13_500);
  });

  it("an amendment against a version the other side already moved past reads as a conflict", async () => {
    const { identity, replicas, resolver, gonzalo } = await setup();
    const emitter = new WorkspaceEventEmitter(replicas, identity, () => NOW);
    // They edited it meanwhile; we wrote ours against the old one.
    const theirBook = emptyDoc({ profileId: "profile-casa", accounts: [account("a1", "PEN", 0)], movements: [groceries(20_000, { updatedAt: T0 + 80 })] });

    const event = await verified(
      await emitter.queue("entity.amend", amendmentOf("movements", groceries(), groceries(13_500, { updatedAt: T0 + 40 }))),
      resolver,
      gonzalo.device.id
    );
    const projected = projectEvents(theirBook, [event], NOW);

    expect(projected.conflicts[0]).toMatchObject({ reason: "edicion-concurrente", applied: false });
  });
});
