// Minting a person, on the device that person is sitting at.
//
// The whole point of v4 over the personal pairing is WHO mints. Today the desktop mints
// the other device's identity and ships it the private key: fine for two machines of one
// person, wrong for two people. Here the keys are generated where they will be used and
// the private half is non-extractable — not "we promise not to send it", but "it cannot
// be sent". That is what makes revoking somebody later a fact instead of a courtesy.
import { generateDeviceKeyMaterial, type DeviceKeyMaterial } from "./crypto";
import { randomBase64Url } from "./encoding";
import type { CollaborationDirectory, DeviceIdentity, PersonIdentity } from "./model";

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

const emptyDirectory = (): CollaborationDirectory => ({ people: [], devices: [], workspaces: [] });

/** Put a minted identity, or one somebody handed us, into the directory. Idempotent by
 *  id: joining twice from the same device must not create a second you, because two
 *  entries for one person is how a split identity starts. */
export function withIdentity(directory: CollaborationDirectory | null, offer: JoinOffer): CollaborationDirectory {
  const base = directory ?? emptyDirectory();
  const people = base.people.some((person) => person.id === offer.person.id)
    ? base.people.map((person) => (person.id === offer.person.id ? offer.person : person))
    : [...base.people, offer.person];
  const devices = base.devices.some((device) => device.id === offer.device.id)
    ? base.devices.map((device) => (device.id === offer.device.id ? offer.device : device))
    : [...base.devices, offer.device];
  return { ...base, people, devices };
}

/** Refuse an offer whose device does not belong to the person it arrived with. Without
 *  this check a join could attach somebody else's device to your name, which is the one
 *  lie the directory has no other way to catch. */
export const offerIsCoherent = (offer: JoinOffer): boolean =>
  Boolean(offer?.person?.id) && offer.device?.personId === offer.person.id
  && Boolean(offer.person.signingPublicKey) && offer.device.signingPublicKey === offer.person.signingPublicKey;
