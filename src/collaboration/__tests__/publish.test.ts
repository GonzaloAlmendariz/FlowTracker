// V4e: saving a house's book publishes it, at one point that cannot be forgotten.
import { describe, expect, it } from "vitest";
import { PublishingRepository } from "../publish";
import { WorkspaceEventEmitter, type EmitterIdentity } from "../emit";
import { WorkspaceReplicaStore } from "../replicaStore";
import { MemoryAdapter, Repository, type WriteResult } from "../../data/repository";
import { createHouseholdWorkspace, mintPersonIdentity } from "../identity";
import { generateWorkspaceKeyBytes, importWorkspaceKey, verifyAndDecryptWorkspaceEvent } from "../crypto";
import { bindWorkspaceDocument, type DocumentPort } from "../workspaceProjection";
import type { CollaborationDirectory } from "../model";
import type { EntityEventPayload } from "../projection";
import { account, emptyDoc, expense, T0 } from "../../data/__tests__/helpers";
import type { ProfileDocument } from "../../data/model";

const WORKSPACE = "workspace-casa";
const BOOK = "profile-casa";
const NOW = T0 + 100_000;

const groceries = (over = {}) => ({
  ...expense({ amountMinor: 12_000, date: "2026-09-05", accountId: "a1" }),
  id: "mov-mercado",
  updatedAt: T0 + 1,
  ...over
});

const scene = async (options: { adapter?: MemoryAdapter; withEmitter?: boolean } = {}) => {
  const gonzalo = await mintPersonIdentity("Gonzalo", "Su laptop", T0);
  const adapter = options.adapter ?? new MemoryAdapter();
  const inner = new Repository(adapter);
  const replicas = new WorkspaceReplicaStore(inner);
  replicas.ensure(WORKSPACE, gonzalo.device.id);

  const documents: DocumentPort = { load: (id) => inner.loadProfile(id), save: (doc) => { inner.saveProfile(doc); } };
  let directory: CollaborationDirectory = {
    people: [gonzalo.person],
    devices: [gonzalo.device],
    workspaces: [createHouseholdWorkspace("La casa", "PEN", gonzalo.person.id, T0, WORKSPACE)]
  };
  directory = bindWorkspaceDocument(directory, WORKSPACE, documents, T0, "2026-09-18", BOOK).directory;
  // The book starts with an account so a movement can reference one.
  inner.saveProfile({ ...inner.loadProfile(BOOK)!, accounts: [account("a1", "PEN", 1_000_000)] });

  const errors: unknown[] = [];
  const repo = new PublishingRepository(adapter, {
    replicas,
    directory: () => directory,
    now: () => NOW,
    onPublishError: (error) => errors.push(error)
  });
  const workspaceKey = await importWorkspaceKey(generateWorkspaceKeyBytes());
  const identity: EmitterIdentity = {
    workspaceId: WORKSPACE,
    deviceId: gonzalo.device.id,
    personId: gonzalo.person.id,
    keyVersion: 1,
    workspaceKey,
    signingPrivateKey: gonzalo.keys.signingPrivateKey
  };
  if (options.withEmitter !== false) repo.emitter = new WorkspaceEventEmitter(replicas, identity, () => NOW);
  return { gonzalo, repo, inner, replicas, errors, identity, workspaceKey, documents, directory: () => directory };
};

const book = (inner: Repository, over: Partial<ProfileDocument> = {}): ProfileDocument =>
  ({ ...inner.loadProfile(BOOK)!, ...over });

