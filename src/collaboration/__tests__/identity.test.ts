// V2 of the v4 work: identity per person, minted where the person is.
// The property under test is not "we do not send the private key" but "the private key
// cannot be sent" — a promise you can break, versus a shape that cannot carry it.
import { describe, expect, it } from "vitest";
import { acceptJoin, createHouseholdWorkspace, joinOfferOf, mintPersonIdentity, offerIsCoherent, withIdentity } from "../identity";

const NOW = 1_800_000_000_000;

describe("minting a person", () => {
  it("gives the person and their device the same public signing key, and different ids", async () => {
    const minted = await mintPersonIdentity("Rocco", "Su laptop", NOW);

    expect(minted.device.personId).toBe(minted.person.id);
    expect(minted.device.signingPublicKey).toBe(minted.person.signingPublicKey);
    expect(minted.device.id).not.toBe(minted.person.id);
    expect(minted.person.displayName).toBe("Rocco");
  });

  it("keeps the private halves non-extractable, so nothing can serialise them", async () => {
    const minted = await mintPersonIdentity("Rocco", "Su laptop", NOW);

    expect(minted.keys.signingPrivateKey.extractable).toBe(false);
    expect(minted.keys.agreementPrivateKey.extractable).toBe(false);
    await expect(crypto.subtle.exportKey("jwk", minted.keys.signingPrivateKey)).rejects.toThrow();
  });

  it("publishes only public material: the stored key is a public JWK", async () => {
    const minted = await mintPersonIdentity("Rocco", "Su laptop", NOW);
    const jwk = JSON.parse(minted.person.signingPublicKey) as JsonWebKey;

    expect(jwk.kty).toBe("EC");
    expect(jwk.x).toBeTruthy();
    // `d` is the private scalar. Its absence is the whole promise.
    expect(jwk.d).toBeUndefined();
  });

  it("carries nothing private in what travels to the other person", async () => {
    const minted = await mintPersonIdentity("Rocco", "Su laptop", NOW);

    const wire = JSON.stringify(joinOfferOf(minted));

    expect(wire).toContain(minted.person.id);
    expect(wire).not.toContain('"d"');
    expect(Object.keys(joinOfferOf(minted))).toEqual(["person", "device"]);
  });

  it("mints a distinct identity every time, so two people are never one", async () => {
    const [a, b] = await Promise.all([mintPersonIdentity("Gonzalo", "Mac", NOW), mintPersonIdentity("Rocco", "Laptop", NOW)]);

    expect(a.person.id).not.toBe(b.person.id);
    expect(a.person.signingPublicKey).not.toBe(b.person.signingPublicKey);
  });

  it("falls back to readable names instead of writing an empty label", async () => {
    const minted = await mintPersonIdentity("   ", "  ", NOW);

    expect(minted.person.displayName).toBe("Alguien");
    expect(minted.device.label).toBe("Este equipo");
  });
});

describe("putting an identity into the directory", () => {
  it("adds the person and the device to an empty directory", async () => {
    const minted = await mintPersonIdentity("Gonzalo", "Mac", NOW);

    const directory = withIdentity(null, joinOfferOf(minted));

    expect(directory.people).toHaveLength(1);
    expect(directory.devices[0].personId).toBe(directory.people[0].id);
    expect(directory.workspaces).toEqual([]);
  });

  it("joining twice from the same device does not create a second you", async () => {
    const minted = await mintPersonIdentity("Gonzalo", "Mac", NOW);
    const offer = joinOfferOf(minted);

    const directory = withIdentity(withIdentity(null, offer), offer);

    expect(directory.people).toHaveLength(1);
    expect(directory.devices).toHaveLength(1);
  });

  it("keeps two people apart", async () => {
    const [a, b] = await Promise.all([mintPersonIdentity("Gonzalo", "Mac", NOW), mintPersonIdentity("Rocco", "Laptop", NOW)]);

    const directory = withIdentity(withIdentity(null, joinOfferOf(a)), joinOfferOf(b));

    expect(directory.people.map((p) => p.displayName).sort()).toEqual(["Gonzalo", "Rocco"]);
    expect(directory.devices).toHaveLength(2);
  });

  it("refuses an offer whose device belongs to somebody else", async () => {
    const [a, b] = await Promise.all([mintPersonIdentity("Gonzalo", "Mac", NOW), mintPersonIdentity("Rocco", "Laptop", NOW)]);

    expect(offerIsCoherent(joinOfferOf(a))).toBe(true);
    // Rocco's device, attached to Gonzalo's name: the one lie the directory cannot
    // otherwise catch, because both halves are individually well formed.
    expect(offerIsCoherent({ person: a.person, device: b.device })).toBe(false);
  });

  it("refuses a device that carries the right key under the wrong owner", async () => {
    const a = await mintPersonIdentity("Gonzalo", "Mac", NOW);

    // Same signing key as Gonzalo's, so the key check alone would wave it through: only
    // the ownership check catches it. Without this case the check could be deleted and
    // every test would still pass.
    const impostor = { person: a.person, device: { ...a.device, personId: "otra-persona" } };

    expect(offerIsCoherent(impostor)).toBe(false);
  });
});

