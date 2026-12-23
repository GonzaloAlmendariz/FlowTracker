import { describe, expect, it, vi } from "vitest";
import { generateDeviceKeyMaterial, generateWorkspaceKeyBytes, importWorkspaceKey, encryptWorkspaceEvent } from "../crypto";
import { CollaborationSyncEngine, type RemoteCommit, type SyncReplicaPersistence, type SyncReplicaState } from "../syncEngine";
import type { CollaborationDirectory, EncryptedWorkspaceEvent, WorkspaceEventBase } from "../model";
import type { PullResult, PushResult, SyncTransport } from "../transport";

const now = 1_784_480_000_000;
const workspaceId = "workspace_1234567890";
const deviceId = "device_123456789012";

const directory: CollaborationDirectory = {
  people: [
    { id: "person-a", displayName: "A", signingPublicKey: "public-a", createdAt: now - 10_000 },
    { id: "person-b", displayName: "B", signingPublicKey: "public-b", createdAt: now - 10_000 }
  ],
  devices: [{
    id: deviceId,
    personId: "person-a",
    label: "Laptop A",
    signingPublicKey: "public-a",
    encryptionPublicKey: "agreement-a",
    authorizedAt: now - 10_000
  }],
  workspaces: [{
    id: workspaceId,
    name: "Casa",
    kind: "shared",
    lifecycle: "active",
    currency: "PEN",
    keyVersion: 1,
    createdAt: now - 10_000,
    updatedAt: now,
    memberships: [
      { personId: "person-a", role: "owner", addedAt: now - 10_000, addedByPersonId: "person-a" },
      { personId: "person-b", role: "owner", addedAt: now - 10_000, addedByPersonId: "person-a" }
    ]
  }]
};

class TestPersistence implements SyncReplicaPersistence {
  commits: RemoteCommit[] = [];
  actions: string[] = [];

  constructor(public state: SyncReplicaState) {}

  async load(): Promise<SyncReplicaState> {
    return { ...this.state, outbox: [...this.state.outbox] };
  }

  async removeOutbox(_workspaceId: string, eventIds: string[]): Promise<void> {
    this.actions.push("remove-outbox");
    this.state = { ...this.state, outbox: this.state.outbox.filter((event) => !eventIds.includes(event.eventId)) };
  }

  async commitRemote(commit: RemoteCommit): Promise<void> {
    this.actions.push("commit-remote");
    if (this.state.cursor !== commit.expectedCursor) throw new Error("cursor-conflict");
    this.commits.push(commit);
    this.state = { ...this.state, cursor: commit.cursor, checkpoint: commit.checkpoint, retry: commit.retry };
  }
}

class TestTransport implements SyncTransport {
  acknowledgements: Array<{ deviceId: string; cursor: number }> = [];
  actions: string[] = [];
  pushResult: PushResult = { accepted: [], duplicates: [], rejected: [] };
  pages: PullResult[] = [];

  async provision() { return { capabilityEpoch: 1, currentKeyVersion: 1 }; }
  async push(_events?: EncryptedWorkspaceEvent[]): Promise<PushResult> { this.actions.push("push"); return this.pushResult; }
  async pull(): Promise<PullResult> { this.actions.push("pull"); return this.pages.shift() ?? { events: [], nextCursor: 0, hasMore: false }; }
  async acknowledge(deviceId: string, cursor: number): Promise<void> { this.actions.push("ack"); this.acknowledgements.push({ deviceId, cursor }); }
  async rotate() { return { capabilityEpoch: 2, currentKeyVersion: 2 }; }
  async deleteRemote() {}
}

const emptyState = (outbox: EncryptedWorkspaceEvent[] = []): SyncReplicaState => ({
  workspaceId,
  cursor: 0,
  checkpoint: { acceptedEventIds: [], deviceHeads: {} },
  outbox
});

async function fixtureEvent() {
  const keys = await generateDeviceKeyMaterial();
  const workspaceKey = await importWorkspaceKey(generateWorkspaceKeyBytes());
  const base: WorkspaceEventBase = {
    eventId: "event_1234567890123456",
    workspaceId,
    deviceId,
    stamp: { wallTime: now, counter: 0, deviceId },
    deviceSequence: 1,
    keyVersion: 1
  };
  const encrypted = await encryptWorkspaceEvent({
    ...base,
    actorPersonId: "person-a",
    type: "entity.create",
    payload: { entity: "movement", amountMinor: 1_000 }
  }, workspaceKey, keys.signingPrivateKey);
  return { encrypted, keys, workspaceKey };
}

