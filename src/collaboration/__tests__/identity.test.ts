// V2 of the v4 work: identity per person, minted where the person is.
// The property under test is not "we do not send the private key" but "the private key
// cannot be sent" — a promise you can break, versus a shape that cannot carry it.
import { describe, expect, it } from "vitest";
import { joinOfferOf, mintPersonIdentity, offerIsCoherent, withIdentity } from "../identity";

const NOW = 1_800_000_000_000;

describe("minting a person", () => {
  it("gives the person and their device the same public signing key, and different ids", async () => {
    const minted = await mintPersonIdentity("Renzo", "Su laptop", NOW);

    expect(minted.device.personId).toBe(minted.person.id);
    expect(minted.device.signingPublicKey).toBe(minted.person.signingPublicKey);
    expect(minted.device.id).not.toBe(minted.person.id);
    expect(minted.person.displayName).toBe("Renzo");
  });

  it("keeps the private halves non-extractable, so nothing can serialise them", async () => {
    const minted = await mintPersonIdentity("Renzo", "Su laptop", NOW);

    expect(minted.keys.signingPrivateKey.extractable).toBe(false);
    expect(minted.keys.agreementPrivateKey.extractable).toBe(false);
    await expect(crypto.subtle.exportKey("jwk", minted.keys.signingPrivateKey)).rejects.toThrow();
  });

  it("publishes only public material: the stored key is a public JWK", async () => {
    const minted = await mintPersonIdentity("Renzo", "Su laptop", NOW);
    const jwk = JSON.parse(minted.person.signingPublicKey) as JsonWebKey;

    expect(jwk.kty).toBe("EC");
    expect(jwk.x).toBeTruthy();
    // `d` is the private scalar. Its absence is the whole promise.
    expect(jwk.d).toBeUndefined();
  });

  it("carries nothing private in what travels to the other person", async () => {
    const minted = await mintPersonIdentity("Renzo", "Su laptop", NOW);

    const wire = JSON.stringify(joinOfferOf(minted));

    expect(wire).toContain(minted.person.id);
    expect(wire).not.toContain('"d"');
    expect(Object.keys(joinOfferOf(minted))).toEqual(["person", "device"]);
  });

  it("mints a distinct identity every time, so two people are never one", async () => {
    const [a, b] = await Promise.all([mintPersonIdentity("Gonzalo", "Mac", NOW), mintPersonIdentity("Renzo", "Laptop", NOW)]);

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
    const [a, b] = await Promise.all([mintPersonIdentity("Gonzalo", "Mac", NOW), mintPersonIdentity("Renzo", "Laptop", NOW)]);

    const directory = withIdentity(withIdentity(null, joinOfferOf(a)), joinOfferOf(b));

    expect(directory.people.map((p) => p.displayName).sort()).toEqual(["Gonzalo", "Renzo"]);
    expect(directory.devices).toHaveLength(2);
  });

  it("refuses an offer whose device belongs to somebody else", async () => {
    const [a, b] = await Promise.all([mintPersonIdentity("Gonzalo", "Mac", NOW), mintPersonIdentity("Renzo", "Laptop", NOW)]);

    expect(offerIsCoherent(joinOfferOf(a))).toBe(true);
    // Renzo's device, attached to Gonzalo's name: the one lie the directory cannot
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
