// The content key of a house: minted once, and re-sealed to each device that is allowed
// to read it.
//
// Nobody was doing this, and without it the whole read half is inert: `workspaceKey(1)`
// finds nothing, every arriving event is filed as `missing-workspace-key`, and the house
// stays empty while looking like it is syncing.
//
// The shape here carries a security property rather than merely obeying one. To admit
// somebody you must RE-SEAL, and to re-seal you must first OPEN your own copy, which
// needs the agreement private key that never leaves this device's IndexedDB. So only a
// device that genuinely has access can grant it. There is no path that passes a raw key
// around to make this convenient, because that path is the whole risk.
import {
  clearSensitiveBytes,
  generateWorkspaceKeyBytes,
  openWorkspaceKeyForDevice,
  sealWorkspaceKeyForDevice,
  type SealedWorkspaceKeyForDevice
} from "./crypto";
import type { DeviceIdentity } from "./model";

/** The public half of a device, as the directory stores it: a JSON-encoded JWK. */
const agreementJwkOf = (device: DeviceIdentity): JsonWebKey => {
  try {
    const parsed = JSON.parse(device.encryptionPublicKey) as JsonWebKey;
    if (!parsed || typeof parsed !== "object" || typeof parsed.kty !== "string") throw new Error("forma");
    return parsed;
  } catch {
    throw new Error(`El dispositivo ${device.label} no tiene una clave de acuerdo legible.`);
  }
};

/** Mint a house's first content key and seal it to every device that may read it.
 *
 *  The raw bytes are wiped before returning. They exist for the length of this function
 *  and nowhere else — not in a field, not in a return value, not in storage. */
export async function mintWorkspaceKey(
  workspaceId: string,
  keyVersion: number,
  devices: DeviceIdentity[]
): Promise<SealedWorkspaceKeyForDevice[]> {
  if (!devices.length) throw new Error("Una casa necesita al menos un dispositivo que pueda leerla.");
  const raw = generateWorkspaceKeyBytes();
  try {
    return await Promise.all(devices.map((device) =>
      sealWorkspaceKeyForDevice(raw, workspaceId, keyVersion, device.id, agreementJwkOf(device))));
  } finally {
    clearSensitiveBytes(raw);
  }
}

export interface ReshareRequest {
  sealed: SealedWorkspaceKeyForDevice[];
  workspaceId: string;
  keyVersion: number;
  /** This device — the one that already holds a sealed copy. */
  ownDeviceId: string;
  ownAgreementPrivateKey: CryptoKey;
}

/** Let another device read what this one can read.
 *
 *  Used when somebody joins, and again when a key is rotated. It fails if this device has
 *  no copy of that version, which is the correct answer: a device that cannot read the
 *  house has no business handing out the ability to. */
export async function reshareWorkspaceKey(
  request: ReshareRequest,
  recipients: DeviceIdentity[]
): Promise<SealedWorkspaceKeyForDevice[]> {
  const mine = request.sealed.find((candidate) =>
    candidate.workspaceId === request.workspaceId
    && candidate.keyVersion === request.keyVersion
    && candidate.recipientDeviceId === request.ownDeviceId);
  if (!mine) throw new Error("Este equipo no tiene la clave de esa casa, así que no puede compartirla.");

  const raw = await openWorkspaceKeyForDevice(mine, request.ownDeviceId, request.ownAgreementPrivateKey);
  try {
    return await Promise.all(recipients.map((device) =>
      sealWorkspaceKeyForDevice(raw, request.workspaceId, request.keyVersion, device.id, agreementJwkOf(device))));
  } finally {
    clearSensitiveBytes(raw);
  }
}

/** Add sealed copies to what is already stored, replacing any entry for the same device
 *  and version. Re-sealing for a device that already has one is not an error — a join
 *  retried after a failure must be able to finish. */
export function withSealedKeys(
  stored: SealedWorkspaceKeyForDevice[],
  added: SealedWorkspaceKeyForDevice[]
): SealedWorkspaceKeyForDevice[] {
  const keyOf = (sealed: SealedWorkspaceKeyForDevice) => `${sealed.workspaceId}|${sealed.keyVersion}|${sealed.recipientDeviceId}`;
  const merged = new Map(stored.map((sealed) => [keyOf(sealed), sealed]));
  for (const sealed of added) merged.set(keyOf(sealed), sealed);
  return [...merged.values()];
}

/** What this device can read of a house, by version. Used to tell "you were left out of
 *  a rotation" apart from "that event is corrupt", which look identical otherwise. */
export const readableKeyVersions = (
  sealed: SealedWorkspaceKeyForDevice[],
  workspaceId: string,
  deviceId: string
): number[] =>
  sealed
    .filter((candidate) => candidate.workspaceId === workspaceId && candidate.recipientDeviceId === deviceId)
    .map((candidate) => candidate.keyVersion)
    .sort((a, b) => a - b);
