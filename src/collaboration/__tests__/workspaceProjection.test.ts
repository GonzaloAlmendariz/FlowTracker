// V4b: the projection wired to a document and to the replica.
//
// The question this slice had to answer was not a coding one: nothing linked a workspace
// to a book. The link went on the DIRECTORY, v4's own state, because putting it on
// `Profile` would have made the v4 directory depend on the v3 registry — the dependency
// the clean start exists to remove.
import { describe, expect, it } from "vitest";
import { bindWorkspaceDocument, createWorkspaceProjector, OccupiedBookError, UnboundWorkspaceError, type DocumentPort } from "../workspaceProjection";
import { createHouseholdWorkspace } from "../identity";
import { RepositoryReplicaPersistence, WorkspaceReplicaStore, QUARANTINE_LIMIT } from "../replicaStore";
import { MemoryAdapter, Repository } from "../../data/repository";
import type { CollaborationDirectory, VerifiedWorkspaceEvent } from "../model";
import type { ProfileDocument } from "../../data/model";
import { expense, T0 } from "../../data/__tests__/helpers";
import type { RemoteCommit } from "../syncEngine";

const ME = "person-me";
const WORKSPACE = "workspace-casa";
const DEVICE = "device-mio";
const NOW = T0 + 100_000;
const TODAY = "2026-09-18";

const directoryWith = (over: Partial<CollaborationDirectory["workspaces"][number]> = {}): CollaborationDirectory => ({
  people: [],
  devices: [],
  workspaces: [{ ...createHouseholdWorkspace("La casa", "PEN", ME, T0, WORKSPACE), ...over }]
});

const memoryDocuments = (): DocumentPort & { all: Map<string, ProfileDocument>; saves: number } => {
  const all = new Map<string, ProfileDocument>();
  const port = {
    all,
    saves: 0,
    load: (profileId: string) => all.get(profileId) ?? null,
    save: (document: ProfileDocument) => {
      port.saves += 1;
      all.set(document.profileId, document);
    }
  };
  return port;
};

let sequence = 0;
const createMovement = (id: string, amountMinor: number): VerifiedWorkspaceEvent => ({
  eventId: `event-${sequence++}`,
  workspaceId: WORKSPACE,
  deviceId: DEVICE,
  stamp: { wallTime: NOW, counter: sequence, deviceId: DEVICE },
  deviceSequence: sequence,
  keyVersion: 1,
  type: "entity.create",
  actorPersonId: ME,
  payload: {
    entity: "movements",
    record: { ...expense({ amountMinor, date: "2026-09-05", accountId: "a1" }), id, updatedAt: T0 + 1 }
  },
  signatureVerified: true
});

const commit = (accepted: VerifiedWorkspaceEvent[], over: Partial<RemoteCommit> = {}): RemoteCommit => ({
  workspaceId: WORKSPACE,
  expectedCursor: 0,
  cursor: 3,
  checkpoint: { acceptedEventIds: [], deviceHeads: {} },
  accepted,
  quarantined: [],
  retry: [],
  ...over
});

describe("binding a workspace to its book", () => {
  it("creates a household book and records the link on the directory", () => {
    const documents = memoryDocuments();

    const result = bindWorkspaceDocument(directoryWith(), WORKSPACE, documents, NOW, TODAY, "profile-casa");

    expect(result.directory.workspaces[0]?.documentProfileId).toBe("profile-casa");
    expect(result.document.profileId).toBe("profile-casa");
    // A house has no salary and no cards of its own: the seed says so from the start.
    expect(result.document.incomeSources).toEqual([]);
    expect(result.document.accounts).toEqual([]);
    expect(result.document.categories.length).toBeGreaterThan(0);
  });

  it("never adopts an existing book — it only ever creates one", () => {
    const documents = memoryDocuments();
    const theirOldBook: ProfileDocument = { ...bindWorkspaceDocument(directoryWith(), WORKSPACE, documents, NOW, TODAY, "perfil-viejo").document };
    documents.all.set("perfil-viejo", { ...theirOldBook, movements: [{ ...expense({ amountMinor: 999 }), id: "viejo" }] as never });

    // Binding a DIFFERENT workspace onto a book that already exists is the quiet way to
    // read data the product owner declared disposable — and seeding over it would
    // destroy that book outright. Both are refused.
    expect(() => bindWorkspaceDocument(directoryWith({ id: "otra-casa" }), "otra-casa", documents, NOW, TODAY, "perfil-viejo"))
      .toThrow(OccupiedBookError);
    expect(documents.all.get("perfil-viejo")?.movements).toHaveLength(1);
  });

  it("creates a fresh book when the id is free", () => {
    const documents = memoryDocuments();

    const fresh = bindWorkspaceDocument(directoryWith({ id: "otra-casa" }), "otra-casa", documents, NOW, TODAY, "perfil-libre");

    expect(fresh.document.movements).toEqual([]);
    expect(fresh.directory.workspaces[0]?.documentProfileId).toBe("perfil-libre");
  });

  it("binding twice keeps the book it already had", () => {
    const documents = memoryDocuments();
    const first = bindWorkspaceDocument(directoryWith(), WORKSPACE, documents, NOW, TODAY, "profile-casa");
    documents.save({ ...first.document, movements: [{ ...expense({ amountMinor: 4_200 }), id: "mov-1" }] as never });

    const second = bindWorkspaceDocument(first.directory, WORKSPACE, documents, NOW + 1, TODAY, "profile-casa");

    // Starting over here would erase everything the first bind had already projected.
    expect(second.document.movements).toHaveLength(1);
  });

  it("refuses to bind a workspace the directory does not have", () => {
    expect(() => bindWorkspaceDocument(directoryWith(), "casa-fantasma", memoryDocuments(), NOW, TODAY))
      .toThrow(/no existe/);
  });
});

