import { verifyAndDecryptWorkspaceEvent } from "./crypto";
import {
  deserializeCheckpoint,
  ingestVerifiedEvents,
  serializeCheckpoint,
  type EventQuarantineReason,
  type SerializedEventLogCheckpoint
} from "./eventLog";
import type { CollaborationDirectory, EncryptedWorkspaceEvent, VerifiedWorkspaceEvent } from "./model";
import type { RelayEvent, SyncTransport } from "./transport";

const PUSH_BATCH = 100;
const PULL_PAGE = 100;
/* Tope de lo que se guarda para reintentar; pasado esto se descarta lo más viejo. */
const PENDING_MAX = 500;
/* El relay rechaza pedidos de más de 1 MiB (`LIMITS.requestBytes`); una tanda
   de eventos grandes lo pasaba y se rechazaba entera en cada intento (Y1). Se
   deja margen para el sobre JSON y las cabeceras. */
const PUSH_BYTES = 900 * 1024;
const pesoDe = (event: EncryptedWorkspaceEvent) => JSON.stringify(event).length + 1;

/** Parte el outbox en tandas de ≤ PUSH_BATCH eventos y ≤ PUSH_BYTES; un evento
    que solo ya no cabe va en su propia tanda para que el relay lo nombre. */
export function tandasDelOutbox(outbox: EncryptedWorkspaceEvent[]): EncryptedWorkspaceEvent[][] {
  const tandas: EncryptedWorkspaceEvent[][] = [];
  let actual: EncryptedWorkspaceEvent[] = [];
  let bytes = 0;
  for (const event of outbox) {
    const peso = pesoDe(event);
    if (actual.length && (actual.length >= PUSH_BATCH || bytes + peso > PUSH_BYTES)) {
      tandas.push(actual);
      actual = [];
      bytes = 0;
    }
    actual.push(event);
    bytes += peso;
  }
  if (actual.length) tandas.push(actual);
  return tandas;
}

export interface SyncReplicaState {
  workspaceId: string;
  cursor: number;
  checkpoint: SerializedEventLogCheckpoint;
  outbox: EncryptedWorkspaceEvent[];
  /** Eventos ya pasados por el cursor que pueden volverse válidos (reloj
      adelantado, un eslabón anterior que falta, una clave que aún no llega). */
  retry?: RelayEvent[];
}

export type CryptoQuarantineReason = "unknown-signing-device" | "missing-workspace-key" | "crypto-invalid";

export interface SyncQuarantineItem {
  relaySequence: number;
  eventId: string;
  reason: EventQuarantineReason | CryptoQuarantineReason;
  /** Ciphertext is retained for recovery/reinspection; never log this field. */
  envelope: RelayEvent;
}

export interface RemoteCommit {
  workspaceId: string;
  /** Compare-and-swap guard for concurrent tabs/processes. */
  expectedCursor: number;
  cursor: number;
  checkpoint: SerializedEventLogCheckpoint;
  accepted: VerifiedWorkspaceEvent[];
  quarantined: SyncQuarantineItem[];
  /** Reemplaza el `retry` guardado: lo que se reintentará en la próxima vuelta. */
  retry: RelayEvent[];
}

/* Estos motivos dependen del tiempo o del orden de llegada, no del evento:
   descartarlos (y que el cursor los pase) dejaba al aparato fuera para siempre (Y2). */
const RECUPERABLES = new Set<SyncQuarantineItem["reason"]>([
  "future-clock",
  "sequence-gap",
  "future-key",
  "unknown-signing-device",
  "missing-workspace-key"
]);

/** Persistence must make each method atomic. Cursor may not advance without events/quarantine. */
export interface SyncReplicaPersistence {
  load(workspaceId: string): Promise<SyncReplicaState>;
  removeOutbox(workspaceId: string, eventIds: string[]): Promise<void>;
  commitRemote(commit: RemoteCommit): Promise<void>;
}

export interface SyncKeyResolver {
  signingKey(deviceId: string): Promise<CryptoKey | null>;
  workspaceKey(keyVersion: number): Promise<CryptoKey | null>;
}

export interface SyncRunResult {
  pushed: number;
  duplicated: number;
  pushRejected: Array<{ eventId: string | null; code: string }>;
  pulled: number;
  accepted: number;
  quarantined: number;
  /** Eventos de otros aparatos guardados para reintentar. */
  retrying: number;
  cursor: number;
}

export class CollaborationSyncEngine {
  private activeRun: Promise<SyncRunResult> | null = null;

  constructor(
    private readonly workspaceId: string,
    private readonly localDeviceId: string,
    private readonly transport: SyncTransport,
    private readonly persistence: SyncReplicaPersistence,
    private readonly directory: () => CollaborationDirectory,
    private readonly keys: SyncKeyResolver,
    private readonly now: () => number = Date.now
  ) {}

