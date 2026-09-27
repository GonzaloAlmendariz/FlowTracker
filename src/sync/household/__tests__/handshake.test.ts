/* El apretón de manos completo, sin relay y sin navegador.
 *
 * Lo que se prueba aquí no es que el código compile: es que la clave llegue a
 * quien tiene que llegar y a nadie más, y que después de llegar sirva para de
 * verdad leer lo que la casa escribió. Es la parte que, si está mal, no se nota
 * hasta que alguien lee lo que no debía.
 */
import { describe, expect, it } from "vitest";
import { createJoinRequest, grantHouseholdAccess, openHouseholdGrant, sealCapabilitiesForGuest } from "../invitation";
import { decodeGrantCode, decodeJoinCode, encodeGrantCode, encodeJoinCode } from "../pure";
import {
  encryptWorkspaceEvent, generateWorkspaceKeyBytes, importSigningPublicKey, importWorkspaceKey,
  openWithWorkspaceKey, verifyAndDecryptWorkspaceEvent
} from "../../../collaboration/crypto";
import { createHouseholdWorkspace, mintPersonIdentity } from "../../../collaboration/identity";
import type { CollaborationDirectory } from "../../../collaboration/model";
import type { RelayCapabilities } from "../../../collaboration/capabilities";

const NOW = 1_700_000_000_000;
const CAPS: RelayCapabilities = {
  workspaceId: "ws-casa", readToken: "tok-lectura", writeToken: "tok-escritura",
  adminToken: "tok-admin", capabilityEpoch: 1, currentKeyVersion: 1
};

/** El recorrido tal cual: Gonzalo crea la casa, Rocco pide entrar desde su
 *  teléfono, Gonzalo le contesta, Rocco abre. Los códigos van por el medio. */
async function apretonDeManos() {
  const gonzalo = await mintPersonIdentity("Gonzalo", "Laptop", NOW);
  const directory: CollaborationDirectory = {
    people: [gonzalo.person], devices: [gonzalo.device],
    workspaces: [createHouseholdWorkspace("La casa", "PEN", gonzalo.person.id, NOW, "ws-casa")]
  };
  const rawKey = generateWorkspaceKeyBytes();
  const claveDeLaCasa = await importWorkspaceKey(rawKey);

  // Teléfono de Rocco: nacen sus claves, y la privada no sale de ahí.
  const rocco = await createJoinRequest("Rocco", "iPhone", NOW + 1);
  const codigoPeticion = await encodeJoinCode({ protocol: 1, request: rocco.request });

  // Equipo de Gonzalo: abre la petición, admite y sella.
  const { request } = await decodeJoinCode(codigoPeticion);
  const grant = await grantHouseholdAccess({
    request, directory, workspaceId: "ws-casa", workspaceName: "La casa",
    relayUrl: "https://relay.example", rawWorkspaceKey: rawKey, keyVersion: 1,
    hostPersonId: gonzalo.person.id, now: NOW + 2
  });
  const codigoRespuesta = await encodeGrantCode({
    grant, sharedProfileId: "casa",
    // Lo mismo que sella `grantFromJoinCode` en la app.
    sealedCapabilities: await sealCapabilitiesForGuest(claveDeLaCasa, CAPS)
  });

  return { gonzalo, rocco, directory, rawKey, claveDeLaCasa, codigoRespuesta, grant };
}

