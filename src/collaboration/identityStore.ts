// Where a person's own keys live: IndexedDB, as `CryptoKey` objects.
//
// Not localStorage, and not as bytes. A non-extractable key can be handed to IndexedDB
// and handed back, and at no point does the private half exist as something a program —
// or a bug, or an export feature written later — could read and send. localStorage can
// only hold strings, so putting a key there would mean making it extractable first, and
// that single change would quietly undo the guarantee V2 exists to give.
//
// Its own database, separate from `flowtracker-personal-sync`: personal pairing mints
// another device's identity, and these keys are the ones that must never be minted
// elsewhere. Keeping them apart makes it hard to confuse the two by accident.
import Dexie, { type Table } from "dexie";
import type { DeviceKeyMaterial } from "./crypto";

export interface StoredIdentityKeys {
  id: "self";
  personId: string;
  deviceId: string;
  signingPrivateKey: CryptoKey;
  agreementPrivateKey: CryptoKey;
}

class IdentityDB extends Dexie {
  keys!: Table<StoredIdentityKeys, string>;

  constructor() {
    super("flowtracker-identity");
    this.version(1).stores({ keys: "id" });
  }
}

const db = new IdentityDB();

export const loadOwnKeys = (): Promise<StoredIdentityKeys | undefined> => db.keys.get("self");

export const saveOwnKeys = (personId: string, deviceId: string, keys: DeviceKeyMaterial): Promise<string> =>
  db.keys.put({ id: "self", personId, deviceId, signingPrivateKey: keys.signingPrivateKey, agreementPrivateKey: keys.agreementPrivateKey });

/** Claim this device's identity, or find out somebody already did.
 *
 *  `add` rather than `put`, and that single word is the whole point: two tabs starting
 *  at the same moment both find no keys, both mint, and with `put` the second silently
 *  replaces the first — leaving a directory with two people of the same name, one of
 *  whom can no longer sign anything. `add` fails on the second, and the loser adopts the
 *  winner's identity instead of inventing a rival. IndexedDB arbitrates because it is
 *  the one thing both tabs share. */
export async function claimOwnKeys(personId: string, deviceId: string, keys: DeviceKeyMaterial): Promise<StoredIdentityKeys> {
  const mine: StoredIdentityKeys = {
    id: "self",
    personId,
    deviceId,
    signingPrivateKey: keys.signingPrivateKey,
    agreementPrivateKey: keys.agreementPrivateKey
  };
  try {
    await db.keys.add(mine);
    return mine;
  } catch {
    const winner = await db.keys.get("self");
    if (!winner) throw new Error("No se pudo guardar la identidad de este equipo.");
    return winner;
  }
}

/** Forgetting who you are on this device. Deliberate and explicit: nothing calls this on
 *  its own, because losing the signing key means every event you ever signed stops being
 *  verifiably yours. */
export const forgetOwnKeys = (): Promise<void> => db.keys.delete("self");