describe("collaboration sync engine", () => {
  it("pushes, verifies, commits atomically and only then acknowledges", async () => {
    const { encrypted, keys, workspaceKey } = await fixtureEvent();
    const persistence = new TestPersistence(emptyState([encrypted]));
    const transport = new TestTransport();
    transport.pushResult = { accepted: [encrypted.eventId], duplicates: [], rejected: [] };
    transport.pages = [{
      events: [{ ...encrypted, relaySequence: 1, receivedAt: now + 1 }],
      nextCursor: 1,
      hasMore: false
    }];
    const engine = new CollaborationSyncEngine(
      workspaceId,
      deviceId,
      transport,
      persistence,
      () => directory,
      {
        signingKey: async (candidate) => candidate === deviceId ? keys.signingPublicKey : null,
        workspaceKey: async (version) => version === 1 ? workspaceKey : null
      },
      () => now + 2
    );
    const result = await engine.run();
    expect(result).toMatchObject({ pushed: 1, accepted: 1, quarantined: 0, cursor: 1 });
    expect(persistence.state.outbox).toEqual([]);
    expect(persistence.commits[0].accepted[0]).toMatchObject({ actorPersonId: "person-a", type: "entity.create" });
    expect(persistence.actions).toEqual(["remove-outbox", "commit-remote"]);
    expect(transport.actions).toEqual(["push", "pull", "ack"]);
    expect(transport.acknowledgements).toEqual([{ deviceId, cursor: 1 }]);
  });

  it("retains rejected outbox events for visible repair", async () => {
    const { encrypted, keys, workspaceKey } = await fixtureEvent();
    const persistence = new TestPersistence(emptyState([encrypted]));
    const transport = new TestTransport();
    transport.pushResult = { accepted: [], duplicates: [], rejected: [{ eventId: encrypted.eventId, code: "sequence-gap" }] };
    const engine = new CollaborationSyncEngine(workspaceId, deviceId, transport, persistence, () => directory, {
      signingKey: async () => keys.signingPublicKey,
      workspaceKey: async () => workspaceKey
    }, () => now + 2);
    const result = await engine.run();
    expect(result.pushRejected).toEqual([{ eventId: encrypted.eventId, code: "sequence-gap" }]);
    expect(persistence.state.outbox).toHaveLength(1);
  });

  it("quarantines an unverifiable envelope while durably advancing its cursor", async () => {
    const { encrypted, workspaceKey } = await fixtureEvent();
    const persistence = new TestPersistence(emptyState());
    const transport = new TestTransport();
    transport.pages = [{ events: [{ ...encrypted, relaySequence: 1, receivedAt: now }], nextCursor: 1, hasMore: false }];
    const engine = new CollaborationSyncEngine(workspaceId, deviceId, transport, persistence, () => directory, {
      signingKey: async () => null,
      workspaceKey: async () => workspaceKey
    }, () => now + 2);
    const result = await engine.run();
    // Y2: un firmante aún desconocido puede llegar después; se guarda para reintentar.
    expect(result).toMatchObject({ accepted: 0, quarantined: 0, retrying: 1, cursor: 1 });
    expect(persistence.commits[0].retry[0]).toMatchObject({ eventId: encrypted.eventId });
  });

  it("refuses a relay cursor that skips unseen events", async () => {
    const persistence = new TestPersistence(emptyState());
    const transport = new TestTransport();
    transport.pages = [{ events: [], nextCursor: 9, hasMore: false }];
    const engine = new CollaborationSyncEngine(workspaceId, deviceId, transport, persistence, () => directory, {
      signingKey: async () => null,
      workspaceKey: async () => null
    }, () => now);
    await expect(engine.run()).rejects.toThrow(/omitió o repitió/);
    expect(persistence.commits).toEqual([]);
  });

  it("does not remove outbox data when the network push fails", async () => {
    const { encrypted } = await fixtureEvent();
    const persistence = new TestPersistence(emptyState([encrypted]));
    const transport = new TestTransport();
    vi.spyOn(transport, "push").mockRejectedValueOnce(new Error("offline"));
    const engine = new CollaborationSyncEngine(workspaceId, deviceId, transport, persistence, () => directory, {
      signingKey: async () => null,
      workspaceKey: async () => null
    }, () => now);
    await expect(engine.run()).rejects.toThrow("offline");
    expect(persistence.state.outbox).toHaveLength(1);
    expect(persistence.actions).toEqual([]);
  });

  it("coalesces concurrent runs on the same engine", async () => {
    const persistence = new TestPersistence(emptyState());
    const transport = new TestTransport();
    let releasePull = () => {};
    const gate = new Promise<void>((resolve) => { releasePull = resolve; });
    const pull = vi.spyOn(transport, "pull").mockImplementationOnce(async () => {
      await gate;
      return { events: [], nextCursor: 0, hasMore: false };
    });
    const engine = new CollaborationSyncEngine(workspaceId, deviceId, transport, persistence, () => directory, {
      signingKey: async () => null,
      workspaceKey: async () => null
    }, () => now);

    const first = engine.run();
    const second = engine.run();
    releasePull();
    await expect(Promise.all([first, second])).resolves.toHaveLength(2);
    expect(pull).toHaveBeenCalledTimes(1);
    expect(transport.acknowledgements).toHaveLength(1);
  });
});

/* Y1 · El outbox se enviaba en tandas de 100 eventos sin mirar su peso: cinco
 * eventos grandes (cada uno bajo el tope de 256 KiB del relay) ya pasan el
 * tope de 1 MiB por pedido, el relay rechaza la tanda entera y el outbox no
 * se vacía nunca. Cada pedido tiene que caber. */
