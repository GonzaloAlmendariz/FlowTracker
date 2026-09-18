// V5: taking somebody out of a house, and the rotation that makes it mean something.
//
// A revocation without a rotation is a note in a file. The property under test is that
// what is written afterwards is unreadable with the old key — and, just as importantly,
// that what was written before stays readable, because removing somebody must not erase
// the months they were part of.
import { describe, expect, it } from "vitest";
import { revocationDisclosure, revokeMembership, type RevokeRequest } from "../revocation";
import { acceptJoin, createHouseholdWorkspace, joinOfferOf, mintPersonIdentity } from "../identity";
import { mintWorkspaceKey, readableKeyVersions, reshareWorkspaceKey } from "../workspaceKeys";
import { DirectoryKeyResolver } from "../keyResolver";
import { encryptWorkspaceEvent, verifyAndDecryptWorkspaceEvent } from "../crypto";
import type { CollaborationDirectory } from "../model";
import { T0 } from "../../data/__tests__/helpers";

const WORKSPACE = "workspace-casa";
const LATER = T0 + 50_000;

const sharedHouse = async () => {
  const gonzalo = await mintPersonIdentity("Gonzalo", "Su laptop", T0);
  const renzo = await mintPersonIdentity("Renzo", "Su laptop", T0);
  let directory: CollaborationDirectory = {
    people: [gonzalo.person],
    devices: [gonzalo.device],
    workspaces: [createHouseholdWorkspace("La casa", "PEN", gonzalo.person.id, T0, WORKSPACE)]
  };
  const joined = acceptJoin(directory, WORKSPACE, joinOfferOf(renzo), gonzalo.person.id, T0 + 1);
  expect(joined.errors).toEqual([]);
  directory = joined.directory;

  const founding = await mintWorkspaceKey(WORKSPACE, 1, [gonzalo.device]);
  const forRenzo = await reshareWorkspaceKey({
    sealed: founding,
    workspaceId: WORKSPACE,
    keyVersion: 1,
    ownDeviceId: gonzalo.device.id,
    ownAgreementPrivateKey: gonzalo.keys.agreementPrivateKey
  }, [renzo.device]);
  return { gonzalo, renzo, directory, sealed: [...founding, ...forRenzo] };
};

const resolver = (
  person: Awaited<ReturnType<typeof mintPersonIdentity>>,
  directory: CollaborationDirectory,
  sealed: Awaited<ReturnType<typeof mintWorkspaceKey>>
) => new DirectoryKeyResolver(WORKSPACE, () => directory, {
  deviceId: person.device.id,
  agreementPrivateKey: person.keys.agreementPrivateKey,
  sealed: () => sealed
});

const request = (
  house: Awaited<ReturnType<typeof sharedHouse>>,
  over: Partial<RevokeRequest> = {}
): RevokeRequest => ({
  directory: house.directory,
  workspaceId: WORKSPACE,
  personId: house.renzo.person.id,
  byPersonId: house.gonzalo.person.id,
  at: LATER,
  sealed: house.sealed,
  ownDeviceId: house.gonzalo.device.id,
  ownAgreementPrivateKey: house.gonzalo.keys.agreementPrivateKey,
  ...over
});

