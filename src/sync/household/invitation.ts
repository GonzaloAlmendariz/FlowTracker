/* Invitar a alguien a la casa, sin enseñarle nada más.
 *
 * El sync que ya existe es de UNA persona entre SUS dispositivos: el enlace de
 * emparejamiento lleva la clave del espacio EN CLARO porque quien lo abre es su
 * propio dueño. Entre dos personas eso no vale: un enlace con la clave dentro es
 * la casa entera tirada en un chat.
 *
 * Aquí la clave viaja SELLADA contra la clave pública del dispositivo que va a
 * entrar (ECDH P-256 + HKDF, `sealWorkspaceKeyForDevice`), así que sólo ese
 * dispositivo la abre y reenviar el sobre a otro no sirve de nada. Quien entra
 * genera su propio par y publica sólo la mitad pública; la privada es un
 * `CryptoKey` no exportable que no puede salir de su teléfono ni queriendo.
 *
 * Y lo que NO se comparte, por construcción y no por permisos: el libro personal
 * de cada uno. Sólo el espacio de la casa se sincroniza, así que la cuenta
 * personal del otro no es inaccesible por una regla que alguien pueda cambiar —
 * es que no viaja (ADR-0005 L46).
 */

import { openWorkspaceKeyForDevice, sealWithWorkspaceKey, sealWorkspaceKeyForDevice } from "../../collaboration/crypto";
import type { DeviceKeyMaterial, SealedWorkspaceKeyForDevice, WorkspaceSealedPayload } from "../../collaboration/crypto";
import type { RelayCapabilities } from "../../collaboration/capabilities";
import { randomBase64Url } from "../../collaboration/encoding";
import { acceptJoin, joinOfferOf, mintPersonIdentity, type JoinOffer } from "../../collaboration/identity";
import type { CollaborationDirectory, MembershipRole } from "../../collaboration/model";

export const HOUSEHOLD_INVITATION_PROTOCOL = 1;

/** Lo que el invitado publica. Es el `JoinOffer` tal cual, que ya es autocontenido:
 *  su identidad y las mitades PÚBLICAS de sus claves, y nada más — su propia forma
 *  impide que se le cuele un secreto por descuido. */
export interface HouseholdJoinRequest {
  protocol: typeof HOUSEHOLD_INVITATION_PROTOCOL;
  offer: JoinOffer;
}

/** Lo que el anfitrión devuelve. `sealedKey` sólo lo abre el dispositivo para el
 *  que se selló: reenviarlo a otro no le sirve. */
export interface HouseholdInvitationGrant {
  protocol: typeof HOUSEHOLD_INVITATION_PROTOCOL;
  workspaceId: string;
  workspaceName: string;
  relayUrl: string;
  keyVersion: number;
  sealedKey: SealedWorkspaceKeyForDevice;
  directory: CollaborationDirectory;
}

/** Paso 1, en el equipo de quien entra: nace su identidad y sus claves. */
export async function createJoinRequest(displayName: string, deviceLabel: string, now: number): Promise<{
  request: HouseholdJoinRequest;
  keys: DeviceKeyMaterial;
  personId: string;
  deviceId: string;
}> {
  const minted = await mintPersonIdentity(displayName, deviceLabel, now);
  return {
    request: { protocol: HOUSEHOLD_INVITATION_PROTOCOL, offer: joinOfferOf(minted) },
    keys: minted.keys,
    personId: minted.person.id,
    deviceId: minted.device.id
  };
}

/** Paso 2, en el equipo del anfitrión: acepta a la persona y le sella la clave.
 *
 *  Falla si quien acepta no es propietario de la casa: `acceptJoin` lo exige, y esa
 *  regla es la que sostiene «no entra nadie si yo no lo autorizo». */
export async function grantHouseholdAccess(input: {
  request: HouseholdJoinRequest;
  directory: CollaborationDirectory;
  workspaceId: string;
  workspaceName: string;
  relayUrl: string;
  rawWorkspaceKey: Uint8Array;
  keyVersion: number;
  hostPersonId: string;
  now: number;
  role?: MembershipRole;
}): Promise<HouseholdInvitationGrant> {
  if (input.request.protocol !== HOUSEHOLD_INVITATION_PROTOCOL) {
    throw new Error("Esa invitación viene de una versión distinta de FlowTracker.");
  }
  const joined = acceptJoin(
    input.directory,
    input.workspaceId,
    input.request.offer,
    input.hostPersonId,
    input.now,
    input.role ?? "editor"
  );
  if (joined.errors.length) throw new Error(joined.errors[0]);

  // La clave pública de acuerdo viaja dentro del propio dispositivo del offer.
  let recipientAgreementPublicJwk: JsonWebKey;
  try {
    recipientAgreementPublicJwk = JSON.parse(input.request.offer.device.encryptionPublicKey) as JsonWebKey;
  } catch {
    throw new Error("La invitación no trae una clave de cifrado legible.");
  }

  const sealedKey = await sealWorkspaceKeyForDevice(
    input.rawWorkspaceKey,
    input.workspaceId,
    input.keyVersion,
    input.request.offer.device.id,
    recipientAgreementPublicJwk
  );

  return {
    protocol: HOUSEHOLD_INVITATION_PROTOCOL,
    workspaceId: input.workspaceId,
    workspaceName: input.workspaceName,
    relayUrl: input.relayUrl,
    keyVersion: input.keyVersion,
    sealedKey,
    directory: joined.directory
  };
}

/** Paso 3, de vuelta en el equipo de quien entra: abre la clave de la casa.
 *
 *  Sólo funciona con la clave privada que nunca salió de aquí. Si el sobre fue
 *  sellado para otro dispositivo, o alguien lo manipuló, falla. */
export async function openHouseholdGrant(
  grant: HouseholdInvitationGrant,
  deviceId: string,
  keys: DeviceKeyMaterial
): Promise<Uint8Array> {
  if (grant.protocol !== HOUSEHOLD_INVITATION_PROTOCOL) {
    throw new Error("Esa invitación viene de una versión distinta de FlowTracker.");
  }
  return openWorkspaceKeyForDevice(grant.sealedKey, deviceId, keys.agreementPrivateKey);
}

export const HOUSEHOLD_CAPABILITIES_PURPOSE = "relay-capabilities";

/** Los tokens del relay que viajan al invitado, sellados bajo la clave del
 *  espacio: quien no pueda abrir la clave tampoco los abre.
 *
 *  Leer y escribir, nada más. El de administración borra o rota el espacio:
 *  en manos del invitado bastaba para dejar fuera al anfitrión. Va uno al azar
 *  que el relay no reconoce, como en el emparejamiento personal. */
export async function sealCapabilitiesForGuest(workspaceKey: CryptoKey, capabilities: RelayCapabilities): Promise<WorkspaceSealedPayload> {
  return sealWithWorkspaceKey(
    workspaceKey,
    { ...capabilities, adminToken: randomBase64Url(32) },
    HOUSEHOLD_CAPABILITIES_PURPOSE,
    capabilities.workspaceId,
    capabilities.currentKeyVersion
  );
}
