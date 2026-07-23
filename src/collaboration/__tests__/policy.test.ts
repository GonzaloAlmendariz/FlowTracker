import { describe, expect, it } from "vitest";
import type { CaptureDraft, CollaborationDirectory, WorkspaceDescriptor } from "../model";
import { capturePolicyErrors, roleCanPerform, workspacePolicyErrors } from "../policy";

const now = 1_700_000_000_000;

const shared: WorkspaceDescriptor = {
  id: "w-shared",
  name: "Casa",
  kind: "shared",
  lifecycle: "active",
  currency: "PEN",
  keyVersion: 1,
  createdAt: now - 1_000,
  updatedAt: now,
  memberships: [
    { personId: "a", role: "owner", addedAt: now - 1_000, addedByPersonId: "a" },
    { personId: "b", role: "owner", addedAt: now - 1_000, addedByPersonId: "a" }
  ]
};

const directory: CollaborationDirectory = {
  people: [
    { id: "a", displayName: "A", signingPublicKey: "pk-a", createdAt: now - 1_000 },
    { id: "b", displayName: "B", signingPublicKey: "pk-b", createdAt: now - 1_000 }
  ],
  devices: [
    { id: "da", personId: "a", label: "Teléfono A", signingPublicKey: "spk", encryptionPublicKey: "epk", authorizedAt: now - 1_000 },
    { id: "db", personId: "b", label: "Laptop B", signingPublicKey: "spk", encryptionPublicKey: "epk", authorizedAt: now - 1_000 }
  ],
  workspaces: [shared]
};

const expense = (): CaptureDraft => ({
  id: "draft-1",
  kind: "expense",
  targetWorkspaceId: shared.id,
  createdByPersonId: "a",
  deviceId: "da",
  amountMinor: 10_000,
  date: "2026-07-19",
  submittedAt: now,
  categoryId: "food",
  funding: { kind: "member-advance", personId: "a" },
  split: { mode: "even" }
});

describe("workspace policy", () => {
  it("requires two copropietors for an active shared workspace", () => {
    expect(workspacePolicyErrors({ ...shared, memberships: [shared.memberships[0]] })).toContain(
      "Un workspace compartido activo necesita al menos dos copropietarios."
    );
    expect(workspacePolicyErrors(shared)).toEqual([]);
  });

  it("separates financial writing from membership administration", () => {
    expect(roleCanPerform("editor", "entity.create")).toBe(true);
    expect(roleCanPerform("editor", "membership.add")).toBe(false);
    expect(roleCanPerform("viewer", "capture.submit")).toBe(false);
  });

  it("accepts a privacy-safe shared expense capture", () => {
    expect(capturePolicyErrors(expense(), directory)).toEqual([]);
  });

  it("rejects cross-workspace and personal-account leakage", () => {
    const unsafe = {
      ...expense(),
      personalAccountId: "private-bank-a",
      funding: { kind: "workspace-account", account: { kind: "account", workspaceId: "w-personal-a", id: "private-bank-a" } }
    } as unknown as CaptureDraft;
    expect(capturePolicyErrors(unsafe, directory)).toEqual(expect.arrayContaining([
      "Una captura compartida no puede contener referencias financieras personales.",
      "Una captura no puede referenciar una cuenta de otro workspace."
    ]));
  });
});