describe("saving a house's book", () => {
  it("queues one event per change, without anyone remembering to ask", async () => {
    const { repo, inner, replicas, gonzalo, workspaceKey } = await scene();

    repo.saveProfile(book(inner, { movements: [groceries()] }));
    await repo.publish(WORKSPACE);

    const outbox = replicas.read(WORKSPACE)!.outbox;
    expect(outbox).toHaveLength(1);
    const opened = await verifyAndDecryptWorkspaceEvent<EntityEventPayload>(
      outbox[0]!, workspaceKey, gonzalo.keys.signingPublicKey
    );
    expect(opened.type).toBe("entity.create");
    expect(opened.payload.record.id).toBe("mov-mercado");
  });

  it("publishes nothing for a personal profile, even on a later save", async () => {
    const { repo, replicas } = await scene();
    // Saved once so a previous version exists on disk. Without this the change is
    // ignored because there is nothing to diff against, and the test would pass
    // without the check it claims to be about ever running.
    repo.saveProfile(emptyDoc({ profileId: "mi-perfil", accounts: [account("a1", "PEN", 500_000)] }));

    repo.saveProfile(emptyDoc({ profileId: "mi-perfil", accounts: [account("a1", "PEN", 500_000)], movements: [groceries()] }));
    await repo.publish(WORKSPACE);

    expect(replicas.read(WORKSPACE)!.outbox).toEqual([]);
    expect(replicas.read(WORKSPACE)!.pending).toEqual([]);
  });

  it("publishes nothing when the save changed no entity", async () => {
    const { repo, inner, replicas } = await scene();
    repo.saveProfile(book(inner, { movements: [groceries()] }));
    await repo.publish(WORKSPACE);

    repo.saveProfile(book(inner, { meta: { ...inner.loadProfile(BOOK)!.meta, updatedAt: NOW + 5 } }));
    await repo.publish(WORKSPACE);

    expect(replicas.read(WORKSPACE)!.outbox).toHaveLength(1);
  });

  it("publishes an amendment and a reversal as such", async () => {
    const { repo, inner, replicas, gonzalo, workspaceKey } = await scene();
    repo.saveProfile(book(inner, { movements: [groceries()] }));
    repo.saveProfile(book(inner, { movements: [groceries({ amountMinor: 13_500, updatedAt: T0 + 40 })] }));
    repo.saveProfile(book(inner, { movements: [groceries({ amountMinor: 13_500, updatedAt: T0 + 50, deletedAt: T0 + 50 })] }));
    await repo.publish(WORKSPACE);

    const types = await Promise.all(replicas.read(WORKSPACE)!.outbox.map(async (event) =>
      (await verifyAndDecryptWorkspaceEvent<EntityEventPayload>(event, workspaceKey, gonzalo.keys.signingPublicKey)).type));

    expect(types).toEqual(["entity.create", "entity.amend", "entity.reverse"]);
  });
});

describe("what the projection writes does not come back", () => {
  it("a projected save never passes through the publisher", async () => {
    const { inner, replicas, documents } = await scene();

    // This is the port the projection uses, built over the INNER repository.
    documents.save({ ...inner.loadProfile(BOOK)!, movements: [groceries()] });

    // Structural, not a flag: there is no path from here into the publisher, so there
    // is no echo loop to guard against.
    expect(replicas.read(WORKSPACE)!.pending).toEqual([]);
    expect(replicas.read(WORKSPACE)!.outbox).toEqual([]);
  });
});

