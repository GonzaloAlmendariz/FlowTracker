// V6: the clean start. What v4 creates on a first run, and what it refuses to create.
import { describe, expect, it } from "vitest";
import { ensureOwnIdentity } from "../boot";
import type { StoredIdentityKeys } from "../identityStore";
import type { DeviceKeyMaterial } from "../crypto";
import { MemoryAdapter, Repository, type WriteResult } from "../../data/repository";
import { T0 } from "../../data/__tests__/helpers";

const memoryKeys = () => {
  let stored: StoredIdentityKeys | undefined;
  return {
    get current() { return stored; },
    saves: 0,
    load: async () => stored,
    // `add` semantics, like the real store: the first claim wins and later ones get the
    // winner back instead of replacing it.
    claim: async function (personId: string, deviceId: string, keys: DeviceKeyMaterial) {
      if (stored) return stored;
      this.saves += 1;
      stored = { id: "self" as const, personId, deviceId, signingPrivateKey: keys.signingPrivateKey, agreementPrivateKey: keys.agreementPrivateKey };
      return stored;
    }
  };
};

const boot = (repository: Repository, keyStore: ReturnType<typeof memoryKeys>, now = T0) =>
  ensureOwnIdentity({ repository, displayName: "Gonzalo", deviceLabel: "Su laptop", now, keyStore });

describe("the first time the app opens", () => {
  it("mints this person and this device, and nothing else", async () => {
    const repository = new Repository(new MemoryAdapter());
    const keyStore = memoryKeys();

    const result = await boot(repository, keyStore);

    expect(result.minted).toBe(true);
    expect(result.identity?.person.displayName).toBe("Gonzalo");
    expect(result.directory.people).toHaveLength(1);
    expect(result.directory.devices).toHaveLength(1);
    // A house is two people agreeing to share one. Creating it because the app started
    // would be the app deciding something that is theirs to decide.
    expect(result.directory.workspaces).toEqual([]);
  });

  it("writes the directory where it belongs, and reads back the same identity", async () => {
    const adapter = new MemoryAdapter();
    const repository = new Repository(adapter);
    const keyStore = memoryKeys();

    const first = await boot(repository, keyStore);
    const again = await boot(new Repository(adapter), keyStore);

    expect(again.minted).toBe(false);
    expect(again.identity?.person.id).toBe(first.identity?.person.id);
    expect(keyStore.saves).toBe(1);
  });

  it("keeps the private halves non-extractable all the way through boot", async () => {
    const repository = new Repository(new MemoryAdapter());
    const keyStore = memoryKeys();

    const result = await boot(repository, keyStore);

    expect(result.identity?.keys.signingPrivateKey.extractable).toBe(false);
    await expect(crypto.subtle.exportKey("jwk", result.identity!.keys.signingPrivateKey)).rejects.toThrow();
    // And nothing private reached the directory on disk.
    expect(JSON.stringify(repository.loadDirectory())).not.toContain('"d"');
  });

  it("never reads anything from v3", async () => {
    const adapter = new MemoryAdapter();
    adapter.write("flowtracker.v3.registry", JSON.stringify({ activeProfileId: "p1", profiles: [{ id: "p1", name: "Yo" }] }));
    const reads: string[] = [];
    const watched = new Proxy(adapter, {
      get: (target, prop) => prop === "read"
        ? (key: string) => { reads.push(key); return target.read(key); }
        : Reflect.get(target, prop)
    });

    await boot(new Repository(watched), memoryKeys());

    expect(reads.filter((key) => key.includes("v3"))).toEqual([]);
  });
});

