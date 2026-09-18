// The single point where saving a house's book becomes events for the other person.
//
// A decorator around `Repository`, not seventeen hooks inside `store.ts`. The failure
// mode of hooking each writer is a movement that exists on this screen and never on the
// other one, produced by whichever call site somebody forgets — including the ones not
// written yet. A wrapper cannot be forgotten, because there is nothing to remember.
//
// Two things this has to get right, and both are about not losing a save:
//
//  1. **Saving is synchronous; encrypting is not.** So the save records the changes in
//     the replica's `pending` list, synchronously, as part of the same act. A pump turns
//     them into encrypted events afterwards. If encryption fails, the change stays
//     pending and the next pump picks it up — whereas diffing again later would never
//     notice it, because by then it is what is on disk.
//
//  2. **What arrived by projection must not be published back.** Structurally, not with
//     a flag: the projection writes through a `DocumentPort` built over the INNER
//     repository, so a projected write never passes through here at all. A flag would be
//     one `if` away from an echo loop that costs a sol of bandwidth per movement and
//     never stops.
import type { ProfileDocument } from "../data/model";
import { Repository, type StorageAdapter, type WriteResult } from "../data/repository";
import { diffDocuments, hasEntityChanges } from "./diff";
import type { WorkspaceEventEmitter } from "./emit";
import type { CollaborationDirectory } from "./model";
import { appendPending, dropPending, type WorkspaceReplicaStore } from "./replicaStore";

export interface PublishingOptions {
  replicas: WorkspaceReplicaStore;
  directory: () => CollaborationDirectory | null;
  now: () => number;
  /** Reported rather than thrown: the save itself succeeded, and telling the caller it
   *  failed would be a lie that costs the user their entry. */
  onPublishError?: (error: unknown) => void;
}

/** Which workspace a book belongs to, if any. A personal profile belongs to none, and
 *  saving it must cost nothing. */
const workspaceOf = (directory: CollaborationDirectory | null, profileId: string): string | null =>
  directory?.workspaces.find((workspace) => workspace.documentProfileId === profileId)?.id ?? null;

export class PublishingRepository extends Repository {
  private pump: Promise<unknown> = Promise.resolve();

  constructor(adapter: StorageAdapter, private readonly options: PublishingOptions) {
    super(adapter);
  }

  /** Set once the identity and keys exist. Until then saves still record their changes
   *  as pending, so nothing written before the house finished being set up is lost. */
  emitter: WorkspaceEventEmitter | null = null;

  override saveProfile(document: ProfileDocument): WriteResult {
    const workspaceId = workspaceOf(this.options.directory(), document.profileId);
    if (!workspaceId) return super.saveProfile(document);

    const before = super.loadProfile(document.profileId);
    const result = super.saveProfile(document);
    if (!result.ok) return result;
    if (!before || !hasEntityChanges(before, document)) return result;

    const changes = diffDocuments(before, document, this.options.now());
    if (!changes.length) return result;
    try {
      appendPending(this.options.replicas, workspaceId, changes);
    } catch (error) {
      // The book is saved and the change is NOT queued. Said out loud rather than
      // swallowed: from here on this device and the other one disagree.
      this.options.onPublishError?.(error);
      return result;
    }
    this.publish(workspaceId);
    return result;
  }

  /** Turn pending changes into encrypted events, oldest first, one run at a time. */
  publish(workspaceId: string): Promise<void> {
    const run = this.pump.then(() => this.drain(workspaceId));
    this.pump = run.catch((error) => {
      this.options.onPublishError?.(error);
    });
    return this.pump as Promise<void>;
  }

  private async drain(workspaceId: string): Promise<void> {
    const emitter = this.emitter;
    if (!emitter) return;
    for (;;) {
      const record = this.options.replicas.read(workspaceId);
      const next = record?.pending[0];
      if (!next) return;
      await emitter.queue(next.type, next.payload);
      // Dropped only after the event exists in the outbox. The other order would lose
      // the change if the process stopped in between.
      dropPending(this.options.replicas, workspaceId, 1);
    }
  }
}
