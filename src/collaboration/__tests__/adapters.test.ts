// V3 of the v4 work: the two adapters the sync engine has always declared and nobody
// had written for a real house — where the replica lives, and which key answers for an
// arriving event.
import { describe, expect, it } from "vitest";
import {
  encryptWorkspaceEvent,
  generateDeviceKeyMaterial,
  generateWorkspaceKeyBytes,
  importWorkspaceKey,
  sealWorkspaceKeyForDevice,
  verifyAndDecryptWorkspaceEvent,
  type DeviceKeyMaterial
} from "../crypto";
import { DirectoryKeyResolver } from "../keyResolver";
import { createHouseholdWorkspace, mintPersonIdentity } from "../identity";
import type { CollaborationDirectory, EncryptedWorkspaceEvent } from "../model";
import { MemoryAdapter, Repository } from "../../data/repository";
import {
  QUARANTINE_LIMIT,
  ReplicaShapeError,
  RepositoryReplicaPersistence,
  WorkspaceReplicaStore,
  appendToOutbox,
  emptyReplica
} from "../replicaStore";
import { replicaKeyV4 } from "../../data/model";
import type { RemoteCommit, SyncQuarantineItem } from "../syncEngine";

const NOW = 1_800_000_000_000;
const WORKSPACE = "workspace_de_la_casa";
const DEVICE = "device_de_gonzalo";

const envelope = (eventId: string): EncryptedWorkspaceEvent => ({
  eventId,
  workspaceId: WORKSPACE,
  deviceId: DEVICE,
  keyVersion: 1,
  deviceSequence: 1,
  iv: "iv",
  ciphertext: "cipher",
  signature: "sig"
} as unknown as EncryptedWorkspaceEvent);

const quarantineItem = (eventId: string, relaySequence: number): SyncQuarantineItem => ({
  relaySequence,
  eventId,
  reason: "crypto-invalid",
  envelope: { ...envelope(eventId), relaySequence } as never
});

const commit = (over: Partial<RemoteCommit> = {}): RemoteCommit => ({
  workspaceId: WORKSPACE,
  expectedCursor: 0,
  cursor: 4,
  checkpoint: { acceptedEventIds: [], deviceHeads: {} },
  accepted: [],
  quarantined: [],
  ...over
});

/** Writes are refused after the first, so `ensure` can succeed once and then face a
 *  disk that will not take anything. */
class ReadOnlyAdapter extends MemoryAdapter {
  private allowed = 1;
  write(key: string, value: string) {
    if (this.allowed-- <= 0) return { ok: false, quota: true };
    return super.write(key, value);
  }
}

const freshStore = () => {
  const store = new WorkspaceReplicaStore(new Repository(new MemoryAdapter()));
  store.ensure(WORKSPACE, DEVICE);
  return store;
};

