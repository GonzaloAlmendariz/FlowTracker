/* Y11 · `acceptedEventIds` crecía con CADA evento para siempre y se guardaba
 * entero en la réplica en cada commit: con años de uso, decenas de miles de
 * ids reescritos en IndexedDB en cada sincronización. La cadena por aparato ya
 * sabe qué se procesó (deviceHeads), así que la lista se acota sin perder la
 * detección de duplicados. */
import { describe, expect, it } from "vitest";
import { ingestVerifiedEvents, serializeCheckpoint, deserializeCheckpoint, MAX_ACCEPTED_IDS } from "../eventLog";
import type { CollaborationDirectory, VerifiedWorkspaceEvent } from "../model";

const now = 1_700_000_000_000;
const directory: CollaborationDirectory = {
  people: [{ id: "owner", displayName: "Owner", signingPublicKey: "pk", createdAt: now - 10_000 }],
  devices: [{ id: "dev", personId: "owner", label: "Laptop", signingPublicKey: "pk", encryptionPublicKey: "pk", authorizedAt: now - 10_000 }],
  workspaces: [{ id: "w", name: "P", kind: "personal", lifecycle: "active", currency: "PEN", keyVersion: 1, createdAt: now - 10_000, updatedAt: now,
    memberships: [{ personId: "owner", role: "owner", addedAt: now - 10_000, addedByPersonId: "owner" }] }]
};
const ev = (n: number): VerifiedWorkspaceEvent => ({
  eventId: `e${n}`, workspaceId: "w", actorPersonId: "owner", deviceId: "dev", type: "entity.amend",
  stamp: { wallTime: now + n, counter: 0, deviceId: "dev" }, deviceSequence: n,
  ...(n > 1 ? { previousDeviceEventId: `e${n - 1}` } : {}), keyVersion: 1, payload: {}, signatureVerified: true
} as VerifiedWorkspaceEvent);

describe("el checkpoint no crece sin límite", () => {
  it("tras miles de eventos guarda a lo sumo el tope de ids y aún reconoce un duplicado viejo", () => {
    const total = MAX_ACCEPTED_IDS * 3;
    const eventos = Array.from({ length: total }, (_, i) => ev(i + 1));
    const r = ingestVerifiedEvents(eventos, directory, "w", now + total + 1);
    expect(r.accepted).toHaveLength(total);

    const guardado = serializeCheckpoint(r.checkpoint);
    expect(guardado.acceptedEventIds.length).toBeLessThanOrEqual(MAX_ACCEPTED_IDS);

    // El relay vuelve a entregar el primero (reintento, cursor rehecho): es duplicado, no hueco.
    const otraVez = ingestVerifiedEvents([ev(1), ev(total)], directory, "w", now + total + 2, deserializeCheckpoint(guardado));
    expect(otraVez.duplicates).toEqual(["e1", `e${total}`]);
    expect(otraVez.quarantined).toEqual([]);
    expect(otraVez.accepted).toEqual([]);
  });

  it("la misma secuencia con otro id (bifurcación) no se esconde como duplicado", () => {
    const r = ingestVerifiedEvents([ev(1), ev(2)], directory, "w", now + 10);
    const falso = { ...ev(2), eventId: "otro-2" };
    const otraVez = ingestVerifiedEvents([falso], directory, "w", now + 11, r.checkpoint);
    expect(otraVez.duplicates).toEqual([]);
    expect(otraVez.quarantined.map((q) => q.reason)).toEqual(["sequence-gap"]);
  });
});
