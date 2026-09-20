import { describe, expect, it } from "vitest";
import { createHouseholdWorkspace, mintPersonIdentity, withIdentity } from "../../../collaboration/identity";
import { generateWorkspaceKeyBytes, importWorkspaceKey, encryptWorkspaceEvent, verifyAndDecryptWorkspaceEvent } from "../../../collaboration/crypto";
import type { CollaborationDirectory } from "../../../collaboration/model";
import { createJoinRequest, grantHouseholdAccess, openHouseholdGrant } from "../invitation";

const NOW = 1_789_900_000_000;

/** La casa de Gonzalo, con él de propietario, tal como la crearía la app. */
async function hostHousehold() {
  const host = await mintPersonIdentity("Gonzalo", "Laptop", NOW);
  const workspace = createHouseholdWorkspace("La casa", "PEN", host.person.id, NOW);
  const directory: CollaborationDirectory = {
    ...withIdentity(null, { person: host.person, device: host.device }),
    workspaces: [workspace]
  };
  return { host, workspace, directory, rawKey: generateWorkspaceKeyBytes() };
}

describe("invitar a la casa", () => {
  it("quien entra recibe la clave y puede leer lo que la casa ya escribió", async () => {
    const { host, workspace, directory, rawKey } = await hostHousehold();
    const hostKey = await importWorkspaceKey(rawKey);
    const gasto = await encryptWorkspaceEvent({
      eventId: "e1", workspaceId: workspace.id, deviceId: host.device.id,
      stamp: { wallTime: NOW, counter: 0, deviceId: host.device.id }, deviceSequence: 1, keyVersion: 1,
      actorPersonId: host.person.id, type: "entity.create",
      payload: { entity: "movement", amountMinor: 24_390, note: "Mercado de la casa" }
    }, hostKey, host.keys.signingPrivateKey);

    const renzo = await createJoinRequest("Renzo", "Teléfono", NOW + 1);
    const grant = await grantHouseholdAccess({
      request: renzo.request, directory, workspaceId: workspace.id, workspaceName: "La casa",
      relayUrl: "https://relay.example", rawWorkspaceKey: rawKey, keyVersion: 1,
      hostPersonId: host.person.id, now: NOW + 2
    });

    const recovered = await importWorkspaceKey(await openHouseholdGrant(grant, renzo.deviceId, renzo.keys));
    const read = await verifyAndDecryptWorkspaceEvent(gasto, recovered, host.keys.signingPublicKey);
    expect(read.payload).toEqual({ entity: "movement", amountMinor: 24_390, note: "Mercado de la casa" });
  });

  /* Lo que de verdad hay que probar de una invitación no es que funcione: es que
   * no funcione para nadie más. Si el sobre se pudiera abrir con otras claves,
   * reenviar el enlace por WhatsApp entregaría la casa entera. */
  it("el sobre NO lo abre otro dispositivo, aunque tenga el enlace entero", async () => {
    const { host, workspace, directory, rawKey } = await hostHousehold();
    const renzo = await createJoinRequest("Renzo", "Teléfono", NOW + 1);
    const grant = await grantHouseholdAccess({
      request: renzo.request, directory, workspaceId: workspace.id, workspaceName: "La casa",
      relayUrl: "https://relay.example", rawWorkspaceKey: rawKey, keyVersion: 1,
      hostPersonId: host.person.id, now: NOW + 2
    });

    const intruso = await createJoinRequest("Alguien", "Su equipo", NOW + 3);
    await expect(openHouseholdGrant(grant, intruso.deviceId, intruso.keys)).rejects.toThrow();
    // Ni siquiera diciendo que es el dispositivo correcto: la clave privada manda.
    await expect(openHouseholdGrant(grant, renzo.deviceId, intruso.keys)).rejects.toThrow();
  });

  it("la invitación no lleva ningún secreto dentro", async () => {
    const renzo = await createJoinRequest("Renzo", "Teléfono", NOW);
    const serialized = JSON.stringify(renzo.request);
    // Las privadas son CryptoKey no exportables: no hay forma de que aparezcan.
    expect(serialized).not.toContain("\"d\":");
    expect(JSON.stringify(renzo.keys.agreementPrivateKey)).toBe("{}");
  });

  it("sólo un propietario puede dejar entrar a alguien", async () => {
    const { workspace, directory, rawKey } = await hostHousehold();
    const renzo = await createJoinRequest("Renzo", "Teléfono", NOW + 1);
    const extraño = await mintPersonIdentity("Ajeno", "Equipo", NOW + 1);

    await expect(grantHouseholdAccess({
      request: renzo.request, directory, workspaceId: workspace.id, workspaceName: "La casa",
      relayUrl: "https://relay.example", rawWorkspaceKey: rawKey, keyVersion: 1,
      hostPersonId: extraño.person.id, now: NOW + 2
    })).rejects.toThrow(/propietario/i);
  });

  it("no se entra dos veces a la misma casa", async () => {
    const { host, workspace, directory, rawKey } = await hostHousehold();
    const renzo = await createJoinRequest("Renzo", "Teléfono", NOW + 1);
    const common = {
      request: renzo.request, workspaceId: workspace.id, workspaceName: "La casa",
      relayUrl: "https://relay.example", rawWorkspaceKey: rawKey, keyVersion: 1,
      hostPersonId: host.person.id, now: NOW + 2
    };
    const first = await grantHouseholdAccess({ ...common, directory });

    await expect(grantHouseholdAccess({ ...common, directory: first.directory })).rejects.toThrow(/ya pertenece/i);
  });

  it("quien entra queda en el directorio como miembro, no como dueño", async () => {
    const { host, workspace, directory, rawKey } = await hostHousehold();
    const renzo = await createJoinRequest("Renzo", "Teléfono", NOW + 1);
    const grant = await grantHouseholdAccess({
      request: renzo.request, directory, workspaceId: workspace.id, workspaceName: "La casa",
      relayUrl: "https://relay.example", rawWorkspaceKey: rawKey, keyVersion: 1,
      hostPersonId: host.person.id, now: NOW + 2
    });

    const memberships = grant.directory.workspaces.find((w) => w.id === workspace.id)!.memberships;
    expect(memberships.find((m) => m.personId === renzo.personId)?.role).toBe("editor");
    expect(memberships.find((m) => m.personId === host.person.id)?.role).toBe("owner");
  });
});