describe("the replica on the repository", () => {
  it("refuses to load a workspace nobody joined on this device", async () => {
    const store = new WorkspaceReplicaStore(new Repository(new MemoryAdapter()));
    const persistence = new RepositoryReplicaPersistence(store, () => {});

    await expect(persistence.load(WORKSPACE)).rejects.toThrow(/réplica local/);
  });

  it("removes from the outbox only the events the relay took", async () => {
    const store = freshStore();
    appendToOutbox(store, WORKSPACE, envelope("a"), { wallTime: NOW, counter: 1, deviceId: DEVICE });
    appendToOutbox(store, WORKSPACE, envelope("b"), { wallTime: NOW, counter: 2, deviceId: DEVICE });
    appendToOutbox(store, WORKSPACE, envelope("c"), { wallTime: NOW, counter: 3, deviceId: DEVICE });
    const persistence = new RepositoryReplicaPersistence(store, () => {});

    await persistence.removeOutbox(WORKSPACE, ["a", "c"]);

    expect(store.read(WORKSPACE)?.outbox.map((event) => event.eventId)).toEqual(["b"]);
  });

  it("keeps the device chain so a restart cannot reuse a sequence number", () => {
    const store = freshStore();
    appendToOutbox(store, WORKSPACE, envelope("a"), { wallTime: NOW, counter: 1, deviceId: DEVICE });
    const after = appendToOutbox(store, WORKSPACE, envelope("b"), { wallTime: NOW, counter: 2, deviceId: DEVICE });

    expect(after.nextDeviceSequence).toBe(3);
    expect(after.previousDeviceEventId).toBe("b");
    expect(store.read(WORKSPACE)?.nextDeviceSequence).toBe(3);
  });

  it("refuses a commit whose expected cursor is not the one on disk", async () => {
    const store = freshStore();
    const persistence = new RepositoryReplicaPersistence(store, () => {});
    await persistence.commitRemote(commit({ expectedCursor: 0, cursor: 4 }));

    await expect(persistence.commitRemote(commit({ expectedCursor: 0, cursor: 9 }))).rejects.toThrow(/cambió durante/);
    expect(store.read(WORKSPACE)?.cursor).toBe(4);
  });

  it("leaves the cursor where it was when the projection fails", async () => {
    const store = freshStore();
    const persistence = new RepositoryReplicaPersistence(store, () => {
      throw new Error("la proyección no pudo aplicar el evento");
    });

    await expect(persistence.commitRemote(commit({ cursor: 7 }))).rejects.toThrow(/proyección/);

    // The page must be pulled again. Advancing here would drop those events for good.
    expect(store.read(WORKSPACE)?.cursor).toBe(0);
  });

  it("projects before advancing, never after", async () => {
    const store = freshStore();
    const cursorSeenByProjection: number[] = [];
    const persistence = new RepositoryReplicaPersistence(store, () => {
      cursorSeenByProjection.push(store.read(WORKSPACE)?.cursor ?? -1);
    });

    await persistence.commitRemote(commit({ cursor: 7 }));

    expect(cursorSeenByProjection).toEqual([0]);
    expect(store.read(WORKSPACE)?.cursor).toBe(7);
  });

  it("writes down the refused envelopes instead of dropping them", async () => {
    const store = freshStore();
    const persistence = new RepositoryReplicaPersistence(store, () => {});

    await persistence.commitRemote(commit({ cursor: 2, quarantined: [quarantineItem("bad-1", 1), quarantineItem("bad-2", 2)] }));

    const record = store.read(WORKSPACE);
    expect(record?.quarantine.map((item) => item.eventId)).toEqual(["bad-1", "bad-2"]);
    expect(record?.quarantineDropped).toBe(0);
  });

  it("keeps the newest refusals and counts the ones it had to let go", async () => {
    const store = freshStore();
    const persistence = new RepositoryReplicaPersistence(store, () => {});
    const overflow = 3;
    const items = Array.from({ length: QUARANTINE_LIMIT + overflow }, (_, index) => quarantineItem(`bad-${index}`, index + 1));

    await persistence.commitRemote(commit({ cursor: 1, quarantined: items }));

    const record = store.read(WORKSPACE);
    expect(record?.quarantine).toHaveLength(QUARANTINE_LIMIT);
    expect(record?.quarantine[0]?.eventId).toBe(`bad-${overflow}`);
    expect(record?.quarantine.at(-1)?.eventId).toBe(`bad-${QUARANTINE_LIMIT + overflow - 1}`);
    expect(record?.quarantineDropped).toBe(overflow);
  });

  it("reports an unreadable replica instead of quietly starting over at cursor zero", () => {
    const adapter = new MemoryAdapter();
    adapter.write(replicaKeyV4(WORKSPACE), '{"workspaceId":"' + WORKSPACE + '","cursor":"muchos"}');
    const store = new WorkspaceReplicaStore(new Repository(adapter));

    // Returning an empty replica here would re-pull the whole log and re-apply events the
    // projection already applied.
    expect(() => store.read(WORKSPACE)).toThrow(ReplicaShapeError);
  });

  it("reads a replica written before the quarantine existed, without crashing on it", async () => {
    const adapter = new MemoryAdapter();
    const { quarantine: _q, quarantineDropped: _d, ...legacy } = emptyReplica(WORKSPACE, DEVICE);
    adapter.write(replicaKeyV4(WORKSPACE), JSON.stringify(legacy));
    const store = new WorkspaceReplicaStore(new Repository(adapter));
    const persistence = new RepositoryReplicaPersistence(store, () => {});

    await persistence.commitRemote(commit({ cursor: 3, quarantined: [quarantineItem("bad-1", 1)] }));

    expect(store.read(WORKSPACE)?.quarantine.map((item) => item.eventId)).toEqual(["bad-1"]);
  });

  it("repairs a quarantine stored as null, which a spread of defaults would let through", async () => {
    const adapter = new MemoryAdapter();
    // A key that is absent survives a spread of defaults; a key stored as `null` does
    // not, and localStorage is hand-editable. This is the case that tells the two apart.
    adapter.write(replicaKeyV4(WORKSPACE), JSON.stringify({ ...emptyReplica(WORKSPACE, DEVICE), quarantine: null, quarantineDropped: null }));
    const store = new WorkspaceReplicaStore(new Repository(adapter));
    const persistence = new RepositoryReplicaPersistence(store, () => {});

    await persistence.commitRemote(commit({ cursor: 3, quarantined: [quarantineItem("bad-1", 1)] }));

    const record = store.read(WORKSPACE);
    expect(record?.quarantine.map((item) => item.eventId)).toEqual(["bad-1"]);
    expect(record?.quarantineDropped).toBe(0);
  });

  it("refuses to report progress when the disk would not take the write", async () => {
    const store = new WorkspaceReplicaStore(new Repository(new ReadOnlyAdapter()));
    store.ensure(WORKSPACE, DEVICE);

    // A full disk that looks like a saved cursor is the worst of both: the outbox reads
    // as sent and the log as read, while nothing was written.
    expect(() => appendToOutbox(store, WORKSPACE, envelope("a"), { wallTime: NOW, counter: 1, deviceId: DEVICE }))
      .toThrow(/espacio/);
    expect(store.read(WORKSPACE)?.outbox).toEqual([]);
  });

  it("refuses a replica filed under another workspace", () => {
    const adapter = new MemoryAdapter();
    adapter.write(replicaKeyV4(WORKSPACE), JSON.stringify(emptyReplica("otra_casa", DEVICE)));
    const store = new WorkspaceReplicaStore(new Repository(adapter));

    expect(() => store.read(WORKSPACE)).toThrow(ReplicaShapeError);
  });
});