describe("never a second you", () => {
  it("reuses the stored keys instead of minting again", async () => {
    const adapter = new MemoryAdapter();
    const keyStore = memoryKeys();
    const first = await boot(new Repository(adapter), keyStore);

    const second = await boot(new Repository(adapter), keyStore);
    const third = await boot(new Repository(adapter), keyStore);

    // Two identities means half your events are signed by a stranger with your name.
    expect(keyStore.saves).toBe(1);
    expect(second.identity?.device.id).toBe(first.identity?.device.id);
    expect(third.identity?.device.id).toBe(first.identity?.device.id);
  });

  it("two tabs starting at once still end up with one identity", async () => {
    const adapter = new MemoryAdapter();
    const keyStore = memoryKeys();

    await Promise.all([boot(new Repository(adapter), keyStore), boot(new Repository(adapter), keyStore)]);
    const settled = await boot(new Repository(adapter), keyStore);

    const onDisk = new Repository(adapter).loadDirectory();
    expect(onDisk?.people).toHaveLength(1);
    expect(onDisk?.devices).toHaveLength(1);
    expect(keyStore.saves).toBe(1);
    expect(settled.minted).toBe(false);
    // The assertion that actually distinguishes. Counting entries does not: the loser
    // overwriting the winner also leaves exactly one. What matters is that the identity
    // in the directory is the one whose private keys were stored — otherwise the device
    // signs as somebody the directory has never heard of.
    expect(onDisk?.devices[0]?.id).toBe(keyStore.current?.deviceId);
    expect(onDisk?.people[0]?.id).toBe(keyStore.current?.personId);
    expect(settled.identity?.device.id).toBe(keyStore.current?.deviceId);
  });

  it("refuses to mint when the keys exist but the directory lost them", async () => {
    const adapter = new MemoryAdapter();
    const keyStore = memoryKeys();
    await boot(new Repository(adapter), keyStore);
    adapter.remove("flowtracker.v4.directory");

    const result = await boot(new Repository(adapter), keyStore);

    // Repaired from the keys or not at all: they are what signs.
    expect(result.minted).toBe(false);
    expect(keyStore.saves).toBe(1);
    expect(result.problem).toMatch(/la que firma es la que existe/);
  });
});

describe("when the device cannot be prepared", () => {
  it("does not mint a replacement when the key store cannot be read", async () => {
    const keyStore = { ...memoryKeys(), load: async () => { throw new Error("IndexedDB bloqueado"); } };

    const result = await ensureOwnIdentity({
      repository: new Repository(new MemoryAdapter()),
      displayName: "Gonzalo",
      deviceLabel: "Su laptop",
      now: T0,
      keyStore
    });

    // The keys may exist and simply be unreachable in a private window. A fresh
    // identity would replace one that is still out there signing.
    expect(result.minted).toBe(false);
    expect(result.identity).toBeNull();
    expect(result.problem).toMatch(/IndexedDB bloqueado/);
  });

  it("does not write a directory entry whose keys could not be stored", async () => {
    const adapter = new MemoryAdapter();
    const keyStore = { ...memoryKeys(), claim: async () => { throw new Error("sin espacio"); } };

    const result = await ensureOwnIdentity({
      repository: new Repository(adapter),
      displayName: "Gonzalo",
      deviceLabel: "Su laptop",
      now: T0,
      keyStore
    });

    // An identity in the file that cannot sign anything is worse than none: it looks
    // present and is useless.
    expect(result.identity).toBeNull();
    expect(adapter.read("flowtracker.v4.directory")).toBeNull();
  });

  it("says the disk refused rather than pretending it worked", async () => {
    class Full extends MemoryAdapter {
      override write(key: string, value: string): WriteResult {
        if (key.includes("v4.directory")) return { ok: false, quota: true };
        return super.write(key, value);
      }
    }

    const result = await ensureOwnIdentity({
      repository: new Repository(new Full()),
      displayName: "Gonzalo",
      deviceLabel: "Su laptop",
      now: T0,
      keyStore: memoryKeys()
    });

    expect(result.identity).toBeNull();
    expect(result.problem).toMatch(/espacio/);
  });

  it("reports the problem instead of throwing, because the ledger still works", async () => {
    const keyStore = { ...memoryKeys(), load: async () => { throw new Error("bloqueado"); } };

    await expect(ensureOwnIdentity({
      repository: new Repository(new MemoryAdapter()),
      displayName: "Gonzalo",
      deviceLabel: "Su laptop",
      now: T0,
      keyStore
    })).resolves.toMatchObject({ problem: expect.stringContaining("La app funciona igual") });
  });
});
