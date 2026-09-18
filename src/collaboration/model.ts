// Transport-neutral collaboration contracts (ADR-0005).
// This module is deliberately not wired to the v3 store yet: it defines the v4 boundary
// without changing persisted data before the platform and migration gates are approved.

export type PersonId = string;
export type DeviceId = string;
export type WorkspaceId = string;
export type WorkspaceEventId = string;

export type WorkspaceKind = "personal" | "shared";
export type WorkspaceLifecycle = "provisioning" | "active" | "closing" | "closed";
export type MembershipRole = "owner" | "editor" | "viewer";

export interface PersonIdentity {
  id: PersonId;
  displayName: string;
  /** Base64url/SPKI. Exact crypto suite is chosen at the key-management gate. */
  signingPublicKey: string;
  createdAt: number;
}

export interface DeviceIdentity {
  id: DeviceId;
  personId: PersonId;
  label: string;
  signingPublicKey: string;
  encryptionPublicKey: string;
  authorizedAt: number;
  revokedAt?: number;
}

export interface Membership {
  personId: PersonId;
  role: MembershipRole;
  addedAt: number;
  addedByPersonId: PersonId;
  revokedAt?: number;
}

export interface WorkspaceDescriptor {
  id: WorkspaceId;
  name: string;
  kind: WorkspaceKind;
  lifecycle: WorkspaceLifecycle;
  currency: string;
  memberships: Membership[];
  /** Content-key epoch. Revocation rotates this value. */
  keyVersion: number;
  /** Which local `ProfileDocument` this workspace projects into.
   *
   *  The link lives HERE, on v4's own state, and not as a `workspaceId` on `Profile`:
   *  putting it on the profile would make the v4 directory depend on the v3 registry,
   *  which is the dependency the clean start removed. It is optional because a
   *  workspace exists from the moment it is created and is bound to a document
   *  afterwards — and because a workspace somebody else owns may never be bound here. */
  documentProfileId?: string;
  createdAt: number;
  updatedAt: number;
}

export interface CollaborationDirectory {
  people: PersonIdentity[];
  devices: DeviceIdentity[];
  workspaces: WorkspaceDescriptor[];
}

// Hybrid Logical Clock: wall time aids diagnostics, counter preserves monotonic order,
// deviceId is a deterministic final tie-break and never acts as authorization.
export interface LogicalStamp {
  wallTime: number;
  counter: number;
  deviceId: DeviceId;
}

export type WorkspaceEventType =
  | "entity.create"
  | "entity.amend"
  | "entity.reverse"
  | "capture.submit"
  | "capture.accept"
  | "capture.reject"
  | "membership.add"
  | "membership.role"
  | "membership.revoke"
  | "key.rotate"
  | "workspace.close";

export interface WorkspaceEventBase {
  eventId: WorkspaceEventId;
  workspaceId: WorkspaceId;
  deviceId: DeviceId;
  stamp: LogicalStamp;
  /** Strictly increasing per device, starting at 1. */
  deviceSequence: number;
  previousDeviceEventId?: WorkspaceEventId;
  keyVersion: number;
}

/** What a hub or relay may store. Financial content remains opaque. */
export interface EncryptedWorkspaceEvent extends WorkspaceEventBase {
  ciphertext: string;
  contentHash: string;
  signature: string;
}

/** Decrypted only after envelope authentication; reducers accept no unverified event. */
export interface VerifiedWorkspaceEvent<T = unknown> extends WorkspaceEventBase {
  /** Encrypted together with payload; the relay never needs this semantic metadata. */
  type: WorkspaceEventType;
  actorPersonId: PersonId;
  payload: T;
  signatureVerified: true;
}

export interface WorkspaceAccountRef {
  kind: "account";
  workspaceId: WorkspaceId;
  id: string;
}

export type CaptureFunding =
  | { kind: "workspace-account"; account: WorkspaceAccountRef }
  | { kind: "member-advance"; personId: PersonId };

export interface ParticipantSplit {
  mode: "even" | "custom";
  /** Positive weights; omitted for an even split across current members. */
  shares?: Record<PersonId, number>;
}

interface CaptureDraftBase {
  id: string;
  targetWorkspaceId: WorkspaceId;
  createdByPersonId: PersonId;
  deviceId: DeviceId;
  amountMinor: number;
  date: string;
  time?: string;
  note?: string;
  submittedAt: number;
}

export interface ExpenseCaptureDraft extends CaptureDraftBase {
  kind: "expense";
  categoryId: string;
  funding: CaptureFunding;
  split?: ParticipantSplit;
}

export interface IncomeCaptureDraft extends CaptureDraftBase {
  kind: "income";
  targetAccount: WorkspaceAccountRef;
  sourceId: string;
}

/** Shared-side leg only. A private source account must never cross this boundary. */
export interface ContributionCaptureDraft extends CaptureDraftBase {
  kind: "contribution";
  contributorPersonId: PersonId;
  targetAccount: WorkspaceAccountRef;
  privateLinkId: string;
}

export interface SettlementCaptureDraft extends CaptureDraftBase {
  kind: "settlement";
  fromPersonId: PersonId;
  toPersonId: PersonId;
  targetAccount?: WorkspaceAccountRef;
}

export type CaptureDraft =
  | ExpenseCaptureDraft
  | IncomeCaptureDraft
  | ContributionCaptureDraft
  | SettlementCaptureDraft;
