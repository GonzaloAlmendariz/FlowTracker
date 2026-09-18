// V4d(c): the content key. Nobody was minting or sealing one, which made the whole read
// half inert — every arriving event would have been filed as `missing-workspace-key`
// while the screen looked like it was syncing.
import { describe, expect, it } from "vitest";
import {
  mintWorkspaceKey,
  readableKeyVersions,
  reshareWorkspaceKey,
  withSealedKeys
} from "../workspaceKeys";
import { DirectoryKeyResolver } from "../keyResolver";
import { createHouseholdWorkspace, mintPersonIdentity } from "../identity";
import { encryptWorkspaceEvent, importWorkspaceKey, openWorkspaceKeyForDevice, verifyAndDecryptWorkspaceEvent } from "../crypto";
import type { CollaborationDirectory } from "../model";
import { T0 } from "../../data/__tests__/helpers";

const WORKSPACE = "workspace-casa";

const house = async () => {
  const gonzalo = await mintPersonIdentity("Gonzalo", "Su laptop", T0);
  const rocco = await mintPersonIdentity("Rocco", "Su laptop", T0);
  const directory: CollaborationDirectory = {
    people: [gonzalo.person, rocco.person],
    devices: [gonzalo.device, rocco.device],
    workspaces: [createHouseholdWorkspace("La casa", "PEN", gonzalo.person.id, T0, WORKSPACE)]
  };
  return { gonzalo, rocco, directory };
};

const resolverFor = (
  person: Awaited<ReturnType<typeof mintPersonIdentity>>,
  directory: CollaborationDirectory,
  sealed: Parameters<typeof withSealedKeys>[0]
) => new DirectoryKeyResolver(WORKSPACE, () => directory, {
  deviceId: person.device.id,
  agreementPrivateKey: person.keys.agreementPrivateKey,
  sealed: () => sealed
});

describe("minting the key of a house", () => {
  it("gives the founding device something its own resolver can open", async () => {
    const { gonzalo, directory } = await house();

    const sealed = await mintWorkspaceKey(WORKSPACE, 1, [gonzalo.device]);
    const opened = await resolverFor(gonzalo, directory, sealed).workspaceKey(1);

    expect(opened).not.toBeNull();
  });

  it("seals one copy per device, each usable only by its own", async () => {
    const { gonzalo, rocco, directory } = await house();

    const sealed = await mintWorkspaceKey(WORKSPACE, 1, [gonzalo.device, rocco.device]);

    expect(sealed.map((entry) => entry.recipientDeviceId).sort()).toEqual([gonzalo.device.id, rocco.device.id].sort());
    expect(await resolverFor(gonzalo, directory, sealed).workspaceKey(1)).not.toBeNull();
    expect(await resolverFor(rocco, directory, sealed).workspaceKey(1)).not.toBeNull();
    // Rocco's envelope opened with Gonzalo's key is not a fallback; it is a refusal.
    const hers = sealed.find((entry) => entry.recipientDeviceId === rocco.device.id)!;
    await expect(openWorkspaceKeyForDevice(hers, rocco.device.id, gonzalo.keys.agreementPrivateKey)).rejects.toThrow();
  });

  it("gives two houses different keys", async () => {
    const { gonzalo } = await house();

    const [first] = await mintWorkspaceKey(WORKSPACE, 1, [gonzalo.device]);
    const [second] = await mintWorkspaceKey("otra-casa", 1, [gonzalo.device]);

    const rawFirst = await openWorkspaceKeyForDevice(first!, gonzalo.device.id, gonzalo.keys.agreementPrivateKey);
    const rawSecond = await openWorkspaceKeyForDevice(second!, gonzalo.device.id, gonzalo.keys.agreementPrivateKey);
    expect([...rawFirst]).not.toEqual([...rawSecond]);
  });

  it("refuses a device whose stored agreement key cannot be read", async () => {
    const { gonzalo } = await house();

    await expect(mintWorkspaceKey(WORKSPACE, 1, [{ ...gonzalo.device, encryptionPublicKey: "personal-sync-v1" }]))
      .rejects.toThrow(/clave de acuerdo/);
  });

  it("names the device when its agreement key is valid JSON but not a key", async () => {
    const { gonzalo } = await house();

    // The personal pairing stores the literal `personal-sync-v1` there, which is not
    // even JSON. This is the other case: something parseable that is still not a key,
    // where without the shape check WebCrypto throws an error naming nothing.
    await expect(mintWorkspaceKey(WORKSPACE, 1, [{ ...gonzalo.device, encryptionPublicKey: '{"algo":"otra cosa"}' }]))
      .rejects.toThrow(/clave de acuerdo/);
    await expect(mintWorkspaceKey(WORKSPACE, 1, [{ ...gonzalo.device, encryptionPublicKey: "null" }]))
      .rejects.toThrow(/clave de acuerdo/);
  });
});

