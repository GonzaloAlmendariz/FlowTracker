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

/** Forgetting who you are on this device. Deliberate and explicit: nothing calls this on
 *  its own, because losing the signing key means every event you ever signed stops being
 *  verifiably yours. */
export const forgetOwnKeys = (): Promise<void> => db.keys.delete("self");