// The join, end to end and without a wire: Rocco mints his own identity, hands over only
// what is public, and Gonzalo accepts it. This is the shape ADR-0005 asked for and the
// reason the product owner chose v4 over the short path.
describe("joining a house", () => {
  const house = async () => {
    const owner = await mintPersonIdentity("Gonzalo", "Mac", NOW);
    const workspace = createHouseholdWorkspace("Casa", "PEN", owner.person.id, NOW, "ws-casa");
    const directory = { ...withIdentity(null, joinOfferOf(owner)), workspaces: [workspace] };
    return { owner, directory };
  };

  it("starts waiting for the other person, not pretending to be shared already", async () => {
    const { directory } = await house();

    expect(directory.workspaces[0].lifecycle).toBe("provisioning");
    expect(directory.workspaces[0].memberships).toHaveLength(1);
  });

  it("becomes a real shared house when the second co-owner is in", async () => {
    const { owner, directory } = await house();
    const joiner = await mintPersonIdentity("Rocco", "Laptop", NOW);

    const result = acceptJoin(directory, "ws-casa", joinOfferOf(joiner), owner.person.id, NOW + 1);

    expect(result.errors).toEqual([]);
    expect(result.directory.workspaces[0].lifecycle).toBe("active");
    expect(result.directory.people).toHaveLength(2);
    expect(result.directory.workspaces[0].memberships.map((m) => m.role)).toEqual(["owner", "owner"]);
  });

  it("refuses somebody who is not an owner trying to let people in", async () => {
    const { owner, directory } = await house();
    const joiner = await mintPersonIdentity("Rocco", "Laptop", NOW);
    const stranger = await mintPersonIdentity("Ajeno", "Otro", NOW);

    const result = acceptJoin(directory, "ws-casa", joinOfferOf(joiner), stranger.person.id, NOW + 1);

    expect(result.errors[0]).toMatch(/propietario/);
    expect(result.directory).toBe(directory);
    expect(owner.person.id).not.toBe(stranger.person.id);
  });

  it("refuses an incoherent offer and writes nothing", async () => {
    const { owner, directory } = await house();
    const a = await mintPersonIdentity("Rocco", "Laptop", NOW);
    const b = await mintPersonIdentity("Otro", "Otro", NOW);

    const result = acceptJoin(directory, "ws-casa", { person: a.person, device: b.device }, owner.person.id, NOW + 1);

    expect(result.errors[0]).toMatch(/no pertenece/);
    expect(result.directory.people).toHaveLength(1);
  });

  it("refuses to add the same person twice", async () => {
    const { owner, directory } = await house();
    const joiner = await mintPersonIdentity("Rocco", "Laptop", NOW);
    const once = acceptJoin(directory, "ws-casa", joinOfferOf(joiner), owner.person.id, NOW + 1);

    const twice = acceptJoin(once.directory, "ws-casa", joinOfferOf(joiner), owner.person.id, NOW + 2);

    expect(twice.errors[0]).toMatch(/ya pertenece/);
    expect(twice.directory.workspaces[0].memberships).toHaveLength(2);
  });

  it("never carries a private key into the directory", async () => {
    const { owner, directory } = await house();
    const joiner = await mintPersonIdentity("Rocco", "Laptop", NOW);

    const result = acceptJoin(directory, "ws-casa", joinOfferOf(joiner), owner.person.id, NOW + 1);

    expect(JSON.stringify(result.directory)).not.toContain('"d"');
  });
});

describe("a house is shared when it has two owners, not when somebody joins", () => {
  it("stays waiting if the person joins as an editor", async () => {
    const owner = await mintPersonIdentity("Gonzalo", "Mac", NOW);
    const workspace = createHouseholdWorkspace("Casa", "PEN", owner.person.id, NOW, "ws-casa");
    const directory = { ...withIdentity(null, joinOfferOf(owner)), workspaces: [workspace] };
    const helper = await mintPersonIdentity("Alguien", "Equipo", NOW);

    const result = acceptJoin(directory, "ws-casa", joinOfferOf(helper), owner.person.id, NOW + 1, "editor");

    // One owner and one editor: somebody is in, but it is not yet a shared house, and
    // saying otherwise would break the policy the moment anything validated it.
    expect(result.errors).toEqual([]);
    expect(result.directory.workspaces[0].lifecycle).toBe("provisioning");
    expect(result.directory.workspaces[0].memberships.map((m) => m.role)).toEqual(["owner", "editor"]);
  });
});
