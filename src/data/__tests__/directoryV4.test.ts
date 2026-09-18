// V1 of the v4 work (docs/scope-lock-v4-workspaces-2026-09-18.md): the collaboration
// directory as state of its own. It is stored apart from the v3 registry and never
// derived from it — the product owner chose to start clean, so there is no migration and
// the v3 keys are left untouched and unread.
import { describe, expect, it } from "vitest";
import { MemoryAdapter, Repository } from "../repository";
import { DIRECTORY_KEY_V4, REGISTRY_KEY } from "../model";
import type { CollaborationDirectory } from "../../collaboration/model";

const directory = (): CollaborationDirectory => ({
  people: [{ id: "person-1", displayName: "Gonzalo", signingPublicKey: "spki-1", createdAt: 1 }],
  devices: [{ id: "dev-1", personId: "person-1", label: "MacBook", signingPublicKey: "spki-1", encryptionPublicKey: "epk-1", authorizedAt: 1 }],
  workspaces: [{ id: "ws-1", name: "Casa", kind: "shared", lifecycle: "active", currency: "PEN", memberships: [{ personId: "person-1", role: "owner", addedAt: 1, addedByPersonId: "person-1" }], keyVersion: 1, createdAt: 1, updatedAt: 1 }]
});

describe("v4 directory persistence", () => {
  it("saves and reads it back whole", () => {
    const repo = new Repository(new MemoryAdapter());

    expect(repo.saveDirectory(directory()).ok).toBe(true);
    const read = repo.loadDirectory();

    expect(read?.people.map((p) => p.displayName)).toEqual(["Gonzalo"]);
    expect(read?.workspaces[0].memberships[0].role).toBe("owner");
  });

  it("reports nothing when there is none, so the caller can create one", () => {
    expect(new Repository(new MemoryAdapter()).loadDirectory()).toBeNull();
  });

  it("refuses a shape it cannot trust instead of running on it", () => {
    const adapter = new MemoryAdapter();
    adapter.write(DIRECTORY_KEY_V4, JSON.stringify({ people: "no soy una lista" }));

    expect(new Repository(adapter).loadDirectory()).toBeNull();
  });

  it("survives a corrupted file without throwing", () => {
    const adapter = new MemoryAdapter();
    adapter.write(DIRECTORY_KEY_V4, "{ esto no es json");

    expect(new Repository(adapter).loadDirectory()).toBeNull();
  });

  it("does not touch the v3 keys, which is the whole promise of starting clean", () => {
    const adapter = new MemoryAdapter();
    adapter.write(REGISTRY_KEY, JSON.stringify({ schemaVersion: 3, activeProfileId: "p-1", profiles: [] }));
    const repo = new Repository(adapter);

    repo.saveDirectory(directory());

    expect(adapter.read(REGISTRY_KEY)).toContain('"p-1"');
    expect(DIRECTORY_KEY_V4).not.toContain("v3");
  });
});
