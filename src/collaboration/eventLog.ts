import { clockIsWithinFutureSkew, compareStamps } from "./clock";
import type { CollaborationDirectory, VerifiedWorkspaceEvent, WorkspaceEventId } from "./model";
import { activeDeviceAt, activeMembershipAt, roleCanPerform } from "./policy";

export interface DeviceHead {
  sequence: number;
  eventId: WorkspaceEventId;
}

export interface EventLogCheckpoint {
  acceptedEventIds: ReadonlySet<WorkspaceEventId>;
  deviceHeads: Readonly<Record<string, DeviceHead>>;
}

export interface SerializedEventLogCheckpoint {
  acceptedEventIds: WorkspaceEventId[];
  deviceHeads: Record<string, DeviceHead>;
}

/** Cuánto puede ir atrasado el reloj de un aparato respecto de su autorización. */
export const CLOCK_BEHIND_TOLERANCE_MS = 24 * 60 * 60 * 1000;

export type EventQuarantineReason =
  | "wrong-workspace"
  | "unverified-signature"
  | "future-clock"
  | "unknown-or-revoked-device"
  | "actor-device-mismatch"
  | "inactive-member"
  | "forbidden"
  | "future-key"
  | "sequence-gap"
  | "broken-device-chain";

export interface QuarantinedEvent {
  event: VerifiedWorkspaceEvent;
  reason: EventQuarantineReason;
}

export interface EventIngestionResult {
  accepted: VerifiedWorkspaceEvent[];
  duplicates: WorkspaceEventId[];
  quarantined: QuarantinedEvent[];
  checkpoint: EventLogCheckpoint;
}

export const emptyCheckpoint = (): EventLogCheckpoint => ({
  acceptedEventIds: new Set(),
  deviceHeads: {}
});

/* Y11: la lista crecía con cada evento para siempre y se reescribía entera en
   cada commit. Los duplicados ya se reconocen por la cadena de cada aparato
   (deviceHeads), así que basta guardar los más recientes. */
export const MAX_ACCEPTED_IDS = 1000;

export const serializeCheckpoint = (checkpoint: EventLogCheckpoint): SerializedEventLogCheckpoint => ({
  acceptedEventIds: [...checkpoint.acceptedEventIds].slice(-MAX_ACCEPTED_IDS).sort(),
  deviceHeads: { ...checkpoint.deviceHeads }
});

export const deserializeCheckpoint = (checkpoint?: SerializedEventLogCheckpoint | null): EventLogCheckpoint => ({
  acceptedEventIds: new Set(checkpoint?.acceptedEventIds ?? []),
  deviceHeads: { ...(checkpoint?.deviceHeads ?? {}) }
});

export function ingestVerifiedEvents(
  input: VerifiedWorkspaceEvent[],
  directory: CollaborationDirectory,
  workspaceId: string,
  receivedAt: number,
  checkpoint: EventLogCheckpoint = emptyCheckpoint()
): EventIngestionResult {
  const workspace = directory.workspaces.find((candidate) => candidate.id === workspaceId);
  if (!workspace) throw new Error("El workspace de ingestión no existe.");

  const acceptedIds = new Set(checkpoint.acceptedEventIds);
  const deviceHeads: Record<string, DeviceHead> = { ...checkpoint.deviceHeads };
  const accepted: VerifiedWorkspaceEvent[] = [];
  const duplicates: WorkspaceEventId[] = [];
  const quarantined: QuarantinedEvent[] = [];

  // Authorization and chain validation must follow the signed per-device sequence, even
  // when a laptop clock moves backwards. HLC remains the deterministic projection order,
  // but it cannot be allowed to manufacture a sequence gap during ingestion.
  const events = [...input].sort((a, b) =>
    a.deviceId.localeCompare(b.deviceId)
    || a.deviceSequence - b.deviceSequence
    || compareStamps(a.stamp, b.stamp)
    || a.eventId.localeCompare(b.eventId)
  );
  const quarantine = (event: VerifiedWorkspaceEvent, reason: EventQuarantineReason) => quarantined.push({ event, reason });

  for (const event of events) {
    if (acceptedIds.has(event.eventId)) {
      duplicates.push(event.eventId);
      continue;
    }
    /* Ya procesado según la cadena de su aparato (la lista de ids está acotada,
       Y11). El relay no admite dos eventos con la misma secuencia por aparato;
       en el head, además, tiene que ser el mismo id: si no, es una bifurcación
       y sigue su camino hacia la cuarentena. */
    const visto = deviceHeads[event.deviceId];
    if (visto && (event.deviceSequence < visto.sequence || (event.deviceSequence === visto.sequence && event.eventId === visto.eventId))) {
      duplicates.push(event.eventId);
      continue;
    }
    if (event.workspaceId !== workspaceId) {
      quarantine(event, "wrong-workspace");
      continue;
    }
    if (event.signatureVerified !== true) {
      quarantine(event, "unverified-signature");
      continue;
    }
    if (!clockIsWithinFutureSkew(event.stamp, receivedAt)) {
      quarantine(event, "future-clock");
      continue;
    }
    /* Un reloj algo atrasado firma antes de su propia autorización (o del alta
       de la persona) y quedaba fuera para siempre (Y2). La tolerancia sólo
       adelanta el comienzo: un aparato revocado sigue revocado. */
    const device = activeDeviceAt(directory, event.deviceId, event.stamp.wallTime)
      ?? activeDeviceAt(directory, event.deviceId, event.stamp.wallTime + CLOCK_BEHIND_TOLERANCE_MS);
    if (!device) {
      quarantine(event, "unknown-or-revoked-device");
      continue;
    }
    if (device.personId !== event.actorPersonId || event.stamp.deviceId !== event.deviceId) {
      quarantine(event, "actor-device-mismatch");
      continue;
    }
    const membership = activeMembershipAt(workspace, event.actorPersonId, event.stamp.wallTime)
      ?? activeMembershipAt(workspace, event.actorPersonId, event.stamp.wallTime + CLOCK_BEHIND_TOLERANCE_MS);
    if (!membership) {
      quarantine(event, "inactive-member");
      continue;
    }
    if (!roleCanPerform(membership.role, event.type)) {
      quarantine(event, "forbidden");
      continue;
    }
    // Clients retain historical workspace keys for audit/recovery. The relay prevents a
    // newly pushed event from using an old epoch; ingestion must still accept ciphertext
    // that was durably stored before rotation. A future epoch is never projected early.
    if (event.keyVersion > workspace.keyVersion) {
      quarantine(event, "future-key");
      continue;
    }

    const head = deviceHeads[event.deviceId];
    const expectedSequence = (head?.sequence ?? 0) + 1;
    if (!Number.isInteger(event.deviceSequence) || event.deviceSequence !== expectedSequence) {
      quarantine(event, "sequence-gap");
      continue;
    }
    if ((head?.eventId ?? undefined) !== event.previousDeviceEventId) {
      quarantine(event, "broken-device-chain");
      continue;
    }

    accepted.push(event);
    acceptedIds.add(event.eventId);
    deviceHeads[event.deviceId] = { sequence: event.deviceSequence, eventId: event.eventId };
  }

  return {
    accepted,
    duplicates,
    quarantined,
    checkpoint: { acceptedEventIds: acceptedIds, deviceHeads }
  };
}
