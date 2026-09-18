// Wiring the projection: which document a workspace writes into, and what happens to
// the conflicts it produces.
//
// The link is `WorkspaceDescriptor.documentProfileId`, and binding it CREATES a fresh
// document — there is deliberately no path here that adopts an existing one. That is the
// scope lock's clean start, held at the only place where it could quietly be broken:
// adopting a v3 profile would mean reading data the product owner declared disposable,
// and it would do so invisibly, as a convenience. Creating is the whole behaviour.
//
// Documents move through a port rather than the `Repository` directly. The projection
// has to end up in the in-memory store for the screen to change, and the store is a UI
// concern that this file must not import; a port lets the caller decide, and lets a test
// run the whole path without touching storage.
import type { ProfileDocument } from "../data/model";
import { seedHouseholdDocument } from "../data/model";
import type { CollaborationDirectory } from "./model";
import { projectEvents, type ProjectionConflict } from "./projection";
import type { ApplyRemoteEvents } from "./replicaStore";
import type { RemoteCommit } from "./syncEngine";

export interface DocumentPort {
  load(profileId: string): ProfileDocument | null;
  save(document: ProfileDocument): void;
}

export class UnboundWorkspaceError extends Error {
  constructor(workspaceId: string) {
    super(`La casa ${workspaceId} todavía no tiene un libro en este equipo.`);
    this.name = "UnboundWorkspaceError";
  }
}

/** Somebody already has a book under that id. */
export class OccupiedBookError extends Error {
  constructor(profileId: string) {
    super(`Ya existe un libro con el identificador ${profileId}; esta casa necesita uno propio.`);
    this.name = "OccupiedBookError";
  }
}

export interface BindResult {
  directory: CollaborationDirectory;
  document: ProfileDocument;
}

/** Give a workspace its book on this device. Idempotent: binding twice returns the
 *  document already bound instead of replacing it, because a second bind that started
 *  over would erase everything the first one had projected. */
export function bindWorkspaceDocument(
  directory: CollaborationDirectory,
  workspaceId: string,
  documents: DocumentPort,
  now: number,
  today: string,
  profileId = `profile-${workspaceId}`
): BindResult {
  const workspace = directory.workspaces.find((candidate) => candidate.id === workspaceId);
  if (!workspace) throw new Error("Esa casa no existe en este directorio.");

  const boundId = workspace.documentProfileId;
  if (boundId) {
    const existing = documents.load(boundId);
    if (existing) return { directory, document: existing };
  }

  const target = boundId ?? profileId;
  // Refused, not adopted and not overwritten. Adopting would read a book this workspace
  // has no claim to; seeding over it would DESTROY it, which is what this code did until
  // a mutant showed the test was not checking either case. Neither is a thing a bind
  // should decide on its own.
  if (!boundId && documents.load(target)) throw new OccupiedBookError(target);
  const document = seedHouseholdDocument(target, now, today);
  documents.save(document);
  return {
    directory: {
      ...directory,
      workspaces: directory.workspaces.map((candidate) =>
        candidate.id === workspaceId ? { ...candidate, documentProfileId: target, updatedAt: now } : candidate)
    },
    document
  };
}

/** Build the `applyRemote` the replica persistence asks for.
 *
 *  It throws on an unbound workspace rather than binding one on the fly: an event that
 *  arrives for a house this device never joined should not silently call a new book into
 *  existence. Throwing also keeps the cursor where it was, so nothing is lost while the
 *  situation is sorted out. */
export function createWorkspaceProjector(
  directory: () => CollaborationDirectory,
  documents: DocumentPort,
  now: () => number
): ApplyRemoteEvents {
  // It RETURNS the conflicts instead of stashing them for somebody to collect later.
  // A projector that remembers its last result has a window where the conflicts belong
  // to a commit that already failed, and reading it then would file them under the
  // wrong page.
  return (commit: RemoteCommit): ProjectionConflict[] => {
    if (!commit.accepted.length) return [];
    const workspace = directory().workspaces.find((candidate) => candidate.id === commit.workspaceId);
    const profileId = workspace?.documentProfileId;
    if (!profileId) throw new UnboundWorkspaceError(commit.workspaceId);
    const document = documents.load(profileId);
    if (!document) throw new UnboundWorkspaceError(commit.workspaceId);

    const result = projectEvents(document, commit.accepted, now());
    // Saved only when something changed, so a page of events this device already had
    // does not rewrite the book and wake every listener for nothing.
    if (result.changed) documents.save(result.document);
    return result.conflicts;
  };
}
