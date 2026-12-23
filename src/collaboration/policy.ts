import type {
  CaptureDraft,
  CollaborationDirectory,
  DeviceIdentity,
  Membership,
  MembershipRole,
  PersonId,
  WorkspaceDescriptor,
  WorkspaceEventType
} from "./model";

const isActiveAt = (value: { addedAt?: number; revokedAt?: number }, at: number): boolean =>
  (value.addedAt == null || value.addedAt <= at) && (value.revokedAt == null || at < value.revokedAt);

export const activeMembershipAt = (
  workspace: WorkspaceDescriptor,
  personId: PersonId,
  at: number
): Membership | undefined => workspace.memberships.find((membership) => membership.personId === personId && isActiveAt(membership, at));

export const activeDeviceAt = (
  directory: CollaborationDirectory,
  deviceId: string,
  at: number
): DeviceIdentity | undefined => directory.devices.find((device) =>
  device.id === deviceId && device.authorizedAt <= at && (device.revokedAt == null || at < device.revokedAt)
);

const ownerOnly = new Set<WorkspaceEventType>([
  "membership.add",
  "membership.role",
  "membership.revoke",
  "key.rotate",
  "workspace.close"
]);

const writerEvents = new Set<WorkspaceEventType>([
  "entity.create",
  "entity.amend",
  "entity.reverse",
  "capture.submit",
  "capture.accept",
  "capture.reject"
]);

export function roleCanPerform(role: MembershipRole, type: WorkspaceEventType): boolean {
  if (ownerOnly.has(type)) return role === "owner";
  if (writerEvents.has(type)) return role === "owner" || role === "editor";
  return false;
}

export function workspacePolicyErrors(workspace: WorkspaceDescriptor): string[] {
  const errors: string[] = [];
  if (!workspace.id) errors.push("El workspace necesita un id.");
  if (!workspace.name.trim()) errors.push("El workspace necesita un nombre.");
  if (!Number.isInteger(workspace.keyVersion) || workspace.keyVersion < 1) errors.push("La versión de clave debe ser un entero positivo.");

  const active = workspace.memberships.filter((membership) => membership.revokedAt == null);
  const owners = active.filter((membership) => membership.role === "owner");
  const duplicated = active.find((membership, index) => active.findIndex((candidate) => candidate.personId === membership.personId) !== index);
  if (duplicated) errors.push("Una persona no puede tener dos membresías activas en el mismo workspace.");

  if (workspace.lifecycle === "active") {
    if (workspace.kind === "personal" && owners.length !== 1) errors.push("Un workspace personal activo necesita exactamente un propietario.");
    if (workspace.kind === "shared" && owners.length < 2) errors.push("Un workspace compartido activo necesita al menos dos copropietarios.");
  }
  return errors;
}

const isPositiveMinor = (value: number): boolean => Number.isInteger(value) && value > 0;
const isIsoDate = (value: string): boolean => /^\d{4}-\d{2}-\d{2}$/.test(value);
const isHm = (value: string): boolean => /^([01]\d|2[0-3]):[0-5]\d$/.test(value);

const accountRefErrors = (workspaceId: string, ref: { workspaceId: string; id: string } | undefined): string[] => {
  if (!ref?.id) return ["La cuenta del workspace es obligatoria."];
  return ref.workspaceId === workspaceId ? [] : ["Una captura no puede referenciar una cuenta de otro workspace."];
};

export function capturePolicyErrors(draft: CaptureDraft, directory: CollaborationDirectory): string[] {
  const errors: string[] = [];
  const workspace = directory.workspaces.find((candidate) => candidate.id === draft.targetWorkspaceId);
  if (!workspace) return ["El workspace de destino no existe."];

  const member = activeMembershipAt(workspace, draft.createdByPersonId, draft.submittedAt);
  if (!member) errors.push("La persona no es miembro activo del workspace de destino.");
  else if (!roleCanPerform(member.role, "capture.submit")) errors.push("La membresía no permite enviar capturas.");

  const device = activeDeviceAt(directory, draft.deviceId, draft.submittedAt);
  if (!device || device.personId !== draft.createdByPersonId) errors.push("El dispositivo no está autorizado para la persona que captura.");
  if (!isPositiveMinor(draft.amountMinor)) errors.push("El monto debe ser un entero positivo de céntimos.");
  if (!isIsoDate(draft.date)) errors.push("La fecha debe usar AAAA-MM-DD.");
  if (draft.time != null && !isHm(draft.time)) errors.push("La hora debe usar HH:MM.");

  // Defense in depth at an untrusted JSON boundary. Shared captures must not smuggle
  // identifiers for a personal account/card even if a future parser is too permissive.
  const raw = draft as unknown as Record<string, unknown>;
  if (workspace.kind === "shared" && ("personalAccountId" in raw || "personalCardId" in raw || "sourceAccountId" in raw)) {
    errors.push("Una captura compartida no puede contener referencias financieras personales.");
  }

  if (draft.kind === "expense") {
    if (!draft.categoryId) errors.push("El gasto necesita una subcategoría.");
    if (draft.funding.kind === "workspace-account") {
      errors.push(...accountRefErrors(workspace.id, draft.funding.account));
    } else if (!activeMembershipAt(workspace, draft.funding.personId, draft.submittedAt)) {
      errors.push("La persona que adelantó el pago no es miembro activo del workspace.");
    }
    if (draft.split?.mode === "custom") {
      const shares = Object.entries(draft.split.shares ?? {});
      if (!shares.length) errors.push("Un split personalizado necesita participantes.");
      for (const [personId, weight] of shares) {
        if (!Number.isFinite(weight) || weight <= 0) errors.push("Cada peso del split debe ser positivo.");
        if (!activeMembershipAt(workspace, personId, draft.submittedAt)) errors.push("El split contiene una persona que no es miembro activo.");
      }
    }
  } else if (draft.kind === "income") {
    errors.push(...accountRefErrors(workspace.id, draft.targetAccount));
    if (!draft.sourceId) errors.push("El ingreso necesita una fuente.");
  } else if (draft.kind === "contribution") {
    if (workspace.kind !== "shared") errors.push("Un aporte entre perfiles debe dirigirse a un workspace compartido.");
    errors.push(...accountRefErrors(workspace.id, draft.targetAccount));
    if (!activeMembershipAt(workspace, draft.contributorPersonId, draft.submittedAt)) errors.push("El aportante no es miembro activo del workspace.");
    if (!draft.privateLinkId) errors.push("El aporte necesita un vínculo opaco con su pierna privada.");
  } else if (draft.kind === "settlement") {
    if (workspace.kind !== "shared") errors.push("Una liquidación interpersonal pertenece a un workspace compartido.");
    if (draft.fromPersonId === draft.toPersonId) errors.push("Una persona no puede liquidar consigo misma.");
    if (!activeMembershipAt(workspace, draft.fromPersonId, draft.submittedAt)) errors.push("El pagador no es miembro activo.");
    if (!activeMembershipAt(workspace, draft.toPersonId, draft.submittedAt)) errors.push("El receptor no es miembro activo.");
    if (draft.targetAccount) errors.push(...accountRefErrors(workspace.id, draft.targetAccount));
  }

  return [...new Set(errors)];
}
