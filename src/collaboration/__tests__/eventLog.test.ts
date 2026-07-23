import { describe, expect, it } from "vitest";
import { ingestVerifiedEvents } from "../eventLog";
import type { CollaborationDirectory, VerifiedWorkspaceEvent } from "../model";

const now = 1_700_000_000_000;
const directory: CollaborationDirectory = {
  people: [
    { id: "owner", displayName: "Owner", signingPublicKey: "pk", createdAt: now - 10_000 },
    { id: "viewer", displayName: "Viewer", signingPublicKey: "pk", createdAt: now - 10_000 }
  ],
  devices: [
    { id: "owner-device", personId: "owner", label: "Owner laptop", signingPublicKey: "pk", encryptionPublicKey: "pk", authorizedAt: now - 10_000 },
    { id: "viewer-device", personId: "viewer", label: "Viewer laptop", signingPublicKey: "pk", encryptionPublicKey: "pk", authorizedAt: now - 10_000 },
    { id: "revoked-device", personId: "owner", label: "Old phone", signingPublicKey: "pk", encryptionPublicKey: "pk", authorizedAt: now - 10_000, revokedAt: now - 100 }
  ],
  workspaces: [{
    id: "w",
    name: "Shared",
    kind: "shared",
    lifecycle: "active",
    currency: "PEN",
    keyVersion: 2,
    createdAt: now - 10_000,
    updatedAt: now,
    memberships: [
      { personId: "owner", role: "owner", addedAt: now - 10_000, addedByPersonId: "owner" },
      { personId: "viewer", role: "viewer", addedAt: now - 10_000, addedByPersonId: "owner" }
    ]
  }]
};

const event = (patch: Partial<VerifiedWorkspaceEvent> = {}): VerifiedWorkspaceEvent => ({
  eventId: "e1",
  workspaceId: "w",
  actorPersonId: "owner",
  deviceId: "owner-device",
  type: "entity.create",
  stamp: { wallTime: now, counter: 0, deviceId: "owner-device" },
  deviceSequence: 1,
  keyVersion: 2,
  payload: { entity: "movement" },
  signatureVerified: true,
  ...patch
});

describe("verified event ingestion", () => {
  it("is idempotent across retries", () => {
    const first = ingestVerifiedEvents([event()], directory, "w", now);
    expect(first.accepted.map((candidate) => candidate.eventId)).toEqual(["e1"]);
    const retry = ingestVerifiedEvents([event()], directory, "w", now, first.checkpoint);
    expect(retry.accepted).toEqual([]);
    expect(retry.duplicates).toEqual(["e1"]);
  });

  it("accepts a contiguous per-device chain", () => {
    const second = event({
      eventId: "e2",
      deviceSequence: 2,
      previousDeviceEventId: "e1",
      stamp: { wallTime: now, counter: 1, deviceId: "owner-device" }
    });
    const result = ingestVerifiedEvents([second, event()], directory, "w", now);
    expect(result.accepted.map((candidate) => candidate.eventId)).toEqual(["e1", "e2"]);
  });

  it("does not invent a gap when the device clock moves backwards", () => {
    const second = event({
      eventId: "e2",
      deviceSequence: 2,
      previousDeviceEventId: "e1",
      stamp: { wallTime: now - 1_000, counter: 0, deviceId: "owner-device" }
    });
    const result = ingestVerifiedEvents([second, event()], directory, "w", now);
    expect(result.accepted.map((candidate) => candidate.eventId)).toEqual(["e1", "e2"]);
    expect(result.quarantined).toEqual([]);
  });

  it("quarantines a sequence gap instead of dropping it", () => {
    const gap = event({ eventId: "e3", deviceSequence: 3, previousDeviceEventId: "e2" });
    const result = ingestVerifiedEvents([gap], directory, "w", now);
    expect(result.quarantined.map((candidate) => candidate.reason)).toEqual(["sequence-gap"]);
  });

  it("rejects writes by a viewer and by a revoked device", () => {
    const viewer = event({
      eventId: "viewer-write",
      actorPersonId: "viewer",
      deviceId: "viewer-device",
      stamp: { wallTime: now, counter: 0, deviceId: "viewer-device" }
    });
    const revoked = event({
      eventId: "revoked-write",
      deviceId: "revoked-device",
      stamp: { wallTime: now, counter: 0, deviceId: "revoked-device" }
    });
    const result = ingestVerifiedEvents([viewer, revoked], directory, "w", now);
    expect(result.quarantined.map((candidate) => candidate.reason).sort()).toEqual([
      "forbidden",
      "unknown-or-revoked-device"
    ]);
  });

  it("accepts historical key epochs for audit and quarantines a future epoch", () => {
    const historical = ingestVerifiedEvents([event({ keyVersion: 1 })], directory, "w", now);
    expect(historical.accepted).toHaveLength(1);
    const future = ingestVerifiedEvents([event({ keyVersion: 3 })], directory, "w", now);
    expect(future.quarantined[0]?.reason).toBe("future-key");
  });
});
