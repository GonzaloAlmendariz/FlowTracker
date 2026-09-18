// The write half: turning a local change into a signed, encrypted event in the outbox.
//
// This is the only place in v4 where the private SIGNING key is used, and it is used to
// sign — never handed anywhere. It arrives as a non-extractable `CryptoKey` from
// `identityStore.loadOwnKeys()`, so this module could not pass it on even if a later
// change tried to.
//
// The hazard this file exists to handle is not cryptographic, it is a race. Encrypting
// is async, so two saves a few milliseconds apart would both read `nextDeviceSequence`
// before either wrote it back, and produce two events claiming the same sequence. The
// event log treats that as a broken device chain and quarantines one of them — a
// movement that looks saved on this screen and never arrives on the other. So every
// queue for a workspace goes through one chain, and the sequence is read and written
// inside it.
import { tickStamp } from "./clock";
import { encryptWorkspaceEvent } from "./crypto";
import { randomBase64Url } from "./encoding";
import type { EncryptedWorkspaceEvent, WorkspaceEventType } from "./model";
import type { EntityEventPayload } from "./projection";
import { appendToOutbox, type WorkspaceReplicaStore } from "./replicaStore";
import type { Versioned } from "../data/model";

export type EntityEventType = Extract<WorkspaceEventType, "entity.create" | "entity.amend" | "entity.reverse">;

export interface EmitterIdentity {
  workspaceId: string;
  deviceId: string;
  personId: string;
  keyVersion: number;
  workspaceKey: CryptoKey;
  /** Non-extractable, from IndexedDB. Used to sign, never to travel. */
  signingPrivateKey: CryptoKey;
}

/** The payload for amending a record, with the causal token the projection needs to
 *  notice a concurrent edit. Built from the version being replaced rather than passed by
 *  hand, because a `basedOnUpdatedAt` somebody typed is a `basedOnUpdatedAt` that can be
 *  wrong, and a wrong one hides exactly the conflict it exists to reveal. */
export const amendmentOf = (entity: EntityEventPayload["entity"], current: Versioned, next: Versioned): EntityEventPayload => ({
  entity,
  record: next,
  basedOnUpdatedAt: current.updatedAt
});

export class WorkspaceEventEmitter {
  /** One chain per emitter. Queues run strictly one after another, so the sequence a
   *  queue reads is the sequence the previous one already committed. */
  private chain: Promise<unknown> = Promise.resolve();

  constructor(
    private readonly replicas: WorkspaceReplicaStore,
    private readonly identity: EmitterIdentity,
    private readonly now: () => number = Date.now
  ) {}

  queue(type: EntityEventType, payload: EntityEventPayload): Promise<EncryptedWorkspaceEvent> {
    const run = this.chain.then(() => this.write(type, payload));
    // The link stored in the chain is the SWALLOWED one. Storing `run` itself would
    // hand the next queue a rejected promise to wait on, and one event that could not be
    // encrypted would wedge every save after it. The caller still gets the rejection.
    this.chain = run.catch(() => undefined);
    return run;
  }

  private async write(type: EntityEventType, payload: EntityEventPayload): Promise<EncryptedWorkspaceEvent> {
    const { workspaceId, deviceId, personId, keyVersion, workspaceKey, signingPrivateKey } = this.identity;
    const record = this.replicas.read(workspaceId);
    if (!record) throw new Error("No existe una réplica local de esta casa.");

    const stamp = tickStamp(record.clock, this.now());
    const eventId = randomBase64Url(24);
    const encrypted = await encryptWorkspaceEvent({
      eventId,
      workspaceId,
      deviceId,
      stamp,
      deviceSequence: record.nextDeviceSequence,
      ...(record.previousDeviceEventId ? { previousDeviceEventId: record.previousDeviceEventId } : {}),
      keyVersion,
      actorPersonId: personId,
      type,
      payload
    }, workspaceKey, signingPrivateKey);

    // Written only after the ciphertext exists: an outbox entry whose encryption failed
    // would burn a sequence number and break the chain for every event after it.
    appendToOutbox(this.replicas, workspaceId, encrypted, stamp);
    return encrypted;
  }
}