describe("tandas del outbox por peso", () => {
  it("parte el envío para que ningún pedido pase de 1 MiB", async () => {
    const { encrypted, keys, workspaceKey } = await fixtureEvent();
    const grande = (i: number): EncryptedWorkspaceEvent => ({ ...encrypted, eventId: `event_grande_${String(i).padStart(10, "0")}`, ciphertext: "A".repeat(240 * 1024) });
    const outbox = Array.from({ length: 9 }, (_, i) => grande(i));
    const persistence = new TestPersistence(emptyState(outbox));
    const tandas: EncryptedWorkspaceEvent[][] = [];
    const transport = new TestTransport();
    transport.push = async (batch: EncryptedWorkspaceEvent[]) => {
      tandas.push(batch);
      return { accepted: batch.map((e) => e.eventId), duplicates: [], rejected: [] };
    };
    const engine = new CollaborationSyncEngine(workspaceId, deviceId, transport, persistence, () => directory, {
      signingKey: async () => keys.signingPublicKey,
      workspaceKey: async () => workspaceKey
    }, () => now);
    const result = await engine.run();
    expect(result.pushed).toBe(9);
    expect(persistence.state.outbox).toEqual([]);
    for (const tanda of tandas) expect(new TextEncoder().encode(JSON.stringify({ events: tanda })).byteLength).toBeLessThan(1024 * 1024);
    expect(tandas.flat().map((e) => e.eventId)).toEqual(outbox.map((e) => e.eventId));
  });
});

/* Y2 · Un evento en cuarentena se descartaba y el cursor lo pasaba: si el
 * teléfono tenía el reloj adelantado (> 5 min), ese cambio no volvía nunca y
 * TODO lo que el aparato mandara después caía en `sequence-gap`, para siempre
 * y sin aviso. Lo recuperable se guarda y se reintenta en la vuelta siguiente. */
describe("cuarentena recuperable", () => {
  async function cadena(wallTimes: number[]) {
    const keys = await generateDeviceKeyMaterial();
    const workspaceKey = await importWorkspaceKey(generateWorkspaceKeyBytes());
    const events: EncryptedWorkspaceEvent[] = [];
    let previous: string | undefined;
    for (const [i, wallTime] of wallTimes.entries()) {
      const eventId = `event_cadena_${String(i + 1).padStart(8, "0")}`;
      events.push(await encryptWorkspaceEvent({
        eventId, workspaceId, deviceId,
        stamp: { wallTime, counter: 0, deviceId },
        deviceSequence: i + 1,
        ...(previous ? { previousDeviceEventId: previous } : {}),
        keyVersion: 1,
        actorPersonId: "person-a",
        type: "entity.create",
        payload: { entity: "movement", amountMinor: 1_000 + i }
      }, workspaceKey, keys.signingPrivateKey));
      previous = eventId;
    }
    return { events, keys, workspaceKey };
  }

  it("un reloj adelantado no envenena la cadena: se acepta cuando llega la hora", async () => {
    const { events, keys, workspaceKey } = await cadena([now + 10 * 60_000, now + 11 * 60_000]);
    const persistence = new TestPersistence(emptyState());
    const transport = new TestTransport();
    transport.pages = [
      { events: [{ ...events[0], relaySequence: 1, receivedAt: now }], nextCursor: 1, hasMore: false },
      { events: [{ ...events[1], relaySequence: 2, receivedAt: now + 12 * 60_000 }], nextCursor: 2, hasMore: false }
    ];
    let reloj = now;
    const engine = new CollaborationSyncEngine(workspaceId, deviceId, transport, persistence, () => directory, {
      signingKey: async () => keys.signingPublicKey,
      workspaceKey: async () => workspaceKey
    }, () => reloj);

    const primera = await engine.run();
    expect(primera.accepted).toBe(0);
    expect(primera.retrying).toBe(1);

    reloj = now + 12 * 60_000;
    const segunda = await engine.run();
    expect(segunda.accepted).toBe(2);
    expect(segunda.retrying).toBe(0);
    expect(persistence.commits.flatMap((c) => c.accepted.map((e) => e.eventId))).toEqual(events.map((e) => e.eventId));
  });

  it("un aparato con el reloj algo atrasado respecto de su autorización no queda fuera", async () => {
    const { events, keys, workspaceKey } = await cadena([now - 11_000]);
    const persistence = new TestPersistence(emptyState());
    const transport = new TestTransport();
    transport.pages = [{ events: [{ ...events[0], relaySequence: 1, receivedAt: now }], nextCursor: 1, hasMore: false }];
    const engine = new CollaborationSyncEngine(workspaceId, deviceId, transport, persistence, () => directory, {
      signingKey: async () => keys.signingPublicKey,
      workspaceKey: async () => workspaceKey
    }, () => now);
    expect((await engine.run()).accepted).toBe(1);
  });
});