  private async pushOutbox(state: SyncReplicaState): Promise<Pick<SyncRunResult, "pushed" | "duplicated" | "pushRejected">> {
    let pushed = 0;
    let duplicated = 0;
    const pushRejected: Array<{ eventId: string | null; code: string }> = [];
    for (const batch of tandasDelOutbox(state.outbox)) {
      const result = await this.transport.push(batch);
      const durableIds = [...result.accepted, ...result.duplicates];
      // Remove only events the relay durably accepted or already possessed. Rejected events
      // remain in the outbox for visible repair; a network error removes nothing.
      if (durableIds.length) await this.persistence.removeOutbox(this.workspaceId, durableIds);
      pushed += result.accepted.length;
      duplicated += result.duplicates.length;
      pushRejected.push(...result.rejected);
    }
    return { pushed, duplicated, pushRejected };
  }

  private async inspectRelayEvent(event: RelayEvent): Promise<
    { verified: VerifiedWorkspaceEvent } | { quarantined: SyncQuarantineItem }
  > {
    const signingKey = await this.keys.signingKey(event.deviceId);
    if (!signingKey) return { quarantined: { relaySequence: event.relaySequence, eventId: event.eventId, reason: "unknown-signing-device", envelope: event } };
    const workspaceKey = await this.keys.workspaceKey(event.keyVersion);
    if (!workspaceKey) return { quarantined: { relaySequence: event.relaySequence, eventId: event.eventId, reason: "missing-workspace-key", envelope: event } };
    try {
      return { verified: await verifyAndDecryptWorkspaceEvent(event, workspaceKey, signingKey) };
    } catch {
      return { quarantined: { relaySequence: event.relaySequence, eventId: event.eventId, reason: "crypto-invalid", envelope: event } };
    }
  }

  run(): Promise<SyncRunResult> {
    if (this.activeRun) return this.activeRun;
    const singleFlight = this.executeRun().finally(() => {
      if (this.activeRun === singleFlight) this.activeRun = null;
    });
    this.activeRun = singleFlight;
    return singleFlight;
  }

  private async executeRun(): Promise<SyncRunResult> {
    const initial = await this.persistence.load(this.workspaceId);
    if (initial.workspaceId !== this.workspaceId) throw new Error("La réplica cargada pertenece a otro workspace.");
    const pushed = await this.pushOutbox(initial);

    let cursor = initial.cursor;
    let checkpoint = deserializeCheckpoint(initial.checkpoint);
    let pulled = 0;
    let accepted = 0;
    let quarantined = 0;
    let retry = initial.retry ?? [];
    let hasMore = true;

    while (hasMore) {
      const page = await this.transport.pull(cursor, PULL_PAGE);
      if (page.nextCursor < cursor) throw new Error("El relay intentó retroceder el cursor.");
      let relaySequence = cursor;
      for (const event of page.events) {
        if (event.workspaceId !== this.workspaceId) throw new Error("El relay mezcló workspaces en una página.");
        if (!Number.isSafeInteger(event.relaySequence) || event.relaySequence <= relaySequence) {
          throw new Error("El relay entregó cursores fuera de orden.");
        }
        relaySequence = event.relaySequence;
      }
      if (page.nextCursor !== relaySequence) throw new Error("El cursor del relay omite o inventa eventos.");
      const verified: VerifiedWorkspaceEvent[] = [];
      const quarantineItems: SyncQuarantineItem[] = [];
      const nuevos = new Set(page.events.map((event) => event.eventId));
      const candidatos = [...retry.filter((event) => !nuevos.has(event.eventId)), ...page.events];
      for (const event of candidatos) {
        const inspected = await this.inspectRelayEvent(event);
        if ("verified" in inspected) verified.push(inspected.verified);
        else quarantineItems.push(inspected.quarantined);
      }

      const ingested = ingestVerifiedEvents(verified, this.directory(), this.workspaceId, this.now(), checkpoint);
      for (const rejected of ingested.quarantined) {
        const relay = candidatos.find((candidate) => candidate.eventId === rejected.event.eventId);
        if (relay) quarantineItems.push({
          relaySequence: relay.relaySequence,
          eventId: relay.eventId,
          reason: rejected.reason,
          envelope: relay
        });
      }

      // Relay duplicates already present in the local checkpoint need no projection update.
      const newAccepted = ingested.accepted;
      checkpoint = ingested.checkpoint;
      const nextCursor = page.nextCursor;
      const aReintentar = quarantineItems.filter((item) => RECUPERABLES.has(item.reason));
      const definitivos = quarantineItems.filter((item) => !RECUPERABLES.has(item.reason));
      retry = aReintentar.map((item) => item.envelope).sort((a, b) => a.relaySequence - b.relaySequence).slice(-PENDING_MAX);
      await this.persistence.commitRemote({
        workspaceId: this.workspaceId,
        expectedCursor: cursor,
        cursor: nextCursor,
        checkpoint: serializeCheckpoint(checkpoint),
        accepted: newAccepted,
        quarantined: definitivos,
        retry
      });
      // Ack only after the atomic local commit succeeds.
      await this.transport.acknowledge(this.localDeviceId, nextCursor);

      pulled += page.events.length;
      accepted += newAccepted.length;
      quarantined += definitivos.length;
      cursor = nextCursor;
      hasMore = page.hasMore;
      if (!page.events.length && page.hasMore) throw new Error("El relay declaró más datos sin entregar una página.");
    }

    return { ...pushed, pulled, accepted, quarantined, retrying: retry.length, cursor };
  }
}