describe("el apretón de manos de la casa, de punta a punta", () => {
  it("Rocco abre la clave y con ella lee un gasto que Gonzalo ya había escrito", async () => {
    const { gonzalo, rocco, claveDeLaCasa, codigoRespuesta } = await apretonDeManos();
    const gasto = await encryptWorkspaceEvent({
      eventId: "e1", workspaceId: "ws-casa", deviceId: gonzalo.device.id,
      stamp: { wallTime: NOW, counter: 0, deviceId: gonzalo.device.id }, deviceSequence: 1, keyVersion: 1,
      actorPersonId: gonzalo.person.id, type: "entity.amend",
      payload: { protocol: 1, profileId: "casa", nota: "Mercado de la casa", amountMinor: 24_500 }
    }, claveDeLaCasa, gonzalo.keys.signingPrivateKey);

    // Teléfono de Rocco, con lo único que tiene: el código y su clave privada.
    const envelope = await decodeGrantCode(codigoRespuesta);
    const suClave = await importWorkspaceKey(await openHouseholdGrant(envelope.grant, rocco.deviceId, rocco.keys));
    const leido = await verifyAndDecryptWorkspaceEvent(
      gasto, suClave, await importSigningPublicKey(JSON.parse(gonzalo.device.signingPublicKey) as JsonWebKey)
    );

    expect((leido.payload as { nota: string }).nota).toBe("Mercado de la casa");
  });

  it("y con ella abre también los tokens del relay, sin los cuales no podría ni pedirlos", async () => {
    const { rocco, codigoRespuesta } = await apretonDeManos();
    const envelope = await decodeGrantCode(codigoRespuesta);
    const suClave = await importWorkspaceKey(await openHouseholdGrant(envelope.grant, rocco.deviceId, rocco.keys));

    await expect(openWithWorkspaceKey(suClave, envelope.sealedCapabilities, "relay-capabilities", "ws-casa"))
      .resolves.toMatchObject({ readToken: "tok-lectura", writeToken: "tok-escritura" });
  });

  /* Con el token de administración, el invitado podía BORRAR el espacio o
     rotarlo y dejar fuera al anfitrión. Leer y escribir es todo lo que
     necesita; el personal ya lo sustituía por uno al azar. */
  it("pero no el de administración del anfitrión", async () => {
    const { rocco, codigoRespuesta } = await apretonDeManos();
    const envelope = await decodeGrantCode(codigoRespuesta);
    const suClave = await importWorkspaceKey(await openHouseholdGrant(envelope.grant, rocco.deviceId, rocco.keys));

    const suyos = await openWithWorkspaceKey<RelayCapabilities>(suClave, envelope.sealedCapabilities, "relay-capabilities", "ws-casa");
    expect(suyos.adminToken).not.toBe(CAPS.adminToken);
    expect(JSON.stringify(envelope)).not.toContain(CAPS.adminToken);
  });

  /* El sobre se pasa por un chat. Que alguien lo reenvíe tiene que no servir de
     nada, y ésta es la prueba que lo dice. */
  it("reenviar el código a otro teléfono no le sirve a ese otro teléfono", async () => {
    const { codigoRespuesta } = await apretonDeManos();
    const intruso = await createJoinRequest("Alguien", "Su equipo", NOW + 5);
    const envelope = await decodeGrantCode(codigoRespuesta);

    await expect(openHouseholdGrant(envelope.grant, intruso.deviceId, intruso.keys)).rejects.toThrow();
  });

  it("y el directorio que vuelve reconoce a los dos, que es lo que permite verificar sus firmas", async () => {
    const { gonzalo, rocco, grant } = await apretonDeManos();
    const ids = grant.directory.devices.map((device) => device.id);

    expect(ids).toContain(gonzalo.device.id);
    expect(ids).toContain(rocco.deviceId);
    expect(grant.directory.people.map((person) => person.displayName).sort()).toEqual(["Gonzalo", "Rocco"]);
  });

  /* Lo que separa esto del emparejamiento personal, dicho como prueba: ahí el
     sobre lleva `signingPrivateJwk` y quien lo recibe firma como el otro. */
  it("en ningún punto viaja una clave privada de firma", async () => {
    const { codigoRespuesta } = await apretonDeManos();
    const rocco = await createJoinRequest("Rocco", "iPhone", NOW + 1);
    const codigoPeticion = await encodeJoinCode({ protocol: 1, request: rocco.request });

    for (const codigo of [codigoPeticion, codigoRespuesta]) {
      const crudo = JSON.stringify(codigo.startsWith("casa1.") ? await decodeJoinCode(codigo) : await decodeGrantCode(codigo));
      expect(crudo).not.toContain("signingPrivateJwk");
      expect(crudo).not.toMatch(/"d"\s*:\s*"/);
    }
  });
});
