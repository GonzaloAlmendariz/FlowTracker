// V6: what v4 state exists the first time the app opens, and what does not.
//
// The scope lock says "an install with no v4 state creates v4 state". The line this
// draws, which the sentence does not: what gets created is an IDENTITY — this person,
// this device, their keys — and nothing else. Not a house. A house is two people
// agreeing to share one, and creating it because the app started would be the app
// deciding something that is theirs to decide. An identity is different: without one,
// nothing can be signed, and it costs nothing to have.
//
// The rule that keeps this from doing damage: **the private keys in IndexedDB are the
// only source of truth for who this device is.** If they exist, this device already has
// an identity, whatever the directory says — and the directory is repaired from them.
// Minting a second one would create a second "you", and from then on half your events
// would be signed by a stranger with your name.
//
// Nothing here reads v3. The directory is v4's own state and this is the boot that
// creates it, which is exactly what the clean start means.
import { mintPersonIdentity } from "./identity";
import { claimOwnKeys, loadOwnKeys, type StoredIdentityKeys } from "./identityStore";
import type { CollaborationDirectory, DeviceIdentity, PersonIdentity } from "./model";
import type { Repository } from "../data/repository";

export interface OwnIdentity {
  person: PersonIdentity;
  device: DeviceIdentity;
  keys: StoredIdentityKeys;
}

export interface IdentityBoot {
  directory: CollaborationDirectory;
  identity: OwnIdentity | null;
  /** True when this call created the identity. Lets a caller show "this device is
   *  ready" once, rather than on every start. */
  minted: boolean;
  /** Said out loud instead of thrown: the app works without an identity — it is a
   *  local-first ledger — it just cannot share a house yet. */
  problem?: string;
}

const emptyDirectory = (): CollaborationDirectory => ({ people: [], devices: [], workspaces: [] });

const withOwn = (directory: CollaborationDirectory, person: PersonIdentity, device: DeviceIdentity): CollaborationDirectory => ({
  ...directory,
  people: directory.people.some((entry) => entry.id === person.id)
    ? directory.people.map((entry) => (entry.id === person.id ? person : entry))
    : [...directory.people, person],
  devices: directory.devices.some((entry) => entry.id === device.id)
    ? directory.devices.map((entry) => (entry.id === device.id ? device : entry))
    : [...directory.devices, device]
});

export interface IdentityBootOptions {
  repository: Repository;
  displayName: string;
  deviceLabel: string;
  now: number;
  /** Injected so a test can drive the store without IndexedDB. */
  keyStore?: { load: () => Promise<StoredIdentityKeys | undefined>; claim: typeof claimOwnKeys };
}

/** Make sure this device knows who it is, without ever minting a second identity.
 *
 *  Safe to call on every start, and safe to call twice at once from two tabs: the
 *  second call finds the keys the first stored and reuses them. */
export async function ensureOwnIdentity(options: IdentityBootOptions): Promise<IdentityBoot> {
  const { repository, now } = options;
  const keyStore = options.keyStore ?? { load: loadOwnKeys, claim: claimOwnKeys };
  const stored = repository.loadDirectory();
  const directory = stored ?? emptyDirectory();

  let existing: StoredIdentityKeys | undefined;
  try {
    existing = await keyStore.load();
  } catch (error) {
    // IndexedDB can be unavailable — private windows, blocked site data. Minting here
    // would be the wrong repair: the keys may exist and simply not be reachable right
    // now, and a fresh identity would replace one that is still out there signing.
    return { directory, identity: null, minted: false, problem: problemOf(error) };
  }

  if (existing) {
    const person = directory.people.find((entry) => entry.id === existing.personId);
    const device = directory.devices.find((entry) => entry.id === existing.deviceId);
    if (person && device) return { directory, identity: { person, device, keys: existing }, minted: false };
    // Keys without an entry: the directory was lost or cleared while the keys survived.
    // Repaired from the keys, never the other way round — they are what signs.
    return {
      directory,
      identity: null,
      minted: false,
      problem: "Este equipo tiene sus llaves pero el directorio no lo reconoce. No se acuña otra identidad: la que firma es la que existe."
    };
  }

  const minted = await mintPersonIdentity(options.displayName, options.deviceLabel, now);
  let claimed: StoredIdentityKeys;
  try {
    claimed = await keyStore.claim(minted.person.id, minted.device.id, minted.keys);
  } catch (error) {
    // Writing the directory after failing to store the keys would leave an identity
    // that cannot sign anything: present in the file, useless in practice.
    return { directory, identity: null, minted: false, problem: problemOf(error) };
  }

  if (claimed.deviceId !== minted.device.id) {
    // Another tab claimed first. What was minted here is discarded rather than written
    // alongside: two entries for one device is how a split identity starts, and the
    // winner's entry is about to be written by the tab that won.
    const settled = repository.loadDirectory() ?? directory;
    const person = settled.people.find((entry) => entry.id === claimed.personId);
    const device = settled.devices.find((entry) => entry.id === claimed.deviceId);
    if (person && device) return { directory: settled, identity: { person, device, keys: claimed }, minted: false };
    return {
      directory: settled,
      identity: null,
      minted: false,
      problem: "Otra pestaña está preparando este equipo. Vuelve a abrir la app en un momento."
    };
  }

  const next = withOwn(directory, minted.person, minted.device);
  const write = repository.saveDirectory(next);
  if (!write.ok) {
    return {
      directory,
      identity: null,
      minted: false,
      problem: write.quota
        ? "No queda espacio para guardar la identidad de este equipo."
        : "No se pudo guardar la identidad de este equipo."
    };
  }
  return { directory: next, identity: { person: minted.person, device: minted.device, keys: claimed }, minted: true };
}

const problemOf = (error: unknown): string =>
  `No se pudo preparar la identidad de este equipo: ${error instanceof Error ? error.message : "razón desconocida"}. La app funciona igual; compartir una casa, todavía no.`;