const directoryWith = (
  people: Array<{ person: { id: string; displayName: string; signingPublicKey: string; createdAt: number }; device: CollaborationDirectory["devices"][number] }>
): CollaborationDirectory => ({
  people: people.map((entry) => entry.person),
  devices: people.map((entry) => entry.device),
  workspaces: [createHouseholdWorkspace("La casa", "PEN", people[0]!.person.id, NOW, WORKSPACE)]
});

const sealedFor = async (
  keys: DeviceKeyMaterial,
  deviceId: string,
  rawKey: Uint8Array,
  keyVersion = 1,
  workspaceId = WORKSPACE
) => sealWorkspaceKeyForDevice(rawKey, workspaceId, keyVersion, deviceId, keys.agreementPublicJwk);

describe("the key resolver over the directory", () => {
  it("verifies an event with the public key the directory holds for that device", async () => {
    const gonzalo = await mintPersonIdentity("Gonzalo", "Su laptop", NOW);
    const rocco = await mintPersonIdentity("Rocco", "Su laptop", NOW);
    const directory = directoryWith([gonzalo, rocco]);
    const raw = generateWorkspaceKeyBytes();
    const contentKey = await importWorkspaceKey(raw);
    const resolver = new DirectoryKeyResolver(WORKSPACE, () => directory, {
      deviceId: gonzalo.device.id,
      agreementPrivateKey: gonzalo.keys.agreementPrivateKey,
      sealed: () => []
    });

    const written = await encryptWorkspaceEvent({
      eventId: "event_1234567890123456",
      workspaceId: WORKSPACE,
      deviceId: rocco.device.id,
      stamp: { wallTime: NOW, counter: 0, deviceId: rocco.device.id },
      deviceSequence: 1,
      keyVersion: 1,
      actorPersonId: rocco.person.id,
      type: "entity.create",
      payload: { entity: "movement", amountMinor: 4_500 }
    }, contentKey, rocco.keys.signingPrivateKey);

    const verifyKey = await resolver.signingKey(rocco.device.id);
    expect(verifyKey).not.toBeNull();
    const verified = await verifyAndDecryptWorkspaceEvent(written, contentKey, verifyKey!);
    expect(verified.actorPersonId).toBe(rocco.person.id);
  });

  it("has no key for a device the directory never declared", async () => {
    const gonzalo = await mintPersonIdentity("Gonzalo", "Su laptop", NOW);
    const resolver = new DirectoryKeyResolver(WORKSPACE, () => directoryWith([gonzalo]), {
      deviceId: gonzalo.device.id,
      agreementPrivateKey: gonzalo.keys.agreementPrivateKey,
      sealed: () => []
    });

    expect(await resolver.signingKey("device_que_nadie_declaro")).toBeNull();
  });

  it("finds the newcomer as soon as the directory has them, without being rebuilt", async () => {
    const gonzalo = await mintPersonIdentity("Gonzalo", "Su laptop", NOW);
    const rocco = await mintPersonIdentity("Rocco", "Su laptop", NOW);
    let directory = directoryWith([gonzalo]);
    const resolver = new DirectoryKeyResolver(WORKSPACE, () => directory, {
      deviceId: gonzalo.device.id,
      agreementPrivateKey: gonzalo.keys.agreementPrivateKey,
      sealed: () => []
    });

    expect(await resolver.signingKey(rocco.device.id)).toBeNull();
    directory = directoryWith([gonzalo, rocco]);

    expect(await resolver.signingKey(rocco.device.id)).not.toBeNull();
  });

  it("still hands over the key of a revoked device, because revocation is the log's verdict", async () => {
    const gonzalo = await mintPersonIdentity("Gonzalo", "Su laptop", NOW);
    const rocco = await mintPersonIdentity("Rocco", "Su laptop", NOW);
    const directory = directoryWith([gonzalo, { ...rocco, device: { ...rocco.device, revokedAt: NOW - 1 } }]);
    const resolver = new DirectoryKeyResolver(WORKSPACE, () => directory, {
      deviceId: gonzalo.device.id,
      agreementPrivateKey: gonzalo.keys.agreementPrivateKey,
      sealed: () => []
    });

    // Withholding it would make every past event of theirs read as a broken signature —
    // a lie — instead of `unknown-or-revoked-device`, which is the truth.
    expect(await resolver.signingKey(rocco.device.id)).not.toBeNull();
  });

  it("opens the content key sealed to this device, and decrypts with it", async () => {
    const gonzalo = await mintPersonIdentity("Gonzalo", "Su laptop", NOW);
    const raw = generateWorkspaceKeyBytes();
    const contentKey = await importWorkspaceKey(raw);
    const sealed = await sealedFor(gonzalo.keys, gonzalo.device.id, raw);
    const resolver = new DirectoryKeyResolver(WORKSPACE, () => directoryWith([gonzalo]), {
      deviceId: gonzalo.device.id,
      agreementPrivateKey: gonzalo.keys.agreementPrivateKey,
      sealed: () => [sealed]
    });

    const written = await encryptWorkspaceEvent({
      eventId: "event_1234567890123456",
      workspaceId: WORKSPACE,
      deviceId: gonzalo.device.id,
      stamp: { wallTime: NOW, counter: 0, deviceId: gonzalo.device.id },
      deviceSequence: 1,
      keyVersion: 1,
      actorPersonId: gonzalo.person.id,
      type: "entity.create",
      payload: { entity: "movement", amountMinor: 4_500 }
    }, contentKey, gonzalo.keys.signingPrivateKey);

    const opened = await resolver.workspaceKey(1);
    expect(opened).not.toBeNull();
    const verified = await verifyAndDecryptWorkspaceEvent<{ amountMinor: number }>(
      written, opened!, gonzalo.keys.signingPublicKey
    );
    expect(verified.payload.amountMinor).toBe(4_500);
  });

  it("has no content key for a version this device was never given", async () => {
    const gonzalo = await mintPersonIdentity("Gonzalo", "Su laptop", NOW);
    const raw = generateWorkspaceKeyBytes();
    const version1 = await sealedFor(gonzalo.keys, gonzalo.device.id, raw, 1);
    const resolver = new DirectoryKeyResolver(WORKSPACE, () => directoryWith([gonzalo]), {
      deviceId: gonzalo.device.id,
      agreementPrivateKey: gonzalo.keys.agreementPrivateKey,
      sealed: () => [version1]
    });

    // What a rotation looks like from the side that was left out.
    expect(await resolver.workspaceKey(2)).toBeNull();
  });

  it("refuses a key sealed for somebody else's device", async () => {
    const gonzalo = await mintPersonIdentity("Gonzalo", "Su laptop", NOW);
    const rocco = await mintPersonIdentity("Rocco", "Su laptop", NOW);
    const raw = generateWorkspaceKeyBytes();
    const forRocco = await sealedFor(rocco.keys, rocco.device.id, raw);
    const resolver = new DirectoryKeyResolver(WORKSPACE, () => directoryWith([gonzalo, rocco]), {
      deviceId: gonzalo.device.id,
      agreementPrivateKey: gonzalo.keys.agreementPrivateKey,
      sealed: () => [forRocco]
    });

    expect(await resolver.workspaceKey(1)).toBeNull();
  });

  it("refuses a key sealed for another workspace, even at the right version", async () => {
    const gonzalo = await mintPersonIdentity("Gonzalo", "Su laptop", NOW);
    const raw = generateWorkspaceKeyBytes();
    const otherHouse = await sealedFor(gonzalo.keys, gonzalo.device.id, raw, 1, "workspace_de_otra_casa");
    const resolver = new DirectoryKeyResolver(WORKSPACE, () => directoryWith([gonzalo]), {
      deviceId: gonzalo.device.id,
      agreementPrivateKey: gonzalo.keys.agreementPrivateKey,
      sealed: () => [otherHouse]
    });

    expect(await resolver.workspaceKey(1)).toBeNull();
  });
});
