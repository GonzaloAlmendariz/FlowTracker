// The local replica of a workspace, on disk: cursor, checkpoint, outbox, quarantine.
//
// `src/sync/personal/` is the living precedent and this follows it closely, with two
// deliberate departures:
//
//  1. It persists on the `Repository`, not on Dexie. The personal replica belongs to one
//     machine's pairing; this one belongs to the same storage layer that holds the
//     directory, so a house's identity and its sync position cannot drift apart.
//  2. **It keeps the quarantine.** The personal persistence receives `commit.quarantined`
//     and drops it, so an event the relay delivered and the log refused leaves no trace
//     at all — and the cursor advances past it regardless. `SyncReplicaPersistence`'s own
//     contract says the cursor may not advance without events or quarantine, so dropping
//     it makes the advance unexplainable after the fact. Here it is written down.
import type { Repository, WriteResult } from "../data/repository";
import type { SerializedEventLogCheckpoint } from "./eventLog";
import type { EncryptedWorkspaceEvent, LogicalStamp } from "./model";
import type { EntityChange } from "./diff";
import type { ProjectionConflict } from "./projection";
import type { RemoteCommit, SyncQuarantineItem, SyncReplicaPersistence, SyncReplicaState } from "./syncEngine";

/** How many refused envelopes are kept per workspace. Each one carries ciphertext, and
 *  localStorage is small; the tail is what diagnoses a problem, so the oldest go first
 *  and `quarantineDropped` records that they existed. */
export const QUARANTINE_LIMIT = 50;

export interface WorkspaceReplicaRecord extends SyncReplicaState {
  /** This device's logical clock for the workspace, carried so a restart does not
   *  restart the counter and produce two events with the same stamp. */
  clock: LogicalStamp;
  nextDeviceSequence: number;
  previousDeviceEventId?: string;
  quarantine: SyncQuarantineItem[];
  quarantineDropped: number;
  /** Concurrent edits and refused amendments, kept next to the quarantine: both are
   *  reasons a commit did not do what it looked like, and splitting them across two
   *  places is how one of the two ends up with nowhere to be shown. */
  conflicts: ProjectionConflict[];
  conflictsDropped: number;
  /** Changes noticed on save but not yet encrypted into the outbox.
   *
   *  It exists because saving is synchronous and encrypting is not. Without it, a save
   *  whose encryption failed would be gone from the event stream for good: the next
   *  save diffs against what is now on disk, so that change would never be noticed
   *  again. Here the save records the fact synchronously and a pump turns it into an
   *  event afterwards; a failed pump simply leaves it pending.
   *
   *  Plaintext, like the document it came from and in the same storage. It never
   *  travels: only the encrypted outbox does. */
  pending: EntityChange[];
  lastSyncedAt?: number;
}

export const emptyReplica = (workspaceId: string, deviceId: string): WorkspaceReplicaRecord => ({
  workspaceId,
  cursor: 0,
  checkpoint: { acceptedEventIds: [], deviceHeads: {} },
  outbox: [],
  clock: { wallTime: 0, counter: 0, deviceId },
  nextDeviceSequence: 1,
  quarantine: [],
  quarantineDropped: 0,
  conflicts: [],
  conflictsDropped: 0,
  pending: []
});

const looksLikeReplica = (value: unknown): value is WorkspaceReplicaRecord => {
  const record = value as Partial<WorkspaceReplicaRecord> | null;
  return Boolean(record)
    && typeof record?.workspaceId === "string"
    && Number.isSafeInteger(record.cursor)
    && (record.cursor as number) >= 0
    && Array.isArray(record.outbox)
    && Array.isArray(record.checkpoint?.acceptedEventIds);
};

/** A stored replica whose shape cannot be trusted is not repaired here. Rebuilding it
 *  empty would silently re-pull the whole log and re-apply events the projection already
 *  applied, so the caller is told instead. */
export class ReplicaShapeError extends Error {
  constructor(workspaceId: string) {
    super(`La réplica guardada de ${workspaceId} no tiene una forma reconocible.`);
    this.name = "ReplicaShapeError";
  }
}

/** A refused write must not be mistaken for a saved one: the outbox would look emptied
 *  and the cursor advanced while the disk still says otherwise. */
function failIfUnwritten(result: WriteResult): void {
  if (result.ok) return;
  throw new Error(result.quota
    ? "No queda espacio para guardar la réplica de esta casa."
    : "No se pudo guardar la réplica de esta casa.");
}

/** Keep the newest, count the rest. The tail is what explains a problem. */
const capped = <T,>(items: T[]): { kept: T[]; dropped: number } => {
  const dropped = Math.max(0, items.length - QUARANTINE_LIMIT);
  return { kept: dropped ? items.slice(dropped) : items, dropped };
};

export class WorkspaceReplicaStore {
  constructor(private readonly repository: Repository) {}

  read(workspaceId: string): WorkspaceReplicaRecord | null {
    const stored = this.repository.loadReplica(workspaceId);
    if (stored == null) return null;
    if (!looksLikeReplica(stored)) throw new ReplicaShapeError(workspaceId);
    if (stored.workspaceId !== workspaceId) throw new ReplicaShapeError(workspaceId);
    // Defaults AFTER the spread: a record written before the quarantine existed carries
    // `undefined` for these, and letting that through would crash the first commit.
    return {
      ...stored,
      quarantine: stored.quarantine ?? [],
      quarantineDropped: stored.quarantineDropped ?? 0,
      conflicts: stored.conflicts ?? [],
      conflictsDropped: stored.conflictsDropped ?? 0,
      pending: stored.pending ?? []
    };
  }