describe("the projector the replica calls", () => {
  const bound = () => {
    const documents = memoryDocuments();
    const { directory } = bindWorkspaceDocument(directoryWith(), WORKSPACE, documents, NOW, TODAY, "profile-casa");
    return { documents, directory };
  };

  it("writes the other person's movement into the house's book", () => {
    const { documents, directory } = bound();
    const project = createWorkspaceProjector(() => directory, documents, () => NOW);

    project(commit([createMovement("mov-mercado", 12_000)]));

    expect(documents.all.get("profile-casa")?.movements.map((movement) => movement.id)).toEqual(["mov-mercado"]);
  });

  it("does not rewrite the book when the page changed nothing", () => {
    const { documents, directory } = bound();
    const project = createWorkspaceProjector(() => directory, documents, () => NOW);
    project(commit([createMovement("mov-mercado", 12_000)]));
    const savesAfterFirst = documents.saves;

    project(commit([createMovement("mov-mercado", 12_000)], { expectedCursor: 3, cursor: 6 }));

    expect(documents.saves).toBe(savesAfterFirst);
  });

  it("refuses events for a house with no book here, instead of inventing one", () => {
    const documents = memoryDocuments();
    const project = createWorkspaceProjector(() => directoryWith(), documents, () => NOW);

    expect(() => project(commit([createMovement("mov-mercado", 12_000)]))).toThrow(UnboundWorkspaceError);
    expect(documents.all.size).toBe(0);
  });
});

describe("the projection and the replica together", () => {
  const wired = () => {
    const documents = memoryDocuments();
    const { directory } = bindWorkspaceDocument(directoryWith(), WORKSPACE, documents, NOW, TODAY, "profile-casa");
    const replicas = new WorkspaceReplicaStore(new Repository(new MemoryAdapter()));
    replicas.ensure(WORKSPACE, DEVICE);
    const persistence = new RepositoryReplicaPersistence(replicas, createWorkspaceProjector(() => directory, documents, () => NOW));
    return { documents, replicas, persistence };
  };

  it("advances the cursor and writes the movement in one commit", async () => {
    const { documents, replicas, persistence } = wired();

    await persistence.commitRemote(commit([createMovement("mov-mercado", 12_000)]));

    expect(replicas.read(WORKSPACE)?.cursor).toBe(3);
    expect(documents.all.get("profile-casa")?.movements).toHaveLength(1);
  });

  it("keeps the cursor and the book unchanged when the house has no book", async () => {
    const documents = memoryDocuments();
    const replicas = new WorkspaceReplicaStore(new Repository(new MemoryAdapter()));
    replicas.ensure(WORKSPACE, DEVICE);
    const persistence = new RepositoryReplicaPersistence(replicas, createWorkspaceProjector(() => directoryWith(), documents, () => NOW));

    await expect(persistence.commitRemote(commit([createMovement("mov-mercado", 12_000)]))).rejects.toThrow(UnboundWorkspaceError);

    expect(replicas.read(WORKSPACE)?.cursor).toBe(0);
    expect(documents.all.size).toBe(0);
  });

  it("files a concurrent edit in the replica, next to the quarantine", async () => {
    const { documents, replicas, persistence } = wired();
    await persistence.commitRemote(commit([createMovement("mov-mercado", 12_000)]));
    const amend: VerifiedWorkspaceEvent = {
      ...createMovement("mov-mercado", 19_000),
      type: "entity.amend",
      payload: {
        entity: "movements",
        basedOnUpdatedAt: T0 + 999,
        record: { ...expense({ amountMinor: 19_000, date: "2026-09-05", accountId: "a1" }), id: "mov-mercado", updatedAt: T0 + 50 }
      }
    };

    await persistence.commitRemote(commit([amend], { expectedCursor: 3, cursor: 6 }));

    const record = replicas.read(WORKSPACE);
    expect(record?.conflicts.map((conflict) => conflict.reason)).toEqual(["edicion-concurrente"]);
    expect(record?.conflictsDropped).toBe(0);
    expect(documents.all.get("profile-casa")?.movements[0]?.updatedAt).toBe(T0 + 50);
  });

  it("keeps the newest conflicts and counts the ones it let go", async () => {
    const { replicas, persistence } = wired();
    const many = Array.from({ length: QUARANTINE_LIMIT + 2 }, (_, index) => {
      const event = createMovement(`mov-${index}`, 1_000 + index);
      return { ...event, type: "entity.amend" as const, payload: { ...(event.payload as object), basedOnUpdatedAt: T0 + 999 } };
    });

    // Every one is an amendment for a movement that does not exist: a whole page of
    // refusals, which is what a relay hiccup looks like from here.
    await persistence.commitRemote(commit(many));

    const record = replicas.read(WORKSPACE);
    expect(record?.conflicts).toHaveLength(QUARANTINE_LIMIT);
    expect(record?.conflictsDropped).toBe(2);
    expect(record?.conflicts.at(-1)?.recordId).toBe(`mov-${QUARANTINE_LIMIT + 1}`);
  });
});