describe("a save whose publish could not finish", () => {
  it("keeps the change pending when there is no emitter yet", async () => {
    const { repo, inner, replicas } = await scene({ withEmitter: false });

    repo.saveProfile(book(inner, { movements: [groceries()] }));
    await repo.publish(WORKSPACE);

    // Saved before the house finished being set up. Nothing is lost; it waits.
    expect(replicas.read(WORKSPACE)!.pending).toHaveLength(1);
    expect(replicas.read(WORKSPACE)!.outbox).toEqual([]);
  });

  it("publishes what was waiting once the emitter exists", async () => {
    const { repo, inner, replicas, identity } = await scene({ withEmitter: false });
    repo.saveProfile(book(inner, { movements: [groceries()] }));
    await repo.publish(WORKSPACE);

    repo.emitter = new WorkspaceEventEmitter(replicas, identity, () => NOW);
    await repo.publish(WORKSPACE);

    expect(replicas.read(WORKSPACE)!.pending).toEqual([]);
    expect(replicas.read(WORKSPACE)!.outbox).toHaveLength(1);
  });

  it("does not lose a change whose encryption failed", async () => {
    const { repo, inner, replicas, identity } = await scene({ withEmitter: false });
    repo.emitter = new WorkspaceEventEmitter(replicas, { ...identity, workspaceKey: undefined as unknown as CryptoKey }, () => NOW);

    repo.saveProfile(book(inner, { movements: [groceries()] }));
    await repo.publish(WORKSPACE);

    // The whole reason the pending list exists: diffing again later would never notice
    // this change, because by then it IS what is on disk.
    expect(replicas.read(WORKSPACE)!.pending).toHaveLength(1);
    expect(replicas.read(WORKSPACE)!.outbox).toEqual([]);
  });

  it("reports the failure instead of swallowing it", async () => {
    const { repo, inner, replicas, errors, identity } = await scene({ withEmitter: false });
    repo.emitter = new WorkspaceEventEmitter(replicas, { ...identity, workspaceKey: undefined as unknown as CryptoKey }, () => NOW);

    repo.saveProfile(book(inner, { movements: [groceries()] }));
    await repo.publish(WORKSPACE);

    expect(errors.length).toBeGreaterThan(0);
  });

  it("still reports the save as successful, because it was", async () => {
    const { repo, inner, replicas, identity } = await scene({ withEmitter: false });
    repo.emitter = new WorkspaceEventEmitter(replicas, { ...identity, workspaceKey: undefined as unknown as CryptoKey }, () => NOW);

    const result = repo.saveProfile(book(inner, { movements: [groceries()] }));
    await repo.publish(WORKSPACE);

    // Telling the user their entry failed would cost them the entry. It did not fail.
    expect(result.ok).toBe(true);
    expect(repo.loadProfile(BOOK)!.movements).toHaveLength(1);
  });

  it("recovers the backlog in order once encryption works again", async () => {
    const { repo, inner, replicas, identity, gonzalo, workspaceKey } = await scene({ withEmitter: false });
    repo.emitter = new WorkspaceEventEmitter(replicas, { ...identity, workspaceKey: undefined as unknown as CryptoKey }, () => NOW);
    repo.saveProfile(book(inner, { movements: [groceries()] }));
    repo.saveProfile(book(inner, { movements: [groceries(), { ...groceries(), id: "mov-luz", amountMinor: 8_000 }] }));
    await repo.publish(WORKSPACE);
    expect(replicas.read(WORKSPACE)!.pending).toHaveLength(2);

    repo.emitter = new WorkspaceEventEmitter(replicas, identity, () => NOW);
    await repo.publish(WORKSPACE);

    const ids = await Promise.all(replicas.read(WORKSPACE)!.outbox.map(async (event) =>
      (await verifyAndDecryptWorkspaceEvent<EntityEventPayload>(event, workspaceKey, gonzalo.keys.signingPublicKey)).payload.record.id));
    expect(ids).toEqual(["mov-mercado", "mov-luz"]);
    expect(replicas.read(WORKSPACE)!.pending).toEqual([]);
  });
});

describe("a disk that will not take the write", () => {
  it("does not claim to have published when the book could not be saved", async () => {
    class Full extends MemoryAdapter {
      allow = true;
      override write(key: string, value: string): WriteResult {
        if (!this.allow && key.includes("profile")) return { ok: false, quota: true };
        return super.write(key, value);
      }
    }
    const adapter = new Full();
    const { repo, inner, replicas } = await scene({ adapter });
    const next = book(inner, { movements: [groceries()] });
    adapter.allow = false;

    const result = repo.saveProfile(next);
    await repo.publish(WORKSPACE);

    expect(result.ok).toBe(false);
    // Publishing a change the disk refused would tell the other device about a movement
    // that does not exist here.
    expect(replicas.read(WORKSPACE)!.pending).toEqual([]);
    expect(replicas.read(WORKSPACE)!.outbox).toEqual([]);
  });
});