  write(record: WorkspaceReplicaRecord): WriteResult {
    return this.repository.saveReplica(record.workspaceId, record);
  }

  /** Creating the replica is explicit and separate from loading it: a missing replica
   *  means nobody joined this workspace on this device, which is a different situation
   *  from a replica sitting at cursor 0. */
  ensure(workspaceId: string, deviceId: string): WorkspaceReplicaRecord {
    const existing = this.read(workspaceId);
    if (existing) return existing;
    const created = emptyReplica(workspaceId, deviceId);
    failIfUnwritten(this.write(created));
    return created;
  }

  update(workspaceId: string, change: (record: WorkspaceReplicaRecord) => WorkspaceReplicaRecord): WorkspaceReplicaRecord {
    const current = this.read(workspaceId);
    if (!current) throw new Error("No existe una réplica local de esta casa.");
    const next = change(current);
    failIfUnwritten(this.write(next));
    return next;
  }
}

/** Projection is injected rather than imported: V3 owns where the replica lives, V4 owns
 *  what a remote event does to the document, and keeping the seam explicit is what lets
 *  V4 change the second without touching the first. */
export type ApplyRemoteEvents = (commit: RemoteCommit) => ProjectionConflict[] | void | Promise<ProjectionConflict[] | void>;

export class RepositoryReplicaPersistence implements SyncReplicaPersistence {
  constructor(
    private readonly replicas: WorkspaceReplicaStore,
    private readonly applyRemote: ApplyRemoteEvents
  ) {}

  async load(workspaceId: string): Promise<SyncReplicaState> {
    const record = this.replicas.read(workspaceId);
    if (!record) throw new Error("No existe una réplica local de esta casa.");
    return record;
  }

  async removeOutbox(workspaceId: string, eventIds: string[]): Promise<void> {
    if (!eventIds.length) return;
    const drop = new Set(eventIds);
    this.replicas.update(workspaceId, (record) => ({
      ...record,
      outbox: record.outbox.filter((event) => !drop.has(event.eventId))
    }));
  }

  async commitRemote(commit: RemoteCommit): Promise<void> {
    const before = this.replicas.read(commit.workspaceId);
    if (!before) throw new Error("No existe una réplica local de esta casa.");
    // Compare-and-swap before doing any work: two tabs pulling at once would otherwise
    // both project the same page and both advance the cursor.
    if (before.cursor !== commit.expectedCursor) throw new Error("La réplica cambió durante la sincronización.");
    if (commit.cursor < before.cursor) throw new Error("Un commit intentó retroceder el cursor de la réplica.");

    // Projection first, cursor second. If projection throws, nothing advances and the
    // page is pulled again; if the cursor were written first, a failed projection would
    // lose those events for good.
    const projected = (await this.applyRemote(commit)) ?? [];

    this.replicas.update(commit.workspaceId, (record) => {
      if (record.cursor !== commit.expectedCursor) throw new Error("La réplica cambió durante la sincronización.");
      const quarantine = capped([...record.quarantine, ...commit.quarantined]);
      const conflicts = capped([...record.conflicts, ...projected]);
      return {
        ...record,
        cursor: commit.cursor,
        checkpoint: commit.checkpoint,
        quarantine: quarantine.kept,
        quarantineDropped: record.quarantineDropped + quarantine.dropped,
        conflicts: conflicts.kept,
        conflictsDropped: record.conflictsDropped + conflicts.dropped
      };
    });
  }
}

/** Record changes to be published, in the same breath as the save that produced them.
 *  Synchronous on purpose: this is the durable half of a publish. */
export function appendPending(
  replicas: WorkspaceReplicaStore,
  workspaceId: string,
  changes: EntityChange[]
): WorkspaceReplicaRecord {
  return replicas.update(workspaceId, (record) => ({ ...record, pending: [...record.pending, ...changes] }));
}

/** Drop the first `count` pending changes, after they became events.
 *
 *  By count and from the front, never by identity: the pump publishes in order, and
 *  anything queued while it ran must stay queued. */
export function dropPending(
  replicas: WorkspaceReplicaStore,
  workspaceId: string,
  count: number
): WorkspaceReplicaRecord {
  return replicas.update(workspaceId, (record) => ({ ...record, pending: record.pending.slice(count) }));
}

/** Putting an outgoing event in the outbox, with the clock bookkeeping that makes the
 *  event chain verifiable: `deviceSequence` and `previousDeviceEventId` are what let a
 *  reader notice that one of this device's events went missing. */
export function appendToOutbox(
  replicas: WorkspaceReplicaStore,
  workspaceId: string,
  event: EncryptedWorkspaceEvent,
  stamp: LogicalStamp
): WorkspaceReplicaRecord {
  return replicas.update(workspaceId, (record) => ({
    ...record,
    outbox: [...record.outbox, event],
    clock: stamp,
    nextDeviceSequence: record.nextDeviceSequence + 1,
    previousDeviceEventId: event.eventId
  }));
}

export type { SerializedEventLogCheckpoint };
