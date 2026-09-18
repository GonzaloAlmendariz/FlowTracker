// Minting a person, on the device that person is sitting at.
//
// The whole point of v4 over the personal pairing is WHO mints. Today the desktop mints
// the other device's identity and ships it the private key: fine for two machines of one
// person, wrong for two people. Here the keys are generated where they will be used and
// the private half is non-extractable — not "we promise not to send it", but "it cannot
// be sent". That is what makes revoking somebody later a fact instead of a courtesy.
import { generateDeviceKeyMaterial, type DeviceKeyMaterial } from "./crypto";
import { randomBase64Url } from "./encoding";
import type { DeviceIdentity, PersonIdentity } from "./model";

export interface MintedIdentity {
  person: PersonIdentity;
  device: DeviceIdentity;
  /** Private halves are non-extractable `CryptoKey`s: storable in IndexedDB, never
   *  serialisable to JSON, and therefore never attachable to an invitation. */
  keys: DeviceKeyMaterial;
}

export async function mintPersonIdentity(displayName: string, deviceLabel: string, now: number): Promise<MintedIdentity> {
  const keys = await generateDeviceKeyMaterial();
  const personId = randomBase64Url(24);
  const signingPublicKey = JSON.stringify(keys.signingPublicJwk);
  return {
    person: { id: personId, displayName: displayName.trim() || "Alguien", signingPublicKey, createdAt: now },
    device: {
      id: randomBase64Url(24),
      personId,
      label: deviceLabel.trim() || "Este equipo",
      signingPublicKey,
      encryptionPublicKey: JSON.stringify(keys.agreementPublicJwk),
      authorizedAt: now
    },
    keys
  };
}

/** What travels when somebody joins a house: public halves and a name. Nothing else can
 *  be added later by accident, because nothing else exists in this shape. */
export interface JoinOffer {
  person: PersonIdentity;
  device: DeviceIdentity;
}

export const joinOfferOf = (minted: MintedIdentity): JoinOffer => ({ person: minted.person, device: minted.device });