describe("letting the other person in", () => {
  it("re-seals the SAME key, so both read the same events", async () => {
    const { gonzalo, rocco, directory } = await house();
    const founding = await mintWorkspaceKey(WORKSPACE, 1, [gonzalo.device]);

    const forRocco = await reshareWorkspaceKey({
      sealed: founding,
      workspaceId: WORKSPACE,
      keyVersion: 1,
      ownDeviceId: gonzalo.device.id,
      ownAgreementPrivateKey: gonzalo.keys.agreementPrivateKey
    }, [rocco.device]);

    const mine = await resolverFor(gonzalo, directory, founding).workspaceKey(1);
    const theirs = await resolverFor(rocco, directory, withSealedKeys(founding, forRocco)).workspaceKey(1);

    // The proof that it is the same key: what one writes, the other opens.
    const written = await encryptWorkspaceEvent({
      eventId: "event-1234567890123456",
      workspaceId: WORKSPACE,
      deviceId: gonzalo.device.id,
      stamp: { wallTime: T0, counter: 0, deviceId: gonzalo.device.id },
      deviceSequence: 1,
      keyVersion: 1,
      actorPersonId: gonzalo.person.id,
      type: "entity.create",
      payload: { entity: "movements", record: { id: "mov-1", updatedAt: T0, amountMinor: 12_000 } }
    }, mine!, gonzalo.keys.signingPrivateKey);

    const opened = await verifyAndDecryptWorkspaceEvent<{ record: { amountMinor: number } }>(
      written, theirs!, gonzalo.keys.signingPublicKey
    );
    expect(opened.payload.record.amountMinor).toBe(12_000);
  });

  it("refuses to share a key this device cannot read itself", async () => {
    const { gonzalo, rocco } = await house();
    const onlyForRocco = await mintWorkspaceKey(WORKSPACE, 1, [rocco.device]);

    // A device with no copy has no business granting access to one.
    await expect(reshareWorkspaceKey({
      sealed: onlyForRocco,
      workspaceId: WORKSPACE,
      keyVersion: 1,
      ownDeviceId: gonzalo.device.id,
      ownAgreementPrivateKey: gonzalo.keys.agreementPrivateKey
    }, [gonzalo.device])).rejects.toThrow(/no tiene la clave/);
  });

  it("refuses to share a version this device was left out of", async () => {
    const { gonzalo, rocco } = await house();
    const version1 = await mintWorkspaceKey(WORKSPACE, 1, [gonzalo.device]);

    // What a rotation looks like from the side that was not included.
    await expect(reshareWorkspaceKey({
      sealed: version1,
      workspaceId: WORKSPACE,
      keyVersion: 2,
      ownDeviceId: gonzalo.device.id,
      ownAgreementPrivateKey: gonzalo.keys.agreementPrivateKey
    }, [rocco.device])).rejects.toThrow(/no tiene la clave/);
  });
});

describe("what gets stored", () => {
  it("replaces the entry for a device and version instead of stacking copies", async () => {
    const { gonzalo } = await house();
    const first = await mintWorkspaceKey(WORKSPACE, 1, [gonzalo.device]);
    const again = await mintWorkspaceKey(WORKSPACE, 1, [gonzalo.device]);

    const merged = withSealedKeys(first, again);

    // A join retried after a failure must be able to finish, not pile up envelopes.
    expect(merged).toHaveLength(1);
    expect(merged[0]).toEqual(again[0]);
  });

  it("keeps an older version alongside a newer one", async () => {
    const { gonzalo } = await house();
    const version1 = await mintWorkspaceKey(WORKSPACE, 1, [gonzalo.device]);
    const version2 = await mintWorkspaceKey(WORKSPACE, 2, [gonzalo.device]);

    // Rotating must not make yesterday's events unreadable.
    expect(readableKeyVersions(withSealedKeys(version1, version2), WORKSPACE, gonzalo.device.id)).toEqual([1, 2]);
  });

  it("does not confuse two houses' keys", async () => {
    const { gonzalo } = await house();
    const here = await mintWorkspaceKey(WORKSPACE, 1, [gonzalo.device]);
    const elsewhere = await mintWorkspaceKey("otra-casa", 1, [gonzalo.device]);

    const merged = withSealedKeys(here, elsewhere);

    expect(merged).toHaveLength(2);
    expect(readableKeyVersions(merged, WORKSPACE, gonzalo.device.id)).toEqual([1]);
  });

  it("reports nothing readable for a device that was never sealed for", async () => {
    const { gonzalo, rocco } = await house();
    const mine = await mintWorkspaceKey(WORKSPACE, 1, [gonzalo.device]);

    expect(readableKeyVersions(mine, WORKSPACE, rocco.device.id)).toEqual([]);
  });
});

describe("the key survives being stored and read back", () => {
  it("round-trips through JSON, because that is how it reaches localStorage", async () => {
    const { gonzalo, directory } = await house();
    const sealed = await mintWorkspaceKey(WORKSPACE, 1, [gonzalo.device]);

    const reloaded = JSON.parse(JSON.stringify(sealed)) as typeof sealed;

    expect(await resolverFor(gonzalo, directory, reloaded).workspaceKey(1)).not.toBeNull();
  });

  it("holds nothing a reader of that storage could use", async () => {
    const { gonzalo } = await house();
    const sealed = await mintWorkspaceKey(WORKSPACE, 1, [gonzalo.device]);
    const raw = await openWorkspaceKeyForDevice(sealed[0]!, gonzalo.device.id, gonzalo.keys.agreementPrivateKey);
    const contentKey = await importWorkspaceKey(raw);

    // Sealed is why this is safe in localStorage at all: the stored text must not
    // contain the key, and the key itself must not be extractable once imported.
    expect(JSON.stringify(sealed)).not.toContain(btoa(String.fromCharCode(...raw)).slice(0, 12));
    expect(contentKey.extractable).toBe(false);
    await expect(crypto.subtle.exportKey("raw", contentKey)).rejects.toThrow();
  });
});