describe("taking somebody out of a house", () => {
  it("rotates the key, so what comes next cannot be opened with the old one", async () => {
    const house = await sharedHouse();

    const result = await revokeMembership(request(house));

    expect(result.errors).toEqual([]);
    const workspace = result.directory.workspaces[0]!;
    expect(workspace.keyVersion).toBe(2);
    // The rotation is the revocation. Without it the entry in the directory changes
    // nothing at all about what the other device can read.
    expect(await resolver(house.renzo, result.directory, result.sealed).workspaceKey(2)).toBeNull();
    expect(await resolver(house.gonzalo, result.directory, result.sealed).workspaceKey(2)).not.toBeNull();
  });

  it("mints genuinely different bytes, not the old key under a new number", async () => {
    const house = await sharedHouse();
    const result = await revokeMembership(request(house));
    const mine = resolver(house.gonzalo, result.directory, result.sealed);

    const withV2 = await encryptWorkspaceEvent({
      eventId: "event-1234567890123456",
      workspaceId: WORKSPACE,
      deviceId: house.gonzalo.device.id,
      stamp: { wallTime: LATER, counter: 0, deviceId: house.gonzalo.device.id },
      deviceSequence: 1,
      keyVersion: 2,
      actorPersonId: house.gonzalo.person.id,
      type: "entity.create",
      payload: { entity: "movements", record: { id: "mov-1", updatedAt: LATER } }
    }, (await mine.workspaceKey(2))!, house.gonzalo.keys.signingPrivateKey);

    // Renumbering would leave anybody holding version 1 reading version 2's events.
    const oldKey = (await mine.workspaceKey(1))!;
    await expect(verifyAndDecryptWorkspaceEvent(withV2, oldKey, house.gonzalo.keys.signingPublicKey)).rejects.toThrow();
  });

  it("leaves what they wrote before still readable", async () => {
    const house = await sharedHouse();

    const result = await revokeMembership(request(house));

    // Removing somebody does not erase the months they were part of, and the old key
    // version has to survive for the book to still open.
    expect(readableKeyVersions(result.sealed, WORKSPACE, house.gonzalo.device.id)).toEqual([1, 2]);
    expect(await resolver(house.gonzalo, result.directory, result.sealed).workspaceKey(1)).not.toBeNull();
  });

  it("marks the membership as ended without deleting it", async () => {
    const house = await sharedHouse();

    const result = await revokeMembership(request(house));

    const membership = result.directory.workspaces[0]!.memberships.find((entry) => entry.personId === house.renzo.person.id);
    expect(membership?.revokedAt).toBe(LATER);
    expect(result.directory.people).toHaveLength(2);
  });

  it("stops calling a one-owner shared house active", async () => {
    const house = await sharedHouse();

    const result = await revokeMembership(request(house));

    // ADR-0005 G3: a shared workspace needs two co-owners to be active. Keeping the
    // label would be claiming a state the policy itself refuses.
    expect(result.directory.workspaces[0]!.lifecycle).toBe("closing");
  });
});

describe("who may do it", () => {
  it("refuses somebody who is not an owner", async () => {
    const house = await sharedHouse();
    const outsider = await mintPersonIdentity("Alguien", "Su equipo", T0);

    const result = await revokeMembership(request(house, { byPersonId: outsider.person.id }));

    expect(result.errors[0]).toMatch(/propietario/);
    expect(result.directory).toBe(house.directory);
  });

  it("refuses to remove somebody who already left", async () => {
    const house = await sharedHouse();
    const once = await revokeMembership(request(house));

    const twice = await revokeMembership(request(house, { directory: once.directory, sealed: once.sealed }));

    expect(twice.errors[0]).toMatch(/ya no pertenece/);
  });

  it("does not let you leave your own house through this door", async () => {
    const house = await sharedHouse();

    const result = await revokeMembership(request(house, { personId: house.gonzalo.person.id }));

    // Leaving is a different act with different consequences; sharing a door would
    // hide that.
    expect(result.errors[0]).toMatch(/salir de la casa/);
  });

  it("refuses an owner who cannot read the house, so nobody can lock everyone out", async () => {
    const house = await sharedHouse();
    // An owner whose device has no sealed copy: rotating from here would mint a key
    // for a house they cannot read, leaving it unreadable for everyone.
    const noKey = house.sealed.filter((entry) => entry.recipientDeviceId !== house.gonzalo.device.id);

    const result = await revokeMembership(request(house, { sealed: noKey }));

    expect(result.errors[0]).toMatch(/no tiene la clave/);
    expect(result.directory).toBe(house.directory);
  });
});

describe("nothing half-written", () => {
  it("leaves the directory untouched when the rotation fails", async () => {
    const house = await sharedHouse();
    const brokenDevice = { ...house.gonzalo.device, encryptionPublicKey: "personal-sync-v1" };

    const result = await revokeMembership(request(house, {
      directory: { ...house.directory, devices: [brokenDevice, house.renzo.device] }
    }));

    // A directory recording a revocation whose rotation failed is worse than one
    // recording neither: from then on it looks protected.
    expect(result.errors).toHaveLength(1);
    expect(result.directory.workspaces[0]!.keyVersion).toBe(1);
    expect(result.directory.workspaces[0]!.memberships.every((entry) => entry.revokedAt == null)).toBe(true);
  });
});

describe("what the person is told", () => {
  it("says plainly that already-downloaded data does not come back", async () => {
    const house = await sharedHouse();

    const result = await revokeMembership(request(house));

    expect(result.notice).toMatch(/ya se descargó/);
    expect(result.notice).toMatch(/no está en manos de esta app/);
  });

  it("discloses the limit before anybody confirms", () => {
    const lines = revocationDisclosure("Renzo", "La casa");

    expect(lines.some((line) => /ninguna app puede retirarlo/i.test(line))).toBe(true);
    // The tone Gonzalo asked for: contribution, not accusation. Nothing here should
    // read as if somebody did something wrong.
    expect(lines.join(" ")).not.toMatch(/deuda|debe|culpa|expuls/i);
    expect(lines.some((line) => /sigue en el libro de la casa/.test(line))).toBe(true);
  });
});
